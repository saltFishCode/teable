import { Injectable, Logger, Optional } from '@nestjs/common';
import type { IFieldRo } from '@teable/core';
import {
  FieldKeyType,
  FieldType,
  generateLogId,
  getRandomString,
  HttpErrorCode,
  TimeFormatting,
} from '@teable/core';
import { PrismaService } from '@teable/db-main-prisma';
import type {
  IAnalyzeRo,
  IImportOptionRo,
  IImportStatusVo,
  IInplaceImportOptionRo,
  ITableFullVo,
} from '@teable/openapi';
import { SUPPORTEDTYPE } from '@teable/openapi';
import { chunk, difference } from 'lodash';
import { ClsService } from 'nestjs-cls';
import { CacheService } from '../../../cache/cache.service';
import { CustomHttpException } from '../../../custom.exception';
import { ShareDbService } from '../../../share-db/share-db.service';
import type { IClsStore } from '../../../types/cls';
import { FieldOpenApiService } from '../../field/open-api/field-open-api.service';
import { NotificationService } from '../../notification/notification.service';
import { RecordOpenApiService } from '../../record/open-api/record-open-api.service';
import { DEFAULT_VIEWS, DEFAULT_FIELDS } from '../../table/constant';
import { TableOpenApiService } from '../../table/open-api/table-open-api.service';
import { ImportMetricsService } from '../metrics/import-metrics.service';
import {
  ImportTableCsvChunkQueueProcessor,
  TABLE_IMPORT_CSV_CHUNK_QUEUE,
} from './import-csv-chunk.processor';
import {
  getImportLatestJobKey,
  getImportResultManifestKey,
  IMPORT_LATEST_JOB_TTL_SECONDS,
} from './import-result-manifest';
import { importerFactory } from './import.class';

const maxFieldsLength = 500;
const maxFieldsChunkSize = 30;

type CurrentTableImportAction = 'map' | 'insert' | 'discard';

export interface ICurrentTableImportColumnRo {
  name: string;
  type: FieldType;
  sourceColumnIndex: number;
}

export interface ICurrentTableImportMappingRo {
  sourceColumnName: string;
  sourceColumnIndex: number;
  sourceFieldType: FieldType;
  action: CurrentTableImportAction;
  targetFieldId?: string;
  insertAfterFieldId?: string;
  insertAfterOrderIndex?: number;
}

export interface ICurrentTableImportRo {
  attachmentUrl: string;
  fileType: SUPPORTEDTYPE;
  sourceWorkSheetKey: string;
  excludeFirstRow?: boolean;
  viewId?: string;
  tz?: string;
  mappings: ICurrentTableImportMappingRo[];
}

export interface ICurrentTableImportSummary {
  tableId: string;
  tableName: string;
  importedRowCount: number;
  insertedFieldCount: number;
  sourceWorkSheetKey: string;
}

interface ICurrentTableImportTargetField {
  id: string;
  type: FieldType;
}

/**
 * System-wide cap on **waiting** (queued but not yet processing) import jobs.
 * This is a global limit across all pods (BullMQ queue is shared via Redis).
 * Active jobs are excluded — they are already consuming workers and will complete.
 * Only the backlog of waiting jobs is capped to prevent unbounded queue growth
 * and excessive user wait times.
 *
 * Default 50 is generous enough for multi-pod deployments (e.g. 5 pods × ~10 each).
 * Tune via IMPORT_MAX_WAITING_JOBS env variable based on cluster size.
 */
const maxWaitingImports = Number(process.env.IMPORT_MAX_WAITING_JOBS ?? Infinity);

