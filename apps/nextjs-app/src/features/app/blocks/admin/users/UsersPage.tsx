import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { IAdminUserItemVo } from '@teable/openapi';
import { getAdminUsers, updateAdminUserName } from '@teable/openapi';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import dayjs from 'dayjs';
import { useTranslation } from 'next-i18next';
import { useMemo, useState } from 'react';

const PAGE_SIZE = 50;

const formatDateTime = (value?: string | null) => {
  if (!value) {
    return '-';
  }

  return dayjs(value).format('YYYY-MM-DD HH:mm:ss');
};

const StatusBadges = ({ user }: { user: IAdminUserItemVo }) => {
  const { t } = useTranslation('common');

  return (
    <div className="flex flex-wrap gap-1">
      {user.isAdmin && (
        <Badge variant="default">
          {t('admin.userList.badges.admin', { defaultValue: 'Admin' })}
        </Badge>
      )}
      {user.isSystem && (
        <Badge variant="secondary">
          {t('admin.userList.badges.system', { defaultValue: 'System' })}
        </Badge>
      )}
      {user.deactivatedTime && (
        <Badge variant="outline">
          {t('admin.userList.badges.deactivated', { defaultValue: 'Deactivated' })}
        </Badge>
      )}
      {user.deletedTime && (
        <Badge variant="outline">
          {t('admin.userList.badges.deleted', { defaultValue: 'Deleted' })}
        </Badge>
      )}
      {user.permanentDeletedTime && (
        <Badge variant="outline">
          {t('admin.userList.badges.permanentlyDeleted', {
            defaultValue: 'Permanently Deleted',
          })}
        </Badge>
      )}
      {user.isTrialUsed && (
        <Badge variant="outline">
          {t('admin.userList.badges.trialUsed', { defaultValue: 'Trial Used' })}
        </Badge>
      )}
    </div>
  );
};

const UserTableSkeleton = () => {
  return (
    <div className="space-y-3">
      {Array.from({ length: 8 }).map((_, index) => (
        <Skeleton key={index} className="h-12 w-full" />
      ))}
    </div>
  );
};

