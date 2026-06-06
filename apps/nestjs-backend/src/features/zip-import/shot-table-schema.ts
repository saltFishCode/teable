import type { IFieldRo } from '@teable/core';
import { FieldType } from '@teable/core';

export const SHOT_TABLE_NAME = '制品镜头表';
export const BILLING_TABLE_NAME = '请款表';

export const STATUS_CHOICES = ['待录入', '录入中', '已完成', '有问题'] as const;
export const PROCESS_CHOICES = ['一原', '二原', '下动', '原撮', 'TK2', 'TKL', 'Key'] as const;

// 代码里需要按字段名读/写的列（其余列只出表头、人工填，不在此列常量）。
export const SEQ_FIELD_NAME = '序号';
export const SHOT_NO_FIELD_NAME = '镜头号';
export const PROJECT_FIELD_NAME = '项目名';
export const DISPATCH_DATE_FIELD_NAME = '下发日期';
export const CATEGORY_FIELD_NAME = '分类';
export const EPISODE_FIELD_NAME = '集数';
export const PROCESS_FIELD_NAME = '工序';
export const CUT_COUNT_FIELD_NAME = '2原卡数';
export const KEYFRAME_COUNT_FIELD_NAME = '关键帧张数';
export const AI_COLOR_COUNT_FIELD_NAME = 'AI上色张数';
export const REMARK_FIELD_NAME = '备注';
export const SOURCE_PATH_FIELD_NAME = '源包路径';
export const STATUS_FIELD_NAME = '状态';

// 请款表专有列（单价由人工填，合计为公式）。
export const CUT_PRICE_FIELD_NAME = '2原单价';
export const ANIM_COUNT_FIELD_NAME = '动画张数';
export const ANIM_PRICE_FIELD_NAME = '动画单价';
export const COLOR_COUNT_FIELD_NAME = '着色张数';
export const COLOR_PRICE_FIELD_NAME = '着色单价';
export const TOTAL_AMOUNT_FIELD_NAME = '合计金额';

const choices = (names: readonly string[]) => names.map((name) => ({ name }));

// 合体主表「制品镜头表」= 人工生产总表的列 + 制品包机械能扒出的列（附件 / 工序 / 源包路径）。
// 导入只填得了少数列（序号 / 镜头号 / 项目名 / 下发日期 / 分类 / 集数 / 工序 / 关键帧张数初值 /
// 附件 / 源包路径），其余按总表口径只建表头、留空人工填。镜头号为主字段（Teable 主字段恒为首列）。
// 总表里重复出现的列名（总张数 / AI跑图日期 / AI可用率）按段消歧，否则 Teable 字段名冲突。
export const buildShotTableFields = (episodes: string[]): IFieldRo[] => [
  { name: SHOT_NO_FIELD_NAME, type: FieldType.SingleLineText, isPrimary: true } as IFieldRo,
  { name: SEQ_FIELD_NAME, type: FieldType.Number },
  { name: PROJECT_FIELD_NAME, type: FieldType.SingleLineText },
  // { name: DISPATCH_DATE_FIELD_NAME, type: FieldType.SingleLineText },
  // { name: CATEGORY_FIELD_NAME, type: FieldType.SingleLineText },
  // { name: '纳期', type: FieldType.SingleLineText },
  // { name: '二原提交时间', type: FieldType.SingleLineText },
  // {
  //   name: EPISODE_FIELD_NAME,
  //   type: FieldType.SingleSelect,
  //   options: { choices: choices(episodes) },
  // },
  {
    name: PROCESS_FIELD_NAME,
    type: FieldType.MultipleSelect,
    options: { choices: choices(PROCESS_CHOICES) },
  },
  // 二原段
  // { name: CUT_COUNT_FIELD_NAME, type: FieldType.Number },
  // { name: '2原', type: FieldType.Number },
  // { name: '二原总张数', type: FieldType.Number },
  // { name: '卡-等级', type: FieldType.SingleLineText },
  // 动画（描原）段
  // { name: '动画人员', type: FieldType.SingleLineText },
  { name: KEYFRAME_COUNT_FIELD_NAME, type: FieldType.Number },
  // { name: '描原AI跑图日期', type: FieldType.SingleLineText },
  // { name: 'AI描原', type: FieldType.SingleLineText },
  // { name: '描原AI可用率', type: FieldType.SingleLineText },
  // 上色段
  // { name: '关键帧上色人员', type: FieldType.SingleLineText },
  // { name: '上色总张数', type: FieldType.Number },
  // { name: '上色AI跑图日期', type: FieldType.SingleLineText },
  // { name: AI_COLOR_COUNT_FIELD_NAME, type: FieldType.Number },
  // { name: '单张用时(min)', type: FieldType.Number },
  // { name: '上色修正人员', type: FieldType.SingleLineText },
  // { name: '上色AI可用率', type: FieldType.SingleLineText },
  // 收尾
  { name: REMARK_FIELD_NAME, type: FieldType.LongText },
  // { name: '色检', type: FieldType.SingleLineText },
  // { name: '提交日期', type: FieldType.SingleLineText },
  // { name: '制片核对', type: FieldType.SingleLineText },
  // 制品包扒出的附加列
  { name: 'LO缩略', type: FieldType.Attachment },
  { name: 'BG', type: FieldType.Attachment },
  { name: '预览视频', type: FieldType.Attachment },
  { name: '工程文件', type: FieldType.Attachment },
  { name: '其它', type: FieldType.Attachment },
  {
    name: STATUS_FIELD_NAME,
    type: FieldType.SingleSelect,
    options: { choices: choices(STATUS_CHOICES) },
  },
  { name: SOURCE_PATH_FIELD_NAME, type: FieldType.SingleLineText },
];

