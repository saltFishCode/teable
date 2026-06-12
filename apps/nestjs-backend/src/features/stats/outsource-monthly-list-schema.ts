import type { IFieldRo } from '@teable/core';
import { FieldType } from '@teable/core';

// 「外包月产清单」（王洪东制作表式）的字段定义与取数映射。结构上模仿请款表(production-billing-schema)，
// 但工序更少(只有 1原作监 / 2原 / 动画 / 着色 四道)、且额外有 传票号 / 单价 / 核对 列、无分类。
// 工序名称尽量对齐默认制片模板(见 issue #50)：卡数工序读「卡数」列，张数工序读「个人计件」列；
// 数量按镜头号分组求和，金额由公式算。

export interface IOutsourceMonthlyListStage {
  // 清单数量列名(目标表，用阿拉伯数字，如「1原作监卡数」)
  countFieldName: string;
  // 源(制片模板)读取字段名：卡数工序与同义卡数列(中文数字，如「一原作监卡数」)；张数工序读「X个人计件」
  sourceFieldName: string;
  // 清单单价列名(人工填)
  priceFieldName: string;
}

// 四道工序，顺序即清单列顺序（count 与 price 交错，贴合目标表）。
export const OUTSOURCE_MONTHLY_LIST_STAGES: IOutsourceMonthlyListStage[] = [
  { countFieldName: '1原作监卡数', sourceFieldName: '一原作监卡数', priceFieldName: '1原作监单价' },
  { countFieldName: '2原卡数', sourceFieldName: '二原卡数', priceFieldName: '2原单价' },
  { countFieldName: '动画张数', sourceFieldName: '动画个人计件', priceFieldName: '动画单价' },
  { countFieldName: '着色张数', sourceFieldName: '上色个人计件', priceFieldName: '着色单价' },
];

// 清单元字段（镜头号为主字段）
export const OUTSOURCE_MONTHLY_LIST_PRIMARY_FIELD_NAME = '镜头号';
export const OUTSOURCE_MONTHLY_LIST_SEQ_FIELD_NAME = '序号';
export const OUTSOURCE_MONTHLY_LIST_PROJECT_FIELD_NAME = '项目名';
export const OUTSOURCE_MONTHLY_LIST_VOUCHER_FIELD_NAME = '传票号';
export const OUTSOURCE_MONTHLY_LIST_DISPATCH_DATE_FIELD_NAME = '下发日期';
export const OUTSOURCE_MONTHLY_LIST_EPISODE_FIELD_NAME = '集数';
export const OUTSOURCE_MONTHLY_LIST_UNIT_PRICE_FIELD_NAME = '单价';
export const OUTSOURCE_MONTHLY_LIST_REMARK_FIELD_NAME = '备注';
export const OUTSOURCE_MONTHLY_LIST_CHECK_FIELD_NAME = '核对';
export const OUTSOURCE_MONTHLY_LIST_TOTAL_AMOUNT_FIELD_NAME = '金额（元）';

// 源(制片模板)字段
export const OUTSOURCE_TEMPLATE_SHOT_NO_FIELD_NAME = '镜头号';
export const OUTSOURCE_TEMPLATE_PROJECT_FIELD_NAME = '项目名';
export const OUTSOURCE_TEMPLATE_VOUCHER_FIELD_NAME = '传票';
export const OUTSOURCE_TEMPLATE_DISPATCH_DATE_FIELD_NAME = '下发日期';

const numberField = (name: string): IFieldRo => ({
  name,
  type: FieldType.Number,
  options: { formatting: { type: 'decimal', precision: 0 } },
});

// 清单基础列(非公式)。金额（元）是 Formula、要引用数量/单价列 id，须先建这些列拿到 id 再单独建。
// 集数源表没有 → 由镜头号解析填入；各单价/单价/备注/核对人工填，建表时只出列、留空。
export const buildOutsourceMonthlyListBaseFields = (): IFieldRo[] => [
  {
    name: OUTSOURCE_MONTHLY_LIST_PRIMARY_FIELD_NAME,
    type: FieldType.SingleLineText,
    isPrimary: true,
  } as IFieldRo,
  numberField(OUTSOURCE_MONTHLY_LIST_SEQ_FIELD_NAME),
  { name: OUTSOURCE_MONTHLY_LIST_PROJECT_FIELD_NAME, type: FieldType.SingleLineText },
  { name: OUTSOURCE_MONTHLY_LIST_VOUCHER_FIELD_NAME, type: FieldType.SingleLineText },
  { name: OUTSOURCE_MONTHLY_LIST_DISPATCH_DATE_FIELD_NAME, type: FieldType.SingleLineText },
  { name: OUTSOURCE_MONTHLY_LIST_EPISODE_FIELD_NAME, type: FieldType.SingleLineText },
  // 工序列：每道工序 数量 + 单价 交错
  ...OUTSOURCE_MONTHLY_LIST_STAGES.flatMap((stage) => [
    numberField(stage.countFieldName),
    numberField(stage.priceFieldName),
  ]),
  // 金额（元）公式列在 buildOutsourceMonthlyListTotalFormulaFieldRo 里 2 阶段补建
  numberField(OUTSOURCE_MONTHLY_LIST_UNIT_PRICE_FIELD_NAME),
  { name: OUTSOURCE_MONTHLY_LIST_REMARK_FIELD_NAME, type: FieldType.LongText },
  { name: OUTSOURCE_MONTHLY_LIST_CHECK_FIELD_NAME, type: FieldType.SingleLineText },
];

// 金额（元） = Σ(各工序数量 × 对应单价)。表达式按 field id 引用，须等基础列建好拿到 id。
export const buildOutsourceMonthlyListTotalFormulaFieldRo = (
  idByName: Map<string, string>
): IFieldRo => {
  const ref = (name: string): string => {
    const id = idByName.get(name);
    if (!id) {
      throw new Error(`缺少字段「${name}」的 id，无法构建金额（元）公式`);
    }
    return `{${id}}`;
  };
  const expression = OUTSOURCE_MONTHLY_LIST_STAGES.map(
    (stage) => `${ref(stage.countFieldName)}*${ref(stage.priceFieldName)}`
  ).join('+');
  return {
    name: OUTSOURCE_MONTHLY_LIST_TOTAL_AMOUNT_FIELD_NAME,
    type: FieldType.Formula,
    options: { expression },
  };
};
