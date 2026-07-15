import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { IAttachmentCellValue, IAttachmentItem, IUserCellValue } from '@teable/core';
import { FieldType } from '@teable/core';
import { ChevronLeft, ChevronRight } from '@teable/icons';
import {
  getNotificationWorkOrderAssignment,
  submitNotificationWorkOrderAssignment,
  type IWorkOrderAssignmentAction,
  type INotificationWorkOrderAssignmentVo,
  type IWorkOrderAssignmentSection,
} from '@teable/openapi';
import { AttachmentManager } from '@teable/sdk/components';
import { UploadAttachment } from '@teable/sdk/components/editor/attachment/upload-attachment/UploadAttachment';
import { ReactQueryKeys } from '@teable/sdk/config/react-query-keys';
import { useLanDayjs } from '@teable/sdk/hooks';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  FilePreviewItem,
  FilePreviewProvider,
  isImage,
} from '@teable/ui-lib';
import { cn, Input, Textarea } from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { useEffect, useMemo, useState } from 'react';
import {
  getWorkOrderAssignmentTaskStateLabel,
  getWorkOrderAssignmentTaskStateVariant,
} from './notification-utils';

interface IWorkOrderAssignmentDialogProps {
  notificationId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface IWorkOrderAssignmentPanelProps {
  notificationId?: string;
  className?: string;
  showCloseButton?: boolean;
  emptyState?: React.ReactNode;
  onClose?: () => void;
  onSubmitted?: (data: INotificationWorkOrderAssignmentVo) => Promise<void> | void;
}

const isAttachmentItem = (value: unknown): value is IAttachmentItem =>
  Boolean(
    value &&
      typeof value === 'object' &&
      'token' in value &&
      'name' in value &&
      typeof (value as IAttachmentItem).token === 'string'
  );

const isUserCellValue = (value: unknown): value is IUserCellValue =>
  Boolean(
    value &&
      typeof value === 'object' &&
      'id' in value &&
      'title' in value &&
      typeof (value as IUserCellValue).title === 'string'
  );

const formatFileSize = (bytes?: number) => {
  if (bytes == null || bytes === 0) return '';
  const units = ['B', 'k', 'M', 'G', 'T'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, i);
  const formatted = value < 10 ? value.toFixed(1) : Math.round(value).toString();
  return `${formatted}${units[i]}`;
};

const AttachmentPreviewList = ({ value }: { value: unknown }) => {
  const attachments = Array.isArray(value) ? value.filter(isAttachmentItem) : [];
  if (!attachments.length) {
    return <span className="text-muted-foreground">-</span>;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {attachments.map((attachment) => {
        const { id, name, mimetype, size, presignedUrl, lgThumbnailUrl, smThumbnailUrl } =
          attachment;
        const thumbSrc = lgThumbnailUrl || smThumbnailUrl;
        const hasImageThumb = thumbSrc || isImage(mimetype);
        const src = presignedUrl || '';

        return (
          <FilePreviewItem
            key={id || attachment.token}
            className="group flex w-[140px] cursor-pointer flex-col overflow-hidden rounded-lg border border-border bg-background hover:border-primary/30 hover:shadow-sm"
            src={src}
            name={name}
            mimetype={mimetype}
            size={size}
          >
            <div className="relative flex h-[80px] items-center justify-center overflow-hidden bg-muted/30">
              {hasImageThumb ? (
                <img className="size-full object-cover" src={thumbSrc || src} alt={name} />
              ) : (
                <span className="text-2xl text-muted-foreground/50">
                  {mimetype.split('/').pop()?.toUpperCase().slice(0, 4) || 'FILE'}
                </span>
              )}
            </div>
            <div className="flex flex-col gap-0.5 px-2 py-1.5">
              <div className="truncate text-xs font-medium" title={name}>
                {name}
              </div>
              <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
                <span>{mimetype || '附件'}</span>
                {size != null && <span>{formatFileSize(size)}</span>}
              </div>
            </div>
          </FilePreviewItem>
        );
      })}
    </div>
  );
};

const renderUserValue = (value: unknown) => {
  const users = (Array.isArray(value) ? value : [value]).filter(isUserCellValue);
  if (!users.length) {
    return <span className="text-muted-foreground">-</span>;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {users.map((user) => (
        <Badge key={user.id} variant="outline">
          {user.title}
        </Badge>
      ))}
    </div>
  );
};

const renderFieldValue = (
  type: FieldType,
  value: unknown,
  dayjs: ReturnType<typeof useLanDayjs>
) => {
  if (value == null || value === '') {
    return <span className="text-muted-foreground">-</span>;
  }

  if (type === FieldType.Attachment && Array.isArray(value)) {
    return <AttachmentPreviewList value={value} />;
  }

  if (type === FieldType.User) {
    return renderUserValue(value);
  }

  if (type === FieldType.Date && typeof value === 'string') {
    const text = dayjs(value);
    return text.isValid() ? text.format('YYYY-MM-DD HH:mm') : value;
  }

  if (Array.isArray(value) || typeof value === 'object') {
    return JSON.stringify(value);
  }

  return String(value);
};

const getCurrentPiecework = (detail?: INotificationWorkOrderAssignmentVo) => {
  const field = detail?.currentStage.fields.find((item) => item.name.endsWith('个人计件'));
  return field?.value == null ? '' : String(field.value);
};

const getCurrentRemark = (detail?: INotificationWorkOrderAssignmentVo) => {
  const field = detail?.currentStage.fields.find((item) => item.name.endsWith('备注'));
  return field?.value == null ? '' : String(field.value);
};

const getAssignedStageLabel = (detail?: INotificationWorkOrderAssignmentVo) => {
  const label = detail?.fieldName.replace(/人员$/, '').trim();
  return label || detail?.process || '';
};

const StageFieldItem = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div className="grid grid-cols-[8rem_1fr] gap-x-2.5 py-1.5 text-xs leading-relaxed">
    <span className="text-right text-muted-foreground/80" title={label}>
      {label}：
    </span>
    <span className="min-w-0 break-words">{value}</span>
  </div>
);

