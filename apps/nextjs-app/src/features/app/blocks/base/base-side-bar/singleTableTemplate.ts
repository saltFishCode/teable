import { defaultDatetimeFormatting, FieldType, TimeFormatting, type IFieldRo } from '@teable/core';
import { BaseNodeResourceType, type IBaseNodeTreeVo } from '@teable/openapi';
import { getNodeName, ROOT_ID } from '../base-node/hooks';
import type { TreeItemData } from '../base-node/hooks';

export const SINGLE_TABLE_TEMPLATE_FOLDER_NAME = 'Table Templates';
export const DEFAULT_PRODUCTION_TEMPLATE_NAME = '制片模板';
// 清算空间(issue #113):空间名以此前缀开头即视为清算空间,默认模板换成「价目表」。
export const SETTLEMENT_SPACE_NAME_PREFIX = '清算';
export const DEFAULT_PRICE_LIST_TABLE_NAME = '价目表';
// 价目模板(issue #145):模板文件夹内的模板表名;从模板建出的实际表默认叫「价目表」。
export const DEFAULT_PRICE_LIST_TEMPLATE_NAME = '价目模板';

// 模板标识(issue #165):建「真模板」时写入表的 description;判定据此识别模板,与
// 「从模板新增表」建的实际工作表(不写此标识)天然区分 —— 不再只靠表名或文件夹位置。
// 用固定常量(不走 i18n),保证「写入」与「判定」用同一个串、不受界面语言影响;
// 值取侧栏对模板表的说明文案,顺带在表描述里向用户显示「这是模板表」。
export const SINGLE_TABLE_TEMPLATE_MARK = '此处为模板表，仅用于编辑模板表头，无法用于后续统计。';
export const PRODUCTION_TEMPLATE_FROZEN_COLUMN_COUNT = 6;
export const PRODUCTION_TEMPLATE_FROZEN_FIELD_NAME = '镜头号';
export const AUTO_ADD_DEFAULT_TEMPLATE_QUERY_KEY = 'autoAddDefaultTemplate';

export type SingleTableTemplateItem = {
  nodeId: string;
  resourceId: string;
  name: string;
};

export const getSingleTableTemplateFolder = (treeItems: Record<string, TreeItemData>) => {
  return Object.values(treeItems).find(
    (node) =>
      node.resourceType === BaseNodeResourceType.Folder &&
      (node.parentId === ROOT_ID || node.parentId == null) &&
      getNodeName(node) === SINGLE_TABLE_TEMPLATE_FOLDER_NAME
  );
};

export const getSingleTableTemplateItems = (
  treeItems: Record<string, TreeItemData>
): SingleTableTemplateItem[] => {
  const folder = getSingleTableTemplateFolder(treeItems);
  if (!folder?.children.length) {
    return [];
  }

  return folder.children
    .map((childId) => treeItems[childId])
    .filter(
      (node): node is TreeItemData =>
        Boolean(node) && node.resourceType === BaseNodeResourceType.Table
    )
    .map((node) => ({
      nodeId: node.id,
      resourceId: node.resourceId,
      name: getNodeName(node),
    }));
};

// 认出「单表模板」表,取两个口径的并集(issue #165):
// 1) 位置:根目录 Table Templates 文件夹的直属 Table 子节点 —— 向后兼容没有标识的历史模板;
// 2) 标识:表 description === SINGLE_TABLE_TEMPLATE_MARK —— 覆盖未来新建、以及被移出文件夹/
//    回填过标识的模板(位置口径会漏这些)。
// 「从模板新增表」建的实际工作表既不写标识、也不在文件夹内,故不会被误认(名字含「模板」也不误伤)。
// 标识判定需要表的 description —— nodeTree 不含,由调用方传入 getTableList 的结果(tableVo 含 description)。
// nodeTree 缺失时位置口径降级为空、标识口径仍生效;tables 缺省时退化为纯位置判定(向后兼容旧调用)。
export const getTemplateTableIds = (
  nodeTree: IBaseNodeTreeVo | undefined,
  tables?: ReadonlyArray<{ id: string; description?: string | null }>
): Set<string> => {
  const templateFolderId = nodeTree?.nodes.find(
    (node) =>
      node.resourceType === BaseNodeResourceType.Folder &&
      node.parentId == null &&
      node.resourceMeta.name === SINGLE_TABLE_TEMPLATE_FOLDER_NAME
  )?.id;
  const ids = new Set(
    nodeTree?.nodes
      .filter(
        (node) =>
          node.resourceType === BaseNodeResourceType.Table && node.parentId === templateFolderId
      )
      .map((node) => node.resourceId) ?? []
  );
  tables?.forEach((table) => {
    if (table.description === SINGLE_TABLE_TEMPLATE_MARK) {
      ids.add(table.id);
    }
  });
  return ids;
};

