import { getUniqName, ViewType } from '@teable/core';
import { FileCsv, FileExcel, Slack, Table2 } from '@teable/icons';
import type { IBaseNodeVo, ICreateBaseNodeRo } from '@teable/openapi';
import { BaseNodeResourceType, SUPPORTEDTYPE } from '@teable/openapi';
import { useTables } from '@teable/sdk';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@teable/ui-lib';
import { Button } from '@teable/ui-lib/shadcn/ui/button';
import { CopyPlus } from 'lucide-react';
import { useTranslation } from 'next-i18next';
import { useState } from 'react';
import { TableImport } from '../../import-table';
import { useDefaultFields } from '../../table-list/useAddTable';
import { BaseNodeResourceIconMap, ROOT_ID } from '../base-node/hooks';
import type { IBuiltinSingleTableTemplate, SingleTableTemplateItem } from './singleTableTemplate';
import { BUILTIN_SINGLE_TABLE_TEMPLATES } from './singleTableTemplate';

interface BaseNodeAddResourceButtonProps {
  parentId?: string;
  canCreateFolder?: boolean;
  canCreateTable?: boolean;
  canCreateDashboard?: boolean;
  canCreateWorkflow?: boolean;
  canCreateApp?: boolean;
  createNode: (params: ICreateBaseNodeRo) => Promise<IBaseNodeVo>;
  singleTableTemplates?: SingleTableTemplateItem[];
  onCreateSingleTableTemplate?: () => Promise<void>;
  onCreateTableFromTemplate?: (template: SingleTableTemplateItem) => Promise<void>;
  onCreateTableFromBuiltinTemplate?: (template: IBuiltinSingleTableTemplate) => Promise<void>;
  children: React.ReactNode;
}

