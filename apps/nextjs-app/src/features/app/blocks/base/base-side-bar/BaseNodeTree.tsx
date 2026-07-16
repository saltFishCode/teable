'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getUniqName, ViewType } from '@teable/core';
import { MoreHorizontal, Table2 } from '@teable/icons';
import type {
  IBaseNodeVo,
  IBaseNodeWorkflowResourceMeta,
  IBaseNodeAppResourceMeta,
  IBaseNodeTableResourceMeta,
} from '@teable/openapi';
import {
  BaseNodeResourceType,
  createBaseNode,
  getFields,
  getSpaceById,
  updateTableDescription,
  updateViewOptions,
} from '@teable/openapi';
import { LocalStorageKeys, ReactQueryKeys } from '@teable/sdk/config';
import { BaseContext } from '@teable/sdk/context';
import { useBaseId, useBasePermission, useTables } from '@teable/sdk/hooks';
import { useConfirm } from '@teable/ui-lib/base/dialog/confirm-modal';
import {
  AssistiveTreeDescription,
  createOnDropHandler,
  dragAndDropFeature,
  hotkeysCoreFeature,
  keyboardDragAndDropFeature,
  selectionFeature,
  syncDataLoaderFeature,
  useTree,
} from '@teable/ui-lib/base/headless-tree';
import type { DragTarget, ItemInstance } from '@teable/ui-lib/base/headless-tree';
import AddBoldIcon from '@teable/ui-lib/icons/app/add-bold.svg';
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Skeleton,
} from '@teable/ui-lib/shadcn';
import { ScrollArea, ScrollBar } from '@teable/ui-lib/shadcn/ui/scroll-area';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@teable/ui-lib/shadcn/ui/tooltip';
import { Tree, TreeDragLine, TreeItem, TreeItemLabel } from '@teable/ui-lib/shadcn/ui/tree';
import {
  Check,
  ChevronDownIcon,
  Copy,
  CopyPlus,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash,
  X,
} from 'lucide-react';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useClickAway, useLocalStorage } from 'react-use';
import { Emoji } from '@/features/app/components/emoji/Emoji';
import { EmojiPicker } from '@/features/app/components/emoji/EmojiPicker';
import { useShareUrlPrefix } from '@/features/app/context/ShareContext';
import { useBaseResource } from '@/features/app/hooks/useBaseResource';
import { useDisableAIAction } from '@/features/app/hooks/useDisableAIAction';
import { useIsCommunity } from '@/features/app/hooks/useIsCommunity';
import { useSetting } from '@/features/app/hooks/useSetting';
import { usePinMap } from '../../space/usePinMap';
import { useDefaultFields } from '../../table-list/useAddTable';
import { useTableHref } from '../../table-list/useTableHref';
import { useGridSearchStore } from '../../view/grid/useGridSearchStore';
import {
  BaseNodeResourceIconMap,
  cleanParentId,
  getNodeIcon,
  getNodeName,
  getNodeUrl,
  ROOT_ID,
  useBaseNodeCrud,
} from '../base-node/hooks';
import type { TreeItemData } from '../base-node/hooks';
import { useBaseNodeContext } from '../base-node/hooks/useBaseNodeContext';
import { BaseNodeAddResourceButton } from './BaseNodeAddResourceButton';
import { BaseNodeMore } from './BaseNodeMore';
import { BaseNodeShareIndicator, useSharedNodeIds } from './BaseNodeShareIndicator';
import { BaseNodeStarButton } from './BaseNodeStarButton';
import type { IBuiltinSingleTableTemplate } from './singleTableTemplate';
import {
  AUTO_ADD_DEFAULT_TEMPLATE_QUERY_KEY,
  buildPriceListTemplateFields,
  buildProductionTemplateFields,
  BUILTIN_SINGLE_TABLE_TEMPLATES,
  PRODUCTION_TEMPLATE_FROZEN_COLUMN_COUNT,
  PRODUCTION_TEMPLATE_FROZEN_FIELD_NAME,
  buildProductionTemplateViews,
  DEFAULT_PRICE_LIST_TABLE_NAME,
  DEFAULT_PRICE_LIST_TEMPLATE_NAME,
  DEFAULT_PRODUCTION_TEMPLATE_NAME,
  getSingleTableTemplateFolder,
  getSingleTableTemplateItems,
  SETTLEMENT_SPACE_NAME_PREFIX,
  SINGLE_TABLE_TEMPLATE_FOLDER_NAME,
  SINGLE_TABLE_TEMPLATE_MARK,
} from './singleTableTemplate';
import { TableTemplateUpdateDialog } from './TableTemplateUpdateDialog';

