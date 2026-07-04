import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { axios } from '../axios';
import { registerRoute, urlBuilder } from '../utils';
import { z } from '../zod';
import { notificationListVoSchema } from './get-list';

export const GET_WORK_ORDER_ASSIGNMENT_NOTIFICATION_LIST = '/notifications/work-order-assignments';

export const getWorkOrderAssignmentNotificationListQuerySchema = z.object({
  cursor: z.string().nullish(),
});

export type IGetWorkOrderAssignmentNotificationListQuery = z.infer<
  typeof getWorkOrderAssignmentNotificationListQuerySchema
>;

export const workOrderAssignmentNotificationListVoSchema = z.object({
  notifications: notificationListVoSchema,
  nextCursor: z.string().nullish(),
  pendingCount: z.number().int().nonnegative(),
});

export type IWorkOrderAssignmentNotificationListVo = z.infer<
  typeof workOrderAssignmentNotificationListVoSchema
>;

export const GetWorkOrderAssignmentNotificationListRoute: RouteConfig = registerRoute({
  method: 'get',
  path: GET_WORK_ORDER_ASSIGNMENT_NOTIFICATION_LIST,
  description: 'List work-order assignment notifications for current user',
  request: {
    query: getWorkOrderAssignmentNotificationListQuerySchema,
  },
  responses: {
    200: {
      description: 'Successful response, return work-order assignment notifications.',
      content: {
        'application/json': {
          schema: workOrderAssignmentNotificationListVoSchema,
        },
      },
    },
  },
  tags: ['notification'],
});

export const getWorkOrderAssignmentNotificationList = async (
  query: IGetWorkOrderAssignmentNotificationListQuery
) => {
  return axios.get<IWorkOrderAssignmentNotificationListVo>(
    urlBuilder(GET_WORK_ORDER_ASSIGNMENT_NOTIFICATION_LIST),
    { params: query }
  );
};