export const BaseNodeAddResourceButton = (props: BaseNodeAddResourceButtonProps) => {
  const {
    createNode,
    parentId,
    canCreateFolder,
    children,
    canCreateTable,
    canCreateDashboard,
    canCreateWorkflow,
    canCreateApp,
    singleTableTemplates = [],
    onCreateTableFromBuiltinTemplate,
    onCreateSingleTableTemplate,
    onCreateTableFromTemplate,
  } = props;
  const { t, i18n } = useTranslation(['table', 'common']);
  const singleTableTemplateText = i18n.language.startsWith('zh')
    ? {
        title: '单表模板',
        newTemplate: '新增模板',
        createFromTemplate: '从模板新增表',
        empty: '暂无模板',
      }
    : {
        title: 'Single-table templates',
        newTemplate: 'New template',
        createFromTemplate: 'Create from template',
        empty: 'No templates yet',
      };
  const [tableImportdialogVisible, setTableImportdialogVisible] = useState(false);
  const [fileType, setFileType] = useState<SUPPORTEDTYPE>(SUPPORTEDTYPE.CSV);
  const importFile = (type: SUPPORTEDTYPE) => {
    setTableImportdialogVisible(true);
    setFileType(type);
  };

  const fieldRos = useDefaultFields();
  const tables = useTables();

  const SingleTableTemplateMenuItems = () => {
    if (!canCreateTable) return null;
    if (parentId && parentId !== ROOT_ID) return null;

    return (
      <>
        <DropdownMenuLabel className="px-4 text-xs font-normal text-muted-foreground">
          {singleTableTemplateText.title}
        </DropdownMenuLabel>
        <DropdownMenuItem
          onClick={() => {
            void onCreateSingleTableTemplate?.();
          }}
          className="cursor-pointer"
        >
          <Button variant="ghost" size="xs" className="h-4">
            <Table2 className="size-4" />
            {singleTableTemplateText.newTemplate}
          </Button>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <div className="flex items-center gap-2">
              <CopyPlus className="size-4" />
              <span>{singleTableTemplateText.createFromTemplate}</span>
            </div>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="max-h-72 w-64 overflow-y-auto">
            {/* issue #145 图二:文件夹内模板 + 缺席的内置模板(制片/价目)都在子菜单里 */}
            {singleTableTemplates.map((template) => (
              <DropdownMenuItem
                key={template.nodeId}
                onClick={() => {
                  void onCreateTableFromTemplate?.(template);
                }}
              >
                <span className="truncate" title={template.name}>
                  {template.name}
                </span>
              </DropdownMenuItem>
            ))}
            {BUILTIN_SINGLE_TABLE_TEMPLATES.filter(
              (builtin) =>
                !singleTableTemplates.some((template) => template.name === builtin.templateName)
            ).map((builtin) => (
              <DropdownMenuItem
                key={builtin.key}
                onClick={() => {
                  void onCreateTableFromBuiltinTemplate?.(builtin);
                }}
              >
                <span className="truncate" title={builtin.templateName}>
                  {builtin.templateName}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
      </>
    );
  };

  const AddTableMenuItems = () => {
    if (!canCreateTable) return null;
    return (
      <>
        <DropdownMenuItem
          onClick={() => {
            createNode({
              resourceType: BaseNodeResourceType.Table,
              parentId,
              fields: fieldRos,
              views: [{ name: t('view.category.table'), type: ViewType.Grid }],
              name: getUniqName(
                t('table:table.newTableLabel'),
                tables.map((table) => table.name)
              ),
            });
          }}
          className="cursor-pointer"
        >
          <Button variant="ghost" size="xs" className="h-4">
            <Table2 className="size-4" />
            {t('table.operator.createBlank')}
          </Button>
        </DropdownMenuItem>
      </>
    );
  };

  const AddResourceMenuItems = () => {
    const list: Array<{
      resourceType:
        | BaseNodeResourceType.Workflow
        | BaseNodeResourceType.App
        | BaseNodeResourceType.Dashboard
        | BaseNodeResourceType.Folder;
      label: string;
      trailingIcon?: React.ReactNode;
    }> = [];

    if (canCreateWorkflow) {
      list.push({
        resourceType: BaseNodeResourceType.Workflow,
        label: t('common:noun.newAutomation'),
        trailingIcon: <Slack className="size-4" />,
      });
    }
    if (canCreateApp) {
      list.push({
        resourceType: BaseNodeResourceType.App,
        label: t('common:noun.newApp'),
      });
    }
    if (canCreateDashboard) {
      list.push({
        resourceType: BaseNodeResourceType.Dashboard,
        label: t('common:noun.dashboard'),
      });
    }

    if (canCreateFolder) {
      list.push({
        resourceType: BaseNodeResourceType.Folder,
        label: t('common:noun.newFolder'),
      });
    }

    if (list.length === 0) {
      return null;
    }

    return list.map((item) => {
      const { resourceType, label, trailingIcon } = item;
      const IconComponent = BaseNodeResourceIconMap[resourceType];
      return (
        <DropdownMenuItem
          key={resourceType}
          className="flex cursor-pointer items-center"
          onClick={() => {
            createNode({
              resourceType,
              parentId,
              name: label,
            });
          }}
        >
          <Button variant="ghost" size="xs" className="h-4">
            <IconComponent className="size-4" />
            {label}
          </Button>
          {trailingIcon}
        </DropdownMenuItem>
      );
    });
  };

  const ImportTableMenuItems = () => {
    if (!canCreateTable) return null;
    if (parentId && parentId !== ROOT_ID) return null;
    return null;
    return (
      <>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="px-4 text-xs font-normal text-muted-foreground">
          {t('table:import.menu.addFromOtherSource')}
        </DropdownMenuLabel>
        <DropdownMenuItem className="cursor-pointer" onClick={() => importFile(SUPPORTEDTYPE.CSV)}>
          <Button variant="ghost" size="xs" className="h-4">
            <FileCsv className="size-4" />
            {t('table:import.menu.csvFile')}
          </Button>
        </DropdownMenuItem>
        <DropdownMenuItem
          className="cursor-pointer"
          onClick={() => importFile(SUPPORTEDTYPE.EXCEL)}
        >
          <Button variant="ghost" size="xs" className="h-4">
            <FileExcel className="size-4" />
            {t('table:import.menu.excelFile')}
          </Button>
        </DropdownMenuItem>
      </>
    );
  };

  return (
    <div className="flex w-full flex-col">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent className="w-64">
          <SingleTableTemplateMenuItems />
          <AddTableMenuItems />
          <AddResourceMenuItems />
          <ImportTableMenuItems />
        </DropdownMenuContent>
      </DropdownMenu>

      {tableImportdialogVisible && (
        <TableImport
          fileType={fileType}
          open={tableImportdialogVisible}
          onOpenChange={(open) => setTableImportdialogVisible(open)}
        />
      )}
    </div>
  );
};
