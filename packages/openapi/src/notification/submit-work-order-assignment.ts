import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { attachmentCellValueRoSchema } from '@teable/core';
import { axios } from '../axios';
import { registerRoute, urlBuilder } from '../utils';
import { z } from '../zod';
import { notificationWorkOrderAssignmentVoSchema } from './get-work-order-assignment';

export const SUBMIT_NOTIFICATION_WORK_ORDER_ASSIGNMENT =
  '/notifications/{notificationId}/work-order-assignment/submit';

// reviewOk / reviewRework：一原→二原作监的「审核人员」视角动作（issue #159 stage2）。
// 与动检/色检的 checkOk / rework 区分：后者作用于独立的「检查状态」字段，前者写工序「制作状态」。
export const workOrderAssignmentActionSchema = z.enum([
  'submit',
  'start',
  'checkOk',
  'rework',
  'reviewOk',
  'reviewRework',
]);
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
