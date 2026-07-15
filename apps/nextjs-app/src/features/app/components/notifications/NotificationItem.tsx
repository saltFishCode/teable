import { NotificationTypeEnum, type NotificationStatesEnum } from '@teable/core';
import type { INotificationVo } from '@teable/openapi';
import { useLanDayjs } from '@teable/sdk/hooks';
import { Badge } from '@teable/ui-lib';
import { cn } from '@teable/ui-lib/shadcn';
import Link from 'next/link';
import React from 'react';
import { LinkNotification } from './notification-component';
import {
  getWorkOrderAssignmentContext,
  getWorkOrderAssignmentSummaryText,
  getWorkOrderAssignmentTaskStateLabel,
  getWorkOrderAssignmentTaskStateVariant,
} from './notification-utils';
import { NotificationIcon } from './NotificationIcon';

interface INotificationItemProps extends React.HTMLAttributes<HTMLElement> {
  data: INotificationVo['notifications'][number];
  notifyStatus: NotificationStatesEnum;
  onItemClick?: () => void;
}

export const NotificationItem = React.forwardRef<HTMLElement, INotificationItemProps>(
  (props, ref) => {
    const { data, notifyStatus, onItemClick, ...rest } = props;
    const { notifyIcon, notifyType, createdTime, url } = data;
    const dayjs = useLanDayjs();
    const fromNow = dayjs(createdTime).fromNow();
    const isExportBase = notifyType === NotificationTypeEnum.ExportBase;
    const assignmentContext = getWorkOrderAssignmentContext(data);
    const isAssignment = Boolean(assignmentContext);

    const className = cn(
      'm-1 flex flex-auto cursor-pointer items-start rounded-sm px-6 py-2 hover:bg-accent'
    );

    const content = (
      <>
        <NotificationIcon notifyIcon={notifyIcon} notifyType={notifyType} />

        <div className="mr-3 w-full overflow-hidden whitespace-pre-wrap break-words text-sm font-normal">
          {assignmentContext ? (
            <>
              <div className="truncate text-sm text-foreground">
                {getWorkOrderAssignmentSummaryText(data)}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                {assignmentContext.shotNo ? (
                  <span className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-700">
                    镜头 {assignmentContext.shotNo}
                  </span>
                ) : null}
                <Badge variant="outline" className="px-2 py-0.5 text-[11px] font-medium">
                  {assignmentContext.process}
                </Badge>
                <Badge
                  variant={getWorkOrderAssignmentTaskStateVariant(assignmentContext.taskState)}
                  className="px-2 py-0.5 text-[11px]"
                >
                  {getWorkOrderAssignmentTaskStateLabel(
                    assignmentContext.taskState,
                    assignmentContext.role
                  )}
                </Badge>
              </div>
            </>
          ) : (
            <div className="overflow-auto">
              <LinkNotification data={data} notifyStatus={notifyStatus} disableLink />
            </div>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] opacity-75">
            <span className="truncate" title={fromNow}>
              {fromNow}
            </span>
          </div>
        </div>
      </>
    );

    if (isAssignment) {
      return (
        <button
          type="button"
          ref={ref as React.Ref<HTMLButtonElement>}
          className={className}
          onClick={onItemClick}
          {...rest}
        >
          {content}
        </button>
      );
    }

    if (isExportBase) {
      return (
        <div ref={ref as React.Ref<HTMLDivElement>} className={className} {...rest}>
          {content}
        </div>
      );
    }

    return (
      <Link ref={ref as React.Ref<HTMLAnchorElement>} href={url} className={className} {...rest}>
        {content}
      </Link>
    );
  }
);

NotificationItem.displayName = 'NotificationItem';
