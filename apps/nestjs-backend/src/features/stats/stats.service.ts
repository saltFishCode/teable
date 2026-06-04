import { Injectable, Logger } from '@nestjs/common';
import type { IColumnMeta, IFieldRo, IFieldVo, IFilter, IGroup, IViewRo } from '@teable/core';
import { FieldType, HttpErrorCode, SortFunc, StatisticsFunc, ViewType } from '@teable/core';
import { CustomHttpException } from '../../custom.exception';
import { FieldOpenApiService } from '../field/open-api/field-open-api.service';
import { TableOpenApiService } from '../table/open-api/table-open-api.service';
import { ViewOpenApiService } from '../view/open-api/view-open-api.service';
import { ViewService } from '../view/view.service';
import {
  ARTIST_FIELD_NAME,
  buildReservedFieldRos,
  MONTH_FIELD_NAME,
  PROJECT_FIELD_NAME,
  SETTLEMENT_STAGES,
  SHOT_TABLE_NAME,
  stageAmountFieldName,
  stageCountFieldName,
  stagePriceFieldName,
  TOTAL_AMOUNT_FIELD_NAME,
} from '../zip-import/shot-table-schema';

export const INTERNAL_OUTPUT_VIEW_NAME = '内部月产量统计表';

export interface IStatsSummary {
  tableId: string;
  viewId: string;
  viewName: string;
  createdFieldNames: string[];
  viewCreated: boolean;
}

@Injectable()
export class StatsService {
  private readonly logger = new Logger(StatsService.name);

  constructor(
    private readonly tableOpenApiService: TableOpenApiService,
    private readonly fieldOpenApiService: FieldOpenApiService,
    private readonly viewOpenApiService: ViewOpenApiService,
    private readonly viewService: ViewService
  ) {}

  // 入口 B（工具栏按钮）：按 baseId 找最近导入的制品镜头表后生成统计表。
  async generateInternalOutputByBase(baseId: string, month?: string): Promise<IStatsSummary> {
    const tableId = await this.resolveShotTableId(baseId);
    return this.generateInternalOutput(tableId, month);
  }

