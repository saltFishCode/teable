import { ScrollArea, Tabs, TabsList, TabsTrigger } from '@teable/ui-lib/shadcn';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { NextSeo } from 'next-seo';
import { useCallback, useMemo } from 'react';
import { TeableLogo } from '@/components/TeableLogo';
import { useAutoFavicon } from '@/features/app/hooks/useAutoFavicon';
import { useEnv } from '@/features/app/hooks/useEnv';
import { useInitializationZodI18n } from '@/features/app/hooks/useInitializationZodI18n';
import { authConfig } from '@/features/i18n/auth.config';
import { isValidRedirectPath } from '@/lib/isValidRedirectPath';
import { DescContent } from '../components/DescContent';
import { SignForm } from '../components/SignForm';
import { SocialAuth } from '../components/SocialAuth';
import { Terms } from '../components/Terms';
import { useDisallowSignUp } from '../useDisallowSignUp';

export const LoginPage = (props: {
  children?: React.ReactNode | React.ReactNode[];
  oidcAvailable?: boolean | null;
}) => {
  const { children, oidcAvailable } = props;
  useInitializationZodI18n();
  const { t } = useTranslation(authConfig.i18nNamespaces);
  const router = useRouter();
  useAutoFavicon();
  const redirect = decodeURIComponent((router.query.redirect as string) || '');
  const signType = 'signin';
  // const signType = router.pathname.endsWith('/signup') ? 'signup' : 'signin';
  const { passwordLoginDisabled } = useEnv();
  const disallowSignUp = useDisallowSignUp();
  const hasInvitationRedirect = useMemo(() => {
    try {
      const base =
        typeof window !== 'undefined' ? window.location.origin : 'http://placeholder.local';
      const url = new URL(redirect, base);
      return url.searchParams.has('invitationId') && url.searchParams.has('invitationCode');
    } catch {
      return false;
    }
  }, [redirect]);
  const onSuccess = useCallback(() => {
    if (redirect && isValidRedirectPath(redirect)) {
      router.push(redirect);
    } else {
      router.push({
        pathname: '/space',
        query: router.query,
      });
    }
  }, [redirect, router]);

  return (
    <ScrollArea className="h-screen">
      <div className="flex min-h-screen">
        <NextSeo title={signType === 'signin' ? t('auth:page.signin') : t('auth:page.signup')} />
        <div className="fixed left-5 top-5 flex flex-none items-center gap-2">
          {/* <TeableLogo className="size-8" /> */}
          {/* <span className="text-sm font-medium tracking-wide">LinkTo</span> */}
        </div>
        <DescContent />
        <div className="relative flex flex-1 shrink-0 flex-col items-center justify-center">
          <div className="absolute right-0 top-0 flex h-[4em] items-center justify-end bg-background px-5 lg:h-20">
            {/* <Tabs value={signType}>
              <TabsList>
                <Link href={{ pathname: '/auth/login', query: { ...router.query } }} shallow>
                  <TabsTrigger value="signin">{t('auth:button.signin')}</TabsTrigger>
                </Link>
                {(!disallowSignUp || hasInvitationRedirect) && (
                  <Link href={{ pathname: '/auth/signup', query: { ...router.query } }} shallow>
                    <TabsTrigger value="signup">{t('auth:button.signup')}</TabsTrigger>
                  </Link>
                )}
              </TabsList>
            </Tabs> */}
          </div>
          <div className="relative w-80 py-[5em] lg:py-24">
            {!passwordLoginDisabled && (
              <SignForm
                type={signType}
                onSuccess={onSuccess}
                title="本地登录"
                submitText="本地登录"
                hideSwitchLink
                description={
                  <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-foreground/90 shadow-sm">
                    <p>
                      <span className="font-semibold text-amber-700">提示：</span>
                      注册请选择 <span className="font-semibold">LinkTo</span>
                    </p>
                    <p className="mt-2">
                      完成注册后，可在账户设置中设置本地密码<br/>
                      用于在非工作时段内网登录
                    </p>
                  </div>
                }
              />
            )}
            <SocialAuth oidcAvailable={oidcAvailable} />
            {children}
            <Terms />
          </div>
        </div>
      </div>
    </ScrollArea>
  );
};