export const UsersPage = () => {
  const { t } = useTranslation('common');
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [page, setPage] = useState(0);
  const [editingUser, setEditingUser] = useState<IAdminUserItemVo | null>(null);
  const [editingName, setEditingName] = useState('');

  const search = searchInput.trim();

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['admin-users', search, page],
    queryFn: () =>
      getAdminUsers({
        search: search || undefined,
        skip: page * PAGE_SIZE,
        take: PAGE_SIZE,
      }).then(({ data }) => data),
  });

  const total = data?.total ?? 0;
  const users = data?.users ?? [];
  const updateUserNameMutation = useMutation({
    mutationFn: ({ userId, name }: { userId: string; name: string }) =>
      updateAdminUserName(userId, { name }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setEditingUser(null);
      toast.success(t('admin.userList.updateNameSuccess', { defaultValue: 'User name updated.' }));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error
          ? error.message
          : t('admin.userList.updateNameFailed', { defaultValue: 'Failed to update user name.' })
      );
    },
  });
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const range = useMemo(() => {
    if (!total) {
      return '0-0';
    }

    const start = page * PAGE_SIZE + 1;
    const end = Math.min((page + 1) * PAGE_SIZE, total);
    return `${start}-${end}`;
  }, [page, total]);
  const trimmedEditingName = editingName.trim();
  const canSaveEditingName =
    Boolean(editingUser) &&
    Boolean(trimmedEditingName) &&
    trimmedEditingName !== editingUser?.name &&
    !updateUserNameMutation.isPending;

  const openEditUserName = (user: IAdminUserItemVo) => {
    setEditingUser(user);
    setEditingName(user.name);
  };

  const saveEditUserName = async () => {
    if (!editingUser || !canSaveEditingName) {
      return;
    }
    await updateUserNameMutation.mutateAsync({
      userId: editingUser.id,
      name: trimmedEditingName,
    });
  };

  return (
    <div className="flex size-full flex-col overflow-auto px-8 py-6">
      <div className="flex flex-col gap-4 p-2">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="text-2xl font-semibold">
              {t('admin.userList.title', { defaultValue: 'User List' })}
            </div>
            <div className="text-sm text-muted-foreground">
              {t('admin.userList.description', {
                defaultValue: 'Browse registered users, login methods, status, and lifecycle data.',
              })}
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>
              {t('admin.userList.total', { defaultValue: 'Total' })}: {total}
            </span>
            {isFetching && !isLoading && (
              <span>{t('admin.userList.refreshing', { defaultValue: 'Refreshing...' })}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Input
            className="max-w-md"
            placeholder={t('admin.userList.searchPlaceholder', {
              defaultValue: 'Search by name, email, or phone',
            })}
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(0);
            }}
          />
          <Button
            variant="outline"
            onClick={() => {
              setSearchInput('');
              setPage(0);
            }}
            disabled={!searchInput}
          >
            {t('actions.clear', { defaultValue: 'Clear' })}
          </Button>
        </div>
      </div>

      <div className="flex-1 overflow-auto p-2">
        {isLoading ? (
          <UserTableSkeleton />
        ) : (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-72">
                    {t('admin.userList.columns.user', { defaultValue: 'User' })}
                  </TableHead>
                  <TableHead className="min-w-56">
                    {t('common.email', { defaultValue: 'Email' })}
                  </TableHead>
                  <TableHead className="min-w-40">
                    {t('admin.userList.columns.phone', { defaultValue: 'Phone' })}
                  </TableHead>
                  <TableHead className="min-w-60">
                    {t('admin.userList.columns.status', { defaultValue: 'Status' })}
                  </TableHead>
                  <TableHead className="min-w-56">
                    {t('admin.userList.columns.auth', { defaultValue: 'Sign In Methods' })}
                  </TableHead>
                  <TableHead className="min-w-32">
                    {t('admin.userList.columns.lang', { defaultValue: 'Language' })}
                  </TableHead>
                  <TableHead className="min-w-44">
                    {t('admin.userList.columns.lastSignTime', { defaultValue: 'Last Sign In' })}
                  </TableHead>
                  <TableHead className="min-w-44">
                    {t('admin.userList.columns.createdTime', { defaultValue: 'Created Time' })}
                  </TableHead>
                  <TableHead className="min-w-56">
                    {t('admin.userList.columns.lifecycle', { defaultValue: 'Lifecycle' })}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell>
                      <div className="flex items-start gap-3">
                        <Avatar className="size-9">
                          <AvatarImage src={user.avatar ?? undefined} alt={user.name} />
                          <AvatarFallback>{user.name.slice(0, 1).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <div className="font-medium">{user.name}</div>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-6 px-2 text-xs"
                              onClick={() => openEditUserName(user)}
                            >
                              {t('admin.userList.actions.rename', { defaultValue: 'Rename' })}
                            </Button>
                          </div>
                          <div className="text-xs text-muted-foreground">{user.id}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        <div>{user.email}</div>
                        {user.email !== user.email.toLowerCase() && (
                          <div className="text-xs text-muted-foreground">
                            {user.email.toLowerCase()}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>{user.phone || '-'}</TableCell>
                    <TableCell>
                      <StatusBadges user={user} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {user.hasPassword && (
                          <Badge variant="outline">
                            {t('admin.userList.badges.password', { defaultValue: 'Password' })}
                          </Badge>
                        )}
                        {user.providers.map((provider) => (
                          <Badge key={provider} variant="outline">
                            {provider}
                          </Badge>
                        ))}
                        {!user.hasPassword && user.providers.length === 0 && '-'}
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {t('admin.userList.accountCount', {
                          defaultValue: '{{count}} linked account(s)',
                          count: user.accountCount,
                        })}
                      </div>
                    </TableCell>
                    <TableCell>{user.lang || '-'}</TableCell>
                    <TableCell>{formatDateTime(user.lastSignTime)}</TableCell>
                    <TableCell>{formatDateTime(user.createdTime)}</TableCell>
                    <TableCell>
                      <div className="space-y-1 text-xs text-muted-foreground">
                        <div>
                          {t('admin.userList.lifecycle.updated', { defaultValue: 'Updated' })}:{' '}
                          {formatDateTime(user.lastModifiedTime)}
                        </div>
                        <div>
                          {t('admin.userList.lifecycle.deactivated', {
                            defaultValue: 'Deactivated',
                          })}
                          : {formatDateTime(user.deactivatedTime)}
                        </div>
                        <div>
                          {t('admin.userList.lifecycle.deleted', { defaultValue: 'Deleted' })}:{' '}
                          {formatDateTime(user.deletedTime)}
                        </div>
                        <div>
                          {t('admin.userList.lifecycle.permanentlyDeleted', {
                            defaultValue: 'Permanent Delete',
                          })}
                          : {formatDateTime(user.permanentDeletedTime)}
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {users.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={9} className="h-48 text-center text-muted-foreground">
                      {t('admin.userList.empty', {
                        defaultValue: 'No users found for the current filter.',
                      })}
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 border-t p-4">
        <div className="text-sm text-muted-foreground">
          {t('admin.userList.pagination', {
            defaultValue: 'Showing {{range}} of {{total}}',
            range,
            total,
          })}
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setPage((value) => value - 1)}
            disabled={page === 0}
          >
            {t('actions.previous', { defaultValue: 'Previous' })}
          </Button>
          <div className="min-w-20 text-center text-sm text-muted-foreground">
            {page + 1}/{pageCount}
          </div>
          <Button
            variant="outline"
            onClick={() => setPage((value) => value + 1)}
            disabled={page + 1 >= pageCount}
          >
            {t('actions.next', { defaultValue: 'Next' })}
          </Button>
        </div>
      </div>
      <Dialog
        open={Boolean(editingUser)}
        onOpenChange={(open) => {
          if (!open && !updateUserNameMutation.isPending) {
            setEditingUser(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t('admin.userList.updateNameTitle', { defaultValue: 'Update user name' })}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="admin-user-name">
                {t('admin.userList.updateNameLabel', { defaultValue: 'User name' })}
              </Label>
              <Input
                id="admin-user-name"
                value={editingName}
                onChange={(event) => setEditingName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void saveEditUserName();
                  }
                }}
              />
            </div>
            {editingUser && (
              <div className="text-sm text-muted-foreground">
                {editingUser.email} · {editingUser.id}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              disabled={updateUserNameMutation.isPending}
              onClick={() => setEditingUser(null)}
            >
              {t('actions.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button disabled={!canSaveEditingName} onClick={() => void saveEditUserName()}>
              {updateUserNameMutation.isPending
                ? t('actions.saving', { defaultValue: 'Saving...' })
                : t('actions.save', { defaultValue: 'Save' })}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