  // 入口 A/B 共用：在指定表上幂等地补预留字段 + 建金额/总价 formula + 建分组视图。
  async generateInternalOutput(tableId: string, month?: string): Promise<IStatsSummary> {
    const reservedCreated = await this.ensureReservedFields(tableId);
    const formulaCreated = await this.ensureFormulaFields(tableId);
    const view = await this.ensureInternalOutputView(tableId, month);
    return {
      tableId,
      viewId: view.viewId,
      viewName: INTERNAL_OUTPUT_VIEW_NAME,
      createdFieldNames: [...reservedCreated, ...formulaCreated],
      viewCreated: view.created,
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

  private async getFieldsByName(tableId: string): Promise<Map<string, IFieldVo>> {
    const fields = await this.fieldOpenApiService.getFields(tableId, { filterHidden: false });
    return new Map(fields.map((field) => [field.name, field]));
  }

  // 兜底：旧表（本次改动前导入）缺少 §4 预留字段则补建。返回新建字段名。
  private async ensureReservedFields(tableId: string): Promise<string[]> {
    const existing = await this.getFieldsByName(tableId);
    const missing = buildReservedFieldRos().filter(
      (fieldRo) => !existing.has(fieldRo.name as string)
    );
    if (missing.length === 0) {
      return [];
    }
    await this.fieldOpenApiService.createFieldsByRo(tableId, missing);
    return missing.map((fieldRo) => fieldRo.name as string);
  }

  // 建 8 个「〈stage〉金额」(= 张数×单价) + 「总价」(= Σ金额)。formula 按字段 id 引用，
  // 故先建金额拿到 id，再建总价。已存在的跳过，保证幂等。
  private async ensureFormulaFields(tableId: string): Promise<string[]> {
    const fieldMap = await this.getFieldsByName(tableId);
    const created: string[] = [];

    const amountRos: IFieldRo[] = [];
    for (const stage of SETTLEMENT_STAGES) {
      const amountName = stageAmountFieldName(stage);
      if (fieldMap.has(amountName)) {
        continue;
      }
      const countField = fieldMap.get(stageCountFieldName(stage));
      const priceField = fieldMap.get(stagePriceFieldName(stage));
      if (!countField || !priceField) {
        continue;
      }
      amountRos.push({
        name: amountName,
        type: FieldType.Formula,
        options: { expression: `{${countField.id}} * {${priceField.id}}` },
      });
    }
    if (amountRos.length > 0) {
      const amountVos = await this.fieldOpenApiService.createFieldsByRo(tableId, amountRos);
      for (const vo of amountVos) {
        created.push(vo.name);
        fieldMap.set(vo.name, vo);
      }
    }

    if (!fieldMap.has(TOTAL_AMOUNT_FIELD_NAME)) {
      const amountIds = SETTLEMENT_STAGES.map(
        (stage) => fieldMap.get(stageAmountFieldName(stage))?.id
      ).filter((id): id is string => Boolean(id));
      if (amountIds.length > 0) {
        const expression = amountIds.map((id) => `{${id}}`).join(' + ');
        const totalVos = await this.fieldOpenApiService.createFieldsByRo(tableId, [
          { name: TOTAL_AMOUNT_FIELD_NAME, type: FieldType.Formula, options: { expression } },
        ]);
        for (const vo of totalVos) {
          created.push(vo.name);
          fieldMap.set(vo.name, vo);
        }
      }
    }
    return created;
  }

  // 建原生分组视图「内部月产量统计表」：姓名 → 项目 分组，金额/总价列 SUM 统计，
  // 给了 month 才加月份过滤。已存在同名视图则跳过（幂等）。
  private async ensureInternalOutputView(
    tableId: string,
    month?: string
  ): Promise<{ viewId: string; created: boolean }> {
    const existingViews = await this.viewService.getViews(tableId);
    const existing = existingViews.find((view) => view.name === INTERNAL_OUTPUT_VIEW_NAME);
    if (existing) {
      return { viewId: existing.id, created: false };
    }

    const fieldMap = await this.getFieldsByName(tableId);

    const group: IGroup = [];
    const artist = fieldMap.get(ARTIST_FIELD_NAME);
    const project = fieldMap.get(PROJECT_FIELD_NAME);
    if (artist) {
      group.push({ fieldId: artist.id, order: SortFunc.Asc });
    }
    if (project) {
      group.push({ fieldId: project.id, order: SortFunc.Asc });
    }

    // 只填 statisticFunc，order 由 createDbView 自动补全后 lodash merge 进来。
    const columnMeta: Record<string, { statisticFunc: StatisticsFunc }> = {};
    for (const stage of SETTLEMENT_STAGES) {
      const amount = fieldMap.get(stageAmountFieldName(stage));
      if (amount) {
        columnMeta[amount.id] = { statisticFunc: StatisticsFunc.Sum };
      }
    }
    const total = fieldMap.get(TOTAL_AMOUNT_FIELD_NAME);
    if (total) {
      columnMeta[total.id] = { statisticFunc: StatisticsFunc.Sum };
    }

    const viewRo: IViewRo = {
      name: INTERNAL_OUTPUT_VIEW_NAME,
      type: ViewType.Grid,
      group: group.length > 0 ? group : null,
      columnMeta: columnMeta as unknown as IColumnMeta,
    };

    const monthField = fieldMap.get(MONTH_FIELD_NAME);
    if (month && monthField) {
      const filter: IFilter = {
        conjunction: 'and',
        filterSet: [{ fieldId: monthField.id, operator: 'is', value: month }],
      };
      viewRo.filter = filter;
    }

    const view = await this.viewOpenApiService.createView(tableId, viewRo);
    return { viewId: view.id, created: true };
  }
}
