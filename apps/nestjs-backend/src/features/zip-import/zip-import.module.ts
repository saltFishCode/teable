import { Module } from '@nestjs/common';
import { AttachmentsModule } from '../attachments/attachments.module';
import { FieldOpenApiModule } from '../field/open-api/field-open-api.module';
import { RecordOpenApiModule } from '../record/open-api/record-open-api.module';
import { StatsModule } from '../stats/stats.module';
import { TableOpenApiModule } from '../table/open-api/table-open-api.module';
import { ZipImportController } from './zip-import.controller';
import { ZipImportService } from './zip-import.service';

@Module({
  imports: [
    TableOpenApiModule,
    FieldOpenApiModule,
    RecordOpenApiModule,
    AttachmentsModule,
    StatsModule,
  ],
  controllers: [ZipImportController],
  providers: [ZipImportService],
  exports: [ZipImportService],
})
export class ZipImportModule {}
