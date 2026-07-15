import type { IFieldRo } from '@teable/core';
import { FieldType } from '@teable/core';

// 「请款表」(全工序版) 的字段定义与取数映射，独立于老 generateBilling 用的简版 buildBillingBaseFields。
// 对齐默认制片模板的工序名称(见 issue #50)：原画类按「卡数」计、动画/上色类按「张数」计；
// 张数来源取各工序「个人计件」(评论口径「按人员计件 sum」)，卡数直接读各工序「卡数」列。

export interface IProductionBillingStage {
  // 请款表数量列名
  countFieldName: string;
  // 源(制片模板)读取字段名：卡数工序与列名同名；张数工序读「X个人计件」
  sourceFieldName: string;
  // 请款表单价列名(人工填)
  priceFieldName: string;
}

// 全工序：四道卡数工序(原画) + 两道张数工序(动画/上色)。顺序即请款表列顺序。
export const PRODUCTION_BILLING_STAGES: IProductionBillingStage[] = [
  { countFieldName: '一原卡数', sourceFieldName: '一原卡数', priceFieldName: '一原单价' },
  {
    countFieldName: '一原作监卡数',
    sourceFieldName: '一原作监卡数',
    priceFieldName: '一原作监单价',
  },
  { countFieldName: '二原卡数', sourceFieldName: '二原卡数', priceFieldName: '二原单价' },
  {
    countFieldName: '二原作监卡数',
    sourceFieldName: '二原作监卡数',
    priceFieldName: '二原作监单价',
  },
  { countFieldName: '动画张数', sourceFieldName: '动画个人计件', priceFieldName: '动画单价' },
  { countFieldName: '上色张数', sourceFieldName: '上色个人计件', priceFieldName: '上色单价' },
];

// 请款表元字段（镜头号为主字段）
export const PRODUCTION_BILLING_PRIMARY_FIELD_NAME = '镜头号';
export const PRODUCTION_BILLING_SEQ_FIELD_NAME = '序号';
export const PRODUCTION_BILLING_PROJECT_FIELD_NAME = '项目名';
export const PRODUCTION_BILLING_DISPATCH_DATE_FIELD_NAME = '下发日期';
export const PRODUCTION_BILLING_EPISODE_FIELD_NAME = '集数';
export const PRODUCTION_BILLING_CATEGORY_FIELD_NAME = '分类';
export const PRODUCTION_BILLING_REMARK_FIELD_NAME = '备注';
export const PRODUCTION_BILLING_TOTAL_AMOUNT_FIELD_NAME = '合计金额';

// 源(制片模板)字段
export const PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME = '镜头号';
export const PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME = '项目名';
export const PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME = '下发日期';
export const PRODUCTION_TEMPLATE_CATEGORY_FIELD_NAME = '分类';

const numberField = (name: string): IFieldRo => ({
  name,
  type: FieldType.Number,
  options: { formatting: { type: 'decimal', precision: 0 } },
});

// 单价列 2 位小数(issue #113 财务口径):张数类工序单价常见 3.5/2.8 等小数。
const priceField = (name: string): IFieldRo => ({
  name,
  type: FieldType.Number,
  options: { formatting: { type: 'decimal', precision: 2 } },
});

// 请款表基础列(非公式)。合计金额是 Formula、要引用数量/单价列 id，须先建这些列拿到 id 再单独建。
// 集数源表没有 → 由镜头号解析填入；各单价/备注人工填，建表时只出列、留空。
export const buildProductionBillingBaseFields = (): IFieldRo[] => [
  {
    name: PRODUCTION_BILLING_PRIMARY_FIELD_NAME,
    type: FieldType.SingleLineText,
    isPrimary: true,
  } as IFieldRo,
  numberField(PRODUCTION_BILLING_SEQ_FIELD_NAME),
  { name: PRODUCTION_BILLING_PROJECT_FIELD_NAME, type: FieldType.SingleLineText },
  { name: PRODUCTION_BILLING_DISPATCH_DATE_FIELD_NAME, type: FieldType.SingleLineText },
  { name: PRODUCTION_BILLING_EPISODE_FIELD_NAME, type: FieldType.SingleLineText },
  { name: PRODUCTION_BILLING_CATEGORY_FIELD_NAME, type: FieldType.SingleLineText },
  ...PRODUCTION_BILLING_STAGES.map((stage) => numberField(stage.countFieldName)),
  ...PRODUCTION_BILLING_STAGES.map((stage) => priceField(stage.priceFieldName)),
  { name: PRODUCTION_BILLING_REMARK_FIELD_NAME, type: FieldType.LongText },
];

