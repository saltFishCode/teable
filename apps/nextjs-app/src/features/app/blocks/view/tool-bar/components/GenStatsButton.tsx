import { useMutation } from '@tanstack/react-query';
import { BarChart2 } from '@teable/icons';
import { axios } from '@teable/openapi';
import { useBaseId } from '@teable/sdk';
import { Spin } from '@teable/ui-lib';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { ToolBarButton } from '../ToolBarButton';

interface IBillingSummary {
  billingTableId: string;
  billingTableName: string;
  tableCreated: boolean;
  rowCount: number;
  sourceRecordCount: number;
}

export const GenStatsButton: React.FC = () => {
  const baseId = useBaseId();

  const { mutate: genBilling, isPending } = useMutation({
    mutationFn: async (baseId: string) => {
      const { data } = await axios.post<IBillingSummary>(`/stats/${baseId}/billing`);
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        data.tableCreated
          ? `已生成「${data.billingTableName}」（${data.rowCount} 行）`
          : `已刷新「${data.billingTableName}」（${data.rowCount} 行）`
      );
    },
    onError: (error: { message?: string }) => {
      toast.error(`生成失败：${error?.message ?? '未知错误'}`);
    },
  });

  return (
    <ToolBarButton
      text="生成请款表"
      textClassName="@2xl/toolbar:inline"
      disabled={isPending || !baseId}
      onClick={() => baseId && genBilling(baseId)}
    >
      {isPending ? (
        <Spin className="size-4 shrink-0" />
      ) : (
        <BarChart2 className="size-4 shrink-0 text-sm" />
      )}
    </ToolBarButton>
  );
};
