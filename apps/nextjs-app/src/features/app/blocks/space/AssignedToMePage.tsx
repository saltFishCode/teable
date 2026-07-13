import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { INotificationVo } from '@teable/openapi';
import { getWorkOrderAssignmentNotificationList, updateNotificationStatus } from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk/config';
import { useLanDayjs } from '@teable/sdk/hooks';
import {
  Badge,
  Button,
  Calendar,
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  cn,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@teable/ui-lib/shadcn';
import type { DateRange } from 'react-day-picker';
import { CalendarDays, Check, ChevronDown, RotateCcw } from 'lucide-react';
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

type IFilterOption = {
  value: string;
  label: string;
  count: number;
};

const buildFilterOptions = (
  values: Array<string | undefined>,
  sort?: (left: string, right: string) => number
) => {
  const counts = new Map<string, number>();

  for (const value of values) {
    if (!value) {
      continue;
    }
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }

  const options = [...counts.entries()].map(([value, count]) => ({
    value,
    label: value,
    count,
  }));

  if (sort) {
    options.sort((left, right) => sort(left.label, right.label));
  }

  return options;
};

const getAssignedToMeCopy = (language: string) => {
  if (language.startsWith('zh')) {
    return {
      title: '分配给我的',
      description: '所有分配给我的阶段任务，点击后可直接在右侧处理。',
      empty: '暂无分配给我的阶段任务',
      noMatch: '没有匹配当前筛选条件的任务',
      selectHint: '从左侧选择一个分配任务开始处理',
      showMore: '加载更多',
      shotFilterLabel: '镜头号',
      shotFilterPlaceholder: '选择镜头号',
      shotFilterSearchPlaceholder: '搜索镜头号',
      stageFilterLabel: '阶段',
      stageFilterPlaceholder: '选择阶段',
      stageFilterSearchPlaceholder: '搜索阶段',
      assignedDateFilterLabel: '分配日期',
      assignedDateFilterPlaceholder: '选择日期范围',
      emptyFilterOptions: '暂无可选项',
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
    shotFilterPlaceholder: 'Select shot numbers',
    shotFilterSearchPlaceholder: 'Search shot numbers',
    stageFilterLabel: 'Stage',
    stageFilterPlaceholder: 'Select stages',
    stageFilterSearchPlaceholder: 'Search stages',
    assignedDateFilterLabel: 'Assigned date',
    assignedDateFilterPlaceholder: 'Select date range',
    emptyFilterOptions: 'No options',
    clearFilters: 'Clear',
    resultCount: (filtered: number, total: number) => `Showing ${filtered} / ${total}`,
  };
};

const MultiSelectFilter = ({
  label,
  placeholder,
  searchPlaceholder,
  emptyText,
  options,
  selectedValues,
  onChange,
}: {
  label: string;
  placeholder: string;
  searchPlaceholder: string;
  emptyText: string;
  options: IFilterOption[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
}) => {
  const [open, setOpen] = useState(false);
  const selectedSet = useMemo(() => new Set(selectedValues), [selectedValues]);
  const optionMap = useMemo(
    () => new Map(options.map((option) => [option.value, option])),
    [options]
  );
  const selectedOptions = selectedValues
    .map((value) => optionMap.get(value))
    .filter((option): option is IFilterOption => Boolean(option));
  const triggerLabel =
    selectedOptions.length === 0
      ? placeholder
      : selectedOptions.length === 1
        ? selectedOptions[0].label
        : `${selectedOptions[0].label} +${selectedOptions.length - 1}`;

  return (
    <div className="space-y-1">
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-8 w-full justify-between border-border/70 bg-background px-2.5 font-normal shadow-none"
            disabled={!options.length}
          >
            <span
              className={cn(
                'truncate text-xs',
                selectedOptions.length ? 'text-foreground' : 'text-muted-foreground'
              )}
            >
              {triggerLabel}
            </span>
            <div className="ml-2 flex items-center gap-2">
              {selectedOptions.length ? (
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-medium leading-none text-foreground">
                  {selectedOptions.length}
                </span>
              ) : null}
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
            </div>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command
            filter={(value, search) => {
              const option = optionMap.get(value);
              const target = `${option?.label ?? ''} ${option?.value ?? ''}`.toLowerCase();
              return target.includes(search.toLowerCase()) ? 1 : 0;
            }}
          >
            <CommandInput placeholder={searchPlaceholder} className="h-8 text-xs" />
            <CommandList>
              <CommandEmpty>{emptyText}</CommandEmpty>
              {options.map((option) => {
                const isSelected = selectedSet.has(option.value);
                return (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    onSelect={() => {
                      onChange(
                        isSelected
                          ? selectedValues.filter((value) => value !== option.value)
                          : [...selectedValues, option.value]
                      );
                    }}
                    className="flex items-center gap-2"
                  >
                    <Check
                      className={cn('size-4 shrink-0', isSelected ? 'opacity-100' : 'opacity-0')}
                    />
                    <span className="min-w-0 flex-1 truncate text-xs">{option.label}</span>
                    <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] leading-none text-muted-foreground">
                      {option.count}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
};

const DateRangeFilter = ({
  label,
  placeholder,
  value,
  onChange,
  clearText,
  dayjs,
}: {
  label: string;
  placeholder: string;
  value?: DateRange;
  onChange: (value?: DateRange) => void;
  clearText: string;
  dayjs: ReturnType<typeof useLanDayjs>;
}) => {
  const hasValue = Boolean(value?.from || value?.to);
  const triggerLabel = value?.from
    ? `${dayjs(value.from).format('YYYY-MM-DD')} - ${
        value.to ? dayjs(value.to).format('YYYY-MM-DD') : '...'
      }`
    : placeholder;

  return (
    <div className="space-y-1">
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="h-8 w-full justify-between border-border/70 bg-background px-2.5 font-normal shadow-none"
          >
            <div className="flex min-w-0 items-center gap-2">
              <CalendarDays className="size-4 shrink-0 text-muted-foreground" />
              <span
                className={cn(
                  'truncate text-xs',
                  hasValue ? 'text-foreground' : 'text-muted-foreground'
                )}
              >
                {triggerLabel}
              </span>
            </div>
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <div className="border-b px-3 py-2 text-xs text-muted-foreground">{label}</div>
          <Calendar
            mode="range"
            selected={value}
            onSelect={onChange}
            defaultMonth={value?.from}
            numberOfMonths={1}
          />
          {hasValue ? (
            <div className="flex items-center justify-end border-t px-3 py-2">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => onChange(undefined)}
              >
                {clearText}
              </Button>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>
    </div>
  );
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
        'w-full rounded-lg border px-3 py-2 text-left transition hover:border-primary/50 hover:bg-muted/30',
        selected ? 'border-primary bg-muted/40 shadow-sm' : 'border-transparent'
      )}
    >
      <div className="flex items-start gap-2.5">
        <NotificationIcon
          notifyIcon={notification.notifyIcon}
          notifyType={notification.notifyType}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex flex-1 items-center gap-1.5">
              {context?.shotNo ? (
                <span className="shrink-0 rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium leading-none text-sky-700">
                  {context.shotNo}
                </span>
              ) : null}
              <span className="truncate text-[13px] text-foreground">
                {getWorkOrderAssignmentSummaryText(notification)}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 pl-1 text-[11px] text-muted-foreground">
              <span title={dayjs(notification.createdTime).format('YYYY-MM-DD HH:mm')}>
                {timeLabel}
              </span>
              {!notification.isRead ? (
                <span className="size-1.5 rounded-full bg-primary" aria-label="未读" />
              ) : null}
            </div>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {context ? (
              <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-medium">
                {context.process}
              </Badge>
            ) : null}
            {context ? (
              <Badge
                variant={getWorkOrderAssignmentTaskStateVariant(context.taskState)}
                className="px-1.5 py-0 text-[10px]"
              >
                {getWorkOrderAssignmentTaskStateLabel(context.taskState)}
              </Badge>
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
  const [selectedShots, setSelectedShots] = useState<string[]>([]);
  const [selectedStages, setSelectedStages] = useState<string[]>([]);
  const [selectedAssignedDateRange, setSelectedAssignedDateRange] = useState<DateRange>();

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
    return buildFilterOptions(notificationContexts.map(({ context }) => context?.process));
  }, [notificationContexts]);
  const shotOptions = useMemo(() => {
    return buildFilterOptions(
      notificationContexts.map(({ context }) => context?.shotNo),
      (left, right) =>
        left.localeCompare(right, 'zh-Hans-CN', {
          numeric: true,
          sensitivity: 'base',
        })
    );
  }, [notificationContexts]);
  const assignedDateRangeBounds = useMemo(() => {
    if (!selectedAssignedDateRange?.from) {
      return null;
    }

    return {
      from: dayjs(selectedAssignedDateRange.from).startOf('day'),
      to: dayjs(selectedAssignedDateRange.to ?? selectedAssignedDateRange.from).endOf('day'),
    };
  }, [dayjs, selectedAssignedDateRange]);
  const filteredNotifications = useMemo(
    () =>
      notificationContexts
        .filter(({ context }) => {
          if (!context) {
            return false;
          }
          if (
            selectedShots.length &&
            (!context.shotNo || !selectedShots.includes(context.shotNo))
          ) {
            return false;
          }
          if (selectedStages.length && !selectedStages.includes(context.process)) {
            return false;
          }
          if (assignedDateRangeBounds) {
            const assignedAt = dayjs(context.assignedAt);
            if (
              !assignedAt.isValid() ||
              assignedAt.isBefore(assignedDateRangeBounds.from) ||
              assignedAt.isAfter(assignedDateRangeBounds.to)
            ) {
              return false;
            }
          }
          return true;
        })
        .map(({ notification }) => notification),
    [assignedDateRangeBounds, dayjs, notificationContexts, selectedShots, selectedStages]
  );
  const hasActiveFilters = Boolean(
    selectedShots.length || selectedStages.length || selectedAssignedDateRange?.from
  );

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
    setSelectedShots([]);
    setSelectedStages([]);
    setSelectedAssignedDateRange(undefined);
  };

  return (
    <>
      <Head>
        <title>{copy.title}</title>
      </Head>
      <div className="flex h-screen flex-1 flex-col overflow-hidden py-2">
        <div className="px-8 sm:px-12">
          {/* <h1 className="text-2xl font-semibold">{copy.title}</h1> */}
          {/* <p className="mt-2 text-sm text-muted-foreground">{copy.description}</p> */}
        </div>

        <div className="min-h-0 flex-1 px-8 pt-6 sm:px-12">
          <div className="grid h-full min-h-0 gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
            <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border bg-background shadow-sm">
              <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
                <div className="truncate text-sm font-semibold text-foreground">{copy.title}</div>
                <div className="shrink-0 text-xs text-muted-foreground">
                  {copy.resultCount(filteredNotifications.length, notifications.length)}
                </div>
              </div>
              <div className="border-b bg-muted/20 px-3 py-3">
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0">
                    <MultiSelectFilter
                      label={copy.shotFilterLabel}
                      placeholder={copy.shotFilterPlaceholder}
                      searchPlaceholder={copy.shotFilterSearchPlaceholder}
                      emptyText={copy.emptyFilterOptions}
                      options={shotOptions}
                      selectedValues={selectedShots}
                      onChange={setSelectedShots}
                    />
                  </div>

                  <div className="min-w-0">
                    <MultiSelectFilter
                      label={copy.stageFilterLabel}
                      placeholder={copy.stageFilterPlaceholder}
                      searchPlaceholder={copy.stageFilterSearchPlaceholder}
                      emptyText={copy.emptyFilterOptions}
                      options={stageOptions}
                      selectedValues={selectedStages}
                      onChange={setSelectedStages}
                    />
                  </div>

                  <div className="col-span-2 flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <DateRangeFilter
                        label={copy.assignedDateFilterLabel}
                        placeholder={copy.assignedDateFilterPlaceholder}
                        value={selectedAssignedDateRange}
                        onChange={setSelectedAssignedDateRange}
                        clearText={copy.clearFilters}
                        dayjs={dayjs}
                      />
                    </div>

                    {hasActiveFilters ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        className="h-8 shrink-0 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={resetFilters}
                      >
                        <RotateCcw className="size-3.5" />
                        {copy.clearFilters}
                      </Button>
                    ) : null}
                  </div>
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
