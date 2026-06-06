import { useMutation } from '@tanstack/react-query';
import { Database, Table2 } from '@teable/icons';
import { axios, getBaseList, getSpaceList, getTableList } from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk/config';
import { useBase } from '@teable/sdk';
import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@teable/ui-lib';
import {
  Alert,
  AlertDescription,
  Badge,
  Checkbox,
  Input,
  Label,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/router';
import { EditableSpaceSelect } from '@/features/app/blocks/space/component/EditableSpaceSelect';

interface IInternalMonthlyOutputStatsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ISourceTableValidationItem {
  baseId: string;
  baseName: string;
  tableId: string;
  tableName: string;
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStageCount: number;
}

interface ISourceTableItem {
  tableId: string;
  tableName: string;
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStageCount: number;
}

interface ISourceBaseItem {
  baseId: string;
  baseName: string;
  tables: ISourceTableItem[];
}

interface IInternalMonthlyOutputSummary {
  targetTableId: string;
  targetTableName: string;
  selectedTableCount: number;
  generatedRowCount: number;
  sourceRecordCount: number;
}

interface ISpaceItem {
  id: string;
  name: string;
}

interface IBaseItem {
  id: string;
  name: string;
}

export const InternalMonthlyOutputStatsDialog: React.FC<IInternalMonthlyOutputStatsDialogProps> = ({
  open,
  onOpenChange,
}) => {
  const base = useBase();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [sourceSpaceId, setSourceSpaceId] = useState<string>('');
  const [targetSpaceId, setTargetSpaceId] = useState<string>('');
  const [targetBaseId, setTargetBaseId] = useState<string>('');
  const [targetTableName, setTargetTableName] = useState('内部月产量统计');
  const [availableSpaces, setAvailableSpaces] = useState<ISpaceItem[]>([]);
  const [targetBases, setTargetBases] = useState<IBaseItem[]>([]);
  const [sourceBases, setSourceBases] = useState<ISourceBaseItem[]>([]);
  const [selectedTableKeys, setSelectedTableKeys] = useState<string[]>([]);
  const [isLoadingSources, setIsLoadingSources] = useState(false);
  const [isLoadingTargetBases, setIsLoadingTargetBases] = useState(false);

  const loadSourceTables = async (nextSourceSpaceId: string) => {
    if (!base.id || !nextSourceSpaceId) {
      setSourceBases([]);
      setSelectedTableKeys([]);
      return;
    }

    setIsLoadingSources(true);
    try {
      const { data: bases } = await getBaseList({ spaceId: nextSourceSpaceId });
      const tablesByBase = await Promise.all(
        bases.map(async (item) => ({
          baseId: item.id,
          baseName: item.name,
          tables: (await getTableList(item.id)).data,
        }))
      );

      const validationPayload = tablesByBase.flatMap((item) =>
        item.tables.map((tableItem) => ({
          baseId: item.baseId,
          tableId: tableItem.id,
        }))
      );
      const validationMap = new Map<string, ISourceTableValidationItem>();

      if (validationPayload.length > 0) {
        const { data } = await axios.post<ISourceTableValidationItem[]>(
          `/stats/${base.id}/internal-monthly-output/validate-sources`,
          {
            sourceSpaceId: nextSourceSpaceId,
            sourceTables: validationPayload,
          }
        );
        data.forEach((item) => {
          validationMap.set(`${item.baseId}:${item.tableId}`, item);
        });
      }

      setSourceBases(
        tablesByBase.map((item) => ({
          baseId: item.baseId,
          baseName: item.baseName,
          tables: item.tables.map((tableItem) => {
            const validation = validationMap.get(`${item.baseId}:${tableItem.id}`);
            return {
              tableId: tableItem.id,
              tableName: tableItem.name,
              isValid: validation?.isValid ?? false,
              missingRequiredFields: validation?.missingRequiredFields ?? ['校验结果不可用'],
              matchedStageCount: validation?.matchedStageCount ?? 0,
            };
          }),
        }))
      );
      setSelectedTableKeys([]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`加载来源表失败：${message}`);
      setSourceBases([]);
      setSelectedTableKeys([]);
    } finally {
      setIsLoadingSources(false);
    }
  };

  const loadTargetBases = async (spaceId: string) => {
    if (!spaceId) {
      setTargetBases([]);
      setTargetBaseId('');
      return;
    }

    setIsLoadingTargetBases(true);
    try {
      const { data } = await getBaseList({ spaceId });
      setTargetBases(data.map((item) => ({ id: item.id, name: item.name })));
      setTargetBaseId((prev) => {
        if (prev && data.some((item) => item.id === prev)) {
          return prev;
        }
        return data[0]?.id ?? '';
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`加载目标数据库失败：${message}`);
      setTargetBases([]);
      setTargetBaseId('');
    } finally {
      setIsLoadingTargetBases(false);
    }
  };

  useEffect(() => {
    if (!open) {
      return;
    }

    setSourceSpaceId(base.spaceId);
    setTargetSpaceId(base.spaceId);
    setTargetBaseId(base.id);
    setTargetTableName('内部月产量统计');
    void getSpaceList()
      .then((res) => setAvailableSpaces(res.data))
      .catch(() => setAvailableSpaces([]));
  }, [base.spaceId, open]);

  useEffect(() => {
    if (!open || !sourceSpaceId) {
      return;
    }

    void loadSourceTables(sourceSpaceId);
  }, [open, sourceSpaceId]);

  useEffect(() => {
    if (!open || !targetSpaceId) {
      return;
    }

    void loadTargetBases(targetSpaceId);
  }, [open, targetSpaceId]);

  const selectedSourceTables = useMemo(() => {
    const selected = new Set(selectedTableKeys);
    return sourceBases.flatMap((baseItem) =>
      baseItem.tables
        .filter((tableItem) => selected.has(`${baseItem.baseId}:${tableItem.tableId}`))
        .map((tableItem) => ({
          baseId: baseItem.baseId,
          tableId: tableItem.tableId,
        }))
    );
  }, [selectedTableKeys, sourceBases]);

  const validTableCount = useMemo(
    () => sourceBases.reduce((count, item) => count + item.tables.filter((tableItem) => tableItem.isValid).length, 0),
    [sourceBases]
  );

  const invalidTableCount = useMemo(
    () => sourceBases.reduce((count, item) => count + item.tables.filter((tableItem) => !tableItem.isValid).length, 0),
    [sourceBases]
  );

  const { mutate: generateStats, isPending: isGenerating } = useMutation({
    mutationFn: async () => {
      if (!base.id) {
        throw new Error('当前数据库上下文不完整');
      }
      if (!sourceSpaceId) {
        throw new Error('请选择来源空间');
      }
      if (!targetBaseId) {
        throw new Error('请选择目标数据库');
      }
      if (!selectedSourceTables.length) {
        throw new Error('请至少选择一张符合模板的来源表');
      }
      if (!targetTableName.trim()) {
        throw new Error('请输入新建表名称');
      }

      const { data } = await axios.post<IInternalMonthlyOutputSummary>(
        `/stats/${targetBaseId}/internal-monthly-output`,
        {
          sourceSpaceId,
          sourceTables: selectedSourceTables,
          targetTableName: targetTableName.trim(),
        }
      );
      return data;
    },
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ReactQueryKeys.base(targetBaseId) }),
        queryClient.invalidateQueries({ queryKey: ReactQueryKeys.baseNodeTree(targetBaseId) }),
      ]);
      toast.success(
        `统计生成完成：写入 ${data.targetTableName}，共 ${data.generatedRowCount} 行，来自 ${data.selectedTableCount} 张表 / ${data.sourceRecordCount} 条源记录`
      );
      onOpenChange(false);
      await router.push(`/base/${targetBaseId}/table/${data.targetTableId}`);
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`统计生成失败：${message}`);
    },
  });

  const toggleTable = (baseId: string, tableId: string, checked: boolean) => {
    const key = `${baseId}:${tableId}`;
    setSelectedTableKeys((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return [...next];
    });
  };

  const toggleBase = (baseItem: ISourceBaseItem, checked: boolean) => {
    const validKeys = baseItem.tables
      .filter((tableItem) => tableItem.isValid)
      .map((tableItem) => `${baseItem.baseId}:${tableItem.tableId}`);
    setSelectedTableKeys((prev) => {
      const next = new Set(prev);
      validKeys.forEach((key) => {
        if (checked) {
          next.add(key);
        } else {
          next.delete(key);
        }
      });
      return [...next];
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>内部月产量统计</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <Alert>
            <AlertDescription className="space-y-2 text-sm leading-6">
              <p>将选中的制片模板表按“项目 / 数据库 / 表格 / 人员 / 工序”汇总，并自动在目标数据库中新建统计表。</p>
              <p>只有符合默认制片模板签名的来源表才允许勾选生成，生成成功后会自动跳转到新表。</p>
            </AlertDescription>
          </Alert>

          <div className="grid gap-3 rounded-lg border p-4">
            <div className="text-sm font-medium">目标位置</div>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="grid gap-2">
                <Label>目标空间</Label>
                <Select value={targetSpaceId} onValueChange={setTargetSpaceId}>
                  <SelectTrigger className="bg-background">
                    <SelectValue placeholder="请选择目标空间" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSpaces.map((space) => (
                      <SelectItem key={space.id} value={space.id}>
                        {space.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label>目标数据库</Label>
                <Select value={targetBaseId} onValueChange={setTargetBaseId} disabled={isLoadingTargetBases}>
                  <SelectTrigger className="bg-background">
                    <SelectValue placeholder={isLoadingTargetBases ? '加载中...' : '请选择目标数据库'} />
                  </SelectTrigger>
                  <SelectContent>
                    {targetBases.map((targetBase) => (
                      <SelectItem key={targetBase.id} value={targetBase.id}>
                        {targetBase.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="internal-monthly-output-target-table-name">新建表名称</Label>
                <div className="relative">
                  <Table2 className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="internal-monthly-output-target-table-name"
                    className="pl-9"
                    value={targetTableName}
                    onChange={(e) => setTargetTableName(e.target.value)}
                    placeholder="请输入新建表名称"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-medium">来源空间与表格</div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">有效 {validTableCount}</Badge>
                <Badge variant="outline">无效 {invalidTableCount}</Badge>
                <Badge variant="outline">已选 {selectedSourceTables.length}</Badge>
              </div>
            </div>

            <div className="grid gap-2 md:max-w-sm">
              <Label>来源空间</Label>
              <EditableSpaceSelect
                spaceId={base.spaceId}
                value={sourceSpaceId || null}
                onChange={(value) => setSourceSpaceId(value ?? '')}
              />
            </div>

            <ScrollArea className="h-[360px] rounded-md border">
              <div className="space-y-3 p-3">
                {isLoadingSources && (
                  <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                    正在加载数据库和表格...
                  </div>
                )}

                {!isLoadingSources && sourceBases.length === 0 && (
                  <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                    当前空间下没有可用数据库或表格。
                  </div>
                )}

                {!isLoadingSources &&
                  sourceBases.map((baseItem) => {
                    const validTables = baseItem.tables.filter((tableItem) => tableItem.isValid);
                    const selectedCount = validTables.filter((tableItem) =>
                      selectedTableKeys.includes(`${baseItem.baseId}:${tableItem.tableId}`)
                    ).length;
                    const baseChecked =
                      validTables.length > 0 && selectedCount === validTables.length
                        ? true
                        : selectedCount > 0
                          ? 'indeterminate'
                          : false;

                    return (
                      <div key={baseItem.baseId} className="rounded-md border">
                        <div className="flex items-center justify-between gap-3 border-b bg-muted/30 px-3 py-2">
                          <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                            <Checkbox
                              checked={baseChecked}
                              disabled={validTables.length === 0}
                              onCheckedChange={(checked) => toggleBase(baseItem, checked === true)}
                            />
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium">{baseItem.baseName}</div>
                              <div className="text-xs text-muted-foreground">
                                共 {baseItem.tables.length} 张表，可选 {validTables.length} 张
                              </div>
                            </div>
                          </label>
                        </div>

                        <div className="space-y-2 p-3">
                          {baseItem.tables.map((tableItem) => {
                            const tableKey = `${baseItem.baseId}:${tableItem.tableId}`;
                            return (
                              <label
                                key={tableItem.tableId}
                                className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 ${
                                  tableItem.isValid ? 'bg-background' : 'bg-muted/20 opacity-70'
                                }`}
                              >
                                <Checkbox
                                  checked={selectedTableKeys.includes(tableKey)}
                                  disabled={!tableItem.isValid}
                                  onCheckedChange={(checked) =>
                                    toggleTable(baseItem.baseId, tableItem.tableId, checked === true)
                                  }
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="truncate text-sm font-medium">{tableItem.tableName}</span>
                                    <Badge variant={tableItem.isValid ? 'default' : 'secondary'}>
                                      {tableItem.isValid ? '符合模板' : '不符合模板'}
                                    </Badge>
                                    {tableItem.isValid && (
                                      <Badge variant="outline">工序 {tableItem.matchedStageCount}</Badge>
                                    )}
                                  </div>
                                  {!tableItem.isValid && tableItem.missingRequiredFields.length > 0 && (
                                    <div className="text-xs leading-5 text-muted-foreground">
                                      缺少：{tableItem.missingRequiredFields.join('、')}
                                    </div>
                                  )}
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </ScrollArea>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button
            disabled={
              isLoadingSources ||
              isLoadingTargetBases ||
              isGenerating ||
              selectedSourceTables.length === 0 ||
              !targetBaseId ||
              !targetTableName.trim()
            }
            onClick={() => generateStats()}
          >
            {isGenerating ? '生成中...' : '生成统计表'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
