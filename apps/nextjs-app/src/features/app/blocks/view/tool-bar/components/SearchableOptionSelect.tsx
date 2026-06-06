import type { ComponentType } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import {
  Button,
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
} from '@teable/ui-lib';
import { useTranslation } from 'next-i18next';
import { useMemo, useState } from 'react';

export interface ISearchableOption {
  value: string;
  label: string;
  icon?: ComponentType<{ className?: string }>;
}

interface ISearchableOptionSelectProps {
  options: ISearchableOption[];
  value?: string;
  placeholder: string;
  emptyLabel?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  onSelect: (value?: string) => void;
}

export const SearchableOptionSelect = (props: ISearchableOptionSelectProps) => {
  const {
    options,
    value,
    placeholder,
    emptyLabel,
    searchPlaceholder,
    disabled,
    onSelect,
  } = props;
  const [open, setOpen] = useState(false);
  const { t } = useTranslation(['table']);

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value),
    [options, value]
  );

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger className="w-full" asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between truncate bg-background"
        >
          <span className="truncate">{selectedOption?.label ?? placeholder}</span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-72 p-0">
        <Command>
          <CommandInput placeholder={searchPlaceholder ?? t('table:import.tips.searchPlaceholder')} />
          <CommandEmpty>{emptyLabel ?? t('table:import.tips.resultEmpty')}</CommandEmpty>
          <CommandList>
            {options.map((option) => {
              const Icon = option.icon;
              return (
                <CommandItem
                  key={option.value}
                  value={option.label}
                  onSelect={() => {
                    onSelect(option.value);
                    setOpen(false);
                  }}
                  className="flex hover:bg-accent"
                >
                  <Check
                    className={cn(
                      'mr-2 size-4 shrink-0',
                      option.value === value ? 'opacity-100' : 'opacity-0'
                    )}
                  />
                  <div className="flex items-center truncate">
                    {Icon ? <Icon className="mr-1 size-4 shrink-0" /> : null}
                    <span className="truncate">{option.label}</span>
                  </div>
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};
