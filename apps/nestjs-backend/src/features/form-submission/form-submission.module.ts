import { Module } from '@nestjs/common';
import { FieldOpenApiModule } from '../field/open-api/field-open-api.module';
import { RecordOpenApiModule } from '../record/open-api/record-open-api.module';
import { RecordModule } from '../record/record.module';
import { TableOpenApiModule } from '../table/open-api/table-open-api.module';
import { FormSubmissionController } from './form-submission.controller';
import { FormSubmissionService } from './form-submission.service';
import { ReviewerNotificationListener } from './reviewer-notification.listener';
import { WorkOrderAssignmentNotificationController } from './work-order-assignment-notification.controller';
import { WorkOrderAssignmentNotificationService } from './work-order-assignment-notification.service';

@Module({
  imports: [FieldOpenApiModule, RecordModule, RecordOpenApiModule, TableOpenApiModule],
  controllers: [FormSubmissionController, WorkOrderAssignmentNotificationController],
  providers: [
    FormSubmissionService,
    WorkOrderAssignmentNotificationService,
    ReviewerNotificationListener,
  ],
  exports: [FormSubmissionService],
})
export class FormSubmissionModule {}
