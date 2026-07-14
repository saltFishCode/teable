import type { IFieldRo } from '@teable/core';
import { defaultDatetimeFormatting, FieldType, TimeFormatting } from '@teable/core';

// 「工单提交」表单读写的「制片模板」源表字段名约定（与 stats 的制片模板同源，见 production-billing-schema.ts）。
export const PRODUCTION_TEMPLATE_SEQ_FIELD_NAME = '序号';
export const PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME = '镜头号';
export const PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME = '项目名';
export const PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME = '下发日期';
export const PRODUCTION_TEMPLATE_CATEGORY_FIELD_NAME = '分类';
export const PRODUCTION_TEMPLATE_EPISODE_FIELD_NAME = '集数';

// 行新增时从定位行复制到新行的 shot 级字段（集数源表未必有 → 复制时按存在性容错）。
export const PRODUCTION_TEMPLATE_SHOT_LEVEL_FIELD_NAMES = [
  PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME,
  PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME,
  PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME,
  PRODUCTION_TEMPLATE_CATEGORY_FIELD_NAME,
  PRODUCTION_TEMPLATE_EPISODE_FIELD_NAME,
];

// 「符合模板」的必需基础字段（定位维度，缺则不是制片模板）。
export const WORK_ORDER_REQUIRED_BASE_FIELDS = [
  PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME,
  PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME,
  PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME,
];

export interface IWorkOrderStage {
  // 工序名（前端单选展示、提交时传回）
  stageName: string;
  // {工序}人员（自动填当前登录用户名；判空决定行更新/行新增）
  personFieldName: string;
  // {工序}审核人员（issue #159；仅一原→二原作监有）。该工序「制作状态」变「已提交」时通知此人；
  // 字段以 shouldNotify:false 建立，指派本身不发通知。
  reviewerFieldName?: string;
  // {工序}个人计件（仅对实际提交工序存在）
  pieceworkFieldName?: string;
  // {工序}备注（模板存在时可填写/修改）
  remarkFieldName?: string;
  // {工序}纳期（自动填当前时间；仅对实际提交工序存在）
  dueFieldName?: string;
  // {工序}产物（人员上传的附件；仅对实际提交工序存在）
  artifactFieldName?: string;
  // {工序}制作状态（普通提交流程/返修目标工序使用）
  productionStatusFieldName?: string;
  // 当前工序点击「开始制作/检查」后写入的状态。
  startStatus?: '制作中' | '检查中';
  // 动检/色检等检查工序的额外状态字段（检查ok / 返修中）。
  inspectionStatusFieldName?: string;
  // 该阶段在作品提交通知中展示的字段顺序，完全按模板硬编码，不做前缀推断。
  sectionFieldNames: string[];
}

export type ISubmittableWorkOrderStage = IWorkOrderStage & {
  pieceworkFieldName: string;
  dueFieldName: string;
  artifactFieldName: string;
};

export type IStartableWorkOrderStage = IWorkOrderStage & {
  startStatus: '制作中' | '检查中';
} & ({ productionStatusFieldName: string } | { inspectionStatusFieldName: string });

export type IInspectionWorkOrderStage = IWorkOrderStage & {
  inspectionStatusFieldName: string;
};