// 请款表非公式字段。合计金额是 Formula、要引用这些列的 field id，必须等本批列建好拿到 id 后再单独建
// （见 buildTotalFormulaFieldRo）。序号用普通数字、生成时按行填 1..N（不用 AutoNumber：那是计算列、
// 会跨次自增，请款表每次重生成会串号）。镜头号为主字段。
export const buildBillingBaseFields = (): IFieldRo[] => [
  { name: SHOT_NO_FIELD_NAME, type: FieldType.SingleLineText, isPrimary: true } as IFieldRo,
  { name: SEQ_FIELD_NAME, type: FieldType.Number },
  { name: PROJECT_FIELD_NAME, type: FieldType.SingleLineText },
  { name: DISPATCH_DATE_FIELD_NAME, type: FieldType.SingleLineText },
  { name: EPISODE_FIELD_NAME, type: FieldType.SingleLineText },
  { name: CUT_COUNT_FIELD_NAME, type: FieldType.Number },
  { name: CUT_PRICE_FIELD_NAME, type: FieldType.Number },
  { name: ANIM_COUNT_FIELD_NAME, type: FieldType.Number },
  { name: ANIM_PRICE_FIELD_NAME, type: FieldType.Number },
  { name: COLOR_COUNT_FIELD_NAME, type: FieldType.Number },
  { name: COLOR_PRICE_FIELD_NAME, type: FieldType.Number },
  { name: REMARK_FIELD_NAME, type: FieldType.LongText },
];

// 合计金额 = 2原卡数×2原单价 + 动画张数×动画单价 + 着色张数×着色单价。
// Formula 表达式按 field id 引用（{fldXXX}），所以要先有 buildBillingBaseFields 建好的列。
export const buildTotalFormulaFieldRo = (idByName: Map<string, string>): IFieldRo => {
  const ref = (name: string): string => {
    const id = idByName.get(name);
    if (!id) {
      throw new Error(`缺少字段「${name}」的 id，无法构建合计金额公式`);
    }
    return `{${id}}`;
  };
  const expression =
    `${ref(CUT_COUNT_FIELD_NAME)}*${ref(CUT_PRICE_FIELD_NAME)}` +
    `+${ref(ANIM_COUNT_FIELD_NAME)}*${ref(ANIM_PRICE_FIELD_NAME)}` +
    `+${ref(COLOR_COUNT_FIELD_NAME)}*${ref(COLOR_PRICE_FIELD_NAME)}`;
  return { name: TOTAL_AMOUNT_FIELD_NAME, type: FieldType.Formula, options: { expression } };
};
