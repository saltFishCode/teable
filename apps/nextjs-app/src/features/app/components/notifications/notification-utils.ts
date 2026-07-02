import type { INotification } from '@teable/core';

export type IWorkOrderAssignmentTaskState = 'pending' | 'submitted' | 'expired';

export type IWorkOrderAssignmentNotificationContext = {
  kind: 'workOrderAssignment';
  tableId: string;
  recordId: string;
  process: string;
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

  const { tableId, recordId, process, fieldName, assignedAt, taskState, taskStateTime } = context;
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
    fieldName,
    assignedAt,
    taskState: taskState === 'submitted' || taskState === 'expired' ? taskState : 'pending',
    taskStateTime: typeof taskStateTime === 'string' ? taskStateTime : undefined,
  };
};

export const isWorkOrderAssignmentNotification = (
  notification: Pick<INotification, 'messageI18n'>
) => Boolean(getWorkOrderAssignmentContext(notification));

export const getWorkOrderAssignmentTaskStateLabel = (state: IWorkOrderAssignmentTaskState) => {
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
