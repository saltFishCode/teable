import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { z } from '@teable/openapi';
import { ZodValidationPipe } from '../../zod.validation.pipe';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { TokenAccess } from '../auth/decorators/token.decorator';
import { PermissionGuard } from '../auth/guard/permission.guard';
import type {
  IBillingSummary,
  IInternalMonthlyOutputSummary,
  IMonthlyOutputSourceValidationItem,
  IOutsourceMonthlyListSummary,
  IProductionBillingSummary,
} from './stats.service';
import { StatsService } from './stats.service';

const monthlyOutputSourceTableSchema = z.object({
  baseId: z.string(),
  tableId: z.string(),
});

const validateMonthlyOutputSourcesRoSchema = z.object({
  sourceSpaceId: z.string(),
  sourceTables: z.array(monthlyOutputSourceTableSchema),
});

const generateInternalMonthlyOutputRoSchema = z.object({
  sourceSpaceId: z.string(),
  sourceTables: z.array(monthlyOutputSourceTableSchema).min(1),
  targetTableName: z.string().trim().min(1),
  dateFieldName: z.string().trim().min(1).optional(),
  dateFrom: z.string().trim().min(1).optional(),
  dateTo: z.string().trim().min(1).optional(),
});

// 请款表在通用生成参数上多一个可选「价目表」定位(issue #113):传了则生成时自动查价填单价。
const generateProductionBillingRoSchema = generateInternalMonthlyOutputRoSchema.extend({
  priceTable: monthlyOutputSourceTableSchema.optional(),
});

type IValidateMonthlyOutputSourcesRo = z.infer<typeof validateMonthlyOutputSourcesRoSchema>;
type IGenerateInternalMonthlyOutputRo = z.infer<typeof generateInternalMonthlyOutputRoSchema>;
type IGenerateProductionBillingRo = z.infer<typeof generateProductionBillingRoSchema>;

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

  @Post(':baseId/internal-monthly-output/validate-sources')
  @Permissions('base|table_import')
  @TokenAccess()
  async validateInternalMonthlyOutputSources(
    @Param('baseId') baseId: string,
    @Body(new ZodValidationPipe(validateMonthlyOutputSourcesRoSchema))
    validateRo: IValidateMonthlyOutputSourcesRo
  ): Promise<IMonthlyOutputSourceValidationItem[]> {
    return this.statsService.validateInternalMonthlyOutputSources(
      baseId,
      validateRo.sourceSpaceId,
      validateRo.sourceTables
    );
  }

  @Post(':baseId/internal-monthly-output')
  @Permissions('base|table_import')
  @TokenAccess()
  async generateInternalMonthlyOutput(
    @Param('baseId') baseId: string,
    @Body(new ZodValidationPipe(generateInternalMonthlyOutputRoSchema))
    generateRo: IGenerateInternalMonthlyOutputRo
  ): Promise<IInternalMonthlyOutputSummary> {
    return this.statsService.generateInternalMonthlyOutput(baseId, generateRo);
  }

  // 请款表：来源/校验与内部产量统计同一套，故复用同样的请求 schema 与校验方法。
  @Post(':baseId/production-billing/validate-sources')
  @Permissions('base|table_import')
  @TokenAccess()
  async validateProductionBillingSources(
    @Param('baseId') baseId: string,
    @Body(new ZodValidationPipe(validateMonthlyOutputSourcesRoSchema))
    validateRo: IValidateMonthlyOutputSourcesRo
  ): Promise<IMonthlyOutputSourceValidationItem[]> {
    return this.statsService.validateInternalMonthlyOutputSources(
      baseId,
      validateRo.sourceSpaceId,
      validateRo.sourceTables
    );
  }

  @Post(':baseId/production-billing')
  @Permissions('base|table_import')
  @TokenAccess()
  async generateProductionBilling(
    @Param('baseId') baseId: string,
    @Body(new ZodValidationPipe(generateProductionBillingRoSchema))
    generateRo: IGenerateProductionBillingRo
  ): Promise<IProductionBillingSummary> {
    return this.statsService.generateProductionBilling(baseId, generateRo);
  }

  // 外包月产清单：来源/校验与内部产量统计同一套，故复用同样的请求 schema 与校验方法。
  @Post(':baseId/outsource-monthly-list/validate-sources')
  @Permissions('base|table_import')
  @TokenAccess()
  async validateOutsourceMonthlyListSources(
    @Param('baseId') baseId: string,
    @Body(new ZodValidationPipe(validateMonthlyOutputSourcesRoSchema))
    validateRo: IValidateMonthlyOutputSourcesRo
  ): Promise<IMonthlyOutputSourceValidationItem[]> {
    return this.statsService.validateInternalMonthlyOutputSources(
      baseId,
      validateRo.sourceSpaceId,
      validateRo.sourceTables
    );
  }

  @Post(':baseId/outsource-monthly-list')
  @Permissions('base|table_import')
  @TokenAccess()
  async generateOutsourceMonthlyList(
    @Param('baseId') baseId: string,
    @Body(new ZodValidationPipe(generateInternalMonthlyOutputRoSchema))
    generateRo: IGenerateInternalMonthlyOutputRo
  ): Promise<IOutsourceMonthlyListSummary> {
    return this.statsService.generateOutsourceMonthlyList(baseId, generateRo);
  }
}
