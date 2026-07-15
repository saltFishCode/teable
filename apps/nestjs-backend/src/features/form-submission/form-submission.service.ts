import { Injectable, Logger } from '@nestjs/common';
import type { IAttachmentCellValueRo, IRecord } from '@teable/core';
import { FieldKeyType, FieldType, HttpErrorCode, isAnonymous } from '@teable/core';
import { PrismaService } from '@teable/db-main-prisma';
import { ClsService } from 'nestjs-cls';
import { CustomHttpException } from '../../custom.exception';
import type { IClsStore } from '../../types/cls';
import { FieldOpenApiService } from '../field/open-api/field-open-api.service';
import { RecordOpenApiService } from '../record/open-api/record-open-api.service';
import { RecordService } from '../record/record.service';
import { TableOpenApiService } from '../table/open-api/table-open-api.service';
import type { IWorkOrderStage } from './form-submission-schema';
import {
  buildWorkOrderTemplateColumns,
  canStageSubmit,
  PRODUCTION_TEMPLATE_CATEGORY_FIELD_NAME,
  PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME,
  PRODUCTION_TEMPLATE_EPISODE_FIELD_NAME,
  PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME,
  PRODUCTION_TEMPLATE_SEQ_FIELD_NAME,
  PRODUCTION_TEMPLATE_SHOT_LEVEL_FIELD_NAMES,
  PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME,
  WORK_ORDER_REQUIRED_BASE_FIELDS,
  WORK_ORDER_STAGES,
} from './form-submission-schema';

const READ_PAGE_SIZE = 200;

export interface IWorkOrderOptions {
  // 来源制片模板表名（前端表单顶部展示，如「大火鸟5月-测试」）
  tableName: string;
  stages: string[];
  projects: string[];
  datesByProject: Record<string, string[]>;
  shotsByProjectDate: Record<string, Record<string, string[]>>;
}

export interface IWorkOrderStageStatus {
  // 该工序当前已填人员（跨同镜头多行）
  persons: string[];
  // 是否存在「该工序人员为空」的行（有则提交走行更新，无则行新增）
  hasEmptySlot: boolean;
  // 当前可更新空位上的备注，供前端回填后修改。
  remark: string;
}

export interface IWorkOrderLookupResult {
  found: boolean;
  readonly?: {
    seq: string;
    category: string;
    episode: string;
    project: string;
    dispatchDate: string;
  };
  stageStatus?: Record<string, IWorkOrderStageStatus>;
}

export interface IWorkOrderSubmitRo {
  tableId: string;
  shotNo: string;
  project?: string;
  dispatchDate?: string;
  process: string;
  remark?: string;
  piecework?: number;
  attachments?: IAttachmentCellValueRo;
}

export interface IWorkOrderSubmitResult {
  mode: 'update' | 'create';
  recordId?: string;
  process: string;
  person: string;
  seq?: number;
}

export interface IWorkOrderInitColumnsResult {
  created: string[];
  skipped: string[];
}

// 表校验结果（前端再叠加「单表模板」标记 → 渲染 单表模板/符合/缺列可补全/不符合 四态）。
export interface IWorkOrderTableValidation {
  tableId: string;
  name: string;
  // 是否符合制片模板（必需基础字段齐 + ≥1 组工序人员字段）
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStageCount: number;
  availableDateFields: string[];
  // 缺哪些 {工序}纳期/产物 列（非空但 isValid 时 → 「缺 N 列·可补全」）
  missingTemplateColumns: string[];
}

@Injectable()
export class FormSubmissionService {
  private readonly logger = new Logger(FormSubmissionService.name);

  constructor(
    private readonly fieldOpenApiService: FieldOpenApiService,
    private readonly recordService: RecordService,
    private readonly recordOpenApiService: RecordOpenApiService,
    private readonly tableOpenApiService: TableOpenApiService,
    private readonly prismaService: PrismaService,
    private readonly cls: ClsService<IClsStore>
  ) {}

