import { GithubLogo, GoogleLogo } from '@teable/icons';
import { Button } from '@teable/ui-lib/shadcn';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { useMemo } from 'react';
import { useEnv } from '@/features/app/hooks/useEnv';
import { authConfig } from '@/features/i18n/auth.config';
import { isValidRedirectPath } from '@/lib/isValidRedirectPath';

export const providersAll = [
  {
    id: 'github',
    text: 'Github',
    Icon: GithubLogo,
    authUrl: '/api/auth/github',
  },
  {
    id: 'google',
    text: 'Google',
    Icon: GoogleLogo,
    authUrl: '/api/auth/google',
  },
  {
    id: 'oidc',
    text: 'LinkTo',
    authUrl: '/api/auth/oidc',
  },
];

export const SocialAuth = (props: { oidcAvailable?: boolean | null }) => {
  const { oidcAvailable } = props;
  const { t } = useTranslation(authConfig.i18nNamespaces);
  const { socialAuthProviders, passwordLoginDisabled } = useEnv();
  const router = useRouter();
  const rawRedirect = router.query.redirect as string;
  const redirect = rawRedirect && isValidRedirectPath(rawRedirect) ? rawRedirect : '';

  const providers = useMemo(
    () => providersAll.filter((provider) => socialAuthProviders?.includes(provider.id)),
    [socialAuthProviders]
  );

  const oidcHint =
    oidcAvailable === false
      ? 'LinkTo 当前不可用，请使用已配置的本地密码登录。注册或首次登录需工作时段通过LinkTo进行'
      : '注册请使用 LinkTo，注册后可在账户设置中设置本地密码';

  const onClick = (authUrl: string) => {
    window.location.href = redirect
      ? `${authUrl}?redirect_uri=${encodeURIComponent(redirect)}`
      : authUrl;
  };

  if (!providers.length) {
    return;
  }

  return (
    <>
      {!passwordLoginDisabled && (
        <div className="relative my-5">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-background px-2 text-muted-foreground">
              {t('auth:socialAuth.title')}
            </span>
          </div>
        </div>
      )}
      <div className="space-y-2">
        {providers.map(({ id, text, Icon, authUrl }) => (
          <Button
            key={id}
            className="w-full"
            // variant="outline"
            disabled={id === 'oidc' && oidcAvailable === false}
            onClick={() => onClick(authUrl)}
          >
            {Icon && <Icon className="size-4" />}
            {text}
          </Button>
        ))}
        {providers.some((provider) => provider.id === 'oidc') && (
          <div
            className={
              oidcAvailable === false
                ? 'space-y-1 text-xs leading-5 text-destructive'
                : 'space-y-1 text-xs leading-5 text-muted-foreground'
            }
          >
            <p>{oidcHint}</p>
            <p>可注册时段: 工作日 10:00 ~ 22:30</p>
          </div>
        )}
      </div>
    </>
  );
};
