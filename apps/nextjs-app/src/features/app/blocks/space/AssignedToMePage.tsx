import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { INotificationVo } from '@teable/openapi';
import { getWorkOrderAssignmentNotificationList, updateNotificationStatus } from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk/config';
import { useLanDayjs } from '@teable/sdk/hooks';
import { Badge, Button } from '@teable/ui-lib';
import { cn } from '@teable/ui-lib/shadcn';
import Head from 'next/head';
import { useTranslation } from 'next-i18next';
import { useEffect, useMemo, useState } from 'react';
import {
  getWorkOrderAssignmentContext,
  getWorkOrderAssignmentSummaryText,
  getWorkOrderAssignmentTaskStateLabel,
  getWorkOrderAssignmentTaskStateVariant,
} from '@/features/app/components/notifications/notification-utils';
import { NotificationIcon } from '@/features/app/components/notifications/NotificationIcon';
import { WorkOrderAssignmentPanel } from '@/features/app/components/notifications/WorkOrderAssignmentDialog';

const workOrderAssignmentListQueryKey = ['notification-work-order-assignment-list'];

const getAssignedToMeCopy = (language: string) => {
  if (language.startsWith('zh')) {
    return {
      title: '分配给我的',
      description: '所有分配我为工序人员的提交任务，点击后可直接在右侧完成提交。',
      empty: '暂无分配给我的工序任务',
      selectHint: '从左侧选择一个分配任务开始处理',
      showMore: '加载更多',
    };
  }

  return {
    title: 'Assigned to me',
    description:
      'All work-order submissions where I am the assigned stage member. Select one to submit on the right.',
    empty: 'No work-order assignments yet',
    selectHint: 'Select an assignment from the list to continue',
    showMore: 'Show more',
  };
};

const AssignmentListItem = ({
  notification,
  selected,
  onClick,
}: {
  notification: INotificationVo['notifications'][number];
  selected: boolean;
  onClick: () => void;
}) => {
  const dayjs = useLanDayjs();
  const context = getWorkOrderAssignmentContext(notification);
  const timeLabel = dayjs(notification.createdTime).fromNow();

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'w-full rounded-lg border px-4 py-3 text-left transition hover:border-primary/50 hover:bg-muted/30',
        selected ? 'border-primary bg-muted/40 shadow-sm' : 'border-transparent'
      )}
    >
      <div className="flex items-start gap-3">
        <NotificationIcon
          notifyIcon={notification.notifyIcon}
          notifyType={notification.notifyType}
        />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm text-foreground">
            {getWorkOrderAssignmentSummaryText(notification)}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {context?.shotNo ? (
              <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                镜头 {context.shotNo}
              </span>
            ) : null}
            {context ? (
              <Badge variant="outline" className="px-2 py-0.5 text-[11px] font-medium">
                {context.process}
              </Badge>
            ) : null}
            {context ? (
              <Badge
                variant={getWorkOrderAssignmentTaskStateVariant(context.taskState)}
                className="px-2 py-0.5 text-[11px]"
              >
                {getWorkOrderAssignmentTaskStateLabel(context.taskState)}
              </Badge>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span title={dayjs(notification.createdTime).format('YYYY-MM-DD HH:mm')}>
              {timeLabel}
            </span>
            {!notification.isRead ? (
              <span className="inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-primary">
                未读
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </button>
  );
};

export const AssignedToMePage = () => {
  const queryClient = useQueryClient();
  const { i18n } = useTranslation();
  const copy = getAssignedToMeCopy(i18n.language);
  const [selectedNotificationId, setSelectedNotificationId] = useState<string>();

  const { data, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: workOrderAssignmentListQueryKey,
    queryFn: ({ pageParam }) =>
      getWorkOrderAssignmentNotificationList({ cursor: pageParam }).then((res) => res.data),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });
  const isLoading = data == null;

  const notifications = useMemo(
    () => data?.pages.flatMap((page) => page.notifications) ?? [],
    [data]
  );

  useEffect(() => {
    if (!notifications.length) {
      setSelectedNotificationId(undefined);
      return;
    }

    if (
      selectedNotificationId &&
      notifications.some((notification) => notification.id === selectedNotificationId)
    ) {
      return;
    }

    const firstPending =
      notifications.find(
        (notification) => getWorkOrderAssignmentContext(notification)?.taskState === 'pending'
      ) ?? notifications[0];
    setSelectedNotificationId(firstPending.id);
  }, [notifications, selectedNotificationId]);

  const { mutate: markAsRead } = useMutation({
    mutationFn: (notificationId: string) =>
      updateNotificationStatus({
        notificationId,
        updateNotifyStatusRo: { isRead: true },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: workOrderAssignmentListQueryKey }),
        queryClient.invalidateQueries({ queryKey: ReactQueryKeys.notifyUnreadCount() }),
        queryClient.invalidateQueries({ queryKey: ReactQueryKeys.notifyList() }),
      ]);
    },
  });

  const handleSelectNotification = (notificationId: string, isRead: boolean) => {
    setSelectedNotificationId(notificationId);
    if (!isRead) {
      markAsRead(notificationId);
    }
  };

  return (
    <>
      <Head>
        <title>{copy.title}</title>
      </Head>
      <div className="flex h-screen flex-1 flex-col overflow-hidden py-8">
        <div className="px-8 sm:px-12">
          <h1 className="text-2xl font-semibold">{copy.title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">{copy.description}</p>
        </div>

        <div className="min-h-0 flex-1 px-8 pt-6 sm:px-12">
          <div className="grid h-full min-h-0 gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
            <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-background shadow-sm">
              <div className="border-b px-5 py-4 text-sm font-medium text-foreground">
                {copy.title}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                {isLoading ? (
                  <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-muted-foreground">
                    加载中…
                  </div>
                ) : notifications.length ? (
                  <div className="space-y-2">
                    {notifications.map((notification) => (
                      <AssignmentListItem
                        key={notification.id}
                        notification={notification}
                        selected={notification.id === selectedNotificationId}
                        onClick={() =>
                          handleSelectNotification(notification.id, notification.isRead)
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-muted-foreground">
                    {copy.empty}
                  </div>
                )}
              </div>
              {hasNextPage ? (
                <div className="border-t p-3">
                  <Button
                    variant="ghost"
                    className="w-full"
                    onClick={() => fetchNextPage()}
                    disabled={isFetchingNextPage}
                  >
                    {isFetchingNextPage ? '加载中…' : copy.showMore}
                  </Button>
                </div>
              ) : null}
            </div>

            <WorkOrderAssignmentPanel
              notificationId={selectedNotificationId}
              className="rounded-xl border bg-background shadow-sm"
              emptyState={
                <div className="flex h-full min-h-[320px] items-center justify-center text-sm text-muted-foreground">
                  {notifications.length ? copy.selectHint : copy.empty}
                </div>
              }
              onSubmitted={async () => {
                await queryClient.invalidateQueries({ queryKey: workOrderAssignmentListQueryKey });
              }}
            />
          </div>
        </div>
      </div>
    </>
  );
};