  // 校验当前 base 下每张表是否符合制片模板（供前端表选择器渲染标签/禁选）。
  async validateTables(baseId: string): Promise<IWorkOrderTableValidation[]> {
    const tables = await this.tableOpenApiService.getTables(baseId);
    const results: IWorkOrderTableValidation[] = [];
    for (const table of tables) {
      const fields = await this.fieldOpenApiService.getFields(table.id, { filterHidden: false });
      const fieldNames = new Set(fields.map((field) => field.name));

      const missingRequiredFields = WORK_ORDER_REQUIRED_BASE_FIELDS.filter(
        (name) => !fieldNames.has(name)
      );
      const matchedStages = WORK_ORDER_STAGES.filter((stage) =>
        fieldNames.has(stage.personFieldName)
      );
      if (matchedStages.length === 0) {
        missingRequiredFields.push('至少一组「工序人员」字段');
      }
      const availableDateFields = fields
        .filter((field) => field.type === FieldType.Date)
        .map((field) => field.name);
      const missingTemplateColumns = WORK_ORDER_STAGES.flatMap((stage) => {
        // 与 buildWorkOrderTemplateColumns 保持一致：纳期 / 产物 / 审核人员(issue #159)。
        const names = [stage.dueFieldName, stage.artifactFieldName, stage.reviewerFieldName].filter(
          (name): name is string => Boolean(name)
        );
        return names.filter((name) => !fieldNames.has(name));
      });

      results.push({
        tableId: table.id,
        name: table.name,
        isValid: missingRequiredFields.length === 0,
        missingRequiredFields,
        matchedStageCount: matchedStages.length,
        availableDateFields,
        missingTemplateColumns,
      });
    }
    return results;
  }

  private toText(value: unknown): string {
    return String(value ?? '').trim();
  }