// 工序以模板中每个独立「{前缀}人员」字段为准。
export const WORK_ORDER_STAGES: IWorkOrderStage[] = [
  {
    stageName: '一原',
    personFieldName: '一原人员',
    reviewerFieldName: '一原审核人员',
    pieceworkFieldName: '一原个人计件',
    remarkFieldName: '一原备注',
    dueFieldName: '一原纳期',
    artifactFieldName: '一原产物',
    productionStatusFieldName: '一原制作状态',
    startStatus: '制作中',
    sectionFieldNames: [
      '一原纳期',
      '一原卡数',
      '一原等级',
      '一原人员',
      '一原审核人员',
      '一原个人计件',
      '一原产物',
      '一原检查人员',
      '一原制作状态',
      '一原结算状态',
      '一原备注',
    ],
  },
  {
    stageName: '一原作监',
    personFieldName: '一原作监人员',
    reviewerFieldName: '一原作监审核人员',
    pieceworkFieldName: '一原作监个人计件',
    remarkFieldName: '一原作监备注',
    dueFieldName: '一原作监纳期',
    artifactFieldName: '一原作监产物',
    productionStatusFieldName: '一原作监制作状态',
    startStatus: '制作中',
    sectionFieldNames: [
      '一原作监纳期',
      '一原作监卡数',
      '一原作监等级',
      '一原作监人员',
      '一原作监审核人员',
      '一原作监个人计件',
      '一原作监产物',
      '一原作监制作状态',
      '一原作监结算状态',
      '一原作监备注',
    ],
  },
  {
    stageName: '二原',
    personFieldName: '二原人员',
    reviewerFieldName: '二原审核人员',
    pieceworkFieldName: '二原个人计件',
    remarkFieldName: '二原备注',
    dueFieldName: '二原纳期',
    artifactFieldName: '二原产物',
    productionStatusFieldName: '二原制作状态',
    startStatus: '制作中',
    sectionFieldNames: [
      '二原纳期',
      '二原卡数',
      '二原等级',
      '二原人员',
      '二原审核人员',
      '二原个人计件',
      '二原产物',
      '二原制作状态',
      '二原结算状态',
      '二原备注',
    ],
  },
  {
    stageName: '二原作监',
    personFieldName: '二原作监人员',
    reviewerFieldName: '二原作监审核人员',
    pieceworkFieldName: '二原作监个人计件',
    remarkFieldName: '二原作监备注',
    dueFieldName: '二原作监纳期',
    artifactFieldName: '二原作监产物',
    productionStatusFieldName: '二原作监制作状态',
    startStatus: '制作中',
    sectionFieldNames: [
      '二原作监纳期',
      '二原作监卡数',
      '二原作监等级',
      '二原作监人员',
      '二原作监审核人员',
      '二原作监个人计件',
      '二原作监产物',
      '二原作监制作状态',
      '二原作监结算状态',
      '二原作监备注',
    ],
  },
  {
    stageName: '动画',
    personFieldName: '动画人员',
    pieceworkFieldName: '动画个人计件',
    remarkFieldName: '动画备注',
    dueFieldName: '动画纳期',
    artifactFieldName: '动画产物',
    productionStatusFieldName: '动画制作状态',
    startStatus: '制作中',
    sectionFieldNames: [
      '动画纳期',
      '动画张数',
      '动画等级',
      '动画人员',
      '动画备注',
      '动画个人计件',
      '动画产物',
      '动画制作状态',
      '动画结算状态',
    ],
  },
  {
    stageName: '动检',
    personFieldName: '动检人员',
    remarkFieldName: '动检备注',
    startStatus: '检查中',
    inspectionStatusFieldName: '动检状态',
    sectionFieldNames: ['动检张数', '动检人员', '动检备注', '动检状态'],
  },
  {
    stageName: '上色',
    personFieldName: '上色人员',
    pieceworkFieldName: '上色个人计件',
    remarkFieldName: '上色备注',
    dueFieldName: '上色纳期',
    artifactFieldName: '上色产物',
    productionStatusFieldName: '上色制作状态',
    startStatus: '制作中',
    sectionFieldNames: [
      '上色纳期',
      '上色张数',
      '上色等级',
      '上色人员',
      '上色备注',
      '上色个人计件',
      '上色产物',
      '上色制作状态',
      '上色结算状态',
    ],
  },
  {
    stageName: '色检',
    personFieldName: '色检人员',
    remarkFieldName: '色检备注',
    startStatus: '检查中',
    inspectionStatusFieldName: '色检状态',
    sectionFieldNames: ['色检张数', '色检人员', '色检备注', '色检状态'],
  },
  {
    stageName: '制片',
    personFieldName: '制片人员',
    sectionFieldNames: ['提交制片', '制片人员'],
  },
];

export const canStageSubmit = (stage: IWorkOrderStage): stage is ISubmittableWorkOrderStage =>
  Boolean(stage.pieceworkFieldName && stage.dueFieldName && stage.artifactFieldName);

export const canStageStart = (stage: IWorkOrderStage): stage is IStartableWorkOrderStage =>
  Boolean(
    stage.startStatus && (stage.productionStatusFieldName || stage.inspectionStatusFieldName)
  );

export const isInspectionStage = (stage: IWorkOrderStage): stage is IInspectionWorkOrderStage =>
  Boolean(stage.inspectionStatusFieldName);

// 工序「制作状态」被置为此值时视为已提交（issue #159 审核通知的触发值）。
export const WORK_ORDER_SUBMITTED_STATUS = '已提交';

// 「初始化模板列」要补建的列：真实提交工序的「纳期」(日期, 含时分) +「产物」(附件)，
// 以及审核工序的「审核人员」(成员, shouldNotify:false，issue #159)。幂等：已存在则跳过。
export const buildWorkOrderTemplateColumns = (): IFieldRo[] =>
  WORK_ORDER_STAGES.flatMap((stage) => {
    const columns: IFieldRo[] = [];
    if (stage.dueFieldName) {
      columns.push({
        name: stage.dueFieldName,
        type: FieldType.Date,
        options: {
          formatting: { ...defaultDatetimeFormatting, time: TimeFormatting.Hour24 },
        },
      } as IFieldRo);
    }
    if (stage.artifactFieldName) {
      columns.push({
        name: stage.artifactFieldName,
        type: FieldType.Attachment,
      } as IFieldRo);
    }
    if (stage.reviewerFieldName) {
      columns.push({
        name: stage.reviewerFieldName,
        type: FieldType.User,
        options: { isMultiple: false, shouldNotify: false },
      } as IFieldRo);
    }
    return columns;
  });
