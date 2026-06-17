import { Module } from '@nestjs/common';
import { FieldOpenApiModule } from '../field/open-api/field-open-api.module';
import { RecordOpenApiModule } from '../record/open-api/record-open-api.module';
import { RecordModule } from '../record/record.module';
import { FormSubmissionController } from './form-submission.controller';
import { FormSubmissionService } from './form-submission.service';

@Module({
  imports: [FieldOpenApiModule, RecordModule, RecordOpenApiModule],
  controllers: [FormSubmissionController],
  providers: [FormSubmissionService],
  exports: [FormSubmissionService],
})
export class FormSubmissionModule {}
