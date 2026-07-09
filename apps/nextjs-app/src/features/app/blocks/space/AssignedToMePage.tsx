import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { INotificationVo } from '@teable/openapi';
import { getWorkOrderAssignmentNotificationList, updateNotificationStatus } from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk/config';
import { useLanDayjs } from '@teable/sdk/hooks';
import { Badge, Button } from '@teable/ui-lib';
import {
  cn,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@teable/ui-lib/shadcn';
import { RotateCcw, Search } from 'lucide-react';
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
const allDispatchDateFilterValue = '__all_dispatch_date__';

const getAssignedToMeCopy = (language: string) => {
  if (language.startsWith('zh')) {
    return {
      title: '分配给我的',
      description: '所有分配我为工序人员的提交任务，点击后可直接在右侧完成提交。',
      empty: '暂无分配给我的工序任务',
      noMatch: '没有匹配当前筛选条件的任务',
      selectHint: '从左侧选择一个分配任务开始处理',
      showMore: '加载更多',
      shotFilterLabel: '镜头号',
      shotFilterPlaceholder: '按镜头号快速筛选',
      stageFilterLabel: '工序',
      dispatchDateFilterLabel: '下发日期',
      allStages: '全部工序',
      allDispatchDates: '全部日期',
      clearFilters: '清空筛选',
      resultCount: (filtered: number, total: number) => `显示 ${filtered} / ${total} 条`,
    };
  }

  return {
    title: 'Assigned to me',
    description:
      'All work-order submissions where I am the assigned stage member. Select one to submit on the right.',
    empty: 'No work-order assignments yet',
    noMatch: 'No assignments match the current filters',
    selectHint: 'Select an assignment from the list to continue',
    showMore: 'Show more',
    shotFilterLabel: 'Shot No.',
    shotFilterPlaceholder: 'Filter by shot number',
    stageFilterLabel: 'Stage',
    dispatchDateFilterLabel: 'Dispatch date',
    allStages: 'All stages',
    allDispatchDates: 'All dates',
    clearFilters: 'Clear',
    resultCount: (filtered: number, total: number) => `Showing ${filtered} / ${total}`,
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
  const dayjs = useLanDayjs();
  const copy = getAssignedToMeCopy(i18n.language);
  const [selectedNotificationId, setSelectedNotificationId] = useState<string>();
  const [shotKeyword, setShotKeyword] = useState('');
  const [selectedStage, setSelectedStage] = useState<string>();
  const [selectedDispatchDate, setSelectedDispatchDate] = useState<string>();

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
  const notificationContexts = useMemo(
    () =>
      notifications.map((notification) => ({
        notification,
        context: getWorkOrderAssignmentContext(notification),
      })),
    [notifications]
  );
  const stageOptions = useMemo(() => {
    const seen = new Set<string>();
    return notificationContexts
      .map(({ context }) => context?.process)
      .filter((process): process is string => Boolean(process))
      .filter((process) => {
        if (seen.has(process)) {
          return false;
        }
        seen.add(process);
        return true;
      });
  }, [notificationContexts]);
  const stageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { context } of notificationContexts) {
      if (!context?.process) {
        continue;
      }
      counts.set(context.process, (counts.get(context.process) ?? 0) + 1);
    }
    return counts;
  }, [notificationContexts]);
  const dispatchDateOptions = useMemo(() => {
    const uniqueDates = [
      ...new Set(
        notificationContexts
          .map(({ context }) => context?.dispatchDate)
          .filter((dispatchDate): dispatchDate is string => Boolean(dispatchDate))
      ),
    ];
    return uniqueDates.sort((a, b) => {
      const left = dayjs(a);
      const right = dayjs(b);
      if (left.isValid() && right.isValid()) {
        return right.valueOf() - left.valueOf();
      }
      return b.localeCompare(a);
    });
  }, [dayjs, notificationContexts]);
  const normalizedShotKeyword = shotKeyword.trim().toLowerCase();
  const filteredNotifications = useMemo(
    () =>
      notificationContexts
        .filter(({ context }) => {
          if (!context) {
            return false;
          }
          if (
            normalizedShotKeyword &&
            !context.shotNo?.toLowerCase().includes(normalizedShotKeyword)
          ) {
            return false;
          }
          if (selectedStage && context.process !== selectedStage) {
            return false;
          }
          if (selectedDispatchDate && context.dispatchDate !== selectedDispatchDate) {
            return false;
          }
          return true;
        })
        .map(({ notification }) => notification),
    [notificationContexts, normalizedShotKeyword, selectedDispatchDate, selectedStage]
  );
  const hasActiveFilters = Boolean(
    normalizedShotKeyword.length || selectedStage || selectedDispatchDate
  );
  const formatDispatchDateLabel = (value: string) => {
    const parsed = dayjs(value);
    return parsed.isValid() ? parsed.format('YYYY-MM-DD HH:mm') : value;
  };

  useEffect(() => {
    if (!filteredNotifications.length) {
      setSelectedNotificationId(undefined);
      return;
    }

    if (
      selectedNotificationId &&
      filteredNotifications.some((notification) => notification.id === selectedNotificationId)
    ) {
      return;
    }

    const firstPending =
      filteredNotifications.find(
        (notification) => getWorkOrderAssignmentContext(notification)?.taskState === 'pending'
      ) ?? filteredNotifications[0];
    setSelectedNotificationId(firstPending.id);
  }, [filteredNotifications, selectedNotificationId]);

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
  const resetFilters = () => {
    setShotKeyword('');
    setSelectedStage(undefined);
    setSelectedDispatchDate(undefined);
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
              <div className="border-b px-5 py-4">
                <div className="text-sm font-medium text-foreground">{copy.title}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {copy.resultCount(filteredNotifications.length, notifications.length)}
                </div>
              </div>
              <div className="border-b bg-muted/20 p-4">
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                      {copy.shotFilterLabel}
                    </div>
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={shotKeyword}
                        onChange={(event) => setShotKeyword(event.target.value)}
                        placeholder={copy.shotFilterPlaceholder}
                        className="h-9 border-border/70 bg-background pl-8"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                      {copy.stageFilterLabel}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                          !selectedStage
                            ? 'border-foreground bg-foreground text-background'
                            : 'border-border bg-background text-muted-foreground hover:border-primary/35 hover:text-foreground'
                        )}
                        onClick={() => setSelectedStage(undefined)}
                      >
                        {copy.allStages}
                      </button>
                      {stageOptions.map((stage) => {
                        const isSelected = stage === selectedStage;
                        return (
                          <button
                            key={stage}
                            type="button"
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                              isSelected
                                ? 'border-foreground bg-foreground text-background'
                                : 'border-border bg-background text-muted-foreground hover:border-primary/35 hover:text-foreground'
                            )}
                            onClick={() => setSelectedStage(stage)}
                          >
                            <span>{stage}</span>
                            <span
                              className={cn(
                                'rounded-full px-1.5 py-0.5 text-[10px] leading-none',
                                isSelected
                                  ? 'bg-background/15 text-background'
                                  : 'bg-muted text-muted-foreground'
                              )}
                            >
                              {stageCounts.get(stage) ?? 0}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                      {copy.dispatchDateFilterLabel}
                    </div>
                    <Select
                      value={selectedDispatchDate ?? allDispatchDateFilterValue}
                      onValueChange={(value) =>
                        setSelectedDispatchDate(
                          value === allDispatchDateFilterValue ? undefined : value
                        )
                      }
                    >
                      <SelectTrigger className="h-9 border-border/70 bg-background text-sm">
                        <SelectValue placeholder={copy.allDispatchDates} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={allDispatchDateFilterValue}>
                          {copy.allDispatchDates}
                        </SelectItem>
                        {dispatchDateOptions.map((dispatchDate) => (
                          <SelectItem key={dispatchDate} value={dispatchDate}>
                            {formatDispatchDateLabel(dispatchDate)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {hasActiveFilters ? (
                    <div className="flex justify-end">
                      <Button
                        variant="ghost"
                        size="xs"
                        className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                        onClick={resetFilters}
                      >
                        <RotateCcw className="size-3.5" />
                        {copy.clearFilters}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-3">
                {isLoading ? (
                  <div className="flex h-full min-h-[240px] items-center justify-center text-sm text-muted-foreground">
                    加载中…
                  </div>
                ) : filteredNotifications.length ? (
                  <div className="space-y-2">
                    {filteredNotifications.map((notification) => (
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
                    {notifications.length ? copy.noMatch : copy.empty}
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
                  {filteredNotifications.length
                    ? copy.selectHint
                    : notifications.length
                      ? copy.noMatch
                      : copy.empty}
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