@Injectable()
export class ImportOpenApiService {
  private logger = new Logger(ImportOpenApiService.name);
  constructor(
    private readonly tableOpenApiService: TableOpenApiService,
    private readonly cls: ClsService<IClsStore>,
    private readonly prismaService: PrismaService,
    private readonly recordOpenApiService: RecordOpenApiService,
    private readonly notificationService: NotificationService,
    private readonly shareDbService: ShareDbService,
    private readonly importTableCsvChunkQueueProcessor: ImportTableCsvChunkQueueProcessor,
    private readonly fieldOpenApiService: FieldOpenApiService,
    private readonly cacheService: CacheService,
    @Optional() private readonly importMetrics?: ImportMetricsService
  ) {}

  /**
   * Reject new imports when the global queue backlog (waiting jobs) is too deep.
   * Active jobs are excluded — they are already being processed by workers.
   */
  private async checkImportConcurrencyLimit() {
    try {
      const queue = this.importTableCsvChunkQueueProcessor.queue;
      const waitingJobs = await queue.getJobCountByTypes('waiting');

      if (waitingJobs >= maxWaitingImports) {
        this.logger.warn(
          `Import queue backlog limit reached: ${waitingJobs}/${maxWaitingImports} waiting jobs`
        );
        throw new CustomHttpException(
          `Too many import tasks queued (${waitingJobs}/${maxWaitingImports}). Please try again later.`,
          HttpErrorCode.TOO_MANY_REQUESTS,
          {
            localization: {
              i18nKey: 'httpErrors.import.tooManyConcurrentImports',
              context: {
                current: waitingJobs,
                max: maxWaitingImports,
              },
            },
          }
        );
      }
    } catch (e) {
      if (e instanceof CustomHttpException) {
        throw e;
      }
      this.logger.warn('Failed to check import queue backlog, allowing import to proceed', e);
    }
  }

  async analyze(analyzeRo: IAnalyzeRo) {
    const { attachmentUrl, fileType } = analyzeRo;

    const importer = importerFactory(fileType, {
      url: attachmentUrl,
      type: fileType,
    });

    return await importer.genColumns();
  }

  async createTableFromImport(baseId: string, importRo: IImportOptionRo, maxRowCount?: number) {
    await this.checkImportConcurrencyLimit();

    const userId = this.cls.get('user.id');
    const origin = this.cls.get('origin');
    const { worksheets, notification = false, tz, fileType, attachmentUrl } = importRo;

    this.importMetrics?.recordImportQueued({ fileType, operationType: 'create_table' });

    // only record base table info, not include records
    const tableResult = [];

    for (const [sheetKey, value] of Object.entries(worksheets)) {
      const { importData, useFirstRowAsHeader, columns, name } = value;

      const columnInfo = columns.length ? columns : [...DEFAULT_FIELDS];
      const fieldsRo = columnInfo.map((col, index) => {
        const result: IFieldRo & {
          isPrimary?: boolean;
        } = {
          ...col,
        };

        if (index === 0) {
          result.isPrimary = true;
        }

        // Date Field should have default tz
        if (col.type === FieldType.Date) {
          result.options = {
            formatting: {
              timeZone: tz,
              date: 'YYYY-MM-DD',
              time: TimeFormatting.None,
            },
          };
        }

        return result;
      });

      let table: ITableFullVo;

      try {
        table = await this.createSingleTable(baseId, name, fieldsRo);
        tableResult.push(table);
      } catch (e) {
        this.logger.error(e);
        throw e;
      }

      const { fields } = table;

      const jobId = `${ImportTableCsvChunkQueueProcessor.JOB_ID_PREFIX}:${table.id}:${getRandomString(6)}`;

      const logId = generateLogId();

      if (importData && columns.length) {
        await this.importTableCsvChunkQueueProcessor.queue.add(
          `${TABLE_IMPORT_CSV_CHUNK_QUEUE}_job`,
          {
            baseId,
            table: {
              id: table.id,
              name: table.name,
            },
            userId,
            origin,
            importerParams: {
              attachmentUrl,
              fileType,
              maxRowCount,
            },
            options: {
              skipFirstNLines: useFirstRowAsHeader ? 1 : 0,
              sheetKey,
              notification,
            },
            recordsCal: {
              fields: fields.map((f) => ({ id: f.id, name: f.name, type: f.type })),
              columnInfo: columns,
            },
            ro: importRo,
            logId,
          },
          {
            jobId,
            removeOnComplete: 1000,
            removeOnFail: 1000,
          }
        );
        await this.cacheService
          .setDetail(getImportLatestJobKey(table.id), jobId, IMPORT_LATEST_JOB_TTL_SECONDS)
          .catch((e) => {
            this.logger.warn(
              `Failed to set latest import job index for table ${table.id}, job ${jobId}`,
              e
            );
          });
      }
    }
    return tableResult;
  }

