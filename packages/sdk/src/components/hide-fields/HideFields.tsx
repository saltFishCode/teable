import { difference, map } from 'lodash';
import React from 'react';
import { Button } from '@teable/ui-lib';
import { useTranslation } from '../../context/app/i18n';

import { useViewId, useFields, useView } from '../../hooks';
import type { GridView, IFieldInstance } from '../../model';
import { swapReorder } from '../../utils';
import { HideFieldsBase } from './HideFieldsBase';

const STAGE_QUICK_TOGGLE_ITEMS = [
  { key: 'keyframe', label: '一原' },
  { key: 'keyframe-supervisor', label: '一原作监' },
  { key: 'second-keyframe', label: '二原' },
  { key: 'second-keyframe-supervisor', label: '二原作监' },
  { key: 'animation', label: '动画' },
  { key: 'color', label: '上色' },
] as const;

export const HideFields: React.FC<{
  footer?: React.ReactNode;
  onFieldClick?: (field: IFieldInstance) => void;
  children: (text: string, isActive: boolean) => React.ReactNode;
}> = ({ footer, onFieldClick, children }) => {
  const activeViewId = useViewId();
  const fields = useFields({ withHidden: true, withDenied: true });
  const view = useView() as GridView | undefined;
  const { t } = useTranslation();

  const filterFields = (fields: IFieldInstance[], shouldBeHidden?: boolean) =>
    fields.filter(
      ({ id }) =>
        activeViewId && (!shouldBeHidden || view?.columnMeta?.[id]?.hidden === shouldBeHidden)
    );

  const fieldData = filterFields(fields);
  const hiddenFieldIds = map(filterFields(fields, true), 'id');
  const hiddenCount = hiddenFieldIds.length;

  const getStageFieldIds = (stageLabel: string) => {
    return fields
      .filter(({ isPrimary, name }) => {
        if (isPrimary) {
          return false;
        }
        if (stageLabel === '一原') {
          return name.startsWith('一原') && !name.startsWith('一原作监');
        }
        if (stageLabel === '二原') {
          return name.startsWith('二原') && !name.startsWith('二原作监');
        }
        return name.startsWith(stageLabel);
      })
      .map(({ id }) => id);
  };

  const onChange = (hidden: string[]) => {
    if (!activeViewId) {
      return;
    }
    const hiddenIds = difference(hidden, hiddenFieldIds);
    const showIds = difference(hiddenFieldIds, hidden);

    if (view) {
      hiddenIds.length &&
        view.updateColumnMeta(
          hiddenIds.map((id) => ({ fieldId: id, columnMeta: { hidden: true } }))
        );

      showIds.length &&
        view.updateColumnMeta(
          showIds.map((id) => ({ fieldId: id, columnMeta: { hidden: false } }))
        );
    }
  };

  const onOrderChange = (fieldId: string, fromIndex: number, toIndex: number) => {
    if (!view) return;

    const newOrder = swapReorder(1, fromIndex, toIndex, fields.length, (index) => {
      const fieldId = fields[index].id;
      return view?.columnMeta[fieldId].order;
    })[0];

    if (newOrder === view?.columnMeta[fieldId].order) {
      return;
    }

    view.updateColumnMeta([
      {
        fieldId,
        columnMeta: {
          order: newOrder,
        },
      },
    ]);
  };

  const setStageVisible = (stageLabel: string, visible: boolean) => {
    const stageFieldIds = getStageFieldIds(stageLabel);
    if (!stageFieldIds.length) {
      return;
    }
    const nextHidden = new Set(hiddenFieldIds);
    stageFieldIds.forEach((fieldId) => {
      if (visible) {
        nextHidden.delete(fieldId);
      } else {
        nextHidden.add(fieldId);
      }
    });
    onChange([...nextHidden]);
  };

  const stageQuickToggleFooter = STAGE_QUICK_TOGGLE_ITEMS.map((item) => {
    const stageFieldIds = getStageFieldIds(item.label);
    if (!stageFieldIds.length) {
      return null;
    }
    const visibleCount = stageFieldIds.filter((fieldId) => !hiddenFieldIds.includes(fieldId)).length;
    const isFullyVisible = visibleCount === stageFieldIds.length;
    return (
      <Button
        key={item.key}
        variant="outline"
        size="xs"
        className="justify-start"
        onClick={() => setStageVisible(item.label, !isFullyVisible)}
      >
        {isFullyVisible ? `隐藏${item.label}` : `显示${item.label}`}
      </Button>
    );
  }).filter(Boolean);

  if (!activeViewId) {
    return <></>;
  }

  return (
    <HideFieldsBase
      footer={
        <>
          {footer}
          {stageQuickToggleFooter.length > 0 ? (
            <div className="border-t px-4 pb-4 pt-3">
              <div className="mb-2 text-xs text-muted-foreground">按工序快捷显示/隐藏</div>
              <div className="flex flex-wrap gap-2">{stageQuickToggleFooter}</div>
            </div>
          ) : null}
        </>
      }
      fields={fieldData}
      hidden={hiddenFieldIds}
      onChange={onChange}
      onOrderChange={onOrderChange}
      onFieldClick={onFieldClick}
    >
      {children(
        hiddenCount ? t('hidden.configLabel_other', { count: hiddenCount }) : t('hidden.label'),
        Boolean(hiddenCount)
      )}
    </HideFieldsBase>
  );
};
