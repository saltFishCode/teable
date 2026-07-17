import { Controller, Get, Param, Query } from '@nestjs/common';
import type { IBaseSearchVo } from '@teable/openapi';
import { baseSearchRoSchema, IBaseSearchRo } from '@teable/openapi';
import { ZodValidationPipe } from '../../../zod.validation.pipe';
import { Permissions } from '../../auth/decorators/permissions.decorator';
import { AggregationOpenApiService } from './aggregation-open-api.service';

@Controller('api/base/:baseId/aggregation')
export class BaseAggregationOpenApiController {
  constructor(private readonly aggregationOpenApiService: AggregationOpenApiService) {}

  @Get('/search')
  @Permissions('base|read')
  async searchAcrossBase(
    @Param('baseId') baseId: string,
    @Query(new ZodValidationPipe(baseSearchRoSchema)) query: IBaseSearchRo
  ): Promise<IBaseSearchVo> {
    return this.aggregationOpenApiService.searchAcrossBase(baseId, query.search);
  }
}
