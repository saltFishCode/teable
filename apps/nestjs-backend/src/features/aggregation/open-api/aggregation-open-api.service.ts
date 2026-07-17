import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { StatisticsFunc } from '@teable/core';
import { FieldKeyType, getValidStatisticFunc } from '@teable/core';
import { PrismaService } from '@teable/db-main-prisma';
import type {
  ISearchIndexByQueryRo,
  IAggregationRo,
  IAggregationVo,
  IBaseSearchVo,
  ICalendarDailyCollectionRo,
  ICalendarDailyCollectionVo,
  IGroupPointsRo,
  IGroupPointsVo,
  IQueryBaseRo,
  IRowCountVo,
  ISearchCountRo,
  IRecordIndexRo,
  IRecordIndexVo,
  ISelectionAggregationRo,
} from '@teable/openapi';
import { forIn, isEmpty, map } from 'lodash';
import { RecordService } from '../../record/record.service';
import { IAggregationService } from '../aggregation.service.interface';
import type { IWithView } from '../aggregation.service.interface';
import { InjectAggregationService } from '../aggregation.service.provider';

// How many hit records to return per table for the base-wide search results panel. The total match
// count is still reported accurately via search-count; this only bounds the previewed rows.
const baseSearchHitCap = 8;

@Injectable()
export class AggregationOpenApiService {
  private readonly logger = new Logger(AggregationOpenApiService.name);

  constructor(
    @InjectAggregationService() private readonly aggregationService: IAggregationService,
    private readonly recordService: RecordService,
    private readonly prismaService: PrismaService
  ) {}

  async searchAcrossBase(baseId: string, search: string): Promise<IBaseSearchVo> {
    const keyword = search?.trim();
    if (!keyword) {
      return { tables: [], total: 0 };
    }

    const tables = await this.prismaService.tableMeta.findMany({
      where: { baseId, deletedTime: null },
      select: { id: true, name: true },
      orderBy: { order: 'asc' },
    });

    // Field scope is meaningless across heterogeneous tables, so every table searches all of its
    // own fields (empty field id); the trailing `true` restricts the record fetch to matching rows.
    const searchTuple: [string, string, boolean] = [keyword, '', true];

    // Fan out to each table reusing the existing single-table search path. Table counts per base are
    // modest here, so a flat Promise.all is acceptable; add a concurrency cap if bases grow wide.
    const perTable = await Promise.all(
      tables.map(async (table) => {
        try {
          const { count } = await this.aggregationService.getSearchCount(table.id, {
            search: searchTuple,
          });
          if (!count) {
            return null;
          }
          const { records } = await this.recordService.getRecords(table.id, {
            search: searchTuple,
            take: baseSearchHitCap,
            fieldKeyType: FieldKeyType.Id,
          });
          return {
            tableId: table.id,
            name: table.name,
            count,
            hits: records.map((record) => ({ recordId: record.id, title: record.name ?? '' })),
          };
        } catch (error) {
          this.logger.error(
            `searchAcrossBase failed for table ${table.id}: ${(error as Error).message}`,
            (error as Error).stack
          );
          return null;
        }
      })
    );

    const resultTables = perTable.filter(
      (table): table is NonNullable<typeof table> => table !== null
    );

    return {
      tables: resultTables,
      total: resultTables.reduce((sum, table) => sum + table.count, 0),
    };
  }

  async getAggregation(tableId: string, query?: IAggregationRo): Promise<IAggregationVo> {
    const {
      viewId,
      filter: customFilter,
      field: aggregationFields,
      groupBy,
      ignoreViewQuery,
    } = query || {};

    let withView: IWithView = {
      viewId: ignoreViewQuery ? undefined : viewId,
      customFilter,
      groupBy,
    };

    const fieldStatistics: Array<{ fieldId: string; statisticFunc: StatisticsFunc }> = [];

    forIn(aggregationFields, (value: string[], key) => {
      const fieldStats = map(value, (item) => ({
        fieldId: item,
        statisticFunc: key as StatisticsFunc,
      }));

      fieldStatistics.push(...fieldStats);
    });

    const validFieldStats = await this.validFieldStats(tableId, fieldStatistics);
    if (validFieldStats) {
      withView = { ...withView, customFieldStats: validFieldStats };
    }

    const result = await this.aggregationService.performAggregation({
      tableId: tableId,
      withView,
      search: query?.search,
      useQueryModel: true,
    });
    return { aggregations: result?.aggregations };
  }

  async getRowCount(tableId: string, query: IQueryBaseRo = {}): Promise<IRowCountVo> {
    const result = await this.aggregationService.performRowCount(tableId, query);
    return {
      rowCount: result.rowCount,
    };
  }

  async getGroupPoints(
    tableId: string,
    query?: IGroupPointsRo,
    useQueryModel = true
  ): Promise<IGroupPointsVo> {
    return await this.aggregationService.getGroupPoints(tableId, query, useQueryModel);
  }

  async getCalendarDailyCollection(
    tableId: string,
    query: ICalendarDailyCollectionRo
  ): Promise<ICalendarDailyCollectionVo> {
    return await this.aggregationService.getCalendarDailyCollection(tableId, query);
  }

