import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import type {
  INotificationWorkOrderAssignmentVo,
  ISubmitNotificationWorkOrderAssignmentRo,
} from '@teable/openapi';
import { submitNotificationWorkOrderAssignmentRoSchema } from '@teable/openapi';
import { ClsService } from 'nestjs-cls';
import type { IClsStore } from '../../types/cls';
import { ZodValidationPipe } from '../../zod.validation.pipe';
import { WorkOrderAssignmentNotificationService } from './work-order-assignment-notification.service';

@Controller('api/notifications')
export class WorkOrderAssignmentNotificationController {
  constructor(
    private readonly assignmentService: WorkOrderAssignmentNotificationService,
    private readonly cls: ClsService<IClsStore>
  ) {}

  @Get(':notificationId/work-order-assignment')
  async getWorkOrderAssignment(
    @Param('notificationId') notificationId: string
  ): Promise<INotificationWorkOrderAssignmentVo> {
    const currentUserId = this.cls.get('user.id');
    return this.assignmentService.getAssignment(currentUserId, notificationId);
  }

  @Post(':notificationId/work-order-assignment/submit')
  async submitWorkOrderAssignment(
    @Param('notificationId') notificationId: string,
    @Body(new ZodValidationPipe(submitNotificationWorkOrderAssignmentRoSchema))
    submitRo: ISubmitNotificationWorkOrderAssignmentRo
  ): Promise<INotificationWorkOrderAssignmentVo> {
    const currentUserId = this.cls.get('user.id');
    return this.assignmentService.submitAssignment(currentUserId, notificationId, submitRo);
  }
}
