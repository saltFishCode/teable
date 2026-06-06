import type { DehydratedState } from '@tanstack/react-query';
import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { ReactQueryKeys } from '@teable/sdk/config';
import { createQueryClient } from '@teable/sdk/context';
import type { GetServerSideProps, InferGetServerSidePropsType } from 'next';
import { useState } from 'react';
import { SsrApi } from '@/backend/api/rest/ssr-api';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { authConfig } from '@/features/i18n/auth.config';
import ensureLogin from '@/lib/ensureLogin';
import { getTranslationsProps } from '@/lib/i18n';
import withEnv from '@/lib/withEnv';

type Props = {
  oidcAvailable?: boolean | null;
};

const probeOidcAvailability = async () => {
  const issuer = process.env.BACKEND_OIDC_ISSUER?.trim().replace(/\/$/, '');
  const providers = process.env.SOCIAL_AUTH_PROVIDERS?.split(',') ?? [];
  if (!issuer || !providers.includes('oidc')) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(`${issuer}/.well-known/openid-configuration`, {
      signal: controller.signal,
      headers: {
        accept: 'application/json',
      },
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

export default function LoginRoute(
  props: InferGetServerSidePropsType<typeof getServerSideProps> & {
    dehydratedState: DehydratedState;
  }
) {
  const [queryClient] = useState(() => createQueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <HydrationBoundary state={props.dehydratedState}>
        <LoginPage oidcAvailable={props.oidcAvailable} />
      </HydrationBoundary>
    </QueryClientProvider>
  );
}

export const getServerSideProps: GetServerSideProps<Props> = withEnv(
  ensureLogin(async (context) => {
    const { i18nNamespaces } = authConfig;
    const queryClient = new QueryClient();
    const ssrApi = new SsrApi();
    await Promise.all([
      queryClient.fetchQuery({
        queryKey: ReactQueryKeys.getPublicSetting(),
        queryFn: () => ssrApi.getPublicSetting(),
      }),
    ]);
    return {
      props: {
        ...(await getTranslationsProps(context, i18nNamespaces)),
        dehydratedState: dehydrate(queryClient),
        oidcAvailable: await probeOidcAvailability(),
      },
    };
  }, true)
);
