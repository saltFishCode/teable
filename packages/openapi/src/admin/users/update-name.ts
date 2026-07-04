import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { axios } from '../../axios';
import type { IUpdateUserNameRo } from '../../user/update-name';
import { updateUserNameRoSchema } from '../../user/update-name';
import { registerRoute, urlBuilder } from '../../utils';
import { z } from '../../zod';

export const UPDATE_ADMIN_USER_NAME = '/admin/users/{userId}/name';

export const UpdateAdminUserNameRoute: RouteConfig = registerRoute({
  method: 'patch',
  path: UPDATE_ADMIN_USER_NAME,
  description: 'Update user name as admin',
  request: {
    params: z.object({
      userId: z.string(),
    }),
    body: {
      content: {
        'application/json': {
          schema: updateUserNameRoSchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Successfully update.',
    },
  },
  tags: ['admin'],
});

export const updateAdminUserName = async (userId: string, updateUserNameRo: IUpdateUserNameRo) => {
  return axios.patch<void>(urlBuilder(UPDATE_ADMIN_USER_NAME, { userId }), updateUserNameRo);
};
