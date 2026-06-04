import type { IFieldRo } from '@teable/core';
import { FieldType } from '@teable/core';

export const SHOT_TABLE_NAME = '制品镜头表';
export const STATUS_CHOICES = ['待录入', '录入中', '已完成', '有问题'] as const;
export const PROCESS_CHOICES = ['一原', '二原', '下动', '原撮', 'TK2', 'TKL', 'Key'] as const;

// 8 道结算工序（与导入词表 PROCESS_CHOICES 不同，结算口径固定）。
export const SETTLEMENT_STAGES = [
  '一原',
  '一原作监',
  '二原作监',
  '二原',
  '动画',
  '动画检查',
  '上色',
  '色检',
] as const;
export type ISettlementStage = (typeof SETTLEMENT_STAGES)[number];

export const ARTIST_FIELD_NAME = '姓名';
export const PROJECT_FIELD_NAME = '项目';
export const MONTH_FIELD_NAME = '月份';
export const ESTIMATED_COUNT_FIELD_NAME = '自动估算张数';
export const COUNT_PENDING_REVIEW_FIELD_NAME = '张数待核';
export const TOTAL_AMOUNT_FIELD_NAME = '总价';

export const stageCountFieldName = (stage: string): string => `${stage}张数`;
export const stagePriceFieldName = (stage: string): string => `${stage}单价`;
export const stageAmountFieldName = (stage: string): string => `${stage}金额`;

// 导入词表 token → 结算工序张数列。只列确定能对上的；其余 token（原撮/TK2/TKL/Key）
// 故意不映射，估算张数仅写入「自动估算张数」交制片人工分配。
export const processTokenToStage: Readonly<Record<string, ISettlementStage>> = {
  一原: '一原',
  二原: '二原',
  下动: '动画',
};

const choices = (names: readonly string[]) => names.map((name) => ({ name }));

// 统计专用预留字段（issue #50）。建表时随表一起建，stats 模块也复用此列表
// 兜底补建旧表缺失的字段。不含 formula（金额/总价），那些需先有字段 id 再单独建。
export const buildReservedFieldRos = (): IFieldRo[] => [
  { name: ARTIST_FIELD_NAME, type: FieldType.SingleLineText },
  { name: PROJECT_FIELD_NAME, type: FieldType.SingleLineText },
  { name: MONTH_FIELD_NAME, type: FieldType.SingleLineText },
  ...SETTLEMENT_STAGES.map((stage) => ({
    name: stageCountFieldName(stage),
    type: FieldType.Number,
  })),
  ...SETTLEMENT_STAGES.map((stage) => ({
    name: stagePriceFieldName(stage),
    type: FieldType.Number,
  })),
  { name: ESTIMATED_COUNT_FIELD_NAME, type: FieldType.Number },
  { name: COUNT_PENDING_REVIEW_FIELD_NAME, type: FieldType.Checkbox },
];

export const buildShotTableFields = (episodes: string[]): IFieldRo[] => [
  { name: '卡号', type: FieldType.SingleLineText, isPrimary: true } as IFieldRo,
  { name: '集数', type: FieldType.SingleSelect, options: { choices: choices(episodes) } },
  { name: '工序', type: FieldType.MultipleSelect, options: { choices: choices(PROCESS_CHOICES) } },
  { name: '作者', type: FieldType.SingleLineText },
  { name: 'LO缩略', type: FieldType.Attachment },
  { name: 'BG', type: FieldType.Attachment },
  { name: '预览视频', type: FieldType.Attachment },
  { name: '工程文件', type: FieldType.Attachment },
  { name: '其它', type: FieldType.Attachment },
  { name: '状态', type: FieldType.SingleSelect, options: { choices: choices(STATUS_CHOICES) } },
  { name: '备注', type: FieldType.LongText },
  { name: '源包路径', type: FieldType.SingleLineText },
  ...buildReservedFieldRos(),
];
