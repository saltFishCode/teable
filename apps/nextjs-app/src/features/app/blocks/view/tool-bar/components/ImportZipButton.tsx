import { Import } from '@teable/icons';
import { ToolBarButton } from '../ToolBarButton';

export const ImportZipButton: React.FC = () => {
  const handleClick = () => {
    console.log('[ImportZip] toolbar button clicked — modal coming next iteration');
  };

  return (
    <ToolBarButton text="导入 ZIP" textClassName="@2xl/toolbar:inline" onClick={handleClick}>
      <Import className="size-4 shrink-0 text-sm" />
    </ToolBarButton>
  );
};
