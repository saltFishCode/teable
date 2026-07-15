import { Injectable, Logger } from '@nestjs/common';
import type { IFieldRo, IRecord } from '@teable/core';
import { FieldKeyType, FieldType, HttpErrorCode, StatisticsFunc } from '@teable/core';
import { CustomHttpException } from '../../custom.exception';
import { FieldOpenApiService } from '../field/open-api/field-open-api.service';
import { RecordOpenApiService } from '../record/open-api/record-open-api.service';
import { RecordService } from '../record/record.service';
import { SpaceService } from '../space/space.service';
import { DEFAULT_VIEWS } from '../table/constant';
import { TableOpenApiService } from '../table/open-api/table-open-api.service';
import { ViewOpenApiService } from '../view/open-api/view-open-api.service';
import {
  AI_COLOR_COUNT_FIELD_NAME,
  ANIM_COUNT_FIELD_NAME,
  BILLING_TABLE_NAME,
  buildBillingBaseFields,
  buildTotalFormulaFieldRo,
  COLOR_COUNT_FIELD_NAME,
  CUT_COUNT_FIELD_NAME,
  DISPATCH_DATE_FIELD_NAME,
  EPISODE_FIELD_NAME,
  KEYFRAME_COUNT_FIELD_NAME,
  PROJECT_FIELD_NAME,
  REMARK_FIELD_NAME,
  SEQ_FIELD_NAME,
  SHOT_NO_FIELD_NAME,
  SHOT_TABLE_NAME,
  TOTAL_AMOUNT_FIELD_NAME,
} from '../zip-import/shot-table-schema';
import {
  buildOutsourceMonthlyListBaseFields,
  buildOutsourceMonthlyListTotalFormulaFieldRo,
  OUTSOURCE_MONTHLY_LIST_DISPATCH_DATE_FIELD_NAME,
  OUTSOURCE_MONTHLY_LIST_EPISODE_FIELD_NAME,
  OUTSOURCE_MONTHLY_LIST_PRIMARY_FIELD_NAME,
  OUTSOURCE_MONTHLY_LIST_PROJECT_FIELD_NAME,
  OUTSOURCE_MONTHLY_LIST_SEQ_FIELD_NAME,
  OUTSOURCE_MONTHLY_LIST_STAGES,
  OUTSOURCE_MONTHLY_LIST_TOTAL_AMOUNT_FIELD_NAME,
  OUTSOURCE_MONTHLY_LIST_VOUCHER_FIELD_NAME,
  OUTSOURCE_TEMPLATE_DISPATCH_DATE_FIELD_NAME,
  OUTSOURCE_TEMPLATE_PROJECT_FIELD_NAME,
  OUTSOURCE_TEMPLATE_SHOT_NO_FIELD_NAME,
  OUTSOURCE_TEMPLATE_VOUCHER_FIELD_NAME,
} from './outsource-monthly-list-schema';
import {
  buildPriceBook,
  lookupPrices,
  PRICE_LIST_REQUIRED_FIELD_NAMES,
  toTimestamp,
} from './price-list-schema';
import {
  buildProductionBillingBaseFields,
  buildProductionBillingTotalFormulaFieldRo,
  PRODUCTION_BILLING_CATEGORY_FIELD_NAME,
  PRODUCTION_BILLING_DEFAULT_FIELD_ORDER,
  PRODUCTION_BILLING_DEFAULT_VISIBLE_FIELD_NAMES,
  PRODUCTION_BILLING_DISPATCH_DATE_FIELD_NAME,
  PRODUCTION_BILLING_EPISODE_FIELD_NAME,
  PRODUCTION_BILLING_PRIMARY_FIELD_NAME,
  PRODUCTION_BILLING_PROJECT_FIELD_NAME,
  PRODUCTION_BILLING_REMARK_FIELD_NAME,
  PRODUCTION_BILLING_SEQ_FIELD_NAME,
  PRODUCTION_BILLING_STAGES,
  PRODUCTION_BILLING_TOTAL_AMOUNT_FIELD_NAME,
  PRODUCTION_TEMPLATE_CATEGORY_FIELD_NAME,
  PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME,
  PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME,
  PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME,
} from './production-billing-schema';

export interface IBillingSummary {
  billingTableId: string;
  billingTableName: string;
  tableCreated: boolean;
  rowCount: number;
  sourceRecordCount: number;
}

export interface IMonthlyOutputSourceTableRo {
  baseId: string;
  tableId: string;
}

export interface IMonthlyOutputSourceValidationItem {
  baseId: string;
  baseName: string;
  tableId: string;
  tableName: string;
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStageCount: number;
  availableDateFields: string[];
}

export interface IInternalMonthlyOutputSummary {
  targetTableId: string;
  targetTableName: string;
  selectedTableCount: number;
  generatedRowCount: number;
  sourceRecordCount: number;
}

export interface IProductionBillingSummary {
  targetTableId: string;
  targetTableName: string;
  selectedTableCount: number;
  generatedRowCount: number;
  sourceRecordCount: number;
  // 查价匹配统计(issue #145 口径):未传价目表时全为 0。
  priceMatched: number;
  // priceMatched 中命中「兜底行」(定价下发时间为空)的行数
  priceMatchedFallback: number;
  priceUnmatched: number;
  // 价目表内同项目同一时刻重复定价的行数(取后建行生效)
  priceSameTimeConflicts: number;
}

export interface IOutsourceMonthlyListSummary {
  targetTableId: string;
  targetTableName: string;
  selectedTableCount: number;
  generatedRowCount: number;
  sourceRecordCount: number;
}

// 一镜头一行的请款明细。动画/着色张数对同镜头多行（多人员分摊）求和，shot 级属性取首个非空。
interface IBillingRow {
  shotNo: string;
  project: string;
  dispatchDate: string;
  episode: string;
  cutCount: number;
  animCount: number;
  colorCount: number;
  remark: string;
}

// 全工序版请款明细：保持 1:1（每条源记录一行），各工序数量按 stage.countFieldName 存；
// 视图按镜头号分组 + Sum 统计完成「按镜头号求和」。集数由镜头号解析。
interface IProductionBillingRow {
  shotNo: string;
  project: string;
  dispatchDate: string;
  // 下发日期的毫秒时间(issue #145 查价用);无/不可解析 = null。
  dispatchTime: number | null;
  episode: string;
  category: string;
  counts: Record<string, number>;
  // 查价结果:按 stage.priceFieldName 存;整体缺席或缺某列 = 该单价格留空。
  prices?: Record<string, number>;
  remark: string;
}

// 外包月产清单明细：保持 1:1（每条源记录一行），各工序数量按 stage.countFieldName 存；
// 视图按镜头号分组 + Sum 完成「按镜头号求和」。集数由镜头号解析；传票号取源「传票」字段。
interface IOutsourceMonthlyListRow {
  shotNo: string;
  project: string;
  voucher: string;
  dispatchDate: string;
  episode: string;
  counts: Record<string, number>;
}

interface IMonthlyOutputStageDefinition {
  stageName: string;
  personFieldName: string;
  pieceworkFieldName: string;
}

interface IResolvedMonthlyOutputSource {
  baseId: string;
  baseName: string;
  tableId: string;
  tableName: string;
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStages: IMonthlyOutputStageDefinition[];
  availableDateFields: string[];
}