  private toNumber(value: unknown): number {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n : 0;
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

  // 按镜头号定位行；项目/下发日期作辅助收敛（传入才参与过滤）。
  private matchRecords(
    records: IRecord[],
    shotNo: string,
    project?: string,
    dispatchDate?: string
  ): IRecord[] {
    const normalizedShot = this.toText(shotNo);
    const normalizedProject = this.toText(project);
    const normalizedDate = this.toText(dispatchDate);
    return records.filter((record) => {
      const fields = record.fields;
      if (this.toText(fields[PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME]) !== normalizedShot) {
        return false;
      }
      if (
        normalizedProject &&
        this.toText(fields[PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME]) !== normalizedProject
      ) {
        return false;
      }
      if (
        normalizedDate &&
        this.toText(fields[PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME]) !== normalizedDate
      ) {
        return false;
      }
      return true;
    });
  }

  private resolveStage(process: string): IWorkOrderStage {
    const stage = WORK_ORDER_STAGES.find((item) => item.stageName === this.toText(process));
    if (!stage) {
      throw new CustomHttpException(`未知工序「${process}」`, HttpErrorCode.VALIDATION_ERROR);
    }
    return stage;
  }

  // 来源制片模板表名（工单表单顶部展示用）。
  private async getTableName(tableId: string): Promise<string> {
    const table = await this.prismaService.tableMeta.findUnique({
      where: { id: tableId },
      select: { name: true },
    });
    return table?.name ?? '';
  }

  // 级联下拉数据源：项目 → 下发日期 → 镜头号。空项目/空日期不进级联键（前端 Select 不接受空值）。
  async getOptions(tableId: string): Promise<IWorkOrderOptions> {
    const tableName = await this.getTableName(tableId);
    const records = await this.readAllRecords(tableId);
    const projects = new Set<string>();
    const datesByProject = new Map<string, Set<string>>();
    const shotsByProjectDate = new Map<string, Map<string, Set<string>>>();

    for (const record of records) {
      const fields = record.fields;
      const shotNo = this.toText(fields[PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME]);
      if (!shotNo) {
        continue;
      }
      const project = this.toText(fields[PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME]);
      const dispatchDate = this.toText(fields[PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME]);
      if (!project || !dispatchDate) {
        continue;
      }
      projects.add(project);
      if (!datesByProject.has(project)) {
        datesByProject.set(project, new Set());
      }
      datesByProject.get(project)!.add(dispatchDate);
      if (!shotsByProjectDate.has(project)) {
        shotsByProjectDate.set(project, new Map());
      }
      const dateMap = shotsByProjectDate.get(project)!;
      if (!dateMap.has(dispatchDate)) {
        dateMap.set(dispatchDate, new Set());
      }
      dateMap.get(dispatchDate)!.add(shotNo);
    }

    const sortedList = (set: Set<string>): string[] => [...set].sort((a, b) => a.localeCompare(b));
    const datesByProjectObj: Record<string, string[]> = {};
    for (const [project, dates] of datesByProject) {
      datesByProjectObj[project] = sortedList(dates);
    }
    const shotsByProjectDateObj: Record<string, Record<string, string[]>> = {};
    for (const [project, dateMap] of shotsByProjectDate) {
      shotsByProjectDateObj[project] = {};
      for (const [date, shots] of dateMap) {
        shotsByProjectDateObj[project][date] = sortedList(shots);
      }
    }

    return {
      tableName,
      stages: WORK_ORDER_STAGES.filter(canStageSubmit).map((stage) => stage.stageName),
      projects: sortedList(projects),
      datesByProject: datesByProjectObj,
      shotsByProjectDate: shotsByProjectDateObj,
    };
  }

  // 选中镜头号后回显：只读 shot 级字段 + 各工序当前人员/是否有空位（供前端预判更新/新增）。
  async lookup(
    tableId: string,
    shotNo: string,
    project?: string,
    dispatchDate?: string
  ): Promise<IWorkOrderLookupResult> {
    const records = await this.readAllRecords(tableId);
    const matches = this.matchRecords(records, shotNo, project, dispatchDate);
    if (!matches.length) {
      return { found: false };
    }

    const first = matches[0].fields;
    const stageStatus: Record<string, IWorkOrderStageStatus> = {};
    for (const stage of WORK_ORDER_STAGES) {
      const persons = matches
        .map((record) => this.toText(record.fields[stage.personFieldName]))
        .filter((person) => person.length > 0);
      const emptySlot = matches.find(
        (record) => !this.toText(record.fields[stage.personFieldName])
      );
      const hasEmptySlot = Boolean(emptySlot);
      stageStatus[stage.stageName] = {
        persons,
        hasEmptySlot,
        remark:
          emptySlot && stage.remarkFieldName
            ? this.toText(emptySlot.fields[stage.remarkFieldName])
            : '',
      };
    }

    return {
      found: true,
      readonly: {
        seq: this.toText(first[PRODUCTION_TEMPLATE_SEQ_FIELD_NAME]),
        category: this.toText(first[PRODUCTION_TEMPLATE_CATEGORY_FIELD_NAME]),
        episode: this.toText(first[PRODUCTION_TEMPLATE_EPISODE_FIELD_NAME]),
        project: this.toText(first[PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME]),
        dispatchDate: this.toText(first[PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME]),
      },
      stageStatus,
    };
  }

  // 核心提交：定位行 → 该工序人员为空则行更新、非空则行新增；人员/纳期由服务端强制写入。
  async submit(ro: IWorkOrderSubmitRo): Promise<IWorkOrderSubmitResult> {
    const stage = this.resolveStage(ro.process);
    if (!canStageSubmit(stage)) {
      throw new CustomHttpException(
        `工序「${stage.stageName}」不支持普通提交，请使用分配流程处理`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }
    const fieldNames = await this.getFieldNames(ro.tableId);
    this.assertField(fieldNames, PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME);
    this.assertField(fieldNames, stage.personFieldName);
    this.assertField(fieldNames, stage.pieceworkFieldName);
    if (!fieldNames.has(stage.dueFieldName) || !fieldNames.has(stage.artifactFieldName)) {
      throw new CustomHttpException(
        `源表缺少「${stage.dueFieldName}」/「${stage.artifactFieldName}」列，请先点击「补全缺失模板列」`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }

    const userId = this.toText(this.cls.get('user.id'));
    const person =
      this.toText(this.cls.get('user.name')) || this.toText(this.cls.get('user.email'));
    // 拒绝匿名用户（如开放的 base 分享会把 user 置为 anonymous），避免把工作记到错误的人头上。
    if (!userId || isAnonymous(userId) || !person) {
      throw new CustomHttpException('请登录后再提交工单', HttpErrorCode.UNAUTHORIZED);
    }

    const records = await this.readAllRecords(ro.tableId);
    const matches = this.matchRecords(records, ro.shotNo, ro.project, ro.dispatchDate);
    if (!matches.length) {
      throw new CustomHttpException(`未找到镜头号「${ro.shotNo}」`, HttpErrorCode.NOT_FOUND);
    }

    const stageValues: Record<string, unknown> = {
      [stage.personFieldName]: person,
      [stage.pieceworkFieldName]: ro.piecework ?? 0,
      [stage.dueFieldName]: new Date().toISOString(),
      [stage.artifactFieldName]: ro.attachments ?? [],
    };
    if (ro.remark !== undefined && stage.remarkFieldName && fieldNames.has(stage.remarkFieldName)) {
      stageValues[stage.remarkFieldName] = ro.remark;
    }

    // 行更新：优先选「该工序人员为空」的行（避免覆盖已填的人）。
    const emptySlot = matches.find((record) => !this.toText(record.fields[stage.personFieldName]));
    if (emptySlot) {
      await this.recordOpenApiService.updateRecord(ro.tableId, emptySlot.id, {
        fieldKeyType: FieldKeyType.Name,
        typecast: true,
        record: { fields: stageValues },
      });
      return { mode: 'update', recordId: emptySlot.id, process: stage.stageName, person };
    }

    // 行新增：复制定位行的 shot 级字段 + 新序号（max+1），叠加本工序字段；其余工序留空。
    const baseFields = matches[0].fields;
    const newFields: Record<string, unknown> = {};
    for (const name of PRODUCTION_TEMPLATE_SHOT_LEVEL_FIELD_NAMES) {
      const value = baseFields[name];
      // 仅复制存在且非空的 shot 级字段；缺列或空值跳过，不写空串污染。
      if (fieldNames.has(name) && value !== undefined && value !== null && value !== '') {
        newFields[name] = value;
      }
    }
    let seq: number | undefined;
    if (fieldNames.has(PRODUCTION_TEMPLATE_SEQ_FIELD_NAME)) {
      const maxSeq = records.reduce(
        (max, record) =>
          Math.max(max, this.toNumber(record.fields[PRODUCTION_TEMPLATE_SEQ_FIELD_NAME])),
        0
      );
      seq = maxSeq + 1;
      newFields[PRODUCTION_TEMPLATE_SEQ_FIELD_NAME] = seq;
    }
    Object.assign(newFields, stageValues);

    const created = await this.recordOpenApiService.createRecords(ro.tableId, {
      fieldKeyType: FieldKeyType.Name,
      typecast: true,
      records: [{ fields: newFields }],
    });
    return {
      mode: 'create',
      recordId: created.records[0]?.id,
      process: stage.stageName,
      person,
      seq,
    };
  }

  // 「初始化模板列」：给真实提交工序补建「纳期」(日期)+「产物」(附件)。幂等：已存在跳过。
  async initTemplateColumns(tableId: string): Promise<IWorkOrderInitColumnsResult> {
    const columns = buildWorkOrderTemplateColumns();
    const before = await this.getFieldNames(tableId);
    const toCreate = columns.filter((column) => !before.has(column.name as string));
    const skipped = columns
      .filter((column) => before.has(column.name as string))
      .map((column) => column.name as string);

    // 逐列创建：一次性「批量混建」含附件的多列时，底层会把附件(多值)列静默丢弃(实测元数据与物理列都不落库)；
    // 单列创建与 UI「新增字段」同路径，可靠。
    for (const column of toCreate) {
      try {
        await this.fieldOpenApiService.createFieldsByRo(tableId, [column]);
      } catch (error) {
        this.logger.error(`创建列「${column.name as string}」失败: ${String(error)}`);
      }
    }

    // 以实际再读到的字段为准，绝不按「请求数」假报成功。
    const after = await this.getFieldNames(tableId);
    const created = toCreate
      .filter((column) => after.has(column.name as string))
      .map((column) => column.name as string);
    const failed = toCreate
      .filter((column) => !after.has(column.name as string))
      .map((column) => column.name as string);
    if (failed.length > 0) {
      throw new CustomHttpException(
        `以下列创建失败，请重试或手动添加：${failed.join('、')}`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }
    return { created, skipped };
  }

  private async getFieldNames(tableId: string): Promise<Set<string>> {
    const fields = await this.fieldOpenApiService.getFields(tableId, { filterHidden: false });
    return new Set(fields.map((field) => field.name));
  }

  private assertField(fieldNames: Set<string>, name: string): void {
    if (!fieldNames.has(name)) {
      throw new CustomHttpException(`源表缺少必要字段「${name}」`, HttpErrorCode.VALIDATION_ERROR);
    }
  }
}