  async createSingleTable(baseId: string, name: string, fieldsRo: IFieldRo[]) {
    const length = fieldsRo.length;

    if (length > maxFieldsLength) {
      throw new CustomHttpException(
        `The number of fields in the table cannot exceed ${maxFieldsLength}, current is ${length}`,
        HttpErrorCode.VALIDATION_ERROR,
        {
          localization: {
            i18nKey: 'httpErrors.import.exceedMaxFieldsLength',
            context: {
              length,
              maxFieldsLength,
            },
          },
        }
      );
    }

    const chunkFields = chunk(fieldsRo, maxFieldsChunkSize) as IFieldRo[][];

    let tableId: string | undefined;

    for (const chunk of chunkFields) {
      if (!tableId) {
        const table = await this.tableOpenApiService.createTable(baseId, {
          name,
          fields: chunk,
          views: DEFAULT_VIEWS,
          records: [],
        });
        tableId = table.id;
        continue;
      }

      await this.fieldOpenApiService.createFieldsByRo(tableId, chunk);
    }

    const table = (await this.tableOpenApiService.getTable(baseId, tableId!)) as ITableFullVo;
    const fields = await this.fieldOpenApiService.getFields(tableId!, {});

    table.fields = fields;

    return table;
  }

  async inplaceImportTable(
    baseId: string,
    tableId: string,
    inplaceImportRo: IInplaceImportOptionRo,
    maxRowCount?: number,
    projection?: string[]
  ) {
    await this.checkImportConcurrencyLimit();

    const userId = this.cls.get('user.id');
    const origin = this.cls.get('origin');
    const { attachmentUrl, fileType, insertConfig, notification = false } = inplaceImportRo;

    this.importMetrics?.recordImportQueued({ fileType, operationType: 'inplace' });

    const { sourceColumnMap, sourceWorkSheetKey, excludeFirstRow } = insertConfig;

    const tableRaw = await this.prismaService.tableMeta
      .findUnique({
        where: { id: tableId, deletedTime: null },
        select: { name: true },
      })
      .catch(() => {
        throw new CustomHttpException('Table not found', HttpErrorCode.NOT_FOUND, {
          localization: {
            i18nKey: 'httpErrors.table.notFound',
          },
        });
      });

    const fieldRaws = await this.prismaService.field.findMany({
      where: { tableId, deletedTime: null, hasError: null },
      select: {
        id: true,
        name: true,
        type: true,
      },
    });

    if (projection) {
      const inplaceFieldIds = Object.keys(sourceColumnMap);
      const noUpdateFields = difference(inplaceFieldIds, projection);
      if (noUpdateFields.length !== 0) {
        const tips = noUpdateFields.join(',');
        throw new CustomHttpException(
          `There is no permission to update there field ${tips}`,
          HttpErrorCode.RESTRICTED_RESOURCE,
          {
            localization: {
              i18nKey: 'httpErrors.permission.updateRecordWithDeniedFields',
              context: {
                fields: tips,
              },
            },
          }
        );
      }
    }

    if (!tableRaw || !fieldRaws) {
      return;
    }

    const jobId = await this.generateChunkJobId(tableId);

    const logId = generateLogId();

    await this.importTableCsvChunkQueueProcessor.queue.add(
      `${TABLE_IMPORT_CSV_CHUNK_QUEUE}_job`,
      {
        baseId,
        table: {
          id: tableId,
          name: tableRaw.name,
        },
        userId,
        origin,
        importerParams: {
          attachmentUrl,
          fileType,
          maxRowCount,
        },
        options: {
          skipFirstNLines: excludeFirstRow ? 1 : 0,
          sheetKey: sourceWorkSheetKey,
          notification,
        },
        recordsCal: {
          sourceColumnMap,
          fields: fieldRaws as { id: string; name: string; type: FieldType }[],
        },
        ro: inplaceImportRo,
        logId,
      },
      {
        jobId,
        removeOnComplete: 1000,
        removeOnFail: 1000,
      }
    );
    await this.cacheService
      .setDetail(getImportLatestJobKey(tableId), jobId, IMPORT_LATEST_JOB_TTL_SECONDS)
      .catch((e) => {
        this.logger.warn(
          `Failed to set latest import job index for table ${tableId}, job ${jobId}`,
          e
        );
      });
  }

