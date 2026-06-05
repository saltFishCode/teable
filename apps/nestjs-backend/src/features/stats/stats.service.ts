import { Injectable, Logger } from '@nestjs/common';
import type { IRecord } from '@teable/core';
import { FieldKeyType, HttpErrorCode } from '@teable/core';
import { CustomHttpException } from '../../custom.exception';
import { FieldOpenApiService } from '../field/open-api/field-open-api.service';
import { RecordOpenApiService } from '../record/open-api/record-open-api.service';
import { RecordService } from '../record/record.service';
import { DEFAULT_VIEWS } from '../table/constant';
import { TableOpenApiService } from '../table/open-api/table-open-api.service';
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

export interface IBillingSummary {
  billingTableId: string;
  billingTableName: string;
  tableCreated: boolean;
  rowCount: number;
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

const READ_PAGE_SIZE = 200;
const DELETE_BATCH_SIZE = 200;
const CREATE_BATCH_SIZE = 50;

@Injectable()
export class StatsService {
  private readonly logger = new Logger(StatsService.name);

  constructor(
    private readonly tableOpenApiService: TableOpenApiService,
    private readonly fieldOpenApiService: FieldOpenApiService,
    private readonly recordService: RecordService,
    private readonly recordOpenApiService: RecordOpenApiService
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
}
