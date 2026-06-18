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
  // {工序}个人计件（人员填写的数量）
  pieceworkFieldName: string;
  // {工序}纳期（自动填当前时间；属「初始化模板列」新建的列）
  dueFieldName: string;
  // {工序}产物（人员上传的附件；属「初始化模板列」新建的列）
  artifactFieldName: string;
}

// 6 道工序，与 stats 的 MONTHLY_OUTPUT_STAGE_DEFINITIONS 完全一致；纳期/产物为本功能新增。
export const WORK_ORDER_STAGE_NAMES = [
  '一原',
  '一原作监',
  '二原',
  '二原作监',
  '动画',
  '上色',
] as const;

export const WORK_ORDER_STAGES: IWorkOrderStage[] = WORK_ORDER_STAGE_NAMES.map((stageName) => ({
  stageName,
  personFieldName: `${stageName}人员`,
  pieceworkFieldName: `${stageName}个人计件`,
  dueFieldName: `${stageName}纳期`,
  artifactFieldName: `${stageName}产物`,
}));

// 「初始化模板列」要补建的列：每工序「纳期」(日期, 含时分) +「产物」(附件)。幂等：已存在则跳过。
export const buildWorkOrderTemplateColumns = (): IFieldRo[] =>
  WORK_ORDER_STAGES.flatMap((stage) => [
    {
      name: stage.dueFieldName,
      type: FieldType.Date,
      options: {
        formatting: { ...defaultDatetimeFormatting, time: TimeFormatting.Hour24 },
      },
    } as IFieldRo,
    {
      name: stage.artifactFieldName,
      type: FieldType.Attachment,
    } as IFieldRo,
  ]);