interface IInternalMonthlyOutputRow {
  projectName: string;
  sourceSpaceName: string;
  sourceBaseName: string;
  sourceTableName: string;
  shotNo: string;
  personLabel: string;
  stageName: string;
  pieceworkAmount: number;
  recordCount: number;
}

interface IInternalMonthlyOutputDateFilter {
  fieldName: string;
  from?: number;
  to?: number;
}

const READ_PAGE_SIZE = 200;
const DELETE_BATCH_SIZE = 200;
const CREATE_BATCH_SIZE = 50;
const MONTHLY_OUTPUT_PRIMARY_FIELD_NAME = '统计项';
const MONTHLY_OUTPUT_PROJECT_FIELD_NAME = '项目名';
const MONTHLY_OUTPUT_SOURCE_SPACE_FIELD_NAME = '来源空间';
const MONTHLY_OUTPUT_SOURCE_BASE_FIELD_NAME = '来源数据库';
const MONTHLY_OUTPUT_SOURCE_TABLE_FIELD_NAME = '来源表';
const MONTHLY_OUTPUT_SHOT_NO_FIELD_NAME = '镜头号';
const MONTHLY_OUTPUT_PERSON_FIELD_NAME = '人员';
const MONTHLY_OUTPUT_STAGE_FIELD_NAME = '工序';
const MONTHLY_OUTPUT_AMOUNT_FIELD_NAME = '人员计件';
const MONTHLY_OUTPUT_RECORD_COUNT_FIELD_NAME = '记录数';
const MONTHLY_OUTPUT_REQUIRED_BASE_FIELDS = ['项目名', '下发日期', '镜头号'];
const PLACEHOLDER_EMAIL_SUFFIX = '@未注册';
const MONTHLY_OUTPUT_STAGE_DEFINITIONS: IMonthlyOutputStageDefinition[] = [
  { stageName: '一原', personFieldName: '一原人员', pieceworkFieldName: '一原个人计件' },
  {
    stageName: '一原作监',
    personFieldName: '一原作监人员',
    pieceworkFieldName: '一原作监个人计件',
  },
  { stageName: '二原', personFieldName: '二原人员', pieceworkFieldName: '二原个人计件' },
  {
    stageName: '二原作监',
    personFieldName: '二原作监人员',
    pieceworkFieldName: '二原作监个人计件',
  },
  { stageName: '动画', personFieldName: '动画人员', pieceworkFieldName: '动画个人计件' },
  { stageName: '动检', personFieldName: '动检人员', pieceworkFieldName: '动检个人计件' },
  { stageName: '上色', personFieldName: '上色人员', pieceworkFieldName: '上色个人计件' },
  { stageName: '色检', personFieldName: '色检人员', pieceworkFieldName: '色检个人计件' },
];
const MONTHLY_OUTPUT_TABLE_FIELDS: IFieldRo[] = [
  {
    name: MONTHLY_OUTPUT_PROJECT_FIELD_NAME,
    type: FieldType.SingleLineText,
  },
  {
    name: MONTHLY_OUTPUT_SOURCE_SPACE_FIELD_NAME,
    type: FieldType.SingleLineText,
  },
  {
    name: MONTHLY_OUTPUT_SOURCE_BASE_FIELD_NAME,
    type: FieldType.SingleLineText,
  },
  {
    name: MONTHLY_OUTPUT_SOURCE_TABLE_FIELD_NAME,
    type: FieldType.SingleLineText,
  },
  {
    name: MONTHLY_OUTPUT_SHOT_NO_FIELD_NAME,
    type: FieldType.SingleLineText,
  },
  {
    name: MONTHLY_OUTPUT_PERSON_FIELD_NAME,
    type: FieldType.SingleLineText,
  },
  {
    name: MONTHLY_OUTPUT_STAGE_FIELD_NAME,
    type: FieldType.SingleLineText,
  },
  {
    name: MONTHLY_OUTPUT_AMOUNT_FIELD_NAME,
    type: FieldType.Number,
    options: {
      formatting: {
        type: 'decimal',
        precision: 0,
      },
    },
  },
  {
    name: MONTHLY_OUTPUT_RECORD_COUNT_FIELD_NAME,
    type: FieldType.Number,
    options: {
      formatting: {
        type: 'decimal',
        precision: 0,
      },
    },
  },
];

@Injectable()
export class StatsService {
  private readonly logger = new Logger(StatsService.name);

  constructor(
    private readonly tableOpenApiService: TableOpenApiService,
    private readonly fieldOpenApiService: FieldOpenApiService,
    private readonly recordService: RecordService,
    private readonly recordOpenApiService: RecordOpenApiService,
    private readonly spaceService: SpaceService,
    private readonly viewOpenApiService: ViewOpenApiService
  ) {}

  // 唯一入口（导入自动触发 / 工具栏按钮都调它）：按 baseId 找最近导入的制品镜头表，按镜头号聚合成
  // 独立「请款表」的记录。幂等：旧请款表清空重写。单价/合计由人填或公式算，这里只带能算的数。
  async generateBilling(baseId: string, shotTableId?: string): Promise<IBillingSummary> {
    const resolvedShotTableId = shotTableId ?? (await this.resolveShotTableId(baseId));
    const records = await this.readAllRecords(resolvedShotTableId);
    const rows = this.aggregateByShot(records);

    const { tableId: billingTableId, created } = await this.ensureBillingTable(baseId);
    await this.replaceBillingRecords(billingTableId, rows);

    return {
      billingTableId,
      billingTableName: BILLING_TABLE_NAME,
      tableCreated: created,
      rowCount: rows.length,
      sourceRecordCount: records.length,
    };
  }

  async validateInternalMonthlyOutputSources(
    _targetBaseId: string,
    sourceSpaceId: string,
    sourceTables: IMonthlyOutputSourceTableRo[]
  ): Promise<IMonthlyOutputSourceValidationItem[]> {
    const resolved = await this.resolveInternalMonthlyOutputSources(sourceSpaceId, sourceTables);
    return resolved.map((item) => ({
      baseId: item.baseId,
      baseName: item.baseName,
      tableId: item.tableId,
      tableName: item.tableName,
      isValid: item.isValid,
      missingRequiredFields: item.missingRequiredFields,
      matchedStageCount: item.matchedStages.length,
      availableDateFields: item.availableDateFields,
    }));
  }

