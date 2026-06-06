import { AlertCircle, Database, Table2 } from '@teable/icons';
import { useBase, useTable } from '@teable/sdk';
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@teable/ui-lib';
import { Alert, AlertDescription, Input, Label, RadioGroup, RadioGroupItem } from '@teable/ui-lib/shadcn';
import { useEffect, useState } from 'react';
import { EditableSpaceSelect } from '@/features/app/blocks/space/component/EditableSpaceSelect';

interface IInternalMonthlyOutputStatsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type DestinationMode = 'newBaseInOtherSpace' | 'existingBase';

export const InternalMonthlyOutputStatsDialog: React.FC<IInternalMonthlyOutputStatsDialogProps> = ({
  open,
  onOpenChange,
}) => {
  const base = useBase();
  const table = useTable();
  const [destinationMode, setDestinationMode] = useState<DestinationMode>('newBaseInOtherSpace');
  const [targetSpaceId, setTargetSpaceId] = useState<string>('');
  const [targetBaseName, setTargetBaseName] = useState('');
  const [targetTableName, setTargetTableName] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }

    setDestinationMode('newBaseInOtherSpace');
    setTargetSpaceId('');
    setTargetBaseName(`${table?.name ?? '当前表'}统计分析`);
    setTargetTableName('内部月产量统计');
  }, [open, table?.name]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>内部月产量统计</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <Alert className="border-amber-200 bg-amber-50/80 text-amber-950">
            <AlertCircle className="size-4" />
            <AlertDescription className="space-y-2 text-sm leading-6">
              <p>当前阶段仅完成统计入口和配置骨架，尚未实现取数、聚合计算与结果写入。</p>
              <p>推荐先新建到其他空间中的独立统计库，避免当前数据库的编辑者直接看到统计分析表。</p>
            </AlertDescription>
          </Alert>

          <div className="grid gap-3 rounded-lg border p-4">
            <div className="text-sm font-medium">来源</div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-md bg-muted/50 p-3">
                <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <Database className="size-4" />
                  当前数据库
                </div>
                <div className="truncate text-sm">{base.name}</div>
              </div>
              <div className="rounded-md bg-muted/50 p-3">
                <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <Table2 className="size-4" />
                  当前表格
                </div>
                <div className="truncate text-sm">{table?.name ?? '未识别当前表格'}</div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 rounded-lg border p-4">
            <div className="text-sm font-medium">目标位置</div>
            <RadioGroup
              value={destinationMode}
              onValueChange={(value) => setDestinationMode(value as DestinationMode)}
              className="grid gap-3"
            >
              <Label
                htmlFor="stats-destination-new-base"
                className="flex cursor-pointer items-start gap-3 rounded-md border p-3"
              >
                <RadioGroupItem
                  value="newBaseInOtherSpace"
                  id="stats-destination-new-base"
                  className="mt-1"
                />
                <div className="space-y-1">
                  <div className="text-sm font-medium">新建到其他空间</div>
                  <div className="text-xs leading-5 text-muted-foreground">
                    推荐。统计分析和业务库分离，后续更容易单独授权和控制可见性。
                  </div>
                </div>
              </Label>

              <Label
                htmlFor="stats-destination-existing-base"
                className="flex cursor-not-allowed items-start gap-3 rounded-md border border-dashed p-3 opacity-60"
              >
                <RadioGroupItem
                  value="existingBase"
                  id="stats-destination-existing-base"
                  className="mt-1"
                  disabled
                />
                <div className="space-y-1">
                  <div className="text-sm font-medium">写入其他数据库</div>
                  <div className="text-xs leading-5 text-muted-foreground">
                    当前未开放。需要进一步确认目标库字段结构、节点插入位置和协作者可见性策略。
                  </div>
                </div>
              </Label>
            </RadioGroup>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label>目标空间</Label>
                <EditableSpaceSelect
                  spaceId={base.spaceId}
                  value={targetSpaceId || null}
                  onChange={setTargetSpaceId}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="stats-target-base-name">统计库名称</Label>
                <div className="relative">
                  <Database className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="stats-target-base-name"
                    className="pl-9"
                    value={targetBaseName}
                    onChange={(e) => setTargetBaseName(e.target.value)}
                    placeholder="请输入统计库名称"
                  />
                </div>
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="stats-target-table-name">统计表名称</Label>
              <Input
                id="stats-target-table-name"
                value={targetTableName}
                onChange={(e) => setTargetTableName(e.target.value)}
                placeholder="请输入统计表名称"
              />
            </div>
          </div>

          <div className="grid gap-3 rounded-lg border p-4">
            <div className="text-sm font-medium">后续实现建议</div>
            <div className="space-y-2 text-sm leading-6 text-muted-foreground">
              <p>不同统计项对应不同取数逻辑，建议用“统计适配器注册表”承载读取、聚合、建表和写入步骤。</p>
              <p>Creator 可配置项建议只开放筛选条件、目标时间范围、统计维度和命名规则，不建议直接开放任意公式模板。</p>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button disabled>生成统计表（待实现）</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
