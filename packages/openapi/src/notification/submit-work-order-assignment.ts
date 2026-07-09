import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { attachmentCellValueRoSchema } from '@teable/core';
import { axios } from '../axios';
import { registerRoute, urlBuilder } from '../utils';
import { z } from '../zod';
import { notificationWorkOrderAssignmentVoSchema } from './get-work-order-assignment';

export const SUBMIT_NOTIFICATION_WORK_ORDER_ASSIGNMENT =
  '/notifications/{notificationId}/work-order-assignment/submit';

export const workOrderAssignmentActionSchema = z.enum(['submit', 'start', 'checkOk', 'rework']);
export type IWorkOrderAssignmentAction = z.infer<typeof workOrderAssignmentActionSchema>;

export const submitNotificationWorkOrderAssignmentRoSchema = z.object({
  action: workOrderAssignmentActionSchema.optional(),
  remark: z.string().optional(),
  piecework: z.number().finite().optional(),
  attachments: attachmentCellValueRoSchema.optional(),
});
export type ISubmitNotificationWorkOrderAssignmentRo = z.infer<
  typeof submitNotificationWorkOrderAssignmentRoSchema
>;

export const SubmitNotificationWorkOrderAssignmentRoute: RouteConfig = registerRoute({
  method: 'post',
  path: SUBMIT_NOTIFICATION_WORK_ORDER_ASSIGNMENT,
  description: 'Submit a work-order assignment notification',
  request: {
    params: z.object({
      notificationId: z.string(),
    }),
    body: {
      content: {
        'application/json': {
          schema: submitNotificationWorkOrderAssignmentRoSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Successful response, return latest assignment detail.',
      content: {
        'application/json': {
          schema: notificationWorkOrderAssignmentVoSchema,
        },
      },
    },
  },
  tags: ['notification'],
});

export const submitNotificationWorkOrderAssignment = async (params: {
  notificationId: string;
  submitNotificationWorkOrderAssignmentRo: ISubmitNotificationWorkOrderAssignmentRo;
}) => {
  const { notificationId, submitNotificationWorkOrderAssignmentRo } = params;
  return axios.post(
    urlBuilder(SUBMIT_NOTIFICATION_WORK_ORDER_ASSIGNMENT, { notificationId }),
    submitNotificationWorkOrderAssignmentRo
  );
};