const StageFieldsCard = ({
  section,
  dayjs,
}: {
  section: IWorkOrderAssignmentSection;
  dayjs: ReturnType<typeof useLanDayjs>;
}) => (
  <div className="rounded-md bg-muted/30 px-4 py-1">
    {section.fields.map((field) => (
      <StageFieldItem
        key={field.name}
        label={field.name}
        value={renderFieldValue(field.type, field.value, dayjs)}
      />
    ))}
  </div>
);

const getStageArtifactField = (section?: IWorkOrderAssignmentSection) =>
  section?.fields.find((field) => field.name.endsWith('产物'));

const getStagePieceworkField = (section?: IWorkOrderAssignmentSection) =>
  section?.fields.find((field) => field.name.endsWith('个人计件'));

const getStageRemarkField = (section?: IWorkOrderAssignmentSection) =>
  section?.fields.find((field) => field.name.endsWith('备注'));

const getStageProductionStatusField = (section?: IWorkOrderAssignmentSection) =>
  section?.fields.find((field) => field.name === `${section?.process}制作状态`);

const getStageInspectionStatusField = (section?: IWorkOrderAssignmentSection) =>
  section?.fields.find((field) => field.name === `${section?.process}状态`);

const WorkOrderAssignmentBody = ({
  detail,
  dayjs,
  piecework,
  remark,
  attachments,
  attachmentManager,
  selectedSection,
  onPieceworkChange,
  onRemarkChange,
  onAttachmentsChange,
}: {
  detail: INotificationWorkOrderAssignmentVo;
  dayjs: ReturnType<typeof useLanDayjs>;
  piecework: string;
  remark: string;
  attachments: IAttachmentCellValue;
  attachmentManager: AttachmentManager;
  selectedSection?: IWorkOrderAssignmentSection;
  onPieceworkChange: (value: string) => void;
  onRemarkChange: (value: string) => void;
  onAttachmentsChange: (value: IAttachmentCellValue) => void;
}) => {
  const isCurrentStage = selectedSection?.process === detail.currentStage.process;
  const artifactField = getStageArtifactField(selectedSection);
  const pieceworkField = getStagePieceworkField(selectedSection);
  const remarkField = getStageRemarkField(selectedSection);
  const artifactValue = artifactField
    ? isCurrentStage
      ? detail.existingArtifacts
      : artifactField.value
    : undefined;
  const otherFields =
    selectedSection?.fields.filter((field) => {
      if (artifactField && field.name === artifactField.name) {
        return false;
      }

      if (isCurrentStage && pieceworkField && field.name === pieceworkField.name) {
        return false;
      }

      if (isCurrentStage && remarkField && field.name === remarkField.name) {
        return false;
      }

      return true;
    }) ?? [];

  return (
    <FilePreviewProvider>
      <div className="space-y-4">
        {artifactField ? (
          <div className="space-y-2">
            <div className="text-sm font-medium text-foreground">
              {isCurrentStage ? '已有产物' : '产物'}
            </div>
            {renderFieldValue(FieldType.Attachment, artifactValue, dayjs)}
          </div>
        ) : null}

        {isCurrentStage ? (
          <>
            {artifactField ? (
              <div className="space-y-2">
                <div className="text-sm font-medium text-foreground">追加产物</div>
                <UploadAttachment
                  mode="local"
                  className="max-h-48"
                  attachments={attachments}
                  onChange={(value) => onAttachmentsChange(value ?? [])}
                  attachmentManager={attachmentManager}
                />
              </div>
            ) : null}

            {pieceworkField ? (
              <div className="space-y-2">
                <div className="text-sm font-medium text-foreground">个人计件</div>
                <Input
                  type="number"
                  min={0}
                  step="0.1"
                  value={piecework}
                  onChange={(event) => onPieceworkChange(event.target.value)}
                  disabled={detail.taskState === 'expired'}
                />
              </div>
            ) : null}

            {remarkField ? (
              <div className="space-y-2">
                <div className="text-sm font-medium text-foreground">{remarkField.name}</div>
                <Textarea
                  value={remark}
                  onChange={(event) => onRemarkChange(event.target.value)}
                  placeholder={`填写${remarkField.name}`}
                  className="min-h-24"
                  disabled={detail.taskState === 'expired'}
                />
              </div>
            ) : null}

            {pieceworkField || artifactField ? (
              <div className="text-xs text-muted-foreground">
                提交后会更新时间与制作状态，已提交后也可以继续追加附件。
              </div>
            ) : remarkField ? (
              <div className="text-xs text-muted-foreground">
                执行当前操作时会同步保存本工序备注。
              </div>
            ) : null}
          </>
        ) : null}

        {otherFields.length ? (
          <StageFieldsCard
            section={{ ...(selectedSection as IWorkOrderAssignmentSection), fields: otherFields }}
            dayjs={dayjs}
          />
        ) : null}
      </div>
    </FilePreviewProvider>
  );
};

