import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { TokenAccess } from '../auth/decorators/token.decorator';
import { PermissionGuard } from '../auth/guard/permission.guard';
import type { IStatsSummary } from './stats.service';
import { StatsService } from './stats.service';

interface IGenerateInternalOutputRo {
  month?: string;
}

@Controller('api/stats')
@UseGuards(PermissionGuard)
export class StatsController {
  constructor(private readonly statsService: StatsService) {}

  @Post(':baseId/internal-output')
  @Permissions('base|table_import')
  @TokenAccess()
  async generateInternalOutput(
    @Param('baseId') baseId: string,
    @Body() body?: IGenerateInternalOutputRo
  ): Promise<IStatsSummary> {
    return this.statsService.generateInternalOutputByBase(baseId, body?.month);
  }
}
