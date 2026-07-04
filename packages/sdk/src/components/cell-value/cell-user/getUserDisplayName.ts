import type { IUserCellValue } from '@teable/core';

const PLACEHOLDER_EMAIL_SUFFIX = '@未注册';

export const getUserDisplayName = (
  user: Pick<IUserCellValue, 'title' | 'email'> | { name?: string; email?: string }
) => {
  const email = typeof user.email === 'string' ? user.email : '';
  if (email.endsWith(PLACEHOLDER_EMAIL_SUFFIX)) {
    return email;
  }

  return 'title' in user ? user.title : user.name ?? '';
};
