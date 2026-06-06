import { FileSpreadsheet } from '@teable/icons';
import { useState } from 'react';
import { ToolBarButton } from '../ToolBarButton';
import { ImportExcelDialog } from './ImportExcelDialog';

export const ImportExcelButton: React.FC = () => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <ToolBarButton
        text="导入 Excel"
        textClassName="@2xl/toolbar:inline"
        onClick={() => setOpen(true)}
      >
        <FileSpreadsheet className="size-4 shrink-0 text-sm" />
      </ToolBarButton>
      <ImportExcelDialog open={open} onOpenChange={setOpen} />
    </>
  );
};
