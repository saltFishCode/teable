import { useMutation, useQuery } from '@tanstack/react-query';
import { ANONYMOUS_USER_ID, isAnonymous } from '@teable/core';
import { Lock } from '@teable/icons';
import { shareViewFormSubmit, userMe } from '@teable/openapi';
import { SessionProvider, ShareViewContext } from '@teable/sdk/context';
import { Button } from '@teable/ui-lib';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { useContext, useEffect, useMemo } from 'react';
import { FormPreviewer } from '@/features/app/blocks/view/form/components';
import { shareConfig } from '@/features/i18n/share.config';
import { FormViewBase } from './FormViewBase';
import { WorkOrderForm } from './WorkOrderForm';

export const FormView = () => {
  const { shareId, shareMeta, view } = useContext(ShareViewContext);
  // 工单模式(路线A):分享表单走制片模板工单逻辑,而非普通新增表单。
  const workOrderMode = (view?.options as { workOrderMode?: boolean } | undefined)?.workOrderMode;
  const { mutateAsync } = useMutation({
    mutationFn: shareViewFormSubmit,
  });
  // 工单模式提交时后端强制以真实登录用户写「人员」并拒绝匿名(form-submission.service),
  // 故无论分享是否勾选 requireLogin,工单模式都按「需登录」处理:拉取真实用户用于显示+提交前先登录。
  const requireLogin = shareMeta?.submit?.requireLogin || workOrderMode;
  const { t } = useTranslation(shareConfig.i18nNamespaces);
  const router = useRouter();
  const { embed } = router.query;
  // Check real auth state via API when requireLogin is enabled,
  // since SessionProvider in share view always uses ANONYMOUS_USER_ID
  const { data: authUser, isLoading: isAuthLoading } = useQuery({
    queryKey: ['share-form-auth'],
    queryFn: () => userMe().then((res) => res.data),
    enabled: !!requireLogin,
    retry: false,
  });

  const needLogin =
    requireLogin && !isAuthLoading && (!authUser || (authUser && isAnonymous(authUser.id)));

  const onSubmit = async (fields: Record<string, unknown>) => {
    await mutateAsync({ shareId, fields });
  };

  const handleLogin = () => {
    const loginUrl = `/auth/login?redirect=${encodeURIComponent(router.asPath)}`;
    if (embed) {
      window.open(loginUrl, '_blank');
    } else {
      router.push(loginUrl);
    }
  };

  const user = useMemo(() => {
    return {
      id: authUser?.id ?? ANONYMOUS_USER_ID,
      name: authUser?.name ?? ANONYMOUS_USER_ID,
      email: authUser?.email ?? '',
      notifyMeta: authUser?.notifyMeta ?? {},
      hasPassword: authUser?.hasPassword ?? false,
      isAdmin: authUser?.isAdmin ?? false,
    };
  }, [authUser]);

  useEffect(() => {
    console.debug('[ShareFormView] auth state', {
      shareId,
      workOrderMode: Boolean(workOrderMode),
      requireLogin,
      isAuthLoading,
      needLogin,
      authUser: authUser
        ? {
            id: authUser.id,
            name: authUser.name,
            email: authUser.email,
          }
        : null,
      sessionUser: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  }, [authUser, isAuthLoading, needLogin, requireLogin, shareId, user, workOrderMode]);

  return (
    <div className="relative flex size-full">
      <SessionProvider user={user} disabledApi>
        {workOrderMode ? (
          <WorkOrderForm
            shareId={shareId}
            ready={!needLogin}
            authUser={authUser}
            needLogin={needLogin}
            isAuthLoading={isAuthLoading}
          />
        ) : embed ? (
          <FormViewBase submit={needLogin ? undefined : onSubmit} />
        ) : (
          <FormPreviewer submit={needLogin ? undefined : onSubmit} />
        )}
      </SessionProvider>
      {needLogin && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4 rounded-lg border bg-background p-8 shadow-lg">
            <Lock className="size-10 text-muted-foreground" />
            <p className="text-center text-sm text-muted-foreground">
              {t('share:form.requireLoginTip')}
            </p>
            <Button onClick={handleLogin}>{t('share:form.login')}</Button>
          </div>
        </div>
      )}
    </div>
  );
};