  async generateInternalMonthlyOutput(
    baseId: string,
    input: {
      sourceSpaceId: string;
      sourceTables: IMonthlyOutputSourceTableRo[];
      targetTableName: string;
      dateFieldName?: string;
      dateFrom?: string;
      dateTo?: string;
    }
  ): Promise<IInternalMonthlyOutputSummary> {
    const resolvedSources = await this.resolveInternalMonthlyOutputSources(
      input.sourceSpaceId,
      input.sourceTables
    );
    const invalidSources = resolvedSources.filter((item) => !item.isValid);
    if (invalidSources.length > 0) {
      const invalidNames = invalidSources
        .map((item) => `${item.baseName}/${item.tableName}`)
        .join(', ');
      throw new CustomHttpException(
        `存在不符合制片模板的来源表：${invalidNames}`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }

    const dateFilter = this.normalizeInternalMonthlyOutputDateFilter(
      input.dateFieldName,
      input.dateFrom,
      input.dateTo
    );
    if (dateFilter) {
      const incompatibleSources = resolvedSources.filter(
        (item) => !item.availableDateFields.includes(dateFilter.fieldName)
      );
      if (incompatibleSources.length > 0) {
        const invalidNames = incompatibleSources
          .map((item) => `${item.baseName}/${item.tableName}`)
          .join(', ');
        throw new CustomHttpException(
          `所选日期字段不适用于以下来源表：${invalidNames}`,
          HttpErrorCode.VALIDATION_ERROR
        );
      }
    }

    const sourceSpaceName = await this.resolveSpaceName(input.sourceSpaceId);
    const { rows, sourceRecordCount } = await this.collectInternalMonthlyOutputRows(
      resolvedSources,
      sourceSpaceName,
      dateFilter
    );

    const targetTable = await this.tableOpenApiService.createTable(baseId, {
      name: input.targetTableName,
      fields: this.buildInternalMonthlyOutputTableFields(),
      views: DEFAULT_VIEWS,
      records: [],
    });
    await this.applyInternalMonthlyOutputDefaultGrouping(
      targetTable.id,
      targetTable.defaultViewId,
      targetTable.fields
    );
    await this.replaceInternalMonthlyOutputRecords(targetTable.id, rows);

    this.logger.log(
      `Generated internal monthly output stats for table ${targetTable.id} from ${resolvedSources.length} source tables`
    );

    return {
      targetTableId: targetTable.id,
      targetTableName: targetTable.name,
      selectedTableCount: resolvedSources.length,
      generatedRowCount: rows.length,
      sourceRecordCount,
    };
  }

  // 从内部产量统计同一套来源（制片模板源表）按镜头明细生成独立「请款表」。校验/日期筛选与内部产量
  // 统计一致；与 generateBilling 不同：来源是多表（非单张制品镜头表），且「始终新建」、不查找/不覆盖。
  async generateProductionBilling(
    baseId: string,
    input: {
      sourceSpaceId: string;
      sourceTables: IMonthlyOutputSourceTableRo[];
      targetTableName: string;
      dateFieldName?: string;
      dateFrom?: string;
      dateTo?: string;
      priceTable?: IMonthlyOutputSourceTableRo;
    }
  ): Promise<IProductionBillingSummary> {
    const resolvedSources = await this.resolveInternalMonthlyOutputSources(
      input.sourceSpaceId,
      input.sourceTables
    );
    const invalidSources = resolvedSources.filter((item) => !item.isValid);
    if (invalidSources.length > 0) {
      const invalidNames = invalidSources
        .map((item) => `${item.baseName}/${item.tableName}`)
        .join(', ');
      throw new CustomHttpException(
        `存在不符合制片模板的来源表：${invalidNames}`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }

    const dateFilter = this.normalizeInternalMonthlyOutputDateFilter(
      input.dateFieldName,
      input.dateFrom,
      input.dateTo
    );
    if (dateFilter) {
      const incompatibleSources = resolvedSources.filter(
        (item) => !item.availableDateFields.includes(dateFilter.fieldName)
      );
      if (incompatibleSources.length > 0) {
        const invalidNames = incompatibleSources
          .map((item) => `${item.baseName}/${item.tableName}`)
          .join(', ');
        throw new CustomHttpException(
          `所选日期字段不适用于以下来源表：${invalidNames}`,
          HttpErrorCode.VALIDATION_ERROR
        );
      }
    }

    const { rows, sourceRecordCount } = await this.collectProductionBillingRows(
      resolvedSources,
      dateFilter
    );

    // 查价(issue #145):传了价目表则按 项目 × 定价下发时间区间 把 6 个单价填到行上,查不到留空。
    const priceStats = input.priceTable
      ? await this.applyProductionBillingPrices(rows, input.priceTable)
      : { priceMatched: 0, priceMatchedFallback: 0, priceUnmatched: 0, priceSameTimeConflicts: 0 };

    // 「始终新建」：直接建一张新请款表。合计金额是公式列、要引用各工序数量/单价列 id，先建基础列再补公式列。
    const targetTable = await this.tableOpenApiService.createTable(baseId, {
      name: input.targetTableName,
      fields: buildProductionBillingBaseFields(),
      views: DEFAULT_VIEWS,
      records: [],
    });
    await this.ensureProductionBillingTotalFormulaField(targetTable.id);
    // 分组/Sum 需要全部列的 id（含刚补的合计金额公式列），重新取一次字段表。
    const billingFields = await this.fieldOpenApiService.getFields(targetTable.id, {
      filterHidden: false,
    });
    await this.applyProductionBillingGrouping(
      targetTable.id,
      targetTable.defaultViewId,
      billingFields
    );
    await this.replaceProductionBillingRecords(targetTable.id, rows);

    this.logger.log(
      `Generated production billing table ${targetTable.id} from ${resolvedSources.length} source tables`
    );

    return {
      targetTableId: targetTable.id,
      targetTableName: targetTable.name,
      selectedTableCount: resolvedSources.length,
      generatedRowCount: rows.length,
      sourceRecordCount,
      ...priceStats,
    };
  }

  // 从内部产量统计同一套来源（制片模板源表）按镜头明细生成独立「外包月产清单」。校验/日期筛选与请款表
  // 一致；区别：只 4 道工序(1原作监/2原/动画/着色)、含传票号与集数、无分类；始终新建、不查找/不覆盖。
  async generateOutsourceMonthlyList(
    baseId: string,
    input: {
      sourceSpaceId: string;
      sourceTables: IMonthlyOutputSourceTableRo[];
      targetTableName: string;
      dateFieldName?: string;
      dateFrom?: string;
      dateTo?: string;
    }
  ): Promise<IOutsourceMonthlyListSummary> {
    const resolvedSources = await this.resolveInternalMonthlyOutputSources(
      input.sourceSpaceId,
      input.sourceTables
    );
    const invalidSources = resolvedSources.filter((item) => !item.isValid);
    if (invalidSources.length > 0) {
      const invalidNames = invalidSources
        .map((item) => `${item.baseName}/${item.tableName}`)
        .join(', ');
      throw new CustomHttpException(
        `存在不符合制片模板的来源表：${invalidNames}`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }

    const dateFilter = this.normalizeInternalMonthlyOutputDateFilter(
      input.dateFieldName,
      input.dateFrom,
      input.dateTo
    );
    if (dateFilter) {
      const incompatibleSources = resolvedSources.filter(
        (item) => !item.availableDateFields.includes(dateFilter.fieldName)
      );
      if (incompatibleSources.length > 0) {
        const invalidNames = incompatibleSources
          .map((item) => `${item.baseName}/${item.tableName}`)
          .join(', ');
        throw new CustomHttpException(
          `所选日期字段不适用于以下来源表：${invalidNames}`,
          HttpErrorCode.VALIDATION_ERROR
        );
      }
    }

    const { rows, sourceRecordCount } = await this.collectOutsourceMonthlyListRows(
      resolvedSources,
      dateFilter
    );

    // 「始终新建」：直接建一张新清单。金额（元）是公式列、要引用各工序数量/单价列 id，先建基础列再补公式列。
    const targetTable = await this.tableOpenApiService.createTable(baseId, {
      name: input.targetTableName,
      fields: buildOutsourceMonthlyListBaseFields(),
      views: DEFAULT_VIEWS,
      records: [],
    });
    await this.ensureOutsourceMonthlyListTotalFormulaField(targetTable.id);
    // 分组/Sum 需要全部列的 id（含刚补的金额公式列），重新取一次字段表。
    const listFields = await this.fieldOpenApiService.getFields(targetTable.id, {
      filterHidden: false,
    });
    await this.applyOutsourceMonthlyListGrouping(
      targetTable.id,
      targetTable.defaultViewId,
      listFields
    );
    await this.replaceOutsourceMonthlyListRecords(targetTable.id, rows);

    this.logger.log(
      `Generated outsource monthly list table ${targetTable.id} from ${resolvedSources.length} source tables`
    );

    return {
      targetTableId: targetTable.id,
      targetTableName: targetTable.name,
      selectedTableCount: resolvedSources.length,
      generatedRowCount: rows.length,
      sourceRecordCount,
    };
  }

  private async resolveShotTableId(baseId: string): Promise<string> {
    const tables = await this.tableOpenApiService.getTables(baseId);
    // getTables 按 order asc 返回，新建表 order 最大；取 order 最大者即最近导入的表。
    const matched = tables
      .filter((table) => table.name === SHOT_TABLE_NAME)
      .sort((a, b) => (b.order ?? 0) - (a.order ?? 0));
    const target = matched[0];
    if (!target) {
      throw new CustomHttpException(
        `No "${SHOT_TABLE_NAME}" table found in base ${baseId}. Import a delivery package first.`,
        HttpErrorCode.NOT_FOUND
      );
    }
    return target.id;
  }

  // 分页读全部记录（确定性、与视图过滤无关）。fieldKeyType=Name → fields 以字段名为 key。
  private async readAllRecords(tableId: string): Promise<IRecord[]> {
    const all: IRecord[] = [];
    let skip = 0;
    for (;;) {
      const { records } = await this.recordService.getRecords(tableId, {
        take: READ_PAGE_SIZE,
        skip,
        fieldKeyType: FieldKeyType.Name,
        ignoreViewQuery: true,
      });
      all.push(...records);
      if (records.length < READ_PAGE_SIZE) {
        break;
      }
      skip += READ_PAGE_SIZE;
    }
    return all;
  }

  private toNumber(value: unknown): number {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  private toText(value: unknown): string {
    return String(value ?? '').trim();
  }

  private toPersonName(value: unknown): string {
    const text = this.toText(value);
    return text.endsWith(PLACEHOLDER_EMAIL_SUFFIX)
      ? text.slice(0, -PLACEHOLDER_EMAIL_SUFFIX.length)
      : text;
  }

  private asRecord(value: unknown): Record<string, unknown> | undefined {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  }

  private toPersonText(value: unknown): string {
    if (Array.isArray(value)) {
      for (const item of value) {
        const text = this.toPersonText(item);
        if (text) {
          return text;
        }
      }
      return '';
    }

    const user = this.asRecord(value);
    if (user) {
      return this.toPersonName(user.title || user.name || user.email || user.id);
    }

    return this.toPersonName(value);
  }

  // 按镜头号聚合成一行一镜头。shot 级属性（项目/下发日期/集数/卡数/备注）取首个非空；
  // 动画张数=Σ关键帧张数、着色张数=ΣAI上色张数（同镜头被拆成多人员行时合回一行）。保持首次出现顺序。
  private aggregateByShot(records: IRecord[]): IBillingRow[] {
    const rows = new Map<string, IBillingRow>();

    for (const record of records) {
      const fields = record.fields;
      const shotNo = this.toText(fields[SHOT_NO_FIELD_NAME]);
      if (!shotNo) {
        continue;
      }

      let row = rows.get(shotNo);
      if (!row) {
        row = {
          shotNo,
          project: '',
          dispatchDate: '',
          episode: '',
          cutCount: 0,
          animCount: 0,
          colorCount: 0,
          remark: '',
        };
        rows.set(shotNo, row);
      }

      row.project ||= this.toText(fields[PROJECT_FIELD_NAME]);
      row.dispatchDate ||= this.toText(fields[DISPATCH_DATE_FIELD_NAME]);
      row.episode ||= this.toText(fields[EPISODE_FIELD_NAME]);
      row.remark ||= this.toText(fields[REMARK_FIELD_NAME]);
      if (!row.cutCount) {
        row.cutCount = this.toNumber(fields[CUT_COUNT_FIELD_NAME]);
      }
      row.animCount += this.toNumber(fields[KEYFRAME_COUNT_FIELD_NAME]);
      row.colorCount += this.toNumber(fields[AI_COLOR_COUNT_FIELD_NAME]);
    }

    return [...rows.values()];
  }

  private async resolveInternalMonthlyOutputSources(
    sourceSpaceId: string,
    sourceTables: IMonthlyOutputSourceTableRo[]
  ): Promise<IResolvedMonthlyOutputSource[]> {
    const deduplicatedSourceTables = Array.from(
      new Map(sourceTables.map((item) => [`${item.baseId}:${item.tableId}`, item])).values()
    );

    if (!deduplicatedSourceTables.length) {
      return [];
    }

    const sourceBases = await this.spaceService.getBaseListBySpaceId(sourceSpaceId);
    const baseById = new Map(sourceBases.map((base) => [base.id, base]));
    const tableMapByBaseId = new Map<
      string,
      Awaited<ReturnType<TableOpenApiService['getTables']>>
    >();

    for (const baseId of new Set(deduplicatedSourceTables.map((item) => item.baseId))) {
      if (baseById.has(baseId)) {
        tableMapByBaseId.set(baseId, await this.tableOpenApiService.getTables(baseId));
      }
    }

    const resolved: IResolvedMonthlyOutputSource[] = [];
    for (const sourceTable of deduplicatedSourceTables) {
      const base = baseById.get(sourceTable.baseId);
      if (!base) {
        resolved.push({
          baseId: sourceTable.baseId,
          baseName: '未知数据库',
          tableId: sourceTable.tableId,
          tableName: '未知表格',
          isValid: false,
          missingRequiredFields: ['来源数据库不存在或当前用户不可访问'],
          matchedStages: [],
          availableDateFields: [],
        });
        continue;
      }

      const tables = tableMapByBaseId.get(sourceTable.baseId) ?? [];
      const table = tables.find((item) => item.id === sourceTable.tableId);
      if (!table) {
        resolved.push({
          baseId: sourceTable.baseId,
          baseName: base.name,
          tableId: sourceTable.tableId,
          tableName: '未知表格',
          isValid: false,
          missingRequiredFields: ['来源表格不存在或当前用户不可访问'],
          matchedStages: [],
          availableDateFields: [],
        });
        continue;
      }

      const fields = await this.fieldOpenApiService.getFields(table.id, { filterHidden: false });
      const inspection = this.inspectMonthlyOutputTemplateFields(fields);
      resolved.push({
        baseId: base.id,
        baseName: base.name,
        tableId: table.id,
        tableName: table.name,
        isValid: inspection.isValid,
        missingRequiredFields: inspection.missingRequiredFields,
        matchedStages: inspection.matchedStages,
        availableDateFields: this.getInternalMonthlyOutputAvailableDateFields(fields),
      });
    }

    return resolved;
  }

  private inspectMonthlyOutputTemplateFields(
    fields: Array<{ name: string; type?: FieldType; options?: unknown }>
  ): {
    isValid: boolean;
    missingRequiredFields: string[];
    matchedStages: IMonthlyOutputStageDefinition[];
  } {
    const fieldByName = new Map(fields.map((field) => [field.name, field]));
    const missingRequiredFields = MONTHLY_OUTPUT_REQUIRED_BASE_FIELDS.filter(
      (fieldName) => !fieldByName.has(fieldName)
    );
    const matchedStages: IMonthlyOutputStageDefinition[] = [];

    for (const stage of MONTHLY_OUTPUT_STAGE_DEFINITIONS) {
      if (!fieldByName.has(stage.personFieldName) || !fieldByName.has(stage.pieceworkFieldName)) {
        continue;
      }

      matchedStages.push(stage);
    }

    if (matchedStages.length === 0) {
      missingRequiredFields.push('至少一组“人员 + 个人计件”字段');
    }

    return {
      isValid: missingRequiredFields.length === 0,
      missingRequiredFields,
      matchedStages,
    };
  }

  private async resolveSpaceName(spaceId: string): Promise<string> {
    const spaces = await this.spaceService.getSpaceList();
    return spaces.find((space) => space.id === spaceId)?.name ?? '未知空间';
  }

  private async collectInternalMonthlyOutputRows(
    sources: IResolvedMonthlyOutputSource[],
    sourceSpaceName: string,
    dateFilter?: IInternalMonthlyOutputDateFilter
  ): Promise<{ rows: IInternalMonthlyOutputRow[]; sourceRecordCount: number }> {
    const rows: IInternalMonthlyOutputRow[] = [];
    let sourceRecordCount = 0;

    for (const source of sources) {
      const records = await this.readAllRecords(source.tableId);
      sourceRecordCount += records.length;

      for (const record of records) {
        const fields = record.fields;
        if (!this.matchInternalMonthlyOutputDateFilter(fields, dateFilter)) {
          continue;
        }

        const projectName = this.toText(fields['项目名']) || '未命名项目';
        const shotNo = this.toText(fields[SHOT_NO_FIELD_NAME]) || record.id;

        for (const stage of source.matchedStages) {
          const personLabel = this.toPersonText(fields[stage.personFieldName]);
          if (!personLabel) {
            continue;
          }

          rows.push({
            projectName,
            sourceSpaceName,
            sourceBaseName: source.baseName,
            sourceTableName: source.tableName,
            shotNo,
            personLabel,
            stageName: stage.stageName,
            pieceworkAmount: this.toNumber(fields[stage.pieceworkFieldName]),
            recordCount: 1,
          });
        }
      }
    }

    rows.sort((a, b) => {
      return (
        a.projectName.localeCompare(b.projectName, 'zh-CN') ||
        a.sourceBaseName.localeCompare(b.sourceBaseName, 'zh-CN') ||
        a.sourceTableName.localeCompare(b.sourceTableName, 'zh-CN') ||
        a.shotNo.localeCompare(b.shotNo, 'zh-CN') ||
        a.personLabel.localeCompare(b.personLabel, 'zh-CN') ||
        a.stageName.localeCompare(b.stageName, 'zh-CN')
      );
    });

    return { rows, sourceRecordCount };
  }

  // 「请款表」取数(全工序版)：每条符合模板的源记录映射成一行，保持 1:1(不后端塌行)。
  // 各工序数量：卡数工序直接读「X卡数」，张数工序读「X个人计件」(issue #50「按人员计件 sum」口径)。
  // 集数由镜头号解析；分类读源同名列；备注/各单价人工填留空。视图按镜头号分组 + Sum 完成「按镜头号求和」。
  // 跳过镜头号为空的占位行，避免生成空白请款行。按 项目名 → 镜头号 排序，输出稳定。
  private async collectProductionBillingRows(
    sources: IResolvedMonthlyOutputSource[],
    dateFilter?: IInternalMonthlyOutputDateFilter
  ): Promise<{ rows: IProductionBillingRow[]; sourceRecordCount: number }> {
    const rows: IProductionBillingRow[] = [];
    let sourceRecordCount = 0;

    for (const source of sources) {
      const records = await this.readAllRecords(source.tableId);
      sourceRecordCount += records.length;

      for (const record of records) {
        const fields = record.fields;
        if (!this.matchInternalMonthlyOutputDateFilter(fields, dateFilter)) {
          continue;
        }

        const shotNo = this.toText(fields[PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME]);
        if (!shotNo) {
          continue;
        }

        const counts: Record<string, number> = {};
        for (const stage of PRODUCTION_BILLING_STAGES) {
          counts[stage.countFieldName] = this.toNumber(fields[stage.sourceFieldName]);
        }

        rows.push({
          shotNo,
          project: this.toText(fields[PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME]),
          dispatchDate: this.toText(fields[PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME]),
          dispatchTime: toTimestamp(fields[PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME]),
          episode: this.parseEpisodeFromShotNo(shotNo),
          category: this.toText(fields[PRODUCTION_TEMPLATE_CATEGORY_FIELD_NAME]),
          counts,
          remark: '',
        });
      }
    }

    rows.sort(
      (a, b) =>
        a.project.localeCompare(b.project, 'zh-CN') || a.shotNo.localeCompare(b.shotNo, 'zh-CN')
    );

    return { rows, sourceRecordCount };
  }

  // 读价目表并给请款行填单价(issue #145)。缺必需列直接报错,避免静默生成全空单价;
  // 区间取价/兜底/未匹配的口径见 price-list-schema.ts。
  private async applyProductionBillingPrices(
    rows: IProductionBillingRow[],
    priceTable: IMonthlyOutputSourceTableRo
  ): Promise<{
    priceMatched: number;
    priceMatchedFallback: number;
    priceUnmatched: number;
    priceSameTimeConflicts: number;
  }> {
    const priceFields = await this.fieldOpenApiService.getFields(priceTable.tableId, {
      filterHidden: false,
    });
    const priceFieldNames = new Set(priceFields.map((field) => field.name));
    const missingFields = PRICE_LIST_REQUIRED_FIELD_NAMES.filter(
      (name) => !priceFieldNames.has(name)
    );
    if (missingFields.length > 0) {
      throw new CustomHttpException(
        `价目表缺少字段：${missingFields.join('、')}`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }

    const priceRecords = await this.readAllRecords(priceTable.tableId);
    const priceBook = buildPriceBook(priceRecords);

    let priceMatched = 0;
    let priceMatchedFallback = 0;
    let priceUnmatched = 0;
    for (const row of rows) {
      const result = lookupPrices(priceBook, row.project, row.dispatchTime);
      if (result.source === 'none') {
        priceUnmatched += 1;
        continue;
      }
      row.prices = result.prices;
      priceMatched += 1;
      if (result.source === 'fallback') {
        priceMatchedFallback += 1;
      }
    }

    return {
      priceMatched,
      priceMatchedFallback,
      priceUnmatched,
      priceSameTimeConflicts: priceBook.sameTimeConflictCount,
    };
  }

  // 集数从镜头号解析：取第 2 个「_」分隔段(如 DWs3_10_D002 → 10)；解析不出留空兜底。
  private parseEpisodeFromShotNo(shotNo: string): string {
    const segments = shotNo.split('_');
    return segments.length >= 2 ? segments[1].trim() : '';
  }

  // 合计金额公式列：等各工序数量/单价列建好拿到 id 再建(表达式按 field id 引用)。已存在则跳过。
  private async ensureProductionBillingTotalFormulaField(tableId: string): Promise<void> {
    const fields = await this.fieldOpenApiService.getFields(tableId, { filterHidden: false });
    if (fields.some((field) => field.name === PRODUCTION_BILLING_TOTAL_AMOUNT_FIELD_NAME)) {
      return;
    }
    const idByName = new Map(fields.map((field) => [field.name, field.id]));
    await this.fieldOpenApiService.createFieldsByRo(tableId, [
      buildProductionBillingTotalFormulaFieldRo(idByName),
    ]);
  }

  // 默认视图(issue #122,对齐请款表格式.xlsx):按项目名分组;
  // 列序按 PRODUCTION_BILLING_DEFAULT_FIELD_ORDER 一次排定、hidden 只是正交标记(issue #165)——
  // 隐藏列也留在本该在的位置,「按工序快捷显示/隐藏」放出来时才不会落到队尾;
  // 各工序数量列 + 合计金额开 Sum 统计(求和交给分组)。
  private async applyProductionBillingGrouping(
    tableId: string,
    defaultViewId: string | undefined,
    fields: { id: string; name: string }[]
  ): Promise<void> {
    if (!defaultViewId) {
      return;
    }

    const fieldIdByName = new Map(fields.map((field) => [field.name, field.id]));
    const projectFieldId = fieldIdByName.get(PRODUCTION_BILLING_PROJECT_FIELD_NAME);
    if (projectFieldId) {
      await this.viewOpenApiService.setViewProperty(tableId, defaultViewId, 'group', [
        { fieldId: projectFieldId, order: 'asc' },
      ]);
    }

    const sumFieldNames = new Set([
      ...PRODUCTION_BILLING_STAGES.map((stage) => stage.countFieldName),
      PRODUCTION_BILLING_TOTAL_AMOUNT_FIELD_NAME,
    ]);
    const visibleNameSet = new Set(PRODUCTION_BILLING_DEFAULT_VISIBLE_FIELD_NAMES);
    const orderedNameSet = new Set(PRODUCTION_BILLING_DEFAULT_FIELD_ORDER);
    const columnMeta: {
      fieldId: string;
      columnMeta: { order: number; hidden?: boolean; statisticFunc?: StatisticsFunc };
    }[] = [];
    let order = 0;
    const pushColumnMeta = (fieldId: string, name: string) =>
      columnMeta.push({
        fieldId,
        columnMeta: {
          order: order++,
          ...(visibleNameSet.has(name) ? {} : { hidden: true }),
          ...(sumFieldNames.has(name) ? { statisticFunc: StatisticsFunc.Sum } : {}),
        },
      });

    // 主字段(镜头号)可排任意位置,teable 不强制第一列。
    for (const name of PRODUCTION_BILLING_DEFAULT_FIELD_ORDER) {
      const fieldId = fieldIdByName.get(name);
      if (fieldId) {
        pushColumnMeta(fieldId, name);
      }
    }
    // 兜底:列序表未覆盖的列(正常不该有)排在最后并隐藏。
    for (const field of fields) {
      if (!orderedNameSet.has(field.name)) {
        pushColumnMeta(field.id, field.name);
      }
    }
    if (columnMeta.length > 0) {
      await this.viewOpenApiService.updateViewColumnMeta(tableId, defaultViewId, columnMeta);
    }
  }

  // 写入请款明细(始终新建的空表，只写不删)。合计金额是公式列、不写。
  private async replaceProductionBillingRecords(
    tableId: string,
    rows: IProductionBillingRow[]
  ): Promise<void> {
    if (!rows.length) {
      return;
    }

    const records = rows.map((row, index) => ({
      fields: this.buildProductionBillingRecordFields(row, index + 1),
    }));
    for (let i = 0; i < records.length; i += CREATE_BATCH_SIZE) {
      await this.recordOpenApiService.createRecords(tableId, {
        fieldKeyType: FieldKeyType.Name,
        typecast: false,
        records: records.slice(i, i + CREATE_BATCH_SIZE),
      });
    }
  }

  private buildProductionBillingRecordFields(
    row: IProductionBillingRow,
    seq: number
  ): Record<string, unknown> {
    const fields: Record<string, unknown> = {
      [PRODUCTION_BILLING_PRIMARY_FIELD_NAME]: row.shotNo,
      [PRODUCTION_BILLING_SEQ_FIELD_NAME]: seq,
      [PRODUCTION_BILLING_PROJECT_FIELD_NAME]: row.project,
      [PRODUCTION_BILLING_DISPATCH_DATE_FIELD_NAME]: row.dispatchDate,
      [PRODUCTION_BILLING_EPISODE_FIELD_NAME]: row.episode,
      [PRODUCTION_BILLING_CATEGORY_FIELD_NAME]: row.category,
      [PRODUCTION_BILLING_REMARK_FIELD_NAME]: row.remark,
    };
    for (const stage of PRODUCTION_BILLING_STAGES) {
      fields[stage.countFieldName] = row.counts[stage.countFieldName] ?? 0;
      // 查到价才写;未匹配的行/列不写键,单价格保持留空可人工补填(typecast:false 写入数字)。
      const price = row.prices?.[stage.priceFieldName];
      if (price !== undefined) {
        fields[stage.priceFieldName] = price;
      }
    }
    return fields;
  }

  private async collectOutsourceMonthlyListRows(
    sources: IResolvedMonthlyOutputSource[],
    dateFilter?: IInternalMonthlyOutputDateFilter
  ): Promise<{ rows: IOutsourceMonthlyListRow[]; sourceRecordCount: number }> {
    const rows: IOutsourceMonthlyListRow[] = [];
    let sourceRecordCount = 0;

    for (const source of sources) {
      const records = await this.readAllRecords(source.tableId);
      sourceRecordCount += records.length;

      for (const record of records) {
        const fields = record.fields;
        if (!this.matchInternalMonthlyOutputDateFilter(fields, dateFilter)) {
          continue;
        }

        const shotNo = this.toText(fields[OUTSOURCE_TEMPLATE_SHOT_NO_FIELD_NAME]);
        if (!shotNo) {
          continue;
        }

        const counts: Record<string, number> = {};
        for (const stage of OUTSOURCE_MONTHLY_LIST_STAGES) {
          counts[stage.countFieldName] = this.toNumber(fields[stage.sourceFieldName]);
        }

        rows.push({
          shotNo,
          project: this.toText(fields[OUTSOURCE_TEMPLATE_PROJECT_FIELD_NAME]),
          voucher: this.toText(fields[OUTSOURCE_TEMPLATE_VOUCHER_FIELD_NAME]),
          dispatchDate: this.toText(fields[OUTSOURCE_TEMPLATE_DISPATCH_DATE_FIELD_NAME]),
          episode: this.parseEpisodeFromShotNo(shotNo),
          counts,
        });
      }
    }

    rows.sort(
      (a, b) =>
        a.project.localeCompare(b.project, 'zh-CN') || a.shotNo.localeCompare(b.shotNo, 'zh-CN')
    );

    return { rows, sourceRecordCount };
  }

  // 金额（元）公式列：等各工序数量/单价列建好拿到 id 再建(表达式按 field id 引用)。已存在则跳过。
  private async ensureOutsourceMonthlyListTotalFormulaField(tableId: string): Promise<void> {
    const fields = await this.fieldOpenApiService.getFields(tableId, { filterHidden: false });
    if (fields.some((field) => field.name === OUTSOURCE_MONTHLY_LIST_TOTAL_AMOUNT_FIELD_NAME)) {
      return;
    }
    const idByName = new Map(fields.map((field) => [field.name, field.id]));
    await this.fieldOpenApiService.createFieldsByRo(tableId, [
      buildOutsourceMonthlyListTotalFormulaFieldRo(idByName),
    ]);
  }

  // 视图按镜头号分组；各工序数量列 + 金额（元）开 Sum 统计(明细保留可展开核查，求和交给分组)。
  private async applyOutsourceMonthlyListGrouping(
    tableId: string,
    defaultViewId: string | undefined,
    fields: { id: string; name: string }[]
  ): Promise<void> {
    if (!defaultViewId) {
      return;
    }

    const fieldIdByName = new Map(fields.map((field) => [field.name, field.id]));
    const shotFieldId = fieldIdByName.get(OUTSOURCE_MONTHLY_LIST_PRIMARY_FIELD_NAME);
    if (!shotFieldId) {
      return;
    }

    await this.viewOpenApiService.setViewProperty(tableId, defaultViewId, 'group', [
      { fieldId: shotFieldId, order: 'asc' },
    ]);

    const sumFieldNames = [
      ...OUTSOURCE_MONTHLY_LIST_STAGES.map((stage) => stage.countFieldName),
      OUTSOURCE_MONTHLY_LIST_TOTAL_AMOUNT_FIELD_NAME,
    ];
    const columnMeta = sumFieldNames
      .map((name) => fieldIdByName.get(name))
      .filter((id): id is string => Boolean(id))
      .map((fieldId) => ({
        fieldId,
        columnMeta: { statisticFunc: StatisticsFunc.Sum },
      }));
    if (columnMeta.length > 0) {
      await this.viewOpenApiService.updateViewColumnMeta(tableId, defaultViewId, columnMeta);
    }
  }

  // 写入清单明细(始终新建的空表，只写不删)。金额（元）是公式列；单价/备注/核对人工填，均不写。
  private async replaceOutsourceMonthlyListRecords(
    tableId: string,
    rows: IOutsourceMonthlyListRow[]
  ): Promise<void> {
    if (!rows.length) {
      return;
    }

    const records = rows.map((row, index) => ({
      fields: this.buildOutsourceMonthlyListRecordFields(row, index + 1),
    }));
    for (let i = 0; i < records.length; i += CREATE_BATCH_SIZE) {
      await this.recordOpenApiService.createRecords(tableId, {
        fieldKeyType: FieldKeyType.Name,
        typecast: true,
        records: records.slice(i, i + CREATE_BATCH_SIZE),
      });
    }
  }

  private buildOutsourceMonthlyListRecordFields(
    row: IOutsourceMonthlyListRow,
    seq: number
  ): Record<string, unknown> {
    const fields: Record<string, unknown> = {
      [OUTSOURCE_MONTHLY_LIST_PRIMARY_FIELD_NAME]: row.shotNo,
      [OUTSOURCE_MONTHLY_LIST_SEQ_FIELD_NAME]: seq,
      [OUTSOURCE_MONTHLY_LIST_PROJECT_FIELD_NAME]: row.project,
      [OUTSOURCE_MONTHLY_LIST_VOUCHER_FIELD_NAME]: row.voucher,
      [OUTSOURCE_MONTHLY_LIST_DISPATCH_DATE_FIELD_NAME]: row.dispatchDate,
      [OUTSOURCE_MONTHLY_LIST_EPISODE_FIELD_NAME]: row.episode,
    };
    for (const stage of OUTSOURCE_MONTHLY_LIST_STAGES) {
      fields[stage.countFieldName] = row.counts[stage.countFieldName] ?? 0;
    }
    return fields;
  }

  // 找到或新建独立「请款表」。合计金额是公式列、引用本表数字列 id，要等基础列建好再单独建。
  private async ensureBillingTable(baseId: string): Promise<{ tableId: string; created: boolean }> {
    const tables = await this.tableOpenApiService.getTables(baseId);
    const existing = tables.find((table) => table.name === BILLING_TABLE_NAME);
    if (existing) {
      await this.ensureBillingFields(existing.id);
      return { tableId: existing.id, created: false };
    }
    const table = await this.tableOpenApiService.createTable(baseId, {
      name: BILLING_TABLE_NAME,
      fields: buildBillingBaseFields(),
      views: DEFAULT_VIEWS,
      records: [],
    });
    await this.ensureTotalFormulaField(table.id);
    return { tableId: table.id, created: true };
  }

  // 兜底：旧请款表缺基础列则补建，再确保合计金额公式列存在。
  private async ensureBillingFields(tableId: string): Promise<void> {
    const existing = await this.getFieldNames(tableId);
    const missing = buildBillingBaseFields().filter(
      (fieldRo) => !existing.has(fieldRo.name as string)
    );
    if (missing.length > 0) {
      await this.fieldOpenApiService.createFieldsByRo(tableId, missing);
    }
    await this.ensureTotalFormulaField(tableId);
  }

  // 合计金额公式列：必须等基础数字列存在、拿到 id 才能建（表达式按 field id 引用）。已存在则跳过。
  private async ensureTotalFormulaField(tableId: string): Promise<void> {
    const fields = await this.fieldOpenApiService.getFields(tableId, { filterHidden: false });
    if (fields.some((field) => field.name === TOTAL_AMOUNT_FIELD_NAME)) {
      return;
    }
    const idByName = new Map(fields.map((field) => [field.name, field.id]));
    await this.fieldOpenApiService.createFieldsByRo(tableId, [buildTotalFormulaFieldRo(idByName)]);
  }

  private async getFieldNames(tableId: string): Promise<Set<string>> {
    const fields = await this.fieldOpenApiService.getFields(tableId, { filterHidden: false });
    return new Set(fields.map((field) => field.name));
  }

  private buildInternalMonthlyOutputTableFields(): IFieldRo[] {
    return [
      {
        name: MONTHLY_OUTPUT_PRIMARY_FIELD_NAME,
        type: FieldType.SingleLineText,
        isPrimary: true,
      } as IFieldRo,
      ...MONTHLY_OUTPUT_TABLE_FIELDS,
    ];
  }

  private async applyInternalMonthlyOutputDefaultGrouping(
    tableId: string,
    defaultViewId: string | undefined,
    fields: { id: string; name: string }[]
  ): Promise<void> {
    if (!defaultViewId) {
      return;
    }

    const fieldIdByName = new Map(fields.map((field) => [field.name, field.id]));
    const personFieldId = fieldIdByName.get(MONTHLY_OUTPUT_PERSON_FIELD_NAME);
    const stageFieldId = fieldIdByName.get(MONTHLY_OUTPUT_STAGE_FIELD_NAME);
    const amountFieldId = fieldIdByName.get(MONTHLY_OUTPUT_AMOUNT_FIELD_NAME);
    if (!personFieldId || !stageFieldId) {
      return;
    }

    await this.viewOpenApiService.setViewProperty(tableId, defaultViewId, 'group', [
      { fieldId: personFieldId, order: 'asc' },
      { fieldId: stageFieldId, order: 'asc' },
    ]);

    if (amountFieldId) {
      await this.viewOpenApiService.updateViewColumnMeta(tableId, defaultViewId, [
        {
          fieldId: amountFieldId,
          columnMeta: {
            statisticFunc: StatisticsFunc.Sum,
          },
        },
      ]);
    }
  }

  // 幂等刷新：清空旧记录 → 写入聚合记录（请款表是快照）。合计金额是公式列，不写。
  private async replaceBillingRecords(billingTableId: string, rows: IBillingRow[]): Promise<void> {
    const stale = await this.readAllRecords(billingTableId);
    const staleIds = stale.map((record) => record.id);
    for (let i = 0; i < staleIds.length; i += DELETE_BATCH_SIZE) {
      await this.recordOpenApiService.deleteRecords(
        billingTableId,
        staleIds.slice(i, i + DELETE_BATCH_SIZE)
      );
    }

    const records = rows.map((row, index) => ({
      fields: this.buildBillingRecordFields(row, index + 1),
    }));
    for (let i = 0; i < records.length; i += CREATE_BATCH_SIZE) {
      await this.recordOpenApiService.createRecords(billingTableId, {
        fieldKeyType: FieldKeyType.Name,
        typecast: true,
        records: records.slice(i, i + CREATE_BATCH_SIZE),
      });
    }
  }

  private async replaceInternalMonthlyOutputRecords(
    tableId: string,
    rows: IInternalMonthlyOutputRow[]
  ): Promise<void> {
    if (!rows.length) {
      return;
    }

    const records = rows.map((row, index) => ({
      fields: this.buildInternalMonthlyOutputRecordFields(row, index + 1),
    }));
    for (let i = 0; i < records.length; i += CREATE_BATCH_SIZE) {
      await this.recordOpenApiService.createRecords(tableId, {
        fieldKeyType: FieldKeyType.Name,
        typecast: true,
        records: records.slice(i, i + CREATE_BATCH_SIZE),
      });
    }
  }

  private buildBillingRecordFields(row: IBillingRow, seq: number): Record<string, unknown> {
    return {
      [SEQ_FIELD_NAME]: seq,
      [SHOT_NO_FIELD_NAME]: row.shotNo,
      [PROJECT_FIELD_NAME]: row.project,
      [DISPATCH_DATE_FIELD_NAME]: row.dispatchDate,
      [EPISODE_FIELD_NAME]: row.episode,
      [CUT_COUNT_FIELD_NAME]: row.cutCount,
      [ANIM_COUNT_FIELD_NAME]: row.animCount,
      [COLOR_COUNT_FIELD_NAME]: row.colorCount,
      [REMARK_FIELD_NAME]: row.remark,
    };
  }

  private buildInternalMonthlyOutputRecordFields(
    row: IInternalMonthlyOutputRow,
    seq: number
  ): Record<string, unknown> {
    return {
      [MONTHLY_OUTPUT_PRIMARY_FIELD_NAME]: `${seq}. ${row.personLabel} / ${row.stageName}`,
      [MONTHLY_OUTPUT_PROJECT_FIELD_NAME]: row.projectName,
      [MONTHLY_OUTPUT_SOURCE_SPACE_FIELD_NAME]: row.sourceSpaceName,
      [MONTHLY_OUTPUT_SOURCE_BASE_FIELD_NAME]: row.sourceBaseName,
      [MONTHLY_OUTPUT_SOURCE_TABLE_FIELD_NAME]: row.sourceTableName,
      [MONTHLY_OUTPUT_SHOT_NO_FIELD_NAME]: row.shotNo,
      [MONTHLY_OUTPUT_PERSON_FIELD_NAME]: row.personLabel,
      [MONTHLY_OUTPUT_STAGE_FIELD_NAME]: row.stageName,
      [MONTHLY_OUTPUT_AMOUNT_FIELD_NAME]: row.pieceworkAmount,
      [MONTHLY_OUTPUT_RECORD_COUNT_FIELD_NAME]: row.recordCount,
    };
  }

  private getInternalMonthlyOutputAvailableDateFields(
    fields: Array<{ name: string; type?: FieldType }>
  ): string[] {
    return fields
      .filter((field) =>
        [FieldType.Date, FieldType.CreatedTime, FieldType.LastModifiedTime].includes(
          field.type as FieldType
        )
      )
      .map((field) => field.name);
  }

  private normalizeInternalMonthlyOutputDateFilter(
    fieldName?: string,
    from?: string,
    to?: string
  ): IInternalMonthlyOutputDateFilter | undefined {
    const normalizedFieldName = this.toText(fieldName);
    const normalizedFrom = this.toText(from);
    const normalizedTo = this.toText(to);
    if (!normalizedFieldName) {
      if (normalizedFrom || normalizedTo) {
        throw new CustomHttpException(
          '请选择日期字段后再设置时间范围',
          HttpErrorCode.VALIDATION_ERROR
        );
      }
      return undefined;
    }

    const fromTime = normalizedFrom ? this.parseDateBound(normalizedFrom, 'start') : undefined;
    const toTime = normalizedTo ? this.parseDateBound(normalizedTo, 'end') : undefined;
    if (fromTime != null && toTime != null && fromTime > toTime) {
      throw new CustomHttpException('开始日期不能晚于结束日期', HttpErrorCode.VALIDATION_ERROR);
    }

    return {
      fieldName: normalizedFieldName,
      from: fromTime,
      to: toTime,
    };
  }

  private parseDateBound(value: string, mode: 'start' | 'end'): number {
    const suffix = mode === 'start' ? 'T00:00:00.000Z' : 'T23:59:59.999Z';
    const parsed = new Date(value.includes('T') ? value : `${value}${suffix}`).getTime();
    if (!Number.isFinite(parsed)) {
      throw new CustomHttpException(`无效日期：${value}`, HttpErrorCode.VALIDATION_ERROR);
    }
    return parsed;
  }

  private matchInternalMonthlyOutputDateFilter(
    fields: Record<string, unknown>,
    dateFilter?: IInternalMonthlyOutputDateFilter
  ): boolean {
    if (!dateFilter) {
      return true;
    }

    const rawValue = fields[dateFilter.fieldName];
    if (rawValue == null || rawValue === '') {
      return false;
    }

    const dateValue = new Date(String(rawValue)).getTime();
    if (!Number.isFinite(dateValue)) {
      return false;
    }
    if (dateFilter.from != null && dateValue < dateFilter.from) {
      return false;
    }
    if (dateFilter.to != null && dateValue > dateFilter.to) {
      return false;
    }
    return true;
  }
}
