import type { IUserCellValue } from '@teable/core';
import type { ForwardRefRenderFunction } from 'react';
import { useRef, useImperativeHandle, forwardRef, useMemo } from 'react';
import { useTranslation } from '../../../context/app/i18n';
import { useFields, useTableId } from '../../../hooks';
import type { UserField } from '../../../model';
import type { IEditorRef } from '../../editor/type';
import { UserEditorMain } from '../../editor/user';
import type { IEditorProps } from '../../grid';
import { useGridPopupPosition } from '../hooks';
import { StageUserEditorMain } from './StageUserEditorMain';
import type { IWrapperEditorProps } from './type';
import { useStageWorkload } from './useStageWorkload';

const GridUserEditorBase: ForwardRefRenderFunction<
  IEditorRef<string>,
  IWrapperEditorProps & IEditorProps
> = (props, ref) => {
  const { field, record, rect, style, isEditing, initialSearch, setEditing } = props;
  const { t } = useTranslation();
  const { id: fieldId, options } = field as UserField;
  const cellValue = record.getCellValue(field.id) as IUserCellValue | IUserCellValue[];

  // 指派人员卡数预览(issue #112,形态 B):仅当本字段是「工序人员」字段时,
  // 在候选人名下列出各工序的卡/张数分布(当前工序高亮)。普通 User 字段无此显示。
  const tableId = useTableId();
  const fields = useFields();
  const fieldsLite = useMemo(
    () => fields.map((f) => ({ id: f.id, name: f.name, type: f.type })),
    [fields]
  );
  const { stages, workloadByUser } = useStageWorkload({
    tableId,
    fields: fieldsLite,
    enabled: Boolean(isEditing),
  });
  const isStagePersonField = useMemo(
    () => stages.some((stage) => stage.personFieldId === fieldId),
    [stages, fieldId]
  );

  const defaultFocusRef = useRef<HTMLInputElement | null>(null);
  const editorRef = useRef<IEditorRef<IUserCellValue | IUserCellValue[] | undefined>>(null);

  useImperativeHandle(ref, () => ({
    focus: () => (editorRef.current || defaultFocusRef.current)?.focus?.(),
  }));

  const attachStyle = useGridPopupPosition(rect, 340);
  const onChange = (value?: IUserCellValue | IUserCellValue[]) => {
    record.updateCell(fieldId, value, { t });
    if (!options.isMultiple) {
      setTimeout(() => setEditing?.(false));
    }
  };

  const editorStyle = {
    ...style,
    ...attachStyle,
    height: 'auto',
    minWidth: 280,
  } as React.CSSProperties;
  const editorClassName = 'absolute rounded-sm border shadow-sm';

  return (
    <>
      {isEditing ? (
        // 工序人员字段 → 独立的制片选人器(带各工序卡数);其余 → 原生选人器,行为不变。
        isStagePersonField ? (
          <StageUserEditorMain
            ref={editorRef}
            style={editorStyle}
            className={editorClassName}
            value={cellValue}
            isMultiple={options.isMultiple}
            initialSearch={initialSearch}
            onChange={onChange}
            stages={stages}
            workloadByUser={workloadByUser}
            currentPersonFieldId={fieldId}
          />
        ) : (
          <UserEditorMain
            ref={editorRef}
            style={editorStyle}
            className={editorClassName}
            value={cellValue}
            isMultiple={options.isMultiple}
            initialSearch={initialSearch}
            onChange={onChange}
          />
        )
      ) : (
        <input className="size-0 opacity-0" ref={defaultFocusRef} />
      )}
    </>
  );
};

export const GridUserEditor = forwardRef(GridUserEditorBase);
