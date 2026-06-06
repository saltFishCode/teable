import { BarChart2 } from '@teable/icons';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@teable/ui-lib/shadcn';
import { useState } from 'react';
import { ToolBarButton } from '../ToolBarButton';
import { InternalMonthlyOutputStatsDialog } from './InternalMonthlyOutputStatsDialog';

export const StatsGenerateButton: React.FC = () => {
  const [monthlyOutputOpen, setMonthlyOutputOpen] = useState(false);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <ToolBarButton text="统计生成" textClassName="@2xl/toolbar:inline">
            <BarChart2 className="size-4 shrink-0 text-sm" />
          </ToolBarButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="px-2 text-xs font-normal text-muted-foreground">
            统计分析
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="cursor-pointer" onClick={() => setMonthlyOutputOpen(true)}>
            内部月产量统计
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <InternalMonthlyOutputStatsDialog
        open={monthlyOutputOpen}
        onOpenChange={setMonthlyOutputOpen}
      />
    </>
  );
};
