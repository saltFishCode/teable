import type { IViewRo } from '@teable/core';
import { ViewType, getUniqName } from '@teable/core';
import { Plus } from '@teable/icons';
import { useViews } from '@teable/sdk';
import { useTablePermission } from '@teable/sdk/hooks';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@teable/ui-lib/shadcn';
import { useTranslation } from 'next-i18next';
import { useState } from 'react';
import { VIEW_ICON_MAP } from '../../view/constant';
import { useAddView } from '../../view/list/useAddView';

export const AddView: React.FC = () => {
  const addView = useAddView();
  const views = useViews();
  const permission = useTablePermission();
  const [isOpen, setOpen] = useState(false);
  const { t } = useTranslation('table');

  const viewInfoList: {
    name: string;
    type: ViewType;
    Icon: (typeof VIEW_ICON_MAP)[keyof typeof VIEW_ICON_MAP];
    options?: IViewRo['options'];
  }[] = [
    {
      name: t('view.category.table'),
      type: ViewType.Grid,
      Icon: VIEW_ICON_MAP[ViewType.Grid],
    },
    {
      name: t('view.category.gallery'),
      type: ViewType.Gallery,
      Icon: VIEW_ICON_MAP[ViewType.Gallery],
    },
    {
      name: t('view.category.kanban'),
      type: ViewType.Kanban,
      Icon: VIEW_ICON_MAP[ViewType.Kanban],
    },
    {
      name: t('view.category.calendar'),
      type: ViewType.Calendar,
      Icon: VIEW_ICON_MAP[ViewType.Calendar],
    },
    {
      name: t('view.category.form'),
      type: ViewType.Form,
      Icon: VIEW_ICON_MAP[ViewType.Form],
    },
    // 作品提交视图:快捷入口,本质=表单视图预置 workOrderMode(旧「工单模式」开关仍保留,方案B)。
    // {
    //   name: t('view.category.workOrder'),
    //   type: ViewType.Form,
    //   Icon: VIEW_ICON_MAP[ViewType.Form],
    //   options: { workOrderMode: true },
    // },
  ];

  const onClick = (type: ViewType, name: string, options?: IViewRo['options']) => {
    const uniqueName = getUniqName(
      name.split(' ')[0],
      views?.map((view) => view.name)
    );
    addView(type, uniqueName, options);
    setOpen(false);
  };

  if (!permission['view|create']) {
    return null;
  }

  return (
    <Popover open={isOpen} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button className="shrink-0" size="icon-xs" variant="outline">
          <Plus className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="start" className="w-36 p-1">
        {viewInfoList.map((item) => {
          const { name, type, Icon, options } = item;
          return (
            <Button
              key={name}
              variant={'ghost'}
              size={'xs'}
              className="w-full justify-start font-normal"
              onClick={() => onClick(type, name, options)}
            >
              <Icon className="pr-1 text-lg" />
              {name}
            </Button>
          );
        })}
      </PopoverContent>
    </Popover>
  );
};