  async importIntoCurrentTable(
    baseId: string,
    tableId: string,
    importRo: ICurrentTableImportRo
  ): Promise<ICurrentTableImportSummary> {
    const { attachmentUrl, fileType, sourceWorkSheetKey, excludeFirstRow = true, mappings, viewId } =
      importRo;

    if (fileType !== SUPPORTEDTYPE.EXCEL) {
      throw new CustomHttpException('Only Excel current-table import is supported.', HttpErrorCode.VALIDATION_ERROR);
    }

    const tableRaw = await this.prismaService.tableMeta.findUnique({
      where: { id: tableId, deletedTime: null },
      select: { name: true },
    });

    if (!tableRaw) {
      throw new CustomHttpException('Table not found', HttpErrorCode.NOT_FOUND, {
        localization: {
          i18nKey: 'httpErrors.table.notFound',
        },
      });
    }

    const importer = importerFactory(fileType, {
      url: attachmentUrl,
      type: fileType,
    });
    const parseResult = await importer.parse();
    const rows = parseResult[sourceWorkSheetKey];

    if (!rows) {
      throw new CustomHttpException(
        `Worksheet "${sourceWorkSheetKey}" not found.`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }

    const existingFields = await this.fieldOpenApiService.getFields(tableId, { filterHidden: false });
    const { targetFieldBySourceIndex, insertedFieldCount } = await this.prepareCurrentTableImportFields(
      tableId,
      viewId,
      importRo.tz,
      mappings,
      existingFields
    );

    const dataRows = excludeFirstRow ? rows.slice(1) : rows;
    const records = dataRows
      .map((row) => this.mapCurrentTableImportRow(row, targetFieldBySourceIndex))
      .filter((record) => Object.keys(record.fields).length > 0);

    for (const batch of chunk(records, maxFieldsChunkSize)) {
      if (!batch.length) {
        continue;
      }
      await this.recordOpenApiService.createRecords(tableId, {
        fieldKeyType: FieldKeyType.Id,
        typecast: true,
        records: batch,
      });
    }

    return {
      tableId,
      tableName: tableRaw.name,
      importedRowCount: records.length,
      insertedFieldCount,
      sourceWorkSheetKey,
    };
  }

  async getImportStatus(tableId: string): Promise<IImportStatusVo> {
    const queue = this.importTableCsvChunkQueueProcessor.queue;
    const latestJobId = await this.cacheService.get(getImportLatestJobKey(tableId));
    if (!latestJobId) {
      return { tableId, status: 'not_found' };
    }
    const job = await queue.getJob(latestJobId);
    if (!job) {
      return { tableId, status: 'not_found' };
    }

    const state = await job.getState();
    const status = this.mapQueueStateToImportStatus(state);
    const result: IImportStatusVo = { tableId, status };

    if (status === 'completed' || status === 'failed') {
      const manifest = await this.cacheService.get(getImportResultManifestKey(latestJobId));
      this.fillCompletedOrFailedCounts(result, manifest, job.returnvalue);
    }

    if (status === 'running' || status === 'pending') {
      this.fillRunningCounts(result, job.progress);
    }

    if (status === 'failed') {
      result.message = job.failedReason ?? 'Import failed';
    }

    return result;
  }

  async generateChunkJobId(tableId: string) {
    return `${ImportTableCsvChunkQueueProcessor.JOB_ID_PREFIX}:${tableId}:${getRandomString(6)}`;
  }

  private mapQueueStateToImportStatus(state: string): IImportStatusVo['status'] {
    if (state === 'waiting' || state === 'delayed') {
      return 'pending';
    }
    if (state === 'active') {
      return 'running';
    }
    if (state === 'completed') {
      return 'completed';
    }
    if (state === 'failed') {
      return 'failed';
    }
    return 'not_found';
  }

  private fillCompletedOrFailedCounts(
    result: IImportStatusVo,
    manifest: unknown,
    returnValue: unknown
  ) {
    if (manifest && typeof manifest === 'object') {
      const m = manifest as {
        successCount?: number;
        failedCount?: number;
        errorReportUrl?: string;
      };
      result.successCount = m.successCount;
      result.failedCount = m.failedCount;
      result.errorReportUrl = m.errorReportUrl;
      return;
    }

    if (returnValue && typeof returnValue === 'object') {
      const rv = returnValue as { success?: number; failed?: number };
      result.successCount = rv.success;
      result.failedCount = rv.failed;
    }
  }

  private fillRunningCounts(result: IImportStatusVo, progress: unknown) {
    if (!progress || typeof progress !== 'object') {
      return;
    }
    const p = progress as { successCount?: number; failedCount?: number };
    result.successCount = p.successCount;
    result.failedCount = p.failedCount;
  }

  private buildCurrentTableImportFieldRo(
    mapping: ICurrentTableImportMappingRo,
    tz?: string
  ): IFieldRo {
    if (mapping.sourceFieldType === FieldType.Date) {
      return {
        name: mapping.sourceColumnName,
        type: FieldType.Date,
        options: {
          formatting: {
            timeZone: tz ?? 'UTC',
            date: 'YYYY-MM-DD',
            time: TimeFormatting.None,
          },
        },
      };
    }

    return {
      name: mapping.sourceColumnName,
      type: mapping.sourceFieldType,
    };
  }

  private async prepareCurrentTableImportFields(
    tableId: string,
    viewId: string | undefined,
    tz: string | undefined,
    mappings: ICurrentTableImportMappingRo[],
    existingFields: Awaited<ReturnType<FieldOpenApiService['getFields']>>
  ): Promise<{ targetFieldBySourceIndex: Map<number, ICurrentTableImportTargetField>; insertedFieldCount: number }> {
    const existingFieldById = new Map(existingFields.map((field) => [field.id, field]));
    const existingFieldNames = new Set(existingFields.map((field) => field.name));
    const targetFieldBySourceIndex = new Map<number, ICurrentTableImportTargetField>();
    const mappedTargetIds = new Set<string>();
    let insertedFieldCount = 0;

    for (const mapping of mappings) {
      if (mapping.action !== 'map') {
        continue;
      }
      if (!mapping.targetFieldId || !existingFieldById.has(mapping.targetFieldId)) {
        throw new CustomHttpException(
          `Invalid target field for source column "${mapping.sourceColumnName}".`,
          HttpErrorCode.VALIDATION_ERROR
        );
      }
      if (mappedTargetIds.has(mapping.targetFieldId)) {
        throw new CustomHttpException(
          `Field mapping target "${mapping.targetFieldId}" is duplicated.`,
          HttpErrorCode.VALIDATION_ERROR
        );
      }
      mappedTargetIds.add(mapping.targetFieldId);
      const targetField = existingFieldById.get(mapping.targetFieldId)!;
      targetFieldBySourceIndex.set(mapping.sourceColumnIndex, {
        id: mapping.targetFieldId,
        type: targetField.type,
      });
    }

    const insertMappings = mappings
      .filter((mapping) => mapping.action === 'insert')
      .sort((a, b) => (a.insertAfterOrderIndex ?? Number.MAX_SAFE_INTEGER) - (b.insertAfterOrderIndex ?? Number.MAX_SAFE_INTEGER));

    for (const mapping of insertMappings) {
      if (existingFieldNames.has(mapping.sourceColumnName)) {
        throw new CustomHttpException(
          `Field "${mapping.sourceColumnName}" already exists in current table, please use mapping instead of insert.`,
          HttpErrorCode.VALIDATION_ERROR
        );
      }
      const createdField = await this.fieldOpenApiService.createField(
        tableId,
        {
          ...this.buildCurrentTableImportFieldRo(mapping, tz),
          viewId,
          order:
            viewId && mapping.insertAfterOrderIndex != null
              ? {
                  viewId,
                  orderIndex: mapping.insertAfterOrderIndex + 1 + insertedFieldCount,
                }
              : undefined,
        }
      );
      insertedFieldCount += 1;
      existingFieldNames.add(createdField.name);
      targetFieldBySourceIndex.set(mapping.sourceColumnIndex, {
        id: createdField.id,
        type: createdField.type,
      });
    }

    return { targetFieldBySourceIndex, insertedFieldCount };
  }

  private mapCurrentTableImportRow(
    row: unknown[],
    targetFieldBySourceIndex: Map<number, ICurrentTableImportTargetField>
  ): { fields: Record<string, unknown> } {
    const fields: Record<string, unknown> = {};
    for (const [sourceColumnIndex, targetField] of targetFieldBySourceIndex.entries()) {
      const value = row[sourceColumnIndex];
      const normalizedValue = this.normalizeCurrentTableImportValue(value, targetField.type);
      if (normalizedValue !== undefined) {
        fields[targetField.id] = normalizedValue;
      }
    }
    return { fields };
  }

  private normalizeCurrentTableImportValue(value: unknown, fieldType: FieldType): unknown {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }

    if (fieldType !== FieldType.Date) {
      return value;
    }

    const normalizedDate = this.normalizeImportedDateValue(value);
    return normalizedDate ?? value;
  }

