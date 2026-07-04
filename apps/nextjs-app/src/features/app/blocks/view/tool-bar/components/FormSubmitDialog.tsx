import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { IAttachmentCellValue } from '@teable/core';
import { Role } from '@teable/core';
import { axios, BaseNodeResourceType, getBaseNodeTree, getTableList } from '@teable/openapi';
import { AttachmentManager } from '@teable/sdk/components';
import { UploadAttachment } from '@teable/sdk/components/editor/attachment/upload-attachment/UploadAttachment';
import { useBase, useSession } from '@teable/sdk/hooks';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@teable/ui-lib';
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { useEffect, useMemo, useState } from 'react';
import { TemplateTablePicker, type ITemplateTableItem } from './TemplateTablePicker';
import { SINGLE_TABLE_TEMPLATE_FOLDER_NAME } from '@/features/app/blocks/base/base-side-bar/singleTableTemplate';

interface IFormSubmitDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface IWorkOrderOptions {
  stages: string[];
  projects: string[];
  datesByProject: Record<string, string[]>;
  shotsByProjectDate: Record<string, Record<string, string[]>>;
}

interface IWorkOrderLookupResult {
  found: boolean;
  readonly?: {
    seq: string;
    category: string;
    episode: string;
    project: string;
    dispatchDate: string;
  };
  stageStatus?: Record<string, { persons: string[]; hasEmptySlot: boolean; remark: string }>;
}

interface IWorkOrderSubmitResult {
  mode: 'update' | 'create';
  recordId?: string;
  process: string;
  person: string;
  seq?: number;
}

interface IWorkOrderInitColumnsResult {
  created: string[];
  skipped: string[];
}

interface IWorkOrderTableValidation {
  tableId: string;
  name: string;
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStageCount: number;
  availableDateFields: string[];
  missingTemplateColumns: string[];
}

// 加载当前 base 的表 + 校验 + 「单表模板」标记，合并成选择器需要的列表（复用统计生成的 nodeTree 判定逻辑）。
const loadTemplateTables = async (baseId: string): Promise<ITemplateTableItem[]> => {
  const [tableList, nodeTree, validation] = await Promise.all([
    getTableList(baseId),
    getBaseNodeTree(baseId).catch(() => undefined),
    axios
      .post<IWorkOrderTableValidation[]>(`/form-submission/${baseId}/validate-tables`)
      .then((res) => res.data),
  ]);
  const templateFolderId = nodeTree?.data.nodes.find(
    (node) =>
      node.resourceType === BaseNodeResourceType.Folder &&
      node.parentId == null &&
      node.resourceMeta.name === SINGLE_TABLE_TEMPLATE_FOLDER_NAME
  )?.id;
  const templateTableIds = new Set(
    nodeTree?.data.nodes
      .filter(
        (node) =>
          node.resourceType === BaseNodeResourceType.Table && node.parentId === templateFolderId
      )
      .map((node) => node.resourceId) ?? []
  );
  const validationById = new Map(validation.map((item) => [item.tableId, item]));
  return tableList.data.map((table): ITemplateTableItem => {
    const found = validationById.get(table.id);
    return {
      tableId: table.id,
      tableName: table.name,
      isSingleTableTemplate: templateTableIds.has(table.id),
      isValid: found?.isValid ?? false,
      missingRequiredFields: found?.missingRequiredFields ?? ['校验不可用'],
      matchedStageCount: found?.matchedStageCount ?? 0,
      availableDateFields: found?.availableDateFields ?? [],
      missingTemplateColumns: found?.missingTemplateColumns ?? [],
    };
  });
};

// 由 options/lookup 与当前选择推导出级联选项与回显数据（抽出以降低组件复杂度）。
const deriveSelections = (
  options: IWorkOrderOptions | undefined,
  lookup: IWorkOrderLookupResult | undefined,
  project: string,
  dispatchDate: string,
  process: string
) => {
  const dates = project ? options?.datesByProject[project] ?? [] : [];
  const shots =
    project && dispatchDate ? options?.shotsByProjectDate[project]?.[dispatchDate] ?? [] : [];
  return {
    projects: options?.projects ?? [],
    dates,
    shots,
    stages: options?.stages ?? [],
    readonlyRow: lookup?.found ? lookup.readonly : undefined,
    stageStatus: process ? lookup?.stageStatus?.[process] : undefined,
  };
};

