import { Role } from '@teable/core';
import { Edit } from '@teable/icons';
import { useBase } from '@teable/sdk/hooks';
import { Button } from '@teable/ui-lib/shadcn/ui/button';
import { useState } from 'react';
import { FormSubmitDialog } from '../../view/tool-bar/components/FormSubmitDialog';

export const BaseSidebarFormSubmitButton: React.FC = () => {
  const base = useBase();
  const [open, setOpen] = useState(false);

  // 提交工单 = 写记录，开放到可写角色（含 Editor），方便制片/动画人员自助提交。
  if (![Role.Owner, Role.Creator, Role.Editor].some((role) => role === base.role)) {
    return null;
  }

  return (
    <>
      <Button
        variant="ghost"
        size="xs"
        className="my-[2px] w-full justify-start text-sm font-normal"
        onClick={() => setOpen(true)}
      >
        <Edit className="size-4 shrink-0" />
        <p className="truncate">工单提交</p>
        <div className="grow basis-0" />
      </Button>
      <FormSubmitDialog open={open} onOpenChange={setOpen} />
    </>
  );
};
