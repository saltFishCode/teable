import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { FieldType, attachmentCellValueSchema } from '@teable/core';
import { axios } from '../axios';
import { registerRoute, urlBuilder } from '../utils';
import { z } from '../zod';

export const GET_NOTIFICATION_WORK_ORDER_ASSIGNMENT =
  '/notifications/{notificationId}/work-order-assignment';

export const workOrderAssignmentTaskStateSchema = z.enum(['pending', 'submitted', 'expired']);
export type IWorkOrderAssignmentTaskState = z.infer<typeof workOrderAssignmentTaskStateSchema>;

export const workOrderAssignmentFieldSchema = z.object({
  name: z.string(),
  type: z.nativeEnum(FieldType),
  value: z.unknown().optional(),
  editable: z.boolean(),
});
export type IWorkOrderAssignmentField = z.infer<typeof workOrderAssignmentFieldSchema>;

export const workOrderAssignmentSectionSchema = z.object({
  process: z.string(),
  fields: z.array(workOrderAssignmentFieldSchema),
});
export type IWorkOrderAssignmentSection = z.infer<typeof workOrderAssignmentSectionSchema>;

export const notificationWorkOrderAssignmentVoSchema = z.object({
  notificationId: z.string(),
  tableId: z.string(),
  tableName: z.string(),
  recordId: z.string(),
  process: z.string(),
  fieldName: z.string(),
  assignedAt: z.string(),
  taskState: workOrderAssignmentTaskStateSchema,
  taskStateTime: z.string().optional(),
  assigner: z
    .object({
      id: z.string(),
      name: z.string(),
      avatarUrl: z.string().nullable().optional(),
    })
    .nullable(),
  assignee: z.object({
    id: z.string(),
    name: z.string(),
    avatarUrl: z.string().nullable().optional(),
  }),
  project: z.string().optional(),
  shotNo: z.string().optional(),
  currentStage: workOrderAssignmentSectionSchema,
  previousStages: z.array(workOrderAssignmentSectionSchema),
  allStages: z.array(workOrderAssignmentSectionSchema),
  existingArtifacts: attachmentCellValueSchema,
});
export type INotificationWorkOrderAssignmentVo = z.infer<
  typeof notificationWorkOrderAssignmentVoSchema
>;

export const GetNotificationWorkOrderAssignmentRoute: RouteConfig = registerRoute({
  method: 'get',
  path: GET_NOTIFICATION_WORK_ORDER_ASSIGNMENT,
  description: 'Get assignment detail for a work-order notification',
  request: {
    params: z.object({
      notificationId: z.string(),
    }),
  },
  responses: {
    200: {
      description: 'Successful response, return assignment detail.',
      content: {
        'application/json': {
          schema: notificationWorkOrderAssignmentVoSchema,
        },
      },
    },
  },
  tags: ['notification'],
});

export const getNotificationWorkOrderAssignment = async (notificationId: string) => {
  return axios.get<INotificationWorkOrderAssignmentVo>(
    urlBuilder(GET_NOTIFICATION_WORK_ORDER_ASSIGNMENT, { notificationId })
  );
};
