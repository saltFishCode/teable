import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { axios } from '../../axios';
import { registerRoute } from '../../utils';
import { z } from '../../zod';

export const GET_ADMIN_USERS = '/admin/users';

export const getAdminUsersRoSchema = z.object({
  skip: z.coerce.number().int().min(0).default(0).optional(),
  take: z.coerce.number().int().min(1).max(200).default(50).optional(),
  search: z.string().trim().max(200).optional(),
});

export type IGetAdminUsersRo = z.infer<typeof getAdminUsersRoSchema>;

export const adminUserItemVoSchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  avatar: z.string().nullable(),
  phone: z.string().nullable(),
  isAdmin: z.boolean(),
  isSystem: z.boolean(),
  isTrialUsed: z.boolean(),
  lang: z.string().nullable(),
  hasPassword: z.boolean(),
  providers: z.array(z.string()),
  accountCount: z.number(),
  createdTime: z.string(),
  lastModifiedTime: z.string().nullable(),
  lastSignTime: z.string().nullable(),
  deactivatedTime: z.string().nullable(),
  deletedTime: z.string().nullable(),
  permanentDeletedTime: z.string().nullable(),
});

export type IAdminUserItemVo = z.infer<typeof adminUserItemVoSchema>;

export const adminUserListVoSchema = z.object({
  users: z.array(adminUserItemVoSchema),
  total: z.number(),
  skip: z.number(),
  take: z.number(),
});

export type IAdminUserListVo = z.infer<typeof adminUserListVoSchema>;

export const GetAdminUsersRoute: RouteConfig = registerRoute({
  method: 'get',
  path: GET_ADMIN_USERS,
  description: 'Get the admin user list',
  request: {
    query: getAdminUsersRoSchema,
  },
  responses: {
    200: {
      description: 'Returns the admin user list.',
      content: {
        'application/json': {
          schema: adminUserListVoSchema,
        },
      },
    },
  },
  tags: ['admin'],
});

export const getAdminUsers = async (params?: IGetAdminUsersRo) => {
  return axios.get<IAdminUserListVo>(GET_ADMIN_USERS, { params });
};
