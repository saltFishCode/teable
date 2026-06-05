import { BaseNodeResourceType } from '@teable/openapi';
import { getNodeName, ROOT_ID } from '../base-node/hooks';
import type { TreeItemData } from '../base-node/hooks';

export const SINGLE_TABLE_TEMPLATE_FOLDER_NAME = 'Table Templates';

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