// 默认视图哪些列可见(issue #122,对齐「请款表格式.xlsx」):项目在前、只留 二原/动画/上色 三道工序。
// 其余列(序号/集数/一原系列)仍然生成数据,只是默认隐藏,视图里随时可重新打开。
export const PRODUCTION_BILLING_DEFAULT_VISIBLE_FIELD_NAMES: string[] = [
  PRODUCTION_BILLING_PROJECT_FIELD_NAME,
  PRODUCTION_BILLING_DISPATCH_DATE_FIELD_NAME,
  PRODUCTION_BILLING_CATEGORY_FIELD_NAME,
  PRODUCTION_BILLING_PRIMARY_FIELD_NAME,
  '二原卡数',
  '动画张数',
  '上色张数',
  '二原单价',
  '动画单价',
  '上色单价',
  PRODUCTION_BILLING_TOTAL_AMOUNT_FIELD_NAME,
  PRODUCTION_BILLING_REMARK_FIELD_NAME,
];

// 默认视图列序(issue #165):全部列一次排定,与「可见」正交 —— 隐藏列也必须待在它本该在的位置。
// 否则「按工序快捷显示/隐藏」(HideFields.tsx)只翻 hidden 标记、不动 order,放出来的
// 一原卡数 会落在 备注 右边,而不是紧邻 二原卡数。
// 去掉隐藏列后,剩下的相对顺序仍与 PRODUCTION_BILLING_DEFAULT_VISIBLE_FIELD_NAMES 一致(xlsx 零回归)。
export const PRODUCTION_BILLING_DEFAULT_FIELD_ORDER: string[] = [
  PRODUCTION_BILLING_PROJECT_FIELD_NAME,
  PRODUCTION_BILLING_DISPATCH_DATE_FIELD_NAME,
  PRODUCTION_BILLING_CATEGORY_FIELD_NAME,
  PRODUCTION_BILLING_PRIMARY_FIELD_NAME,
  // 序号/集数 是镜头级元信息、与工序无关,紧跟主字段。
  PRODUCTION_BILLING_SEQ_FIELD_NAME,
  PRODUCTION_BILLING_EPISODE_FIELD_NAME,
  // 卡数/张数 一批,单价一批(xlsx 的分法),各自按工序顺序排。
  ...PRODUCTION_BILLING_STAGES.map((stage) => stage.countFieldName),
  ...PRODUCTION_BILLING_STAGES.map((stage) => stage.priceFieldName),
  PRODUCTION_BILLING_TOTAL_AMOUNT_FIELD_NAME,
  PRODUCTION_BILLING_REMARK_FIELD_NAME,
];

// 合计金额 = Σ(各工序数量 × 对应单价)。表达式按 field id 引用，须等基础列建好拿到 id。
export const buildProductionBillingTotalFormulaFieldRo = (
  idByName: Map<string, string>
): IFieldRo => {
  const ref = (name: string): string => {
    const id = idByName.get(name);
    if (!id) {
      throw new Error(`缺少字段「${name}」的 id，无法构建合计金额公式`);
    }
    return `{${id}}`;
  };
  const expression = PRODUCTION_BILLING_STAGES.map(
    (stage) => `${ref(stage.countFieldName)}*${ref(stage.priceFieldName)}`
  ).join('+');
  return {
    name: PRODUCTION_BILLING_TOTAL_AMOUNT_FIELD_NAME,
    type: FieldType.Formula,
    options: { expression },
  };
};