const productionStatusChoices = [
  { name: '未分配' },
  { name: '制作中' },
  { name: '检查中' },
  { name: '检查ok' },
  { name: '已提交' },
  { name: '返修中' },
];

const settlementStatusChoices = [
  { name: '已请款' },
  { name: '已结算' },
  { name: '下月请款' },
  { name: '下月结算' },
];

const createTextField = (name: string, extra?: Partial<IFieldRo>): IFieldRo => ({
  name,
  type: FieldType.SingleLineText,
  ...extra,
});

const createNumberField = (name: string, extra?: Partial<IFieldRo>): IFieldRo => ({
  name,
  type: FieldType.Number,
  options: {
    formatting: {
      type: 'decimal',
      precision: 0,
    },
  },
  ...extra,
});

const createPieceworkField = (name: string, extra?: Partial<IFieldRo>): IFieldRo => ({
  name,
  type: FieldType.Number,
  options: {
    formatting: {
      type: 'decimal',
      precision: 1,
    },
  },
  ...extra,
});

const createDateField = (name: string, extra?: Partial<IFieldRo>): IFieldRo => ({
  name,
  type: FieldType.Date,
  ...extra,
});

const createUserField = (name: string): IFieldRo => ({
  name,
  type: FieldType.User,
  options: {
    isMultiple: false,
    shouldNotify: true,
  },
});

// 审核人员(issue #159):与工人「X人员」不同,建成 shouldNotify:false —— 指派审核人员时
// 不触发内置「你被加进单元格」通知;只在该工序「制作状态」变「已提交」时由后端监听器通知。
const createReviewerField = (name: string): IFieldRo => ({
  name,
  type: FieldType.User,
  options: {
    isMultiple: false,
    shouldNotify: false,
  },
});

const default24HourDateFieldOptions: IFieldRo['options'] = {
  formatting: {
    ...defaultDatetimeFormatting,
    time: TimeFormatting.Hour24,
  },
};

const createLongTextField = (name: string): IFieldRo => ({
  name,
  type: FieldType.LongText,
});

const createAttachmentField = (name: string): IFieldRo => ({
  name,
  type: FieldType.Attachment,
});

const createProductionStatusField = (name: string): IFieldRo => ({
  name,
  type: FieldType.SingleSelect,
  options: { choices: productionStatusChoices, preventAutoNewOptions: true },
});

const createSettlementStatusField = (name: string): IFieldRo => ({
  name,
  type: FieldType.SingleSelect,
  options: { choices: settlementStatusChoices, preventAutoNewOptions: true },
});

export const buildProductionTemplateFields = (): IFieldRo[] => [
  {
    name: '序号',
    type: FieldType.Number,
    isPrimary: true,
    options: { formatting: { type: 'decimal', precision: 0 } },
  } as IFieldRo,
  createTextField('项目名'),
  createDateField('下发日期', { options: default24HourDateFieldOptions }),
  createTextField('分类'),
  // createTextField('传票'),
  createDateField('纳期', { options: default24HourDateFieldOptions }),
  createTextField(PRODUCTION_TEMPLATE_FROZEN_FIELD_NAME),

  createDateField('一原纳期'),
  createNumberField('一原卡数'),
  createTextField('一原等级'),
  createUserField('一原人员'),
  createReviewerField('一原审核人员'),
  createLongTextField('一原备注'),
  createPieceworkField('一原个人计件'),
  createAttachmentField('一原产物'),
  createUserField('一原检查人员'),
  createProductionStatusField('一原制作状态'),
  createSettlementStatusField('一原结算状态'),

  createDateField('一原作监纳期'),
  createNumberField('一原作监卡数'),
  createTextField('一原作监等级'),
  createUserField('一原作监人员'),
  createReviewerField('一原作监审核人员'),
  createLongTextField('一原作监备注'),
  createPieceworkField('一原作监个人计件'),
  createAttachmentField('一原作监产物'),
  createProductionStatusField('一原作监制作状态'),
  createSettlementStatusField('一原作监结算状态'),

  createDateField('二原纳期'),
  createNumberField('二原卡数'),
  createTextField('二原等级'),
  createUserField('二原人员'),
  createReviewerField('二原审核人员'),
  createLongTextField('二原备注'),
  createPieceworkField('二原个人计件'),
  createAttachmentField('二原产物'),
  createProductionStatusField('二原制作状态'),
  createSettlementStatusField('二原结算状态'),

  createDateField('二原作监纳期'),
  createNumberField('二原作监卡数'),
  createTextField('二原作监等级'),
  createUserField('二原作监人员'),
  createReviewerField('二原作监审核人员'),
  createLongTextField('二原作监备注'),
  createPieceworkField('二原作监个人计件'),
  createAttachmentField('二原作监产物'),
  createProductionStatusField('二原作监制作状态'),
  createSettlementStatusField('二原作监结算状态'),

  createDateField('动画纳期'),
  createNumberField('动画张数'),
  createTextField('动画等级'),
  createUserField('动画人员'),
  createLongTextField('动画备注'),
  createPieceworkField('动画个人计件'),
  createAttachmentField('动画产物'),
  createProductionStatusField('动画制作状态'),
  createSettlementStatusField('动画结算状态'),

  createNumberField('动检张数'),
  createUserField('动检人员'),
  createLongTextField('动检备注'),
  createProductionStatusField('动检状态'),

  createDateField('上色纳期'),
  createNumberField('上色张数'),
  createTextField('上色等级'),
  createUserField('上色人员'),
  createLongTextField('上色备注'),
  createPieceworkField('上色个人计件'),
  createAttachmentField('上色产物'),
  createProductionStatusField('上色制作状态'),
  createSettlementStatusField('上色结算状态'),

  createNumberField('色检张数'),
  createUserField('色检人员'),
  createLongTextField('色检备注'),
  createProductionStatusField('色检状态'),

  createTextField('提交制片'),
  createUserField('制片人员'),
];

