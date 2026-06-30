import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAnonymous, type IAttachmentCellValue } from '@teable/core';
import { axios, type IUserMeVo } from '@teable/openapi';
import { AttachmentManager } from '@teable/sdk/components';
import { UploadAttachment } from '@teable/sdk/components/editor/attachment/upload-attachment/UploadAttachment';
import { useSession } from '@teable/sdk/hooks';
import { Button } from '@teable/ui-lib';
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { useEffect, useMemo, useState } from 'react';

// 路线A:分享表单的「制片模板工单」表单(级联→回显→工序条件字段→提交判空更新/新增)。
// 后端复用 FormSubmissionService,经 /share/:shareId/view/work-order/* 端点(tableId 由 shareId 解析)。
interface IWorkOrderOptions {
  tableName: string;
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
  stageStatus?: Record<string, { persons: string[]; hasEmptySlot: boolean }>;
}

interface IWorkOrderSubmitResult {
  mode: 'update' | 'create';
  recordId?: string;
  process: string;
  person: string;
  seq?: number;
}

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

interface IWorkOrderFormProps {
  shareId: string;
  // 未登录时(needLogin)不发请求,登录后再拉级联数据
  ready?: boolean;
  authUser?: IUserMeVo;
  needLogin?: boolean;
  isAuthLoading?: boolean;
}

const getUserDisplayName = (user?: { id?: string; name?: string; email?: string | null }) => {
  if (!user?.id || isAnonymous(user.id)) {
    return undefined;
  }
  return user.name || user.email || undefined;
};

export const WorkOrderForm: React.FC<IWorkOrderFormProps> = ({
  shareId,
  ready = true,
  authUser,
  needLogin = false,
  isAuthLoading = false,
}) => {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const attachmentManager = useMemo(() => {
    const manager = new AttachmentManager(2);
    manager.shareId = shareId;
    return manager;
  }, [shareId]);

  const [project, setProject] = useState('');
  const [dispatchDate, setDispatchDate] = useState('');
  const [shotNo, setShotNo] = useState('');
  const [process, setProcess] = useState('');
  const [piecework, setPiecework] = useState('');
  const [attachments, setAttachments] = useState<IAttachmentCellValue>([]);

  const resetStageInputs = () => {
    setProcess('');
    setPiecework('');
    setAttachments([]);
  };

  const optionsQuery = useQuery({
    queryKey: ['share-work-order-options', shareId],
    queryFn: () =>
      axios
        .post<IWorkOrderOptions>(`/share/${shareId}/view/work-order/options`, {})
        .then((res) => res.data),
    enabled: ready,
  });

  const lookupQuery = useQuery({
    queryKey: ['share-work-order-lookup', shareId, shotNo, project, dispatchDate],
    queryFn: () =>
      axios
        .post<IWorkOrderLookupResult>(`/share/${shareId}/view/work-order/lookup`, {
          shotNo,
          project: project || undefined,
          dispatchDate: dispatchDate || undefined,
        })
        .then((res) => res.data),
    enabled: ready && Boolean(shotNo),
  });

  const { projects, dates, shots, stages, readonlyRow, stageStatus } = deriveSelections(
    optionsQuery.data,
    lookupQuery.data,
    project,
    dispatchDate,
    process
  );

  const sessionUserDisplayName = getUserDisplayName(user);
  const authUserDisplayName = getUserDisplayName(authUser);
  const displayUserName = authUserDisplayName || sessionUserDisplayName || '—';

  useEffect(() => {
    console.debug('[WorkOrderForm] user snapshot', {
      shareId,
      ready,
      needLogin,
      isAuthLoading,
      displayUserName,
      authUser: authUser
        ? {
            id: authUser.id,
            name: authUser.name,
            email: authUser.email,
          }
        : null,
      sessionUser: user
        ? {
            id: user.id,
            name: user.name,
            email: user.email,
            isAnonymous: isAnonymous(user.id),
          }
        : null,
    });
  }, [authUser, displayUserName, isAuthLoading, needLogin, ready, shareId, user]);

  const submitMutation = useMutation({
    mutationFn: () => {
      console.debug('[WorkOrderForm] submit start', {
        shareId,
        ready,
        displayUserName,
        authUserId: authUser?.id,
        sessionUserId: user?.id,
        project,
        dispatchDate,
        shotNo,
        process,
        piecework,
        attachmentCount: attachments.length,
      });
      return axios
        .post<IWorkOrderSubmitResult>(`/share/${shareId}/view/work-order/submit`, {
          shotNo,
          project: project || undefined,
          dispatchDate: dispatchDate || undefined,
          process,
          piecework: piecework ? Number(piecework) : undefined,
          attachments,
        })
        .then((res) => res.data);
    },
    onSuccess: async (data) => {
      console.debug('[WorkOrderForm] submit success', {
        shareId,
        result: data,
        displayUserName,
      });
      await queryClient.invalidateQueries({ queryKey: ['share-work-order-lookup', shareId] });
      toast.success(buildSubmitToast(data, shotNo));
      resetStageInputs();
    },
    onError: (error: unknown) => {
      console.error('[WorkOrderForm] submit error', {
        shareId,
        displayUserName,
        error,
      });
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`提交失败：${message}`);
    },
  });

  const canSubmit = Boolean(shotNo && process) && !submitMutation.isPending;

  return (
    <div className="size-full overflow-y-auto bg-muted/30 py-8">
      <div className="mx-auto w-full max-w-2xl px-4">
        <div className="overflow-hidden rounded-xl border bg-background shadow-sm">
          <div className="h-20 bg-gradient-to-r from-blue-500 to-green-500" />
          <div className="space-y-4 p-6">
            <div className="-mt-1 text-lg font-semibold">工单提交</div>
            <div className="-mt-3 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
              <span>来源表：{optionsQuery.data?.tableName || '—'}</span>
              <span>提交人：{displayUserName}</span>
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

            {/* 工序 */}
            {shotNo && readonlyRow && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">工序</Label>
                <Select
                  value={process}
                  onValueChange={(value) => {
                    setProcess(value);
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

            {/* 工序条件字段 */}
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
                  <Label className="text-xs text-muted-foreground">个人计件（数量）</Label>
                  <Input
                    type="number"
                    min={0}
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
                  人员：{displayUserName === '—' ? '当前登录用户' : displayUserName}（自动） ·
                  纳期：提交时自动填当前时间
                </div>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <Button disabled={!canSubmit} onClick={() => submitMutation.mutate()}>
                {submitMutation.isPending ? '提交中…' : '提交'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
