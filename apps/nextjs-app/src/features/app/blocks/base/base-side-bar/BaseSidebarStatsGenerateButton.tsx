import { Role } from '@teable/core';
import { BarChart2 } from '@teable/icons';
import { useBase } from '@teable/sdk/hooks';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@teable/ui-lib/shadcn';
import { Button } from '@teable/ui-lib/shadcn/ui/button';
import { useState } from 'react';
import { InternalMonthlyOutputStatsDialog } from '../../view/tool-bar/components/InternalMonthlyOutputStatsDialog';
import { OutsourceMonthlyListStatsDialog } from '../../view/tool-bar/components/OutsourceMonthlyListStatsDialog';
import { ProductionBillingStatsDialog } from '../../view/tool-bar/components/ProductionBillingStatsDialog';

export const BaseSidebarStatsGenerateButton: React.FC = () => {
  const base = useBase();
  const [monthlyOutputOpen, setMonthlyOutputOpen] = useState(false);
  const [billingOpen, setBillingOpen] = useState(false);
  const [outsourceListOpen, setOutsourceListOpen] = useState(false);

  if (![Role.Owner, Role.Creator].includes(base.role)) {
    return null;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="xs"
            className="my-[2px] w-full justify-start text-sm font-normal"
          >
            <BarChart2 className="size-4 shrink-0" />
            <p className="truncate">统计生成</p>
            <div className="grow basis-0" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-[220px]">
          <DropdownMenuLabel className="px-2 text-xs font-normal text-muted-foreground">
            统计分析
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="cursor-pointer" onClick={() => setMonthlyOutputOpen(true)}>
            内部产量统计
          </DropdownMenuItem>
          <DropdownMenuItem className="cursor-pointer" onClick={() => setBillingOpen(true)}>
            请款表
          </DropdownMenuItem>
          <DropdownMenuItem className="cursor-pointer" onClick={() => setOutsourceListOpen(true)}>
            外包月产清单
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <InternalMonthlyOutputStatsDialog
        open={monthlyOutputOpen}
        onOpenChange={setMonthlyOutputOpen}
      />

      <ProductionBillingStatsDialog open={billingOpen} onOpenChange={setBillingOpen} />

      <OutsourceMonthlyListStatsDialog
        open={outsourceListOpen}
        onOpenChange={setOutsourceListOpen}
      />
    </>
  );
};