  private normalizeImportedDateValue(value: unknown): string | undefined {
    const parsedDate = this.parseImportedDateValue(value);
    if (!parsedDate) {
      return undefined;
    }

    const year = parsedDate.getFullYear();
    const month = String(parsedDate.getMonth() + 1).padStart(2, '0');
    const day = String(parsedDate.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private parseImportedDateValue(value: unknown): Date | undefined {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value;
    }

    if (typeof value === 'number' && Number.isFinite(value)) {
      const excelEpoch = new Date(Date.UTC(1899, 11, 30));
      const millisecondsPerDay = 24 * 60 * 60 * 1000;
      const wholeDays = Math.trunc(value);
      const fractionalDay = value - wholeDays;
      const parsedDate = new Date(
        excelEpoch.getTime() +
          wholeDays * millisecondsPerDay +
          Math.round(fractionalDay * millisecondsPerDay)
      );
      if (!Number.isNaN(parsedDate.getTime())) {
        return parsedDate;
      }
    }

    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) {
        return undefined;
      }
      const normalizedText = trimmed
        .replace(/\./g, '-')
        .replace(/\//g, '-')
        .replace(/\s+/g, ' ');
      const parsedDate = new Date(normalizedText);
      if (!Number.isNaN(parsedDate.getTime())) {
        return parsedDate;
      }
    }

    return undefined;
  }
}
