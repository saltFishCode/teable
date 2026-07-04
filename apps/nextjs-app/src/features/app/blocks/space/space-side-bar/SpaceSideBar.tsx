import { useQuery } from '@tanstack/react-query';
import { Database, Home, Trash2, ShieldUser } from '@teable/icons';
import { getWorkOrderAssignmentNotificationList } from '@teable/openapi';
import { useSession } from '@teable/sdk/hooks';
import { cn } from '@teable/ui-lib/shadcn';
import { Button } from '@teable/ui-lib/shadcn/ui/button';
import { Building2, ListTodo } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useTranslation } from 'next-i18next';
import { PinList } from './PinList';
import { SpaceList } from './SpaceList';
import { spaceConfig } from '@/features/i18n/space.config';

export const SpaceSideBar = (props: { isAdmin?: boolean | null }) => {
  const { isAdmin } = props;
  const router = useRouter();
  const { t, i18n } = useTranslation(spaceConfig.i18nNamespaces);
  const { user } = useSession();
  const organization = user?.organization;
  const assignmentLabel = i18n.language.startsWith('zh') ? '分配给我的' : 'Assigned to me';
  const { data: assignmentMeta } = useQuery({
    queryKey: ['notification-work-order-assignment-list', 'sidebar-count'],
    queryFn: () =>
      getWorkOrderAssignmentNotificationList({ cursor: undefined }).then((res) => res.data),
  });

  const pageRoutes: {
    href: string;
    text: string;
    Icon: React.FC<{ className?: string }>;
    hidden?: boolean;
  }[] = [
    {
      href: '/space',
      text: t('space:allSpaces'),
      Icon: Home,
    },
    {
      href: '/space/shared-base',
      text: t('space:sharedBase.title'),
      Icon: Database,
    },
    {
      href: '/space/assigned-to-me',
      text: assignmentLabel,
      Icon: ListTodo,
    },
    {
      href: `/enterprise/${organization?.id}`,
      text: t('noun.organizationPanel'),
      Icon: Building2,
      hidden: !organization?.isAdmin,
    },
    {
      href: '/admin/setting',
      text: t('noun.adminPanel'),
      Icon: ShieldUser,
      hidden: !isAdmin,
    },
    {
      href: '/space/trash',
      text: t('noun.trash'),
      Icon: Trash2,
    },
  ];
  return (
    <>
      <div className="flex flex-col gap-2 px-3">
        <ul>
          {pageRoutes.map(({ href, text, Icon, hidden }) => {
            if (hidden) return null;
            const isAssignedToMe = href === '/space/assigned-to-me';
            return (
              <li key={href}>
                <Button
                  variant="ghost"
                  size={'xs'}
                  asChild
                  className={cn(
                    'w-full justify-start text-sm px-2 my-[2px]',
                    href === router.pathname && 'bg-accent'
                  )}
                >
                  <Link href={href} className="font-normal">
                    <Icon className="size-4 shrink-0" />
                    <p className="truncate">{text}</p>
                    <div className="grow basis-0"></div>
                    {isAssignedToMe && assignmentMeta?.pendingCount ? (
                      <span className="min-w-6 rounded-full bg-red-500/80 px-2 py-0.5 text-center text-xs font-medium leading-none text-white">
                        {assignmentMeta.pendingCount}
                      </span>
                    ) : null}
                  </Link>
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <PinList className="max-h-[30vh] flex-none" />
        <SpaceList />
      </div>
    </>
  );
};
