import { useMutation } from '@tanstack/react-query';
import { Role } from '@teable/core';
import { LayoutTemplate } from '@teable/icons';
import { axios } from '@teable/openapi';
import { useBase, useFields, useTableId } from '@teable/sdk/hooks';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { useMemo } from 'react';
import { ToolBarButton } from '../ToolBarButton';

type IInitColumnsResult = { created: string[]; skipped: string[] };

// 制片模板表的定位字段（与后端 WORK_ORDER_REQUIRED_BASE_FIELDS 同源约定）。
const REQUIRED_BASE_FIELD_NAMES = ['镜头号', '项目名', '下发日期'];
const PERSON_SUFFIX = '人员';

/**
 * 「补全模板列」：给当前制片模板表幂等补建各工序缺失的 纳期 / 产物 / 审核人员 列。
 * 调既有的 init-template-columns 接口（后端零改动），当前表即目标表。
 * 仅 Owner/Creator、且当前表符合制片模板时显示，避免污染普通表的工具栏。
 */
export const FillTemplateColumnsButton: React.FC = () => {
  const base = useBase();
  const tableId = useTableId();
  const fields = useFields({ withHidden: true, withDenied: true });
  const isOwnerOrCreator = base.role === Role.Owner || base.role === Role.Creator;

  const isProductionTable = useMemo(() => {
    const fieldNames = new Set(fields.map((field) => field.name));
    return (
      REQUIRED_BASE_FIELD_NAMES.every((name) => fieldNames.has(name)) &&
      fields.some((field) => field.name.endsWith(PERSON_SUFFIX))
    );
  }, [fields]);

  const fillMutation = useMutation({
    mutationFn: () =>
      axios
        .post<IInitColumnsResult>(`/form-submission/${base.id}/init-template-columns`, { tableId })
        .then((res) => res.data),
    onSuccess: (data) => {
      toast.success(
        data.created.length
          ? `补全模板列完成：新建 ${data.created.length} 列，已存在 ${data.skipped.length} 列`
          : '模板列已齐全，无需补全'
      );
    },
    onError: (error) => {
      toast.error(`补全模板列失败：${(error as Error).message}`);
    },
  });

  if (!tableId || !isOwnerOrCreator || !isProductionTable) {
    return null;
  }

  return (
    <ToolBarButton
      text={fillMutation.isPending ? '补全中…' : '补全模板列'}
      textClassName="@2xl/toolbar:inline"
      disabled={fillMutation.isPending}
      onClick={() => fillMutation.mutate()}
    >
      <LayoutTemplate className="size-4 shrink-0 text-sm" />
    </ToolBarButton>
  );
};