export const buildProductionTemplateViews = (gridViewName: string) => [
  {
    name: gridViewName,
    type: 'grid' as const,
    options: {
      frozenColumnCount: PRODUCTION_TEMPLATE_FROZEN_COLUMN_COUNT,
    },
  },
];

// 单价列 2 位小数(与请款表单价列一致,issue #113 财务口径)。
const createPriceField = (name: string): IFieldRo => ({
  name,
  type: FieldType.Number,
  options: {
    formatting: {
      type: 'decimal',
      precision: 2,
    },
  },
});

// 查价必需列(与后端 price-list-schema.ts 对齐):选作「单价来源」的表缺这些列时前端提示。
// issue #145:查价改为 项目 × 定价下发时间 区间取价,不再关联镜头号。
export const PRICE_LIST_REQUIRED_FIELD_NAMES: string[] = [
  '项目名',
  '定价下发时间',
  '一原单价',
  '一原作监单价',
  '二原单价',
  '二原作监单价',
  '动画单价',
  '上色单价',
];

// 「价目表」(issue #113 引入,#145 改版):行语义 = 项目 × 定价下发时间(一次调价一行);
// 定价下发时间留空 = 兜底价(优先级最低)。6 个单价列与请款表单价列逐字同名。
export const buildPriceListTemplateFields = (): IFieldRo[] => [
  {
    name: '项目名',
    type: FieldType.SingleLineText,
    isPrimary: true,
  } as IFieldRo,
  createDateField('定价下发时间'),
  createPriceField('一原单价'),
  createPriceField('一原作监单价'),
  createPriceField('二原单价'),
  createPriceField('二原作监单价'),
  createPriceField('动画单价'),
  createPriceField('上色单价'),
  createLongTextField('备注'),
];

// 内置单表模板注册表(issue #145 图一/图二):「添加默认模板」下拉与「从模板新增表」子菜单
// 共用这份定义;后续新增内置模板只需在此登记。
export interface IBuiltinSingleTableTemplate {
  key: 'production' | 'priceList';
  // 模板文件夹内的模板表名(也是菜单项显示名)
  templateName: string;
  // 「从模板新增表」直接建出的实际表默认名
  createdTableName: string;
  buildFields: () => IFieldRo[];
}

export const BUILTIN_SINGLE_TABLE_TEMPLATES: IBuiltinSingleTableTemplate[] = [
  {
    key: 'production',
    templateName: DEFAULT_PRODUCTION_TEMPLATE_NAME,
    createdTableName: DEFAULT_PRODUCTION_TEMPLATE_NAME,
    buildFields: buildProductionTemplateFields,
  },
  {
    key: 'priceList',
    templateName: DEFAULT_PRICE_LIST_TEMPLATE_NAME,
    createdTableName: DEFAULT_PRICE_LIST_TABLE_NAME,
    buildFields: buildPriceListTemplateFields,
  },
];
