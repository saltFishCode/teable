import type { RouteConfig } from '@asteasolutions/zod-to-openapi';
import { axios } from '../axios';
import { registerRoute } from '../utils';
import { z } from '../zod';

export const SING_OUT = '/auth/signout';

export const signoutVoSchema = z.object({
  redirectUrl: z.string().optional(),
});

export type ISignoutVo = z.infer<typeof signoutVoSchema>;

export const SignoutRoute: RouteConfig = registerRoute({
  method: 'post',
  path: SING_OUT,
  description: 'Sign out',
  responses: {
    200: {
      description: 'Sign out successfully',
      content: {
        'application/json': {
          schema: signoutVoSchema,
        },
      },
    },
  },
  tags: ['auth'],
});

export const signout = async () => {
  return axios.post<ISignoutVo>(SING_OUT);
};