  async getRecordIndex(tableId: string, query: IRecordIndexRo): Promise<IRecordIndexVo> {
    return await this.aggregationService.getRecordIndex(tableId, query);
  }

  private async validFieldStats(
    tableId: string,
    fieldStatistics: Array<{ fieldId: string; statisticFunc: StatisticsFunc }>
  ) {
    if (isEmpty(fieldStatistics)) {
      return;
    }
    let result: Array<{ fieldId: string; statisticFunc: StatisticsFunc }> | undefined;

    const fieldIds = fieldStatistics.map((item) => item.fieldId);
    const { fieldInstanceMap } = await this.aggregationService.getFieldsData(tableId, fieldIds);

    fieldStatistics.forEach(({ fieldId, statisticFunc }) => {
      const fieldInstance = fieldInstanceMap[fieldId];
      if (!fieldInstance) {
        throw new BadRequestException(`field: '${fieldId}' is invalid`);
      }

      const validStatisticFunc = getValidStatisticFunc(fieldInstance);
      if (!validStatisticFunc.includes(statisticFunc)) {
        throw new BadRequestException(
          `field: '${fieldId}', aggregation func: '${statisticFunc}' is invalid, Only the following func are allowed: [${validStatisticFunc}]`
        );
      }

      (result = result ?? []).push({ fieldId, statisticFunc });
    });
    return result;
  }

  public async getSearchCount(tableId: string, queryRo: ISearchCountRo, projection?: string[]) {
    return await this.aggregationService.getSearchCount(tableId, queryRo, projection);
  }

  public async getRecordIndexBySearchOrder(
    tableId: string,
    queryRo: ISearchIndexByQueryRo,
    projection?: string[]
  ) {
    return await this.aggregationService.getRecordIndexBySearchOrder(tableId, queryRo, projection);
  }

  // Selection aggregation = the existing aggregation flow + a row-range slice.
  // Same recipe as getAggregation: build customFieldStats, validate them, then
  // delegate to performAggregation. Two deltas:
  //   1. skip/take/orderBy thread through to scope the BASE CTE to the slice.
  //   2. groupBy (if any) is folded INTO orderBy as a sort prefix and NOT
  //      passed via withView. Two reasons:
  //        a. `performGroupedAggregation` keys aggregations by fieldId, so a
  //           request asking multiple funcs for the same field (chip asks
  //           Sum + Filled) loses all but the last entry. Bypassing it keeps
  //           every (fieldId, aggFunc) result intact.
  //        b. The same routine re-runs handleAggregation without skip/take,
  //           which would compute group totals over the whole view instead of
  //           the slice — pointless work for the chip, which only reads
  //           `total`.
  //      The group prefix in orderBy preserves grid row order (records list
  //      uses [...groupBy, ...orderBy] for its sort, mirrored here).
  async getSelectionAggregation(
    tableId: string,
    query: ISelectionAggregationRo
  ): Promise<IAggregationVo> {
    const {
      viewId,
      filter: customFilter,
      field: aggregationFields,
      groupBy,
      collapsedGroupIds,
      ignoreViewQuery,
      skip,
      take,
      orderBy,
    } = query;

    const sortWithGroup = [...(groupBy ?? []), ...(orderBy ?? [])];

    // Translate collapsedGroupIds into a SQL filter (records in collapsed
    // groups are excluded from the BASE CTE) so skip/take indexes the same
    // visible-record sequence the grid renders. Same recipe records list uses.
    let filterWithCollapsed = customFilter;
    if (groupBy?.length && collapsedGroupIds?.length) {
      const { filter } = await this.recordService.getGroupRelatedData(tableId, {
        viewId,
        ignoreViewQuery,
        filter: customFilter,
        groupBy,
        collapsedGroupIds,
        search: query.search,
      });
      filterWithCollapsed = filter;
    }

    let withView: IWithView = {
      viewId: ignoreViewQuery ? undefined : viewId,
      customFilter: filterWithCollapsed,
      // Intentionally NOT passing groupBy (folded into orderBy above).
    };

    const fieldStatistics: Array<{ fieldId: string; statisticFunc: StatisticsFunc }> = [];
    forIn(aggregationFields, (value: string[], key) => {
      const fieldStats = map(value, (item) => ({
        fieldId: item,
        statisticFunc: key as StatisticsFunc,
      }));
      fieldStatistics.push(...fieldStats);
    });

    const validFieldStats = await this.validFieldStats(tableId, fieldStatistics);
    if (validFieldStats) {
      withView = { ...withView, customFieldStats: validFieldStats };
    }

    const result = await this.aggregationService.performAggregation({
      tableId,
      withView,
      search: query.search,
      // useQueryModel must stay false here: the tableCache path skips BASE CTE
      // pagination, which would silently aggregate the entire view.
      useQueryModel: false,
      skip,
      take,
      orderBy: sortWithGroup.length ? sortWithGroup : undefined,
    });
    return { aggregations: result?.aggregations };
  }
}
