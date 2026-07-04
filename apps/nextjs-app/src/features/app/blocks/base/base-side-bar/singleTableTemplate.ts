import { defaultDatetimeFormatting, FieldType, TimeFormatting, type IFieldRo } from '@teable/core';
import { BaseNodeResourceType } from '@teable/openapi';
import { getNodeName, ROOT_ID } from '../base-node/hooks';
import type { TreeItemData } from '../base-node/hooks';

export const SINGLE_TABLE_TEMPLATE_FOLDER_NAME = 'Table Templates';
export const DEFAULT_PRODUCTION_TEMPLATE_NAME = '制片模板';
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
  createLongTextField('一原作监备注'),
  createPieceworkField('一原作监个人计件'),
  createAttachmentField('一原作监产物'),
  createProductionStatusField('一原作监制作状态'),
  createSettlementStatusField('一原作监结算状态'),

  createDateField('二原纳期'),
  createNumberField('二原卡数'),
  createTextField('二原等级'),
  createUserField('二原人员'),
  createLongTextField('二原备注'),
  createPieceworkField('二原个人计件'),
  createAttachmentField('二原产物'),
  createProductionStatusField('二原制作状态'),
  createSettlementStatusField('二原结算状态'),

  createDateField('二原作监纳期'),
  createNumberField('二原作监卡数'),
  createTextField('二原作监等级'),
  createUserField('二原作监人员'),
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

  createDateField('动检纳期'),
  createNumberField('动检张数'),
  createUserField('动检人员'),
  createLongTextField('动检备注'),
  createPieceworkField('动检个人计件'),
  createProductionStatusField('动检状态'),
  createAttachmentField('动检产物'),
  createProductionStatusField('动检制作状态'),

  createDateField('上色纳期'),
  createNumberField('上色张数'),
  createTextField('上色等级'),
  createUserField('上色人员'),
  createLongTextField('上色备注'),
  createPieceworkField('上色个人计件'),
  createAttachmentField('上色产物'),
  createProductionStatusField('上色制作状态'),
  createSettlementStatusField('上色结算状态'),

  createDateField('色检纳期'),
  createNumberField('色检张数'),
  createUserField('色检人员'),
  createLongTextField('色检备注'),
  createPieceworkField('色检个人计件'),
  createAttachmentField('色检产物'),
  createProductionStatusField('色检状态'),
  createProductionStatusField('色检制作状态'),

  createTextField('提交制片'),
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
