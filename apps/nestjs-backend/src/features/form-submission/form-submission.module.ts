import { Module } from '@nestjs/common';
import { FieldOpenApiModule } from '../field/open-api/field-open-api.module';
import { RecordOpenApiModule } from '../record/open-api/record-open-api.module';
import { RecordModule } from '../record/record.module';
import { TableOpenApiModule } from '../table/open-api/table-open-api.module';
import { FormSubmissionController } from './form-submission.controller';
import { FormSubmissionService } from './form-submission.service';

@Module({
  imports: [FieldOpenApiModule, RecordModule, RecordOpenApiModule, TableOpenApiModule],
  controllers: [FormSubmissionController],
  providers: [FormSubmissionService],
  exports: [FormSubmissionService],
})
export class FormSubmissionModule {}
