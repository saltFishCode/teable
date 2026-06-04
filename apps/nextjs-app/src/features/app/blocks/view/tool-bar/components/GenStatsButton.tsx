import { useMutation } from '@tanstack/react-query';
import { BarChart2 } from '@teable/icons';
import { axios } from '@teable/openapi';
import { useBaseId } from '@teable/sdk';
import { Spin } from '@teable/ui-lib';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { ToolBarButton } from '../ToolBarButton';

interface IStatsSummary {
  tableId: string;
  viewId: string;
  viewName: string;
  createdFieldNames: string[];
  viewCreated: boolean;
}

export const GenStatsButton: React.FC = () => {
  const baseId = useBaseId();

  const { mutate: genStats, isPending } = useMutation({
    mutationFn: async (baseId: string) => {
      const { data } = await axios.post<IStatsSummary>(`/stats/${baseId}/internal-output`);
      return data;
    },
    onSuccess: (data) => {
      toast.success(data.viewCreated ? `已生成「${data.viewName}」` : `已刷新「${data.viewName}」`);
    },
    onError: (error: { message?: string }) => {
      toast.error(`生成失败：${error?.message ?? '未知错误'}`);
    },
  });

  return (
    <ToolBarButton
      text="生成统计表"
      textClassName="@2xl/toolbar:inline"
      disabled={isPending || !baseId}
      onClick={() => baseId && genStats(baseId)}
    >
      {isPending ? (
        <Spin className="size-4 shrink-0" />
      ) : (
        <BarChart2 className="size-4 shrink-0 text-sm" />
      )}
    </ToolBarButton>
  );
};
