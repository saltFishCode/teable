import { Import } from '@teable/icons';
import { useState } from 'react';
import { ToolBarButton } from '../ToolBarButton';
import { ImportZipDialog } from './ImportZipDialog';

export const ImportZipButton: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <ToolBarButton
        text="导入 ZIP"
        textClassName="@2xl/toolbar:inline"
        onClick={() => setOpen(true)}
      >
        <Import className="size-4 shrink-0 text-sm" />
      </ToolBarButton>
      <ImportZipDialog open={open} onOpenChange={setOpen} />
    </>
  );
};
