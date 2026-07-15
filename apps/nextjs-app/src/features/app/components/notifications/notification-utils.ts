import type { INotification, INotificationUserIcon } from '@teable/core';

export type IWorkOrderAssignmentTaskState = 'pending' | 'submitted' | 'expired';

export type IWorkOrderAssignmentNotificationContext = {
  kind: 'workOrderAssignment';
  tableId: string;
  recordId: string;
  process: string;
  sourceProcess?: string;
  shotNo?: string;
  dispatchDate?: string;
  eventType?: 'assign' | 'submit' | 'rework' | 'checkOk' | 'review';
  // issue #159 stage2：收件人在这条通知里的角色，缺省 worker（既有通知无此字段）。
  role?: 'worker' | 'reviewer';
  fieldName: string;
  assignedAt: string;
  taskState: IWorkOrderAssignmentTaskState;
  taskStateTime?: string;
};

export const parseNotificationMessageI18n = (messageI18n?: string | null) => {
  if (!messageI18n) {
    return null;
  }

  try {
    const parsed = JSON.parse(messageI18n) as {
      i18nKey?: string;
      context?: Record<string, unknown>;
    };
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

export const getWorkOrderAssignmentContext = (
  notification: Pick<INotification, 'messageI18n'>
): IWorkOrderAssignmentNotificationContext | null => {
  const context = parseNotificationMessageI18n(notification.messageI18n)?.context;
  if (!context || context.kind !== 'workOrderAssignment') {
    return null;
  }

  const {
    tableId,
    recordId,
    process,
    sourceProcess,
    shotNo,
    dispatchDate,
    eventType,
    role,
    fieldName,
    assignedAt,
    taskState,
    taskStateTime,
  } = context;
  if (
    typeof tableId !== 'string' ||
    typeof recordId !== 'string' ||
    typeof process !== 'string' ||
    typeof fieldName !== 'string' ||
    typeof assignedAt !== 'string'
  ) {
    return null;
  }

  return {
    kind: 'workOrderAssignment',
    tableId,
    recordId,
    process,
    sourceProcess: typeof sourceProcess === 'string' ? sourceProcess : undefined,
    shotNo: typeof shotNo === 'string' ? shotNo : undefined,
    dispatchDate: typeof dispatchDate === 'string' ? dispatchDate : undefined,
    eventType:
      eventType === 'submit' ||
      eventType === 'rework' ||
      eventType === 'checkOk' ||
      eventType === 'assign' ||
      eventType === 'review'
        ? eventType
        : undefined,
    role: role === 'reviewer' ? 'reviewer' : 'worker',
    fieldName,
    assignedAt,
    taskState: taskState === 'submitted' || taskState === 'expired' ? taskState : 'pending',
    taskStateTime: typeof taskStateTime === 'string' ? taskStateTime : undefined,
  };
};

export const isWorkOrderAssignmentNotification = (
  notification: Pick<INotification, 'messageI18n'>
) => Boolean(getWorkOrderAssignmentContext(notification));

export const getWorkOrderAssignmentTaskStateLabel = (
  state: IWorkOrderAssignmentTaskState,
  // issue #159 stage2：审核视角下同一状态换一套措辞（待检查/已检查），不新增状态值。
  role: 'worker' | 'reviewer' = 'worker'
) => {
  if (role === 'reviewer') {
    switch (state) {
      case 'submitted':
        return '已检查';
      case 'expired':
        return '已失效';
      case 'pending':
      default:
        return '待检查';
    }
  }
  switch (state) {
    case 'submitted':
      return '已提交';
    case 'expired':
      return '已失效';
    case 'pending':
    default:
      return '待提交';
  }
};

export const getWorkOrderAssignmentTaskStateVariant = (state: IWorkOrderAssignmentTaskState) => {
  switch (state) {
    case 'submitted':
      return 'secondary' as const;
    case 'expired':
      return 'destructive' as const;
    case 'pending':
    default:
      return 'default' as const;
  }
};

export const getWorkOrderAssignmentSenderName = (
  notification: Pick<INotification, 'notifyIcon'>
) =>
  'userName' in notification.notifyIcon
    ? (notification.notifyIcon as INotificationUserIcon).userName
    : '系统';

export const getWorkOrderAssignmentEventMeta = (
  notification: Pick<INotification, 'messageI18n' | 'message' | 'notifyIcon'>
) => {
  const context = getWorkOrderAssignmentContext(notification);
  if (!context) {
    return null;
  }

  if (context.eventType) {
    return {
      eventType: context.eventType,
      sourceProcess: context.sourceProcess || context.process,
    };
  }

  for (const legacyState of ['已提交', '返修中', '检查ok'] as const) {
    const suffix = ` ${legacyState}`;
    if (!notification.message.endsWith(suffix)) {
      continue;
    }
    const sourceProcess = notification.message.slice(0, -suffix.length).trim();
    if (!sourceProcess) {
      continue;
    }
    if (legacyState === '已提交') {
      return { eventType: 'submit' as const, sourceProcess };
    }
    if (legacyState === '返修中') {
      return { eventType: 'rework' as const, sourceProcess };
    }
    return { eventType: 'checkOk' as const, sourceProcess };
  }

  return {
    eventType: 'assign' as const,
    sourceProcess: context.process,
  };
};

export const getWorkOrderAssignmentSummaryText = (
  notification: Pick<INotification, 'messageI18n' | 'message' | 'notifyIcon'>
) => {
  const context = getWorkOrderAssignmentContext(notification);
  if (!context) {
    return notification.message;
  }

  const senderName = getWorkOrderAssignmentSenderName(notification);
  const eventMeta = getWorkOrderAssignmentEventMeta(notification);
  switch (eventMeta?.eventType) {
    case 'review':
      return `${senderName}提交了${eventMeta.sourceProcess}，待你审核`;
    case 'submit':
      return `${senderName}向你提交了${eventMeta.sourceProcess}`;
    case 'rework':
      return `${senderName}给你分配了返修`;
    case 'checkOk':
      return `${senderName}向你提交了${eventMeta.sourceProcess}`;
    case 'assign':
    default:
      return `${senderName}给你分配了${context.process}`;
  }
};