export const WorkOrderAssignmentDialog = ({
  notificationId,
  open,
  onOpenChange,
}: IWorkOrderAssignmentDialogProps) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90vh] w-[min(96vw,1280px)] max-w-screen-xl flex-col overflow-hidden p-0">
        <WorkOrderAssignmentPanel
          notificationId={notificationId}
          showCloseButton
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  );
};

export const WorkOrderAssignmentPanel = ({
  notificationId,
  className,
  showCloseButton = false,
  emptyState,
  onClose,
  onSubmitted,
}: IWorkOrderAssignmentPanelProps) => {
  const dayjs = useLanDayjs();
  const queryClient = useQueryClient();
  const attachmentManager = useMemo(() => new AttachmentManager(2), []);
  const [piecework, setPiecework] = useState('');
  const [remark, setRemark] = useState('');
  const [attachments, setAttachments] = useState<IAttachmentCellValue>([]);
  const [selectedStage, setSelectedStage] = useState<string>();

  const detailQuery = useQuery({
    queryKey: ['notification-work-order-assignment', notificationId],
    queryFn: () => getNotificationWorkOrderAssignment(notificationId!).then((res) => res.data),
    enabled: Boolean(notificationId),
  });

  useEffect(() => {
    if (!notificationId) {
      setPiecework('');
      setRemark('');
      setAttachments([]);
      setSelectedStage(undefined);
      return;
    }

    setPiecework(getCurrentPiecework(detailQuery.data));
    setRemark(getCurrentRemark(detailQuery.data));
    setAttachments([]);
    setSelectedStage(detailQuery.data?.currentStage.process);
  }, [detailQuery.data, notificationId]);

  const assignmentMutation = useMutation({
    mutationFn: (action: IWorkOrderAssignmentAction) =>
      submitNotificationWorkOrderAssignment({
        notificationId: notificationId!,
        submitNotificationWorkOrderAssignmentRo: {
          action,
          remark,
          piecework: action === 'submit' && piecework !== '' ? Number(piecework) : undefined,
          attachments: action === 'submit' ? attachments : undefined,
        },
      }).then((res) => res.data),
    onSuccess: async (data) => {
      queryClient.setQueryData(['notification-work-order-assignment', notificationId], data);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ReactQueryKeys.notifyList() }),
        queryClient.invalidateQueries({ queryKey: ReactQueryKeys.notifyUnreadCount() }),
        onSubmitted ? Promise.resolve(onSubmitted(data)) : Promise.resolve(),
      ]);
      setPiecework(getCurrentPiecework(data));
      setRemark(getCurrentRemark(data));
      setAttachments([]);
      setSelectedStage(data.currentStage.process);
      toast.success('操作成功');
    },
    onError: (error: unknown) => {
      toast.error(error instanceof Error ? error.message : '操作失败');
    },
  });

  const detail = detailQuery.data;
  const stageSections = useMemo(() => {
    if (!detail) {
      return [];
    }
    return detail.allStages?.length
      ? detail.allStages
      : [...detail.previousStages, detail.currentStage];
  }, [detail]);
  const selectedIndex = Math.max(
    0,
    stageSections.findIndex((section) => section.process === selectedStage)
  );
  const selectedSection = stageSections[selectedIndex] ?? detail?.currentStage;
  const previousSection = selectedIndex > 0 ? stageSections[selectedIndex - 1] : undefined;
  const nextSection =
    selectedIndex >= 0 && selectedIndex < stageSections.length - 1
      ? stageSections[selectedIndex + 1]
      : undefined;
  const assignedStageProcess = detail?.process;
  // issue #159 stage2：审核人员视角 —— 只出「检查通过 / 返修」，不出开始制作/提交，字段只读。
  const isReviewer = detail?.role === 'reviewer';
  const assignedStageText = detail
    ? `${getAssignedStageLabel(detail)}${getWorkOrderAssignmentTaskStateLabel(detail.taskState, detail.role)}`
    : '';
  const isCurrentStage = selectedSection?.process === detail?.currentStage.process;
  const currentStagePieceworkField = getStagePieceworkField(detail?.currentStage);
  const currentStageArtifactField = getStageArtifactField(detail?.currentStage);
  const currentStageProductionStatusField = getStageProductionStatusField(detail?.currentStage);
  const currentStageInspectionStatusField = getStageInspectionStatusField(detail?.currentStage);
  const isInspectionStage = Boolean(currentStageInspectionStatusField);
  const supportsStart = Boolean(
    currentStageProductionStatusField || currentStageInspectionStatusField
  );
  const supportsSubmit = Boolean(currentStagePieceworkField && currentStageArtifactField);
  const canStart =
    Boolean(detail) &&
    !isReviewer &&
    isCurrentStage &&
    supportsStart &&
    detail.taskState === 'pending' &&
    !assignmentMutation.isPending;
  const canCheck =
    Boolean(detail) &&
    !isReviewer &&
    isCurrentStage &&
    Boolean(currentStageInspectionStatusField) &&
    detail.taskState === 'pending' &&
    !assignmentMutation.isPending;
  // 审核动作作用于本工序「制作状态」，与动检/色检的 checkOk/rework 分开。
  const canReview =
    Boolean(detail) &&
    isReviewer &&
    isCurrentStage &&
    Boolean(currentStageProductionStatusField) &&
    detail.taskState === 'pending' &&
    !assignmentMutation.isPending;
  const canSubmit =
    Boolean(detail) &&
    !isReviewer &&
    isCurrentStage &&
    supportsSubmit &&
    detail.taskState !== 'expired' &&
    (piecework.trim().length > 0 || remark.trim().length > 0 || attachments.length > 0) &&
    !assignmentMutation.isPending;

  return (
    <div className={cn('flex h-full min-h-0 flex-col overflow-hidden', className)}>
      <div className="shrink-0 border-b px-6 py-4">
        {notificationId ? (
          <div className="pr-6">
            <div className="flex items-center gap-3">
              <div className="flex shrink-0 items-center gap-1.5">
                <div className="w-[84px]">
                  {previousSection ? (
                    <Button
                      variant="ghost"
                      size="xs"
                      className="h-6 gap-0.5 px-1.5 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => setSelectedStage(previousSection.process)}
                    >
                      <ChevronLeft className="size-3.5" />
                      <span className="max-w-[56px] truncate">{previousSection.process}</span>
                    </Button>
                  ) : null}
                </div>
                <div className="text-lg font-semibold text-foreground">
                  {selectedSection
                    ? `${selectedSection.process}${
                        isCurrentStage
                          ? getStagePieceworkField(selectedSection) &&
                            getStageArtifactField(selectedSection)
                            ? '作品提交'
                            : ''
                          : ''
                      }`
                    : '作品提交'}
                </div>
                <div className="flex w-[84px] justify-end">
                  {nextSection ? (
                    <Button
                      variant="ghost"
                      size="xs"
                      className="h-6 gap-0.5 px-1.5 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => setSelectedStage(nextSection.process)}
                    >
                      <span className="max-w-[56px] truncate">{nextSection.process}</span>
                      <ChevronRight className="size-3.5" />
                    </Button>
                  ) : null}
                </div>
              </div>
              {stageSections.length > 0 ? (
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-center gap-1 overflow-x-auto px-1 py-0.5">
                    {stageSections.map((section) => {
                      const isSelected = section.process === selectedSection?.process;
                      const isAssigned = section.process === assignedStageProcess;
                      return (
                        <Button
                          key={section.process}
                          type="button"
                          variant="ghost"
                          size="xs"
                          className={cn(
                            'relative h-7 rounded-full border px-3 text-xs transition-colors',
                            isSelected
                              ? 'border-transparent bg-foreground text-background hover:bg-foreground/90 hover:text-background'
                              : 'border-transparent text-muted-foreground hover:border-border hover:bg-muted/50 hover:text-foreground',
                            isAssigned &&
                              !isSelected &&
                              'border-primary/35 bg-primary/5 text-foreground',
                            isAssigned && isSelected && 'ring-2 ring-primary/25'
                          )}
                          onClick={() => setSelectedStage(section.process)}
                        >
                          {/* {isAssigned ? (
                            <span
                              className={cn(
                                'absolute right-1.5 top-1.5 size-1.5 rounded-full',
                                isSelected ? 'bg-background/80' : 'bg-red-500'
                              )}
                            />
                          ) : null} */}
                          {section.process}
                        </Button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex-1" />
              )}
              {detail ? (
                <Button
                  variant={getWorkOrderAssignmentTaskStateVariant(detail.taskState)}
                  size="xs"
                  className="h-7 shrink-0 rounded-full px-3 text-xs shadow-none"
                  onClick={() => assignedStageProcess && setSelectedStage(assignedStageProcess)}
                >
                  {assignedStageText}
                </Button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="text-lg font-semibold text-foreground">分配给我的</div>
        )}
        {detail && (
          <div className="grid grid-cols-2 gap-x-6 gap-y-2 pt-3 text-sm text-muted-foreground md:grid-cols-3">
            <div>分配时间：{dayjs(detail.assignedAt).format('YYYY-MM-DD HH:mm')}</div>
            <div>分配人员：{detail.assigner?.name || '-'}</div>
            <div>提交人：{detail.assignee.name || '-'}</div>
            <div>表名：{detail.tableName || '-'}</div>
            <div>项目：{detail.project || '-'}</div>
            <div>镜头号：{detail.shotNo || '-'}</div>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        {!notificationId ? (
          emptyState ?? <div className="text-sm text-muted-foreground">请选择一个分配任务</div>
        ) : detailQuery.isLoading ? (
          <div className="text-sm text-muted-foreground">加载中…</div>
        ) : detailQuery.error ? (
          <div className="text-sm text-destructive">
            {detailQuery.error instanceof Error ? detailQuery.error.message : '未获取到任务信息'}
          </div>
        ) : !detail ? (
          <div className="text-sm text-muted-foreground">未获取到任务信息</div>
        ) : (
          <WorkOrderAssignmentBody
            detail={detail}
            dayjs={dayjs}
            piecework={piecework}
            remark={remark}
            attachments={attachments}
            attachmentManager={attachmentManager}
            selectedSection={selectedSection}
            onPieceworkChange={setPiecework}
            onRemarkChange={setRemark}
            onAttachmentsChange={setAttachments}
          />
        )}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 border-t px-6 py-4">
        {showCloseButton ? (
          <Button variant="ghost" onClick={onClose}>
            关闭
          </Button>
        ) : null}
        {notificationId && canStart ? (
          <Button
            variant="outline"
            onClick={() => assignmentMutation.mutate('start')}
            disabled={!canStart}
          >
            {isInspectionStage ? '开始检查' : '开始制作'}
          </Button>
        ) : null}
        {notificationId && canCheck ? (
          <Button
            variant="outline"
            onClick={() => assignmentMutation.mutate('checkOk')}
            disabled={!canCheck}
          >
            检查OK
          </Button>
        ) : null}
        {notificationId && canCheck ? (
          <Button
            variant="outline"
            onClick={() => assignmentMutation.mutate('rework')}
            disabled={!canCheck}
          >
            返修
          </Button>
        ) : null}
        {notificationId && canReview ? (
          <Button
            variant="outline"
            onClick={() => assignmentMutation.mutate('reviewOk')}
            disabled={!canReview}
          >
            检查通过
          </Button>
        ) : null}
        {notificationId && canReview ? (
          <Button
            variant="outline"
            onClick={() => assignmentMutation.mutate('reviewRework')}
            disabled={!canReview}
          >
            返修
          </Button>
        ) : null}
        {notificationId && !isReviewer && supportsSubmit ? (
          <Button disabled={!canSubmit} onClick={() => assignmentMutation.mutate('submit')}>
            {assignmentMutation.isPending
              ? '处理中…'
              : detail?.taskState === 'submitted'
                ? '再次提交'
                : '提交'}
          </Button>
        ) : null}
      </div>
    </div>
  );
};
