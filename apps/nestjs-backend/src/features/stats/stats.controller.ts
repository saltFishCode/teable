import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { TokenAccess } from '../auth/decorators/token.decorator';
import { PermissionGuard } from '../auth/guard/permission.guard';
import type { IBillingSummary } from './stats.service';
import { StatsService } from './stats.service';

@Controller('api/stats')
@UseGuards(PermissionGuard)
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Post(':baseId/billing')
  @Permissions('base|table_import')
  @TokenAccess()
  async generateBilling(@Param('baseId') baseId: string): Promise<IBillingSummary> {
    return this.statsService.generateBilling(baseId);
  }
}
