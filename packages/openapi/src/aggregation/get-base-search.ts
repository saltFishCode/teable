import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { axios } from '../axios';
import { registerRoute, urlBuilder } from '../utils';
import { z } from '../zod';

export const baseSearchHitVoSchema = z.object({
  recordId: z.string(),
  title: z.string(),
});

export type IBaseSearchHitVo = z.infer<typeof baseSearchHitVoSchema>;

export const baseSearchTableVoSchema = z.object({
  tableId: z.string(),
  name: z.string(),
  count: z.number(),
  hits: z.array(baseSearchHitVoSchema),
});

export type IBaseSearchTableVo = z.infer<typeof baseSearchTableVoSchema>;

export const baseSearchVoSchema = z.object({
  tables: z.array(baseSearchTableVoSchema),
  total: z.number(),
});

export type IBaseSearchVo = z.infer<typeof baseSearchVoSchema>;

export const baseSearchRoSchema = z.object({
  search: z.string(),
});

export type IBaseSearchRo = z.infer<typeof baseSearchRoSchema>;

export const GET_BASE_SEARCH = '/base/{baseId}/aggregation/search';

export const GetBaseSearchRoute: RouteConfig = registerRoute({
  method: 'get',
  path: GET_BASE_SEARCH,
  summary: 'Search across all tables in a base',
  description:
    'Search every table in the base and return per-table match counts and a capped list of hit records',
  request: {
    params: z.object({
      baseId: z.string(),
    }),
    query: baseSearchRoSchema,
  },
  responses: {
    200: {
      description: 'Base-wide search result, grouped by table',
      content: {
        'application/json': {
          schema: baseSearchVoSchema,
        },
      },
    },
  },
  tags: ['aggregation'],
});

export const getBaseSearch = async (baseId: string, query: IBaseSearchRo) => {
  return axios.get<IBaseSearchVo>(urlBuilder(GET_BASE_SEARCH, { baseId }), {
    params: query,
  });
};
