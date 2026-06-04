import { Module } from '@nestjs/common';
import { FieldOpenApiModule } from '../field/open-api/field-open-api.module';
import { TableOpenApiModule } from '../table/open-api/table-open-api.module';
import { ViewOpenApiModule } from '../view/open-api/view-open-api.module';
import { ViewModule } from '../view/view.module';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';

@Module({
  imports: [TableOpenApiModule, FieldOpenApiModule, ViewOpenApiModule, ViewModule],
  controllers: [StatsController],
  providers: [StatsService],
  exports: [StatsService],
})
export class StatsModule {}