// issue #145 图一:「添加默认模板」下拉(制片/价目内置模板任选加入);抽成模块级组件控制
// BaseNodeTree 组件圈复杂度(sonarjs ≤15)。
const AddDefaultTemplateDropdown = (props: {
  label: string;
  missingTemplates: IBuiltinSingleTableTemplate[];
  onAdd: (template: IBuiltinSingleTableTemplate) => Promise<void>;
}) => {
  const { label, missingTemplates, onAdd } = props;
  if (missingTemplates.length === 0) {
    return null;
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="xs" className="flex-1 justify-start">
          <Table2 className="size-4" />
          <span className="truncate">{label}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {missingTemplates.map((template) => (
          <DropdownMenuItem key={template.key} onClick={() => void onAdd(template)}>
            <Table2 className="mr-2 size-4" />
            {template.templateName}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const INDENTATION_WIDTH = 24;
const GROUP_ACTIVE_WIDTH_CLS =
  'group-hover:w-auto group-has-[[data-state=open]]:w-auto group-data-[context-menu]:w-auto';
const GROUP_ACTIVE_OPACITY_CLS =
  'group-hover:opacity-100 group-has-[[data-state=open]]:opacity-100 group-data-[context-menu]:opacity-100';
const GROUP_ACTIVE_HIDDEN_CLS =
  'group-hover:hidden group-has-[[data-state=open]]:hidden group-data-[context-menu]:hidden';
const SCROLL_EDGE_THRESHOLD = 60; // pixels from edge to trigger scroll
const SCROLL_MAX_SPEED = 15; // max pixels per frame

// Custom hook for auto-scroll during drag
const useDragAutoScroll = (viewportRef: React.RefObject<HTMLDivElement | null>) => {
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    let scrollSpeed = 0;

    const scroll = () => {
      if (scrollSpeed !== 0) {
        viewport.scrollTop += scrollSpeed;
        rafRef.current = requestAnimationFrame(scroll);
      } else {
        rafRef.current = null;
      }
    };

    const handleDragOver = (e: DragEvent) => {
      const rect = viewport.getBoundingClientRect();
      const y = e.clientY;
      const distanceFromTop = y - rect.top;
      const distanceFromBottom = rect.bottom - y;

      if (distanceFromTop < SCROLL_EDGE_THRESHOLD) {
        // Accelerate based on proximity to edge
        const ratio = 1 - distanceFromTop / SCROLL_EDGE_THRESHOLD;
        scrollSpeed = -Math.round(SCROLL_MAX_SPEED * ratio);
        if (!rafRef.current) rafRef.current = requestAnimationFrame(scroll);
      } else if (distanceFromBottom < SCROLL_EDGE_THRESHOLD) {
        const ratio = 1 - distanceFromBottom / SCROLL_EDGE_THRESHOLD;
        scrollSpeed = Math.round(SCROLL_MAX_SPEED * ratio);
        if (!rafRef.current) rafRef.current = requestAnimationFrame(scroll);
      } else {
        scrollSpeed = 0;
      }
    };

    const stopScroll = () => {
      scrollSpeed = 0;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    viewport.addEventListener('dragover', handleDragOver);
    viewport.addEventListener('dragend', stopScroll);
    viewport.addEventListener('drop', stopScroll);

    return () => {
      viewport.removeEventListener('dragover', handleDragOver);
      viewport.removeEventListener('dragend', stopScroll);
      viewport.removeEventListener('drop', stopScroll);
      stopScroll();
    };
  }, [viewportRef]);
};

// 清除「从模板新增表」从源模板复制来的模板标识(issue #165):复制流程会把源模板的
// description(SINGLE_TABLE_TEMPLATE_MARK)一并拷来,而这是实际工作表、不能带标识。
// 重试吸收瞬时失败;彻底失败则回滚(删掉刚建的表)并抛错 —— 保证「要么得到干净工作表、
// 要么无残留」,绝不让带标识的脏表泄漏进模板判定。
const TEMPLATE_MARK_CLEAR_RETRY = 3;

const clearInheritedTemplateMark = async (
  baseId: string,
  node: IBaseNodeVo,
  deleteNode: (nodeId: string) => Promise<unknown>
) => {
  for (let attempt = 1; attempt <= TEMPLATE_MARK_CLEAR_RETRY; attempt++) {
    try {
      await updateTableDescription(baseId, node.resourceId, { description: null });
      return;
    } catch (error) {
      if (attempt < TEMPLATE_MARK_CLEAR_RETRY) {
        continue;
      }
      await deleteNode(node.id).catch(() => undefined);
      throw error;
    }
  }
};

type TreeMode = 'view' | 'edit';

interface IBaseNodeTreeProps {
  mode?: TreeMode;
  emptyText?: string;
  skeleton?: React.ReactNode;
  onPrimaryAction?: (item: ItemInstance<TreeItemData>) => void;
}

export const BaseNodeTree = (props: IBaseNodeTreeProps) => {
  const { mode = 'edit', emptyText, onPrimaryAction } = props;
  const isEditMode = mode === 'edit';
  const queryClient = useQueryClient();
  const { confirm: confirmModal } = useConfirm();
  const { t, i18n } = useTranslation(['common', 'table']);
  const { t: tTable } = useTranslation('table');
  const singleTableTemplateText = i18n.language.startsWith('zh')
    ? {
        title: '单表模板',
        description: '此处为模板表，仅用于编辑模板表头，无法用于后续统计。',
        defaultName: '新模板',
        newTemplate: '新增模板',
        empty: '暂无模板',
        addDefaultTemplate: '添加默认模板',
        newTemplateHint: '新增空白模板',
        addDefaultTemplateHint: '添加默认模板',
        openTemplateHint: '打开模板',
        saveRenameHint: '保存模板名称',
        cancelRenameHint: '取消重命名',
        renameTemplateHint: '重命名模板',
        duplicateTemplateHint: '复制模板',
        createTableFromTemplateHint: '从模板新增表',
        updateTableFromTemplateHint: '模板更新',
        deleteTemplateHint: '删除模板',
      }
    : {
        title: 'Single-table templates',
        description:
          'Templates here are only for editing table headers and cannot be used for later statistics.',
        defaultName: 'New template',
        newTemplate: 'New template',
        empty: 'No templates yet',
        addDefaultTemplate: 'Add default template',
        newTemplateHint: 'Create blank template',
        addDefaultTemplateHint: 'Add default template',
        openTemplateHint: 'Open template',
        saveRenameHint: 'Save template name',
        cancelRenameHint: 'Cancel rename',
        renameTemplateHint: 'Rename template',
        duplicateTemplateHint: 'Duplicate template',
        createTableFromTemplateHint: 'Create table from template',
        updateTableFromTemplateHint: 'Update from template',
        deleteTemplateHint: 'Delete template',
      };
  const baseId = useBaseId() as string;
  // 空间页 BaseList 复用本组件时没有 BaseContext,base 可能为 undefined——不能用 useBase() 的非空断言。
  const { base } = useContext(BaseContext);
  const spaceId = base?.spaceId;
  const router = useRouter();
  const baseResource = useBaseResource();
  const { highlightedTableId } = useGridSearchStore();
  const { hrefMap: tableHrefMap, viewIdMap: tableViewIdsMap } = useTableHref();
  const permission = useBasePermission();
  const { aiChat: aiChatEnabled } = useDisableAIAction();
  const { disallowDashboard } = useSetting();
  const pinMap = usePinMap();
  const isCommunity = useIsCommunity();
  const shareUrlPrefix = useShareUrlPrefix();
  const canCreateTable = Boolean(permission?.['table|create']);
  const canCreateDashboard = Boolean(permission?.['base|update'] && !disallowDashboard);
  const canCreateWorkflow = !isCommunity && Boolean(permission?.['automation|create']);
  const canCreateApp = !isCommunity && Boolean(aiChatEnabled && permission?.['app|create']);
  const canCreateFolder = Boolean(permission?.['base|update']);
  const canUpdateTable = Boolean(permission?.['table|update']);
  const canDeleteTable = Boolean(permission?.['table|delete']);

  const canCreateResource =
    isEditMode &&
    Boolean(
      canCreateTable || canCreateDashboard || canCreateWorkflow || canCreateApp || canCreateFolder
    );
  const canMoveNode = isEditMode && Boolean(permission?.['base|update']);
  const { sharedNodeIds } = useSharedNodeIds();

  const { isLoading, invalidateMenu, maxFolderDepth, treeItems, setTreeItems } =
    useBaseNodeContext();
  const fieldRos = useDefaultFields();
  const tables = useTables();
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    nodeId: string;
    resourceType: BaseNodeResourceType;
    resourceId: string;
  } | null>(null);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const draggedItemsRef = useRef<ItemInstance<TreeItemData>[]>([]);
  const treeItemsRef = useRef(treeItems);
  const viewportRef = useRef<HTMLDivElement>(null);
  const focusedNodeIdRef = useRef<string | null>(null);
  const autoCreateDefaultTemplateStateRef = useRef<'idle' | 'pending' | 'done'>('idle');
  const [selectedItems, setSelectedItems] = useState<string[]>([]);
  const [editingTemplateNodeId, setEditingTemplateNodeId] = useState<string | null>(null);
  const [editingTemplateName, setEditingTemplateName] = useState('');
  const [expandedItemsMap, setExpandedItemsMap] = useLocalStorage<Record<string, string[]>>(
    LocalStorageKeys.BaseNodeTreeExpandedItems,
    {}
  );
  const [expandedItems, setExpandedItems] = useState<string[]>(expandedItemsMap?.[baseId] ?? []);
  useEffect(() => {
    setExpandedItemsMap((prev) => {
      return {
        ...prev,
        [baseId]: expandedItems,
      };
    });
  }, [expandedItems, baseId, setExpandedItemsMap]);

  const getItemUrl = useCallback(
    (item: ItemInstance<TreeItemData>): string | null => {
      const node = item.getItemData();
      const { resourceType, resourceId } = node;

      if (resourceType === BaseNodeResourceType.Table) {
        const url = tableHrefMap[resourceId];
        if (url) return url;
      }

      const urlObj = getNodeUrl({
        baseId,
        resourceType,
        resourceId,
        urlPrefix: shareUrlPrefix,
      });
      return urlObj?.pathname ?? null;
    },
    [baseId, tableHrefMap, shareUrlPrefix]
  );

  const handleModifierClick = useCallback(
    (e: React.MouseEvent, item: ItemInstance<TreeItemData>) => {
      // Check for Cmd (Mac) or Ctrl (Windows/Linux)
      if (e.metaKey || e.ctrlKey) {
        const url = getItemUrl(item);
        if (url) {
          e.preventDefault();
          e.stopPropagation();
          window.open(url, '_blank');
        }
      }
    },
    [getItemUrl]
  );

  const handlePrimaryAction = useCallback(
    (item: ItemInstance<TreeItemData>) => {
      if (onPrimaryAction) {
        onPrimaryAction(item);
        return;
      }
      const node = item.getItemData();
      const { resourceType, resourceId } = node;
      // Share pages need full navigation (no shallow) so getServerSideProps runs
      const isSharePage = Boolean(shareUrlPrefix);
      if (resourceType === BaseNodeResourceType.Table) {
        const viewId = tableViewIdsMap[resourceId];
        const url = tableHrefMap[resourceId];
        if (url) {
          router.push({ pathname: url }, undefined, {
            shallow: !isSharePage && Boolean(viewId),
          });
          return;
        }
      }

      const url = getNodeUrl({
        baseId,
        resourceType,
        resourceId,
        urlPrefix: shareUrlPrefix,
      });
      if (!url) return;
      router.push(url, undefined, {
        shallow: !isSharePage,
      });
    },
    [baseId, router, tableHrefMap, tableViewIdsMap, onPrimaryAction, shareUrlPrefix]
  );

  const handleDrop = (items: ItemInstance<TreeItemData>[], target: DragTarget<TreeItemData>) => {
    const handler = createOnDropHandler<TreeItemData>((parentItem, newChildrenIds) => {
      setTreeItems((prevItems) => ({
        ...prevItems,
        [parentItem.getId()]: {
          ...prevItems[parentItem.getId()],
          children: newChildrenIds,
        },
      }));

      if (draggedItemsRef.current.length > 0) {
        const draggedItem = draggedItemsRef.current[0];
        const draggedNodeId = draggedItem.getId();
        const newIndex = newChildrenIds.indexOf(draggedNodeId);

        if (newIndex !== -1) {
          const parentId = parentItem.getId() === ROOT_ID ? null : parentItem.getId();
          let anchorId: string | undefined;
          let position: 'before' | 'after' | undefined;

          if (newIndex > 0 && newChildrenIds[newIndex - 1]) {
            anchorId = newChildrenIds[newIndex - 1];
            position = 'after';
          } else if (newChildrenIds[newIndex + 1]) {
            anchorId = newChildrenIds[newIndex + 1];
            position = 'before';
          }
          curdHooks.moveNode(draggedNodeId, {
            parentId: anchorId ? undefined : parentId,
            anchorId,
            position,
          });
        }
      }
    });
    if (!canMoveNode) return Promise.resolve();
    draggedItemsRef.current = items;
    return handler(items, target);
  };

  const tree = useTree<TreeItemData>({
    state: {
      selectedItems,
      expandedItems,
    },
    setSelectedItems,
    setExpandedItems,
    rootItemId: ROOT_ID,
    indent: INDENTATION_WIDTH,
    dataLoader: {
      getItem: (itemId) => treeItemsRef.current[itemId] ?? {},
      getChildren: (itemId) => treeItemsRef.current[itemId]?.children ?? [],
    },
    getItemName: (item) => getNodeName(item.getItemData()),
    isItemFolder: (item) => item.getItemData().resourceType === BaseNodeResourceType.Folder,
    canReorder: true,
    canDrag: () => !editingNodeId,
    canDrop: (items, target) => {
      // Basic validation
      if (editingNodeId || !canMoveNode || items.length !== 1) return false;

      const isDraggingFolder = items[0].isFolder();
      const isReordering = 'childIndex' in target;

      // === Non-folder items ===
      if (!isDraggingFolder) {
        // Reorder: ✅ allowed at any level
        if (isReordering) return true;
        // Drop into folder: ✅ | Drop into non-folder: ❌
        return target.item.isFolder();
      }

      // === Folder items ===
      const subtreeDepth = getMaxFolderSubtreeDepth(items[0].getId(), treeItemsRef.current);

      if (isReordering) {
        return target.dragLineLevel + subtreeDepth < maxFolderDepth;
      }

      return (
        target.item.isFolder() && getItemLevel(target.item) + subtreeDepth < maxFolderDepth - 1
      );
    },
    onDrop: handleDrop,
    onPrimaryAction: handlePrimaryAction,
    features: [
      syncDataLoaderFeature,
      selectionFeature,
      hotkeysCoreFeature,
      dragAndDropFeature,
      keyboardDragAndDropFeature,
    ],
  });

  const createSuccefulyCallback = useCallback(
    (node: IBaseNodeVo) => {
      const { resourceType, resourceId, parentId, resourceMeta } = node;
      const viewId =
        resourceType === BaseNodeResourceType.Table ? resourceMeta?.defaultViewId : undefined;
      const parentItem = parentId ? treeItemsRef.current[parentId] : null;

      const url = getNodeUrl({
        baseId,
        resourceType,
        resourceId,
        viewId,
        urlPrefix: shareUrlPrefix,
      });
      if (url) {
        if (resourceType === BaseNodeResourceType.Table) {
          router.push(url, undefined, { shallow: Boolean(viewId) });
        } else {
          router.push(url, undefined, { shallow: true });
        }
      }

      if (parentItem && parentItem.resourceType === BaseNodeResourceType.Folder) {
        setExpandedItems((prev) => [...(prev ?? []), parentItem.id]);
      }
      setSelectedItems([node.id]);
    },
    [baseId, router, setExpandedItems, setSelectedItems, shareUrlPrefix]
  );

  const updateSuccefulyCallback = useCallback(
    (node: IBaseNodeVo) => {
      const { resourceType, resourceId } = node;
      switch (resourceType) {
        case BaseNodeResourceType.Dashboard:
          queryClient.invalidateQueries({ queryKey: ReactQueryKeys.getDashboard(resourceId) });
          break;
        case BaseNodeResourceType.Workflow:
          queryClient.invalidateQueries({
            queryKey: ReactQueryKeys.workflowItem(baseId, resourceId),
          });
          break;
        case BaseNodeResourceType.App:
          queryClient.invalidateQueries({ queryKey: ReactQueryKeys.getApp(baseId, resourceId) });
          break;
      }
    },
    [baseId, queryClient]
  );

  const getAllParentIds = useCallback((nodeId: string) => {
    const parentIds: string[] = [];
    let parentId = treeItemsRef.current[nodeId]?.parentId;
    while (parentId) {
      parentIds.push(parentId);
      parentId = treeItemsRef.current[parentId]?.parentId;
    }
    return parentIds;
  }, []);

  const curdHooks = useBaseNodeCrud({
    onCreateSuccess: createSuccefulyCallback,
    onUpdateSuccess: updateSuccefulyCallback,
  });

  const singleTableTemplateFolder = useMemo(
    () => getSingleTableTemplateFolder(treeItems),
    [treeItems]
  );
  const singleTableTemplates = useMemo(() => getSingleTableTemplateItems(treeItems), [treeItems]);
  const hasDefaultProductionTemplate = useMemo(
    () =>
      singleTableTemplates.some((template) => template.name === DEFAULT_PRODUCTION_TEMPLATE_NAME),
    [singleTableTemplates]
  );
  const hasDefaultPriceListTemplate = useMemo(
    () =>
      singleTableTemplates.some((template) => template.name === DEFAULT_PRICE_LIST_TEMPLATE_NAME),
    [singleTableTemplates]
  );
  const hasDefaultPriceListTable = useMemo(
    () => tables.some((table) => table.name === DEFAULT_PRICE_LIST_TABLE_NAME),
    [tables]
  );
  // 清算空间的默认配置是否齐全(issue #145 D3):价目模板在文件夹 + 可见价目表都在。
  const hasSettlementDefaults = useMemo(
    () => hasDefaultPriceListTable && hasDefaultPriceListTemplate,
    [hasDefaultPriceListTable, hasDefaultPriceListTemplate]
  );
  // 「添加默认模板」下拉候选(issue #145 图一):只列还没加入模板文件夹的内置模板。
  const missingBuiltinTemplates = useMemo(
    () =>
      BUILTIN_SINGLE_TABLE_TEMPLATES.filter((template) =>
        template.key === 'production' ? !hasDefaultProductionTemplate : !hasDefaultPriceListTemplate
      ),
    [hasDefaultPriceListTemplate, hasDefaultProductionTemplate]
  );
  const hiddenTemplateNodeIds = useMemo(() => {
    const folderId = singleTableTemplateFolder?.id;
    if (!folderId) {
      return new Set<string>();
    }

    const hiddenIds = new Set<string>();
    const stack = [folderId];
    while (stack.length) {
      const nodeId = stack.pop();
      if (!nodeId || hiddenIds.has(nodeId)) {
        continue;
      }
      hiddenIds.add(nodeId);
      const node = treeItems[nodeId];
      node?.children?.forEach((childId) => stack.push(childId));
    }

    return hiddenIds;
  }, [singleTableTemplateFolder?.id, treeItems]);
  const autoAddDefaultTemplateQuery = router.query[AUTO_ADD_DEFAULT_TEMPLATE_QUERY_KEY];
  const shouldAutoAddDefaultTemplate = Array.isArray(autoAddDefaultTemplateQuery)
    ? autoAddDefaultTemplateQuery.includes('1') || autoAddDefaultTemplateQuery.includes('true')
    : autoAddDefaultTemplateQuery === '1' || autoAddDefaultTemplateQuery === 'true';
  // 清算空间的默认模板换成「价目表」(issue #113),按空间名前缀分流;仅 auto-add 且有 base 上下文时才取空间信息。
  const { data: templateSpace } = useQuery({
    queryKey: ReactQueryKeys.space(spaceId ?? ''),
    queryFn: () => getSpaceById(spaceId as string).then((res) => res.data),
    enabled: shouldAutoAddDefaultTemplate && Boolean(spaceId),
  });

  const openTableResource = useCallback(
    (tableId: string) => {
      const viewId = tableViewIdsMap[tableId];
      const url = tableHrefMap[tableId];
      if (!url) {
        return;
      }

      router.push({ pathname: url }, undefined, {
        shallow: Boolean(viewId),
      });
    },
    [router, tableHrefMap, tableViewIdsMap]
  );

  const createTemplateNodeSilently = useCallback(
    async (params: Parameters<typeof curdHooks.createNode>[0]) => {
      const { name: rawName, parentId: rawParentId } = params;
      const parentId = cleanParentId(rawParentId);
      const name = rawName ?? t('common:untitled');
      const nodes = Object.values(treeItemsRef.current);
      const node = await createBaseNode(baseId, {
        ...params,
        parentId,
        name: getUniqName(
          name,
          nodes.map((node) => getNodeName(node))
        ),
      }).then((res) => res.data);

      invalidateMenu();
      return node;
    },
    [baseId, invalidateMenu, t]
  );

  const ensureSingleTableTemplateFolder = useCallback(
    async (silent?: boolean) => {
      const existingFolder = getSingleTableTemplateFolder(treeItemsRef.current);
      if (existingFolder) {
        return existingFolder;
      }

      const createNodeFn = silent ? createTemplateNodeSilently : curdHooks.createNode;

      return await createNodeFn({
        resourceType: BaseNodeResourceType.Folder,
        parentId: ROOT_ID,
        name: SINGLE_TABLE_TEMPLATE_FOLDER_NAME,
      });
    },
    [createTemplateNodeSilently, curdHooks]
  );

  const createSingleTableTemplate = useCallback(async () => {
    const folder = await ensureSingleTableTemplateFolder();
    if (!folder) {
      return;
    }

    await curdHooks.createNode({
      resourceType: BaseNodeResourceType.Table,
      parentId: folder.id,
      fields: fieldRos,
      views: [{ name: tTable('view.category.table'), type: ViewType.Grid }],
      name: singleTableTemplateText.defaultName,
      description: SINGLE_TABLE_TEMPLATE_MARK,
    });
  }, [
    curdHooks,
    ensureSingleTableTemplateFolder,
    fieldRos,
    singleTableTemplateText.defaultName,
    tTable,
  ]);

  const applyProductionTemplateFreeze = useCallback(async (node: IBaseNodeVo) => {
    if (node.resourceType !== BaseNodeResourceType.Table) {
      return;
    }

    const viewId = node.resourceMeta?.defaultViewId;
    if (!viewId) {
      return;
    }

    const { data: fields } = await getFields(node.resourceId);
    const frozenField = fields.find(
      (field) => field.name === PRODUCTION_TEMPLATE_FROZEN_FIELD_NAME
    );
    if (!frozenField) {
      return;
    }

    await updateViewOptions(node.resourceId, viewId, {
      options: {
        frozenFieldId: frozenField.id,
        frozenColumnCount: PRODUCTION_TEMPLATE_FROZEN_COLUMN_COUNT,
      },
    });
  }, []);

  const createDefaultProductionTemplate = useCallback(
    async (silent?: boolean) => {
      const folder = await ensureSingleTableTemplateFolder(silent);
      if (!folder) {
        return;
      }

      const createNodeFn = silent ? createTemplateNodeSilently : curdHooks.createNode;

      const templateNode = await createNodeFn({
        resourceType: BaseNodeResourceType.Table,
        parentId: folder.id,
        fields: buildProductionTemplateFields(),
        views: buildProductionTemplateViews(tTable('view.category.table')),
        name: DEFAULT_PRODUCTION_TEMPLATE_NAME,
        description: SINGLE_TABLE_TEMPLATE_MARK,
      });
      await applyProductionTemplateFreeze(templateNode);
    },
    [
      applyProductionTemplateFreeze,
      createTemplateNodeSilently,
      curdHooks,
      ensureSingleTableTemplateFolder,
      tTable,
    ]
  );

  // 清算空间可见「价目表」:建在 Base 根节点(财务在此维护实际价格)。
  const createDefaultPriceListTable = useCallback(async () => {
    await createTemplateNodeSilently({
      resourceType: BaseNodeResourceType.Table,
      parentId: ROOT_ID,
      fields: buildPriceListTemplateFields(),
      views: [{ name: tTable('view.category.table'), type: ViewType.Grid }],
      name: DEFAULT_PRICE_LIST_TABLE_NAME,
    });
  }, [createTemplateNodeSilently, tTable]);

  // 「价目模板」入模板文件夹(issue #145 图一):与制片模板并列的内置单表模板。
  const createDefaultPriceListTemplate = useCallback(
    async (silent?: boolean) => {
      const folder = await ensureSingleTableTemplateFolder(silent);
      if (!folder) {
        return;
      }
      const createNodeFn = silent ? createTemplateNodeSilently : curdHooks.createNode;
      await createNodeFn({
        resourceType: BaseNodeResourceType.Table,
        parentId: folder.id,
        fields: buildPriceListTemplateFields(),
        views: [{ name: tTable('view.category.table'), type: ViewType.Grid }],
        name: DEFAULT_PRICE_LIST_TEMPLATE_NAME,
        description: SINGLE_TABLE_TEMPLATE_MARK,
      });
    },
    [createTemplateNodeSilently, curdHooks, ensureSingleTableTemplateFolder, tTable]
  );

  // 「添加默认模板」下拉的分发(issue #145 图一):按内置模板注册表路由。
  const addBuiltinTemplateToFolder = useCallback(
    async (template: IBuiltinSingleTableTemplate) => {
      if (template.key === 'production') {
        await createDefaultProductionTemplate();
        return;
      }
      await createDefaultPriceListTemplate();
    },
    [createDefaultPriceListTemplate, createDefaultProductionTemplate]
  );

  // 清算空间默认配置补齐(issue #145 D3):缺什么补什么,幂等。
  const createSettlementDefaults = useCallback(async () => {
    if (!hasDefaultPriceListTemplate) {
      await createDefaultPriceListTemplate(true);
    }
    if (!hasDefaultPriceListTable) {
      await createDefaultPriceListTable();
    }
  }, [
    createDefaultPriceListTable,
    createDefaultPriceListTemplate,
    hasDefaultPriceListTable,
    hasDefaultPriceListTemplate,
  ]);

  // 「从模板新增表」的内置模板路径(issue #145 图二):直接按内置字段定义建实际表。
  const createTableFromBuiltinTemplate = useCallback(
    async (template: IBuiltinSingleTableTemplate) => {
      // 制片模板的冻结列由下方 applyProductionTemplateFreeze 单独处理,建表统一用 Grid 视图。
      const node = await curdHooks.createNode({
        resourceType: BaseNodeResourceType.Table,
        parentId: cleanParentId(ROOT_ID),
        fields: template.buildFields(),
        views: [{ name: tTable('view.category.table'), type: ViewType.Grid }],
        name: getUniqName(
          template.createdTableName,
          tables.map((table) => table.name)
        ),
      });
      if (template.key === 'production' && node) {
        await applyProductionTemplateFreeze(node);
      }
    },
    [applyProductionTemplateFreeze, curdHooks, tTable, tables]
  );

  useEffect(() => {
    if (!shouldAutoAddDefaultTemplate || isLoading || !canCreateTable) {
      return;
    }

    // 空间信息拿到前不动作,避免在清算空间误建制片模板。
    if (!templateSpace) {
      return;
    }
    const isSettlementSpace = templateSpace.name?.startsWith(SETTLEMENT_SPACE_NAME_PREFIX);
    // 清算空间(issue #145 D3):价目模板入模板文件夹 + 可见价目表,两者齐全才算完成。
    const hasDefaultTemplate = isSettlementSpace
      ? hasSettlementDefaults
      : hasDefaultProductionTemplate;

    if (hasDefaultTemplate) {
      autoCreateDefaultTemplateStateRef.current = 'done';
      return;
    }

    if (autoCreateDefaultTemplateStateRef.current !== 'idle') {
      return;
    }

    autoCreateDefaultTemplateStateRef.current = 'pending';
    const createDefaultTemplate = isSettlementSpace
      ? createSettlementDefaults
      : () => createDefaultProductionTemplate(true);
    void createDefaultTemplate()
      .then(() => {
        autoCreateDefaultTemplateStateRef.current = 'done';
      })
      .catch(() => {
        autoCreateDefaultTemplateStateRef.current = 'idle';
      });
  }, [
    canCreateTable,
    createDefaultProductionTemplate,
    createSettlementDefaults,
    hasDefaultProductionTemplate,
    hasSettlementDefaults,
    isLoading,
    shouldAutoAddDefaultTemplate,
    templateSpace,
  ]);

  const createTableFromSingleTemplate = useCallback(
    async (template: (typeof singleTableTemplates)[number]) => {
      const duplicatedNode = await curdHooks.duplicateNode(template.nodeId, {
        name: getUniqName(
          template.name,
          tables.map((table) => table.name)
        ),
        includeRecords: false,
      });

      const movedNode =
        duplicatedNode.parentId === singleTableTemplateFolder?.id
          ? await curdHooks.moveNode(duplicatedNode.id, { parentId: null })
          : duplicatedNode;

      // 「从模板新增表」建的是实际工作表:清掉复制流程从源模板带来的标识,否则会被
      // getTemplateTableIds 的标识口径误判成模板、从单价来源等下拉里消失(issue #165)。
      // 清除失败会重试,彻底失败则回滚删表并抛错,保证不留带标识的脏表。
      // 对照:侧栏「复制模板」产物仍是模板、留文件夹内,保留标识(见 duplicateSingleTableTemplate)。
      await clearInheritedTemplateMark(baseId, movedNode, (nodeId) => curdHooks.deleteNode(nodeId));

      createSuccefulyCallback(movedNode);
    },
    [baseId, createSuccefulyCallback, curdHooks, singleTableTemplateFolder?.id, tables]
  );

  // 「复制模板」:产物仍是模板、留在文件夹内,标识无需显式写 —— 后端 duplicate 会连源模板的
  // description(SINGLE_TABLE_TEMPLATE_MARK)一并拷来,且副本不移出文件夹,位置口径也兜得住(双重保底)。
  // 与 createTableFromSingleTemplate(「从模板新增表」产物是工作表、须清标识)刚好相反,勿混淆(issue #165)。
  const duplicateSingleTableTemplate = useCallback(
    async (template: (typeof singleTableTemplates)[number]) => {
      await curdHooks.duplicateNode(template.nodeId, {
        name: getUniqName(
          template.name,
          singleTableTemplates.map((item) => item.name)
        ),
        includeRecords: false,
      });
    },
    [curdHooks, singleTableTemplates]
  );

  const startRenameTemplate = useCallback((template: (typeof singleTableTemplates)[number]) => {
    setEditingTemplateNodeId(template.nodeId);
    setEditingTemplateName(template.name);
  }, []);

  const cancelRenameTemplate = useCallback(() => {
    setEditingTemplateNodeId(null);
    setEditingTemplateName('');
  }, []);

  const submitRenameTemplate = useCallback(async () => {
    if (!editingTemplateNodeId) {
      return;
    }

    const nextName = editingTemplateName.trim();
    const currentTemplate = singleTableTemplates.find(
      (template) => template.nodeId === editingTemplateNodeId
    );

    if (nextName && currentTemplate && nextName !== currentTemplate.name) {
      await curdHooks.updateNode(editingTemplateNodeId, { name: nextName });
    }

    cancelRenameTemplate();
  }, [
    cancelRenameTemplate,
    curdHooks,
    editingTemplateName,
    editingTemplateNodeId,
    singleTableTemplates,
  ]);

  const deleteTemplate = useCallback(
    async (template: (typeof singleTableTemplates)[number]) => {
      const confirmed = await confirmModal({
        title: `${t('actions.delete')} ${t('noun.table').toLowerCase()}`,
        description: t('actions.deleteTip', {
          name: template.name,
        }),
        confirmText: t('trash.addToTrash'),
        cancelText: t('actions.cancel'),
        confirmButtonVariant: 'default',
      });

      if (!confirmed) {
        return;
      }

      if (editingTemplateNodeId === template.nodeId) {
        cancelRenameTemplate();
      }

      await curdHooks.deleteNode(template.nodeId, false);
    },
    [cancelRenameTemplate, confirmModal, curdHooks, editingTemplateNodeId, singleTableTemplates, t]
  );

  useEffect(() => {
    treeItemsRef.current = treeItems;
  }, [treeItems]);

  const currentResourceId = useMemo(() => {
    switch (baseResource.resourceType) {
      case BaseNodeResourceType.Table:
        return baseResource.tableId;
      case BaseNodeResourceType.Dashboard:
        return baseResource.dashboardId;
      case BaseNodeResourceType.Workflow:
        return baseResource.workflowId;
      case BaseNodeResourceType.App:
        return baseResource.appId;
      default:
        return undefined;
    }
  }, [baseResource]);

  const currentRouteNodeId = useMemo(() => {
    const nodes = Object.values(treeItems);
    const { resourceType } = baseResource;
    return (
      nodes.find(
        (node) => node.resourceType === resourceType && node.resourceId === currentResourceId
      )?.id ?? null
    );
  }, [treeItems, baseResource, currentResourceId]);

  useEffect(() => {
    if (Object.keys(treeItems).length === 0) return;
    if (!currentRouteNodeId) {
      setSelectedItems([]);
      return;
    }

    const parentIds = getAllParentIds(currentRouteNodeId);
    if (parentIds.length > 0) {
      setExpandedItems((prev) => [...new Set([...(prev ?? []), ...parentIds])]);
    }
    setSelectedItems([currentRouteNodeId]);
  }, [treeItems, currentRouteNodeId, getAllParentIds, setExpandedItems, setSelectedItems]);

  useEffect(() => {
    if (Object.keys(treeItems).length === 0) return;
    if (selectedItems.length === 0) {
      focusedNodeIdRef.current = null;
      return;
    }
    const currentId = selectedItems[0];
    if (focusedNodeIdRef.current === currentId) return;
    const focusItem = tree.getItemInstance(currentId);
    if (!focusItem) return;

    focusItem.setFocused();
    focusedNodeIdRef.current = currentId;

    const draggedNodeId = draggedItemsRef.current[0]?.getId();
    if (!draggedNodeId) {
      focusItem.scrollTo({ block: 'nearest', inline: 'nearest' });
      return;
    }

    const isCurrentRouteNode = currentId === currentRouteNodeId;
    if (draggedNodeId !== currentId || isCurrentRouteNode) {
      draggedItemsRef.current = [];
    }
  }, [currentRouteNodeId, selectedItems, tree, treeItems]);

  useEffect(() => {
    if (!highlightedTableId || Object.keys(treeItems).length === 0) return;
    const node = Object.values(treeItems).find(
      (n) => n.resourceType === BaseNodeResourceType.Table && n.resourceId === highlightedTableId
    );
    if (!node) return;
    const parentIds = getAllParentIds(node.id);
    if (parentIds.length > 0) {
      setExpandedItems((prev) => [...new Set([...(prev ?? []), ...parentIds])]);
    }
    const raf = requestAnimationFrame(() => {
      const item = tree.getItemInstance(node.id);
      item?.scrollTo({ block: 'nearest', inline: 'nearest' });
    });
    return () => cancelAnimationFrame(raf);
  }, [highlightedTableId, treeItems, tree, getAllParentIds, setExpandedItems]);

  useEffect(() => {
    if (isLoading) return;
    tree.rebuildTree();
  }, [tree, treeItems, isLoading]);

  useEffect(() => {
    let timeout: NodeJS.Timeout | null = null;
    if (editingNodeId) {
      timeout = setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
        }
      }, 200);
    }
    return () => {
      if (timeout) {
        clearTimeout(timeout);
      }
    };
  }, [editingNodeId]);

  useClickAway(inputRef, () => {
    const update = (editingNodeId: string) => {
      const item = tree.getItemInstance(editingNodeId);
      if (!item) return;
      const oldVal = item?.getItemName() ?? '';
      const newVal = inputRef.current?.value ?? '';
      if (oldVal === newVal) return;
      const nodeId = item.getId();
      curdHooks.updateNode(nodeId, {
        name: newVal,
      });
    };
    if (editingNodeId) {
      update(editingNodeId);
      setEditingNodeId(null);
    }
  });

  useDragAutoScroll(viewportRef);

  if (!baseId) {
    return null;
  }

  const ItemIcon = ({ item }: { item: ItemInstance<TreeItemData> }) => {
    const nodeId = item.getId();
    const data = item.getItemData();
    if (!data) return null;
    const IconComponent = BaseNodeResourceIconMap[data.resourceType];
    const { resourceType } = data;
    const icon = getNodeIcon(data);
    const isFolder = item.isFolder();
    if (isFolder) {
      return (
        <ChevronDownIcon className="size-4 text-muted-foreground group-aria-[expanded=false]:-rotate-90" />
      );
    }
    return (
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
      <div
        className="flex size-4 shrink-0 cursor-pointer items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {resourceType === BaseNodeResourceType.Table && (
          <EmojiPicker
            className="flex size-full items-center justify-center hover:bg-muted-foreground/60"
            onChange={(icon: string) => curdHooks.updateNode(nodeId, { icon })}
            disabled={!canUpdateTable}
          >
            {icon ? <Emoji emoji={icon} size="1rem" /> : <IconComponent className="size-full" />}
          </EmojiPicker>
        )}
        {resourceType !== BaseNodeResourceType.Table && <IconComponent className="size-full" />}
      </div>
    );
  };

  const ItemStatus = ({ item }: { item: ItemInstance<TreeItemData> }) => {
    const node = item.getItemData();
    if (!node) return null;
    const { resourceType, resourceMeta } = node;
    const isWorkflowActive =
      resourceType === BaseNodeResourceType.Workflow &&
      (resourceMeta as IBaseNodeWorkflowResourceMeta)?.isActive;
    const isAppPublished =
      resourceType === BaseNodeResourceType.App &&
      (resourceMeta as IBaseNodeAppResourceMeta)?.publicUrl;
    if (isWorkflowActive || isAppPublished) {
      return <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />;
    }
    return null;
  };

  const renderEmpty = () => {
    if (isLoading) {
      return (
        <>
          {props.skeleton ? (
            props.skeleton
          ) : (
            <div className="flex w-full flex-col gap-2 !border-none px-2">
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-full" />
              <Skeleton className="h-7 w-full" />
            </div>
          )}
        </>
      );
    } else if (emptyText) {
      return (
        <div className="flex min-h-16 w-full flex-col items-center justify-center gap-2 px-2 ">
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        </div>
      );
    }
  };

  const renderTemplateTooltip = (trigger: React.ReactNode, content: string) => {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{trigger}</TooltipTrigger>
        <TooltipContent side="top">{content}</TooltipContent>
      </Tooltip>
    );
  };

  const renderViewTree = () => {
    return (
      <ScrollArea
        viewportRef={viewportRef}
        className="flex w-full !border-none px-2 [&>[data-radix-scroll-area-viewport]>div]:!block [&>[data-radix-scroll-area-viewport]>div]:!min-w-0"
        scrollBar="none"
      >
        <Tree indent={INDENTATION_WIDTH} tree={tree} className="py-1">
          <AssistiveTreeDescription tree={tree} />
          {tree.getItems().map((item) => {
            const nodeId = item.getId();
            const node = item.getItemData();
            if (!node || Object.keys(node).length === 0) return null;
            if (hiddenTemplateNodeIds.has(nodeId)) return null;
            const { resourceType, resourceId } = node;
            const name = getNodeName(node);
            const isPinned = pinMap?.[resourceId];
            return (
              <TreeItem asChild key={nodeId} item={item}>
                <div
                  className="h-8 w-full cursor-pointer"
                  onClickCapture={(e) => handleModifierClick(e, item)}
                >
                  <TreeItemLabel className={cn('size-full min-w-0 py-0')}>
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <ItemIcon item={item} />
                      <div className="flex min-w-0 grow items-center" title={name}>
                        <span className="truncate text-left">{name}</span>
                        <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
                          <ItemStatus item={item} />
                          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events */}
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                            }}
                            className={cn('flex shrink-0 cursor-pointer items-center', {
                              'w-0 group-hover:w-auto': !isPinned,
                            })}
                          >
                            <BaseNodeStarButton
                              resourceType={resourceType}
                              resourceId={resourceId}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </TreeItemLabel>
                </div>
              </TreeItem>
            );
          })}
          <TreeDragLine />
        </Tree>
        <ScrollBar className="z-30" />
      </ScrollArea>
    );
  };

  const renderEditTree = () => {
    return (
      <ScrollArea
        viewportRef={viewportRef}
        className={cn(
          'flex w-full px-2 [&>[data-radix-scroll-area-viewport]>div]:!block [&>[data-radix-scroll-area-viewport]>div]:!min-w-0',
          {
            '!border-none': canCreateResource,
          }
        )}
        scrollBar="none"
      >
        <Tree indent={INDENTATION_WIDTH} tree={tree} className="py-1">
          <AssistiveTreeDescription tree={tree} />
          {/* eslint-disable-next-line sonarjs/cognitive-complexity */}{' '}
          {tree.getItems().map((item) => {
            const nodeId = item.getId();
            const node = item.getItemData();
            if (!node || Object.keys(node).length === 0) return null;
            if (hiddenTemplateNodeIds.has(nodeId)) return null;
            const { resourceType, resourceId } = node;
            const name = getNodeName(node);
            const isHighlighted = highlightedTableId === resourceId;
            const isPinned = pinMap?.[resourceId];
            const showShareIndicator = !shareUrlPrefix;
            const isContextMenuTarget = contextMenuOpen && contextMenu?.nodeId === nodeId;
            const tableMeta = node.resourceMeta as IBaseNodeTableResourceMeta | undefined;
            const hasLoginApps =
              resourceType === BaseNodeResourceType.Table &&
              Boolean(tableMeta?.loginApps?.length || tableMeta?.loginAppId);
            return (
              <TreeItem asChild key={nodeId} item={item}>
                <div
                  className="h-8 w-full cursor-pointer"
                  data-table-id={
                    resourceType === BaseNodeResourceType.Table ? resourceId : undefined
                  }
                  data-context-menu={isContextMenuTarget ? '' : undefined}
                  onClickCapture={(e) => handleModifierClick(e, item)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      nodeId,
                      resourceType,
                      resourceId,
                    });
                    setContextMenuOpen(true);
                  }}
                >
                  <TreeItemLabel
                    className={cn('size-full min-w-0 py-0', {
                      'bg-orange-300/40 hover:bg-orange-300/40': isHighlighted,
                      'group-has-[[data-state=open]]:bg-accent': !isHighlighted,
                      'bg-accent': isContextMenuTarget && !isHighlighted,
                    })}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      {editingNodeId === nodeId ? (
                        <Input
                          ref={inputRef}
                          type="text"
                          defaultValue={item.getItemName()}
                          className="size-full cursor-text select-text rounded-none"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const newVal = e.currentTarget.value;
                              if (newVal && newVal !== item.getItemName()) {
                                curdHooks.updateNode(nodeId, { name: newVal });
                              }
                              setEditingNodeId(null);
                            } else if (e.key === 'Escape') {
                              setEditingNodeId(null);
                            }
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                          }}
                        />
                      ) : (
                        <>
                          <ItemIcon item={item} />
                          <div className="flex min-w-0 grow items-center" title={name}>
                            <span
                              className="truncate text-left"
                              onDoubleClick={() => {
                                setEditingNodeId(nodeId);
                              }}
                            >
                              {name}
                            </span>
                            <div className="ml-auto flex shrink-0 items-center gap-1 pl-1">
                              <ItemStatus item={item} />
                            </div>
                          </div>
                          {
                            // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events
                            <div
                              onClick={(e) => {
                                e.stopPropagation();
                              }}
                              className="flex shrink-0 items-center"
                            >
                              <BaseNodeStarButton
                                resourceType={resourceType}
                                resourceId={resourceId}
                                className={cn(
                                  isPinned ? 'w-auto' : 'w-0',
                                  !isPinned && GROUP_ACTIVE_WIDTH_CLS,
                                  GROUP_ACTIVE_OPACITY_CLS
                                )}
                              />
                              <div
                                className={cn(
                                  'flex shrink-0 items-center overflow-hidden gap-1',
                                  GROUP_ACTIVE_WIDTH_CLS,
                                  isContextMenuTarget ? 'w-auto' : 'w-0'
                                )}
                              >
                                {/* {resourceType === BaseNodeResourceType.Table && (
                                  <TableTemplateUpdateDialog
                                    tableId={resourceId}
                                    tableName={name}
                                    templates={singleTableTemplates}
                                    tooltipContent={
                                      singleTableTemplateText.updateTableFromTemplateHint
                                    }
                                  >
                                    <Button
                                      variant="ghost"
                                      size="icon-xs"
                                      className="size-4 shrink-0 p-0"
                                      disabled={!singleTableTemplates.length}
                                    >
                                      <RefreshCw className="size-full" />
                                    </Button>
                                  </TableTemplateUpdateDialog>
                                )} */}
                                {canCreateResource && (
                                  <BaseNodeAddResourceButton
                                    createNode={curdHooks.createNode}
                                    parentId={nodeId === ROOT_ID ? undefined : nodeId}
                                    canCreateFolder={
                                      canCreateFolder && checkCanCreateFolder(item, maxFolderDepth)
                                    }
                                    canCreateTable={canCreateTable}
                                    canCreateDashboard={canCreateDashboard}
                                    canCreateWorkflow={canCreateWorkflow}
                                    canCreateApp={canCreateApp}
                                  >
                                    <Button
                                      variant="ghost"
                                      size="icon-xs"
                                      className="size-4 shrink-0 p-0 group-data-[folder=false]:hidden"
                                    >
                                      <AddBoldIcon className="size-full" />
                                    </Button>
                                  </BaseNodeAddResourceButton>
                                )}
                                <BaseNodeMore
                                  resourceType={resourceType}
                                  resourceId={resourceId}
                                  onRename={() => setEditingNodeId(nodeId)}
                                  onCreateSuccess={createSuccefulyCallback}
                                  onUpdateSuccess={updateSuccefulyCallback}
                                >
                                  <Button
                                    variant="ghost"
                                    size="icon-xs"
                                    className="size-4 shrink-0 p-0"
                                  >
                                    <MoreHorizontal className="size-full" />
                                  </Button>
                                </BaseNodeMore>
                              </div>
                              {!isContextMenuTarget && (
                                <>
                                  {hasLoginApps && (
                                    <span
                                      className={cn(
                                        'flex size-4 shrink-0 items-center justify-center text-muted-foreground',
                                        GROUP_ACTIVE_HIDDEN_CLS
                                      )}
                                    >
                                      <ShieldCheck className="size-3.5" />
                                    </span>
                                  )}
                                  {showShareIndicator && (
                                    <BaseNodeShareIndicator
                                      nodeId={nodeId}
                                      sharedNodeIds={sharedNodeIds}
                                      node={node}
                                      className={cn('ml-1', GROUP_ACTIVE_HIDDEN_CLS)}
                                    />
                                  )}
                                </>
                              )}
                            </div>
                          }
                        </>
                      )}
                    </div>
                  </TreeItemLabel>
                </div>
              </TreeItem>
            );
          })}
          <TreeDragLine />
        </Tree>
        {contextMenu &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              style={{
                position: 'fixed',
                left: contextMenu.x,
                top: contextMenu.y,
                width: 0,
                height: 0,
                zIndex: 50,
              }}
            >
              <BaseNodeMore
                key={`${contextMenu.nodeId}-${contextMenu.x}-${contextMenu.y}`}
                resourceType={contextMenu.resourceType}
                resourceId={contextMenu.resourceId}
                open={contextMenuOpen}
                setOpen={setContextMenuOpen}
                contentAlign="start"
                onRename={() => {
                  setEditingNodeId(contextMenu.nodeId);
                  setContextMenu(null);
                  setContextMenuOpen(false);
                }}
                onCreateSuccess={createSuccefulyCallback}
                onUpdateSuccess={updateSuccefulyCallback}
              >
                <span className="absolute size-0 overflow-hidden" />
              </BaseNodeMore>
            </div>,
            document.body
          )}
        <ScrollBar className="z-30" />
      </ScrollArea>
    );
  };

  return (
    <>
      {isEditMode && canCreateTable && (
        <TooltipProvider>
          <div className="mx-4 mb-2 mt-4 flex w-auto flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50/80 p-3">
            <div className="text-xs font-medium text-muted-foreground">
              {singleTableTemplateText.title}
            </div>
            <div className="text-xs leading-5 text-muted-foreground">
              {singleTableTemplateText.description}
            </div>
            <div className="flex gap-2">
              {renderTemplateTooltip(
                <Button
                  variant="outline"
                  size="xs"
                  className="flex-1 justify-start"
                  onClick={() => void createSingleTableTemplate()}
                >
                  <Table2 className="size-4" />
                  <span className="truncate">{singleTableTemplateText.newTemplate}</span>
                </Button>,
                singleTableTemplateText.newTemplateHint
              )}
              <AddDefaultTemplateDropdown
                label={singleTableTemplateText.addDefaultTemplate}
                missingTemplates={missingBuiltinTemplates}
                onAdd={addBuiltinTemplateToFolder}
              />
            </div>
            {singleTableTemplates.length > 0 ? (
              <div className="flex flex-col gap-1">
                {singleTableTemplates.map((template) => (
                  <div key={template.nodeId} className="flex items-center gap-1">
                    {editingTemplateNodeId === template.nodeId ? (
                      <div className="flex h-7 flex-1 items-center gap-1 rounded-md border bg-background px-2">
                        <Table2 className="size-4 shrink-0 text-muted-foreground" />
                        <Input
                          value={editingTemplateName}
                          onChange={(e) => setEditingTemplateName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void submitRenameTemplate();
                            }
                            if (e.key === 'Escape') {
                              cancelRenameTemplate();
                            }
                          }}
                          autoFocus
                          className="h-6 border-0 px-0 text-xs shadow-none focus-visible:ring-0"
                        />
                      </div>
                    ) : (
                      renderTemplateTooltip(
                        <Button
                          variant="ghost"
                          size="xs"
                          className="h-7 flex-1 justify-start overflow-hidden"
                          onClick={() => openTableResource(template.resourceId)}
                        >
                          <Table2 className="size-4 shrink-0" />
                          <span className="truncate" title={template.name}>
                            {template.name}
                          </span>
                        </Button>,
                        singleTableTemplateText.openTemplateHint
                      )
                    )}
                    {editingTemplateNodeId === template.nodeId ? (
                      <>
                        {renderTemplateTooltip(
                          <Button
                            variant="outline"
                            size="icon-xs"
                            className="shrink-0"
                            onClick={() => void submitRenameTemplate()}
                          >
                            <Check className="size-3.5" />
                          </Button>,
                          singleTableTemplateText.saveRenameHint
                        )}
                        {renderTemplateTooltip(
                          <Button
                            variant="outline"
                            size="icon-xs"
                            className="shrink-0"
                            onClick={cancelRenameTemplate}
                          >
                            <X className="size-3.5" />
                          </Button>,
                          singleTableTemplateText.cancelRenameHint
                        )}
                      </>
                    ) : (
                      renderTemplateTooltip(
                        <Button
                          variant="outline"
                          size="icon-xs"
                          className="shrink-0"
                          onClick={() => startRenameTemplate(template)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>,
                        singleTableTemplateText.renameTemplateHint
                      )
                    )}
                    {renderTemplateTooltip(
                      <Button
                        variant="outline"
                        size="icon-xs"
                        className="shrink-0"
                        onClick={() => void duplicateSingleTableTemplate(template)}
                      >
                        <Copy className="size-3.5" />
                      </Button>,
                      singleTableTemplateText.duplicateTemplateHint
                    )}
                    {renderTemplateTooltip(
                      <Button
                        variant="outline"
                        size="icon-xs"
                        className="shrink-0"
                        onClick={() => void createTableFromSingleTemplate(template)}
                      >
                        <CopyPlus className="size-3.5" />
                      </Button>,
                      singleTableTemplateText.createTableFromTemplateHint
                    )}
                    {canDeleteTable &&
                      renderTemplateTooltip(
                        <Button
                          variant="outline"
                          size="icon-xs"
                          className="shrink-0"
                          onClick={() => void deleteTemplate(template)}
                        >
                          <Trash className="size-3.5" />
                        </Button>,
                        singleTableTemplateText.deleteTemplateHint
                      )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
                {singleTableTemplateText.empty}
              </div>
            )}
          </div>
        </TooltipProvider>
      )}
      {canCreateResource && (
        <div className="flex w-full flex-col px-4 pb-2 pt-4">
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="w-full">
                  <BaseNodeAddResourceButton
                    createNode={curdHooks.createNode}
                    parentId={ROOT_ID}
                    canCreateFolder={canCreateFolder}
                    canCreateTable={canCreateTable}
                    canCreateDashboard={canCreateDashboard}
                    canCreateWorkflow={canCreateWorkflow}
                    canCreateApp={canCreateApp}
                    singleTableTemplates={singleTableTemplates}
                    onCreateSingleTableTemplate={createSingleTableTemplate}
                    onCreateTableFromTemplate={createTableFromSingleTemplate}
                    onCreateTableFromBuiltinTemplate={createTableFromBuiltinTemplate}
                  >
                    <Button
                      variant={'outline'}
                      size={'xs'}
                      className="w-full"
                      disabled={!canCreateResource}
                    >
                      <AddBoldIcon className="size-4" />
                      <span className="truncate text-left">{t('common:base.createResource')}</span>
                    </Button>
                  </BaseNodeAddResourceButton>
                </span>
              </TooltipTrigger>
              {!canCreateResource && (
                <TooltipContent>{t('common:base.noPermissionToCreateResource')}</TooltipContent>
              )}
            </Tooltip>
          </TooltipProvider>
        </div>
      )}
      {Object.keys(treeItems).length === 0
        ? renderEmpty()
        : isEditMode
          ? renderEditTree()
          : renderViewTree()}
    </>
  );
};

const getItemLevel = (item: ItemInstance<TreeItemData>) => {
  const meta = item.getItemMeta();
  return meta.level;
};

const getMaxFolderSubtreeDepth = (
  itemId: string,
  treeItems: Record<string, TreeItemData>
): number => {
  const item = treeItems[itemId];
  if (!item?.children?.length) return 0;
  const folderChildren = item.children.filter(
    (childId) => treeItems[childId]?.resourceType === BaseNodeResourceType.Folder
  );
  if (folderChildren.length === 0) return 0;
  return 1 + Math.max(...folderChildren.map((id) => getMaxFolderSubtreeDepth(id, treeItems)));
};

const checkCanCreateFolder = (item: ItemInstance<TreeItemData>, maxFolderDepth: number) => {
  const level = getItemLevel(item);
  return level < maxFolderDepth - 1;
};