const buildSubmitToast = (result: IWorkOrderSubmitResult, shotNo: string) => {
  if (result.mode === 'update') {
    return `提交成功：已更新「${shotNo} · ${result.process}」（人员：${result.person}）`;
  }
  const seqText = result.seq !== undefined ? `序号 ${result.seq} ` : '';
  return `提交成功：已新增一行「${shotNo} · ${result.process}」${seqText}（人员：${result.person}）`;
};

export const FormSubmitDialog: React.FC<IFormSubmitDialogProps> = ({ open, onOpenChange }) => {
  const base = useBase();
  const { user } = useSession();
  const queryClient = useQueryClient();
  const attachmentManager = useMemo(() => new AttachmentManager(2), []);

  const [tableId, setTableId] = useState('');
  const [project, setProject] = useState('');
  const [dispatchDate, setDispatchDate] = useState('');
  const [shotNo, setShotNo] = useState('');
  const [process, setProcess] = useState('');
  const [remark, setRemark] = useState('');
  const [piecework, setPiecework] = useState('');
  const [attachments, setAttachments] = useState<IAttachmentCellValue>([]);

  const isOwnerOrCreator = [Role.Owner, Role.Creator].some((role) => role === base.role);

  // 关闭时清空，避免跨会话残留。
  useEffect(() => {
    if (!open) {
      setTableId('');
      resetFromProject();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resetStageInputs = () => {
    setProcess('');
    setRemark('');
    setPiecework('');
    setAttachments([]);
  };

  const resetFromProject = () => {
    setProject('');
    setDispatchDate('');
    setShotNo('');
    resetStageInputs();
  };

  const tablesQuery = useQuery({
    queryKey: ['form-submission-tables', base.id],
    queryFn: () => loadTemplateTables(base.id),
    enabled: open,
  });

  const optionsQuery = useQuery({
    queryKey: ['form-submission-options', base.id, tableId],
    queryFn: () =>
      axios
        .post<IWorkOrderOptions>(`/form-submission/${base.id}/options`, { tableId })
        .then((res) => res.data),
    enabled: open && Boolean(tableId),
  });

  const lookupQuery = useQuery({
    queryKey: ['form-submission-lookup', base.id, tableId, shotNo, project, dispatchDate],
    queryFn: () =>
      axios
        .post<IWorkOrderLookupResult>(`/form-submission/${base.id}/lookup`, {
          tableId,
          shotNo,
          project: project || undefined,
          dispatchDate: dispatchDate || undefined,
        })
        .then((res) => res.data),
    enabled: open && Boolean(tableId) && Boolean(shotNo),
  });

  const { projects, dates, shots, stages, readonlyRow, stageStatus } = deriveSelections(
    optionsQuery.data,
    lookupQuery.data,
    project,
    dispatchDate,
    process
  );

  useEffect(() => {
    setRemark(stageStatus?.remark ?? '');
  }, [process, stageStatus?.remark]);

  const initMutation = useMutation({
    mutationFn: () =>
      axios
        .post<IWorkOrderInitColumnsResult>(`/form-submission/${base.id}/init-template-columns`, {
          tableId,
        })
        .then((res) => res.data),
    onSuccess: async (data) => {
      // 补全后表的「缺列」状态会变,刷新校验列表让标签更新。
      await queryClient.invalidateQueries({ queryKey: ['form-submission-tables', base.id] });
      toast.success(
        `补全缺失模板列完成：新建 ${data.created.length} 列，已存在 ${data.skipped.length} 列`
      );
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`补全缺失模板列失败：${message}`);
    },
  });

  const submitMutation = useMutation({
    mutationFn: () =>
      axios
        .post<IWorkOrderSubmitResult>(`/form-submission/${base.id}/submit`, {
          tableId,
          shotNo,
          project: project || undefined,
          dispatchDate: dispatchDate || undefined,
          process,
          remark,
          piecework: piecework ? Number(piecework) : undefined,
          attachments,
        })
        .then((res) => res.data),
    onSuccess: async (data) => {
      // 新增行会改变镜头号/序号选项，lookup 与 options 都要失效。
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['form-submission-lookup', base.id, tableId] }),
        queryClient.invalidateQueries({ queryKey: ['form-submission-options', base.id, tableId] }),
      ]);
      toast.success(buildSubmitToast(data, shotNo));
      resetStageInputs();
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`提交失败：${message}`);
    },
  });

  const canSubmit = Boolean(tableId && shotNo && process) && !submitMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>工单提交</DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto px-1">
          {/* 制片模板表（复用统计生成的校验卡片，单选当前库的表，不合格的禁选） */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-muted-foreground">
                制片模板表 <span className="font-normal">· 自动校验,不合格的禁选</span>
              </Label>
              {isOwnerOrCreator && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!tableId || initMutation.isPending}
                  onClick={() => initMutation.mutate()}
                >
                  {initMutation.isPending ? '补全中…' : '补全缺失模板列'}
                </Button>
              )}
            </div>
            {tablesQuery.isFetching ? (
              <div className="rounded-md border p-4 text-center text-sm text-muted-foreground">
                加载中…
              </div>
            ) : (
              <TemplateTablePicker
                tables={tablesQuery.data ?? []}
                value={tableId}
                onChange={(id) => {
                  setTableId(id);
                  resetFromProject();
                }}
              />
            )}
          </div>

          {/* 级联：项目 → 下发日期 → 镜头号 */}
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">项目</Label>
              <Select
                value={project}
                onValueChange={(value) => {
                  setProject(value);
                  setDispatchDate('');
                  setShotNo('');
                  resetStageInputs();
                }}
                disabled={!tableId}
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="项目" />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">下发日期</Label>
              <Select
                value={dispatchDate}
                onValueChange={(value) => {
                  setDispatchDate(value);
                  setShotNo('');
                  resetStageInputs();
                }}
                disabled={!project}
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="下发日期" />
                </SelectTrigger>
                <SelectContent>
                  {dates.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">镜头号</Label>
              <Select
                value={shotNo}
                onValueChange={(value) => {
                  setShotNo(value);
                  resetStageInputs();
                }}
                disabled={!dispatchDate}
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="镜头号" />
                </SelectTrigger>
                <SelectContent>
                  {shots.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* 选中镜头号后只读回显 */}
          {shotNo && (
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              {lookupQuery.isFetching ? (
                <span className="text-muted-foreground">读取中…</span>
              ) : readonlyRow ? (
                <div className="flex flex-wrap gap-x-6 gap-y-1 text-muted-foreground">
                  <span>序号：{readonlyRow.seq || '-'}</span>
                  <span>分类：{readonlyRow.category || '-'}</span>
                  <span>集数：{readonlyRow.episode || '-'}</span>
                </div>
              ) : (
                <span className="text-destructive">未找到该镜头号对应行</span>
              )}
            </div>
          )}

          {/* 工序 + 条件字段 */}
          {shotNo && readonlyRow && (
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">工序</Label>
              <Select
                value={process}
                onValueChange={(value) => {
                  setProcess(value);
                  setRemark('');
                  setPiecework('');
                  setAttachments([]);
                }}
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="请选择工序" />
                </SelectTrigger>
                <SelectContent>
                  {stages.map((item) => {
                    const filled = lookupQuery.data?.stageStatus?.[item]?.hasEmptySlot === false;
                    return (
                      <SelectItem key={item} value={item}>
                        {item}
                        {filled ? '（已有人员，将新增行）' : ''}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          )}

          {process && (
            <div className="space-y-3 rounded-md border p-3">
              <div className="text-xs text-muted-foreground">
                {stageStatus?.hasEmptySlot ? (
                  <span>提交后将「更新」该镜头此工序的空行（不新增序号）。</span>
                ) : (
                  <span>
                    该工序已有人员（{stageStatus?.persons.join('、') || '—'}
                    ），提交后将「新增一行」并自动生成新序号。
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">工序备注</Label>
                <Textarea
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="填写本工序备注"
                  className="min-h-24 bg-background"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">个人计件（数量）</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.1"
                  value={piecework}
                  onChange={(e) => setPiecework(e.target.value)}
                  placeholder="本工序完成数量"
                  className="bg-background"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">产物（附件）</Label>
                <UploadAttachment
                  mode="local"
                  className="max-h-48"
                  attachments={attachments}
                  onChange={(value) => setAttachments(value ?? [])}
                  attachmentManager={attachmentManager}
                />
              </div>
              <div className="text-xs text-muted-foreground">
                人员：{user?.name ?? '当前登录用户'}（自动） · 纳期：提交时自动填当前时间
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button disabled={!canSubmit} onClick={() => submitMutation.mutate()}>
            {submitMutation.isPending ? '提交中…' : '提交'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
