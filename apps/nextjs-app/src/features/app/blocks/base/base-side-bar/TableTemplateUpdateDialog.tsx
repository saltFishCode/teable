'use client';

/* eslint-disable sonarjs/cognitive-complexity */

import { useQuery } from '@tanstack/react-query';
import type { IFieldVo, IRecord } from '@teable/core';
import { CellFormat, FieldKeyType, FieldType } from '@teable/core';
import { getUserCollaborators, getFields, getRecords } from '@teable/openapi';
import { useBaseId } from '@teable/sdk/hooks';
import { createFieldInstance } from '@teable/sdk/model';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  cn,
} from '@teable/ui-lib/shadcn';
import { AlertTriangle, ArrowRight, Eye, RefreshCw, WandSparkles } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_PRODUCTION_TEMPLATE_NAME,
  type SingleTableTemplateItem,
} from './singleTableTemplate';

interface ITableTemplateUpdateDialogProps {
  tableId: string;
  tableName: string;
  templates: SingleTableTemplateItem[];
  children?: React.ReactNode;
  tooltipContent?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface IFieldInsertionDiff {
  name: string;
  typeLabel: string;
  positionLabel: string;
}

interface IFieldMismatchDiff {
  name: string;
  currentField: IFieldVo;
  templateField: IFieldVo;
  beforeLabel: string;
  afterLabel: string;
  diffLines: string[];
  canPreview: boolean;
}

interface IPreviewRow {
  recordId: string;
  beforeValue: string;
  afterValue: string;
  willBeEmpty: boolean;
}

type AnalysisTab = 'changes' | 'preview';

const FIELD_TYPE_LABELS: Partial<Record<FieldType, string>> = {
  [FieldType.Attachment]: '附件',
  [FieldType.Checkbox]: '复选框',
  [FieldType.Date]: '日期',
  [FieldType.LongText]: '长文本',
  [FieldType.MultipleSelect]: '多选',
  [FieldType.Number]: '数字',
  [FieldType.SingleLineText]: '文本',
  [FieldType.SingleSelect]: '单选',
  [FieldType.User]: '用户',
};

const PREVIEWABLE_TARGET_TYPES = new Set<FieldType>([
  FieldType.Checkbox,
  FieldType.Date,
  FieldType.LongText,
  FieldType.MultipleSelect,
  FieldType.Number,
  FieldType.SingleLineText,
  FieldType.SingleSelect,
  FieldType.User,
]);

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const getFieldTypeLabel = (type: FieldType) => FIELD_TYPE_LABELS[type] ?? type;

const formatList = (items: string[], limit = 3) => {
  if (items.length <= limit) {
    return items.join(' / ');
  }

  return `${items.slice(0, limit).join(' / ')} / +${items.length - limit}`;
};

const getUserFieldConfigSummary = (field: IFieldVo) => {
  const options = asRecord(field.options);
  const isMultiple = options?.isMultiple === true ? '多人' : '单人';
  const shouldNotify = options?.shouldNotify === true ? '通知' : '不通知';
  return `${isMultiple} / ${shouldNotify}`;
};

const getDateFieldConfigSummary = (field: IFieldVo) => {
  const formatting = asRecord(asRecord(field.options)?.formatting);
  const date = typeof formatting?.date === 'string' ? formatting.date : null;
  const time =
    typeof formatting?.time === 'string' && formatting.time !== 'none' ? formatting.time : null;
  return [date, time].filter(Boolean).join(' / ');
};

const getNumberFieldConfigSummary = (field: IFieldVo) => {
  const formatting = asRecord(asRecord(field.options)?.formatting);
  const type = typeof formatting?.type === 'string' ? formatting.type : 'number';
  const precision =
    typeof formatting?.precision === 'number' ? `${formatting.precision} 位小数` : null;
  return [type, precision].filter(Boolean).join(' / ');
};

const getSelectFieldConfigSummary = (field: IFieldVo) => {
  const options = asRecord(field.options);
  const choices = Array.isArray(options?.choices)
    ? options.choices
        .map((choice) => asRecord(choice))
        .map((choice) => (typeof choice?.name === 'string' ? choice.name : null))
        .filter((name): name is string => Boolean(name))
    : [];
  return choices.length ? formatList(choices) : '无选项';
};

const getFieldConfigSummary = (field: IFieldVo) => {
  switch (field.type) {
    case FieldType.User:
      return getUserFieldConfigSummary(field);
    case FieldType.Date:
      return getDateFieldConfigSummary(field);
    case FieldType.Number:
      return getNumberFieldConfigSummary(field);
    case FieldType.SingleSelect:
    case FieldType.MultipleSelect:
      return getSelectFieldConfigSummary(field);
    default:
      return '';
  }
};

const getFormattingComparableOptions = (field: IFieldVo) => ({
  formatting: asRecord(asRecord(field.options)?.formatting),
});

const getComparableOptions = (field: IFieldVo) => {
  const options = asRecord(field.options);

  switch (field.type) {
    case FieldType.Date:
    case FieldType.Number:
      return getFormattingComparableOptions(field);
    case FieldType.User:
      return {
        isMultiple: options?.isMultiple === true,
        shouldNotify: options?.shouldNotify === true,
      };
    case FieldType.SingleSelect:
    case FieldType.MultipleSelect:
      return {
        preventAutoNewOptions: options?.preventAutoNewOptions === true,
        choices: Array.isArray(options?.choices)
          ? options.choices.map((choice) => {
              const normalizedChoice = asRecord(choice);
              return {
                name: typeof normalizedChoice?.name === 'string' ? normalizedChoice.name : '',
                color: typeof normalizedChoice?.color === 'string' ? normalizedChoice.color : '',
              };
            })
          : [],
      };
    default:
      return null;
  }
};

const describeField = (field: IFieldVo) => {
  const configSummary = getFieldConfigSummary(field);
  const typeLabel = getFieldTypeLabel(field.type);
  return configSummary ? `${typeLabel}（${configSummary}）` : typeLabel;
};

const formatBackupTimestamp = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
};

const getDefaultTemplateId = (templates: SingleTableTemplateItem[]) =>
  templates.find((template) => template.name === DEFAULT_PRODUCTION_TEMPLATE_NAME)?.resourceId ??
  templates[0]?.resourceId ??
  '';

const buildMissingFieldDiffs = (
  currentFields: IFieldVo[] | undefined,
  templateFields: IFieldVo[] | undefined
): IFieldInsertionDiff[] => {
  if (!templateFields?.length) {
    return [];
  }

  const currentNames = (currentFields ?? []).map((field) => field.name);
  const simulatedNames = [...currentNames];

  return templateFields.reduce<IFieldInsertionDiff[]>((result, field, index) => {
    if (simulatedNames.includes(field.name)) {
      return result;
    }

    const previousAnchor = [...templateFields.slice(0, index)]
      .reverse()
      .find((candidate) => simulatedNames.includes(candidate.name));
    const nextAnchor = templateFields
      .slice(index + 1)
      .find((candidate) => simulatedNames.includes(candidate.name));

    let insertIndex = simulatedNames.length;
    let positionLabel = '追加到末尾';

    if (previousAnchor) {
      insertIndex = simulatedNames.indexOf(previousAnchor.name) + 1;
      positionLabel = `插入到「${previousAnchor.name}」后`;
    } else if (nextAnchor) {
      insertIndex = simulatedNames.indexOf(nextAnchor.name);
      positionLabel = `插入到「${nextAnchor.name}」前`;
    }

    simulatedNames.splice(insertIndex, 0, field.name);
    result.push({
      name: field.name,
      typeLabel: getFieldTypeLabel(field.type),
      positionLabel,
    });
    return result;
  }, []);
};

const buildFieldMismatchDiffs = (
  currentFields: IFieldVo[] | undefined,
  templateFields: IFieldVo[] | undefined
): IFieldMismatchDiff[] => {
  if (!currentFields?.length || !templateFields?.length) {
    return [];
  }

  const currentFieldMap = new Map(currentFields.map((field) => [field.name, field]));

  return templateFields.reduce<IFieldMismatchDiff[]>((result, templateField) => {
    const currentField = currentFieldMap.get(templateField.name);
    if (!currentField) {
      return result;
    }

    const currentOptions = JSON.stringify(getComparableOptions(currentField));
    const templateOptions = JSON.stringify(getComparableOptions(templateField));
    const typeChanged = currentField.type !== templateField.type;
    const optionsChanged = currentOptions !== templateOptions;

    if (!typeChanged && !optionsChanged) {
      return result;
    }

    const diffLines: string[] = [];
    if (typeChanged) {
      diffLines.push(
        `类型：${getFieldTypeLabel(currentField.type)} -> ${getFieldTypeLabel(templateField.type)}`
      );
    }
    if (optionsChanged) {
      diffLines.push(`设置：${describeField(currentField)} -> ${describeField(templateField)}`);
    }

    result.push({
      name: templateField.name,
      currentField,
      templateField,
      beforeLabel: describeField(currentField),
      afterLabel: describeField(templateField),
      diffLines,
      canPreview: PREVIEWABLE_TARGET_TYPES.has(templateField.type),
    });

    return result;
  }, []);
};

const buildPreviewRows = (
  records: IRecord[] | undefined,
  mismatchField: IFieldMismatchDiff | undefined,
  userSets: { id: string; name: string; email: string }[] | undefined
): IPreviewRow[] => {
  if (!records?.length || !mismatchField) {
    return [];
  }

  const sourceField = createFieldInstance(mismatchField.currentField);
  const targetField = createFieldInstance(mismatchField.templateField);
  const isTypeChange = mismatchField.currentField.type !== mismatchField.templateField.type;
  if (!isTypeChange || !mismatchField.canPreview) {
    return [];
  }

  return records
    .flatMap((record) => {
      const currentCell = record.fields?.[mismatchField.name];
      const beforeValue = sourceField.cellValue2String(currentCell).trim();
      if (!beforeValue) {
        return [];
      }

      const converted = targetField.convertStringToCellValue(
        beforeValue,
        mismatchField.templateField.type === FieldType.User ? { userSets } : undefined
      );
      const afterValue = converted == null ? '' : targetField.cellValue2String(converted);

      return {
        recordId: record.id,
        beforeValue,
        afterValue,
        willBeEmpty: Boolean(beforeValue) && !afterValue,
      };
    })
    .slice(0, 8);
};

const EmptyAnalysisState = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
    {children}
  </div>
);

export const TableTemplateUpdateDialog = ({
  tableId,
  tableName,
  templates,
  children,
  tooltipContent,
  open: controlledOpen,
  onOpenChange,
}: ITableTemplateUpdateDialogProps) => {
  const baseId = useBaseId() as string;
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const [selectedTemplateId, setSelectedTemplateId] = useState(() =>
    getDefaultTemplateId(templates)
  );
  const [fillMissingFields, setFillMissingFields] = useState(true);
  const [updateFieldTypes, setUpdateFieldTypes] = useState(false);
  const [backupBeforeUpdate, setBackupBeforeUpdate] = useState(true);
  const [selectedPreviewFieldName, setSelectedPreviewFieldName] = useState<string | null>(null);
  const [activeAnalysisTab, setActiveAnalysisTab] = useState<AnalysisTab>('changes');
  const [backupClock, setBackupClock] = useState(() => new Date());

  useEffect(() => {
    if (!selectedTemplateId && templates.length > 0) {
      setSelectedTemplateId(getDefaultTemplateId(templates));
    }
  }, [selectedTemplateId, templates]);

  useEffect(() => {
    if (!open) {
      setSelectedPreviewFieldName(null);
      setActiveAnalysisTab('changes');
      return;
    }

    setBackupClock(new Date());
    const timer = window.setInterval(() => {
      setBackupClock(new Date());
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [open]);

  const selectedTemplate = useMemo(
    () => templates.find((template) => template.resourceId === selectedTemplateId) ?? null,
    [selectedTemplateId, templates]
  );

  const currentFieldsQuery = useQuery({
    queryKey: ['table-template-update', 'current-fields', tableId],
    queryFn: async () => (await getFields(tableId)).data,
    enabled: open,
  });

  const templateFieldsQuery = useQuery({
    queryKey: ['table-template-update', 'template-fields', selectedTemplateId],
    queryFn: async () => (await getFields(selectedTemplateId)).data,
    enabled: open && Boolean(selectedTemplateId),
  });

  const missingFieldDiffs = useMemo(
    () => buildMissingFieldDiffs(currentFieldsQuery.data, templateFieldsQuery.data),
    [currentFieldsQuery.data, templateFieldsQuery.data]
  );

  const fieldMismatchDiffs = useMemo(
    () => buildFieldMismatchDiffs(currentFieldsQuery.data, templateFieldsQuery.data),
    [currentFieldsQuery.data, templateFieldsQuery.data]
  );

  const selectedMismatchField = useMemo(
    () => fieldMismatchDiffs.find((field) => field.name === selectedPreviewFieldName),
    [fieldMismatchDiffs, selectedPreviewFieldName]
  );

  useEffect(() => {
    if (!fieldMismatchDiffs.length) {
      setSelectedPreviewFieldName(null);
      return;
    }

    if (
      selectedPreviewFieldName &&
      fieldMismatchDiffs.some((field) => field.name === selectedPreviewFieldName)
    ) {
      return;
    }

    setSelectedPreviewFieldName(fieldMismatchDiffs[0].name);
  }, [fieldMismatchDiffs, selectedPreviewFieldName]);

  useEffect(() => {
    if (!updateFieldTypes && activeAnalysisTab === 'preview') {
      setActiveAnalysisTab('changes');
    }
  }, [activeAnalysisTab, updateFieldTypes]);

  const previewRecordsQuery = useQuery({
    queryKey: ['table-template-update', 'preview-records', tableId, selectedMismatchField?.name],
    queryFn: async () =>
      (
        await getRecords(tableId, {
          projection: selectedMismatchField ? [selectedMismatchField.name] : undefined,
          fieldKeyType: FieldKeyType.Name,
          cellFormat: CellFormat.Json,
          take: 100,
        })
      ).data.records,
    enabled:
      open && activeAnalysisTab === 'preview' && updateFieldTypes && Boolean(selectedMismatchField),
  });

  const collaboratorsQuery = useQuery({
    queryKey: ['table-template-update', 'collaborators', baseId],
    queryFn: async () => (await getUserCollaborators(baseId, { take: 500 })).data.users,
    enabled:
      open &&
      activeAnalysisTab === 'preview' &&
      updateFieldTypes &&
      selectedMismatchField?.templateField.type === FieldType.User,
  });

  const previewRows = useMemo(
    () =>
      buildPreviewRows(previewRecordsQuery.data, selectedMismatchField, collaboratorsQuery.data),
    [collaboratorsQuery.data, previewRecordsQuery.data, selectedMismatchField]
  );

  const emptyPreviewCount = previewRows.filter((row) => row.willBeEmpty).length;
  const backupName = `${tableName}-模板更新备份-${formatBackupTimestamp(backupClock)}`;
  const isLoading = currentFieldsQuery.isLoading || templateFieldsQuery.isLoading;
  const selectedMismatchIsTypeChange = Boolean(
    selectedMismatchField &&
      selectedMismatchField.currentField.type !== selectedMismatchField.templateField.type
  );

  const handleSelectPreviewField = (fieldName: string) => {
    setSelectedPreviewFieldName(fieldName);
    setActiveAnalysisTab('preview');
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {children ? (
        tooltipContent ? (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <DialogTrigger asChild>{children}</DialogTrigger>
              </TooltipTrigger>
              <TooltipContent side="top">{tooltipContent}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          <DialogTrigger asChild>{children}</DialogTrigger>
        )
      ) : null}
      <DialogContent
        className="flex max-w-none flex-col gap-0 overflow-hidden p-0 md:w-[min(96vw,1120px)]"
        style={{ width: 'min(96vw, 1120px)', height: 'min(88vh, 760px)', maxHeight: '88vh' }}
      >
        <div className="shrink-0 border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2 text-base">
            <RefreshCw className="size-4" />
            模板更新
          </DialogTitle>
          <DialogDescription className="mt-1">
            当前表：{tableName}。执行能力暂未启用，当前仅提供结构差异与转换预览。
          </DialogDescription>
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <aside
            className="min-h-0 shrink-0 overflow-y-auto border-r bg-muted/20 p-4"
            style={{ width: 300 }}
          >
            <div className="space-y-5">
              <section className="space-y-2">
                <Label className="text-xs text-muted-foreground">选择模板</Label>
                <Select value={selectedTemplateId} onValueChange={setSelectedTemplateId}>
                  <SelectTrigger className="bg-background">
                    <SelectValue placeholder="选择模板" />
                  </SelectTrigger>
                  <SelectContent>
                    {templates.map((template) => (
                      <SelectItem key={template.resourceId} value={template.resourceId}>
                        {template.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </section>

              <section className="space-y-3">
                <div className="flex items-start justify-between gap-3 rounded-md border bg-background p-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-medium">补全缺失字段</div>
                    <div className="text-xs text-muted-foreground">
                      {isLoading ? '分析中…' : `${missingFieldDiffs.length} 项`}
                    </div>
                  </div>
                  <Switch checked={fillMissingFields} onCheckedChange={setFillMissingFields} />
                </div>

                <div className="flex items-start justify-between gap-3 rounded-md border bg-background p-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-medium">更新字段类型</div>
                    <div className="text-xs text-muted-foreground">
                      {isLoading ? '分析中…' : `${fieldMismatchDiffs.length} 项`}
                    </div>
                  </div>
                  <Switch checked={updateFieldTypes} onCheckedChange={setUpdateFieldTypes} />
                </div>

                <div className="flex items-start justify-between gap-3 rounded-md border bg-background p-3">
                  <div className="min-w-0 space-y-1">
                    <div className="text-sm font-medium">更新前备份</div>
                    <div className="break-all text-xs text-muted-foreground">
                      {backupBeforeUpdate ? backupName : '已关闭'}
                    </div>
                  </div>
                  <Switch checked={backupBeforeUpdate} onCheckedChange={setBackupBeforeUpdate} />
                </div>
              </section>

              <section className="rounded-md border bg-background p-3 text-xs text-muted-foreground">
                <div className="flex items-center justify-between gap-3">
                  <span>模板</span>
                  <span className="truncate text-foreground">{selectedTemplate?.name ?? '-'}</span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <span>本次范围</span>
                  <span className="text-foreground">
                    {(fillMissingFields ? missingFieldDiffs.length : 0) +
                      (updateFieldTypes ? fieldMismatchDiffs.length : 0)}
                    项
                  </span>
                </div>
              </section>
            </div>
          </aside>

          <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
            <Tabs
              value={activeAnalysisTab}
              onValueChange={(value) => setActiveAnalysisTab(value as AnalysisTab)}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
                <TabsList size="sm">
                  <TabsTrigger value="changes">结构变更</TabsTrigger>
                  <TabsTrigger value="preview" disabled={!updateFieldTypes}>
                    转换预览
                  </TabsTrigger>
                </TabsList>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline">
                    新增 {fillMissingFields ? missingFieldDiffs.length : 0}
                  </Badge>
                  <Badge variant="outline">
                    类型 {updateFieldTypes ? fieldMismatchDiffs.length : 0}
                  </Badge>
                </div>
              </div>

              <TabsContent
                value="changes"
                className="mt-0 min-h-0 flex-1 space-y-5 overflow-y-auto p-5 data-[state=inactive]:hidden"
              >
                <section className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <RefreshCw className="size-4" />
                    缺失字段
                  </div>

                  {!fillMissingFields ? (
                    <EmptyAnalysisState>已关闭补全缺失字段。</EmptyAnalysisState>
                  ) : isLoading ? (
                    <EmptyAnalysisState>字段分析中…</EmptyAnalysisState>
                  ) : missingFieldDiffs.length === 0 ? (
                    <EmptyAnalysisState>当前没有待补齐字段。</EmptyAnalysisState>
                  ) : (
                    <div className="space-y-2">
                      {missingFieldDiffs.map((field) => (
                        <div key={field.name} className="rounded-md border p-3 text-sm">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-50">
                              新增
                            </Badge>
                            <span className="font-medium">{field.name}</span>
                            <span className="text-muted-foreground">{field.typeLabel}</span>
                          </div>
                          <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                            <ArrowRight className="size-3.5" />
                            <span>{field.positionLabel}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="space-y-3">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <WandSparkles className="size-4" />
                    字段类型与设置
                  </div>

                  {!updateFieldTypes ? (
                    <EmptyAnalysisState>已关闭更新字段类型。</EmptyAnalysisState>
                  ) : isLoading ? (
                    <EmptyAnalysisState>字段分析中…</EmptyAnalysisState>
                  ) : fieldMismatchDiffs.length === 0 ? (
                    <EmptyAnalysisState>当前没有字段类型或设置差异。</EmptyAnalysisState>
                  ) : (
                    <div className="space-y-2">
                      {fieldMismatchDiffs.map((field) => (
                        <button
                          key={field.name}
                          type="button"
                          onClick={() => handleSelectPreviewField(field.name)}
                          className={cn(
                            'w-full rounded-md border p-3 text-left transition hover:border-primary/60',
                            selectedPreviewFieldName === field.name &&
                              'border-primary ring-1 ring-primary'
                          )}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-2">
                              <div className="font-medium">{field.name}</div>
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <Badge variant="outline">{field.beforeLabel}</Badge>
                                <ArrowRight className="size-3.5 text-muted-foreground" />
                                <Badge variant="outline">{field.afterLabel}</Badge>
                              </div>
                              <div className="space-y-1 text-xs text-muted-foreground">
                                {field.diffLines.map((line) => (
                                  <div key={line}>{line}</div>
                                ))}
                              </div>
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                              <Eye className="size-3.5" />
                              预览
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              </TabsContent>

              <TabsContent
                value="preview"
                className="mt-0 min-h-0 flex-1 overflow-y-auto p-5 data-[state=inactive]:hidden"
              >
                {!updateFieldTypes ? (
                  <EmptyAnalysisState>已关闭更新字段类型。</EmptyAnalysisState>
                ) : isLoading ? (
                  <EmptyAnalysisState>字段分析中…</EmptyAnalysisState>
                ) : fieldMismatchDiffs.length === 0 ? (
                  <EmptyAnalysisState>当前没有字段类型或设置差异。</EmptyAnalysisState>
                ) : !selectedMismatchField ? (
                  <EmptyAnalysisState>请选择一个字段查看转换预览。</EmptyAnalysisState>
                ) : (
                  <div className="space-y-4">
                    <section className="rounded-md border bg-muted/20 p-4">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">{selectedMismatchField.name}</span>
                        <Badge variant="outline">{selectedMismatchField.beforeLabel}</Badge>
                        <ArrowRight className="size-3.5 text-muted-foreground" />
                        <Badge variant="outline">{selectedMismatchField.afterLabel}</Badge>
                      </div>
                      <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                        {selectedMismatchField.diffLines.map((line) => (
                          <div key={line}>{line}</div>
                        ))}
                      </div>
                    </section>

                    {!selectedMismatchField.canPreview ? (
                      <EmptyAnalysisState>当前字段类型暂不支持转换预览。</EmptyAnalysisState>
                    ) : !selectedMismatchIsTypeChange ? (
                      <EmptyAnalysisState>
                        当前项仅涉及字段设置变化，不展示转换样本。
                      </EmptyAnalysisState>
                    ) : (
                      <>
                        {emptyPreviewCount > 0 && (
                          <Alert variant="destructive">
                            <AlertTriangle className="size-4" />
                            <AlertTitle>检测到空值风险</AlertTitle>
                            <AlertDescription>
                              预览样本中有 {emptyPreviewCount}{' '}
                              条记录在转换后会变为空，需要重点确认。
                            </AlertDescription>
                          </Alert>
                        )}

                        {previewRecordsQuery.isLoading ? (
                          <EmptyAnalysisState>加载样本记录中…</EmptyAnalysisState>
                        ) : previewRows.length === 0 ? (
                          <EmptyAnalysisState>
                            当前字段没有“原值非空”的可预览样本记录。
                          </EmptyAnalysisState>
                        ) : (
                          <div className="grid gap-3">
                            {previewRows.map((row) => (
                              <div
                                key={row.recordId}
                                className={cn(
                                  'rounded-md border p-3',
                                  row.willBeEmpty && 'border-destructive/50 bg-destructive/5'
                                )}
                              >
                                <div className="mb-2 text-xs text-muted-foreground">
                                  记录 {row.recordId}
                                </div>
                                <div className="grid gap-2 md:grid-cols-2">
                                  <div className="min-w-0 rounded-md bg-muted/40 p-3">
                                    <div className="mb-1 text-xs text-muted-foreground">转换前</div>
                                    <div className="break-all text-sm">{row.beforeValue}</div>
                                  </div>
                                  <div className="min-w-0 rounded-md bg-background p-3">
                                    <div className="mb-1 text-xs text-muted-foreground">转换后</div>
                                    <div className="break-all text-sm">
                                      {row.afterValue || '空'}
                                    </div>
                                  </div>
                                </div>
                                {row.willBeEmpty && (
                                  <div className="mt-2 text-xs font-medium text-destructive">
                                    非空内容在转换后为空。
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </section>
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t px-5 py-3">
          <Button variant="ghost" onClick={() => setOpen(false)}>
            关闭
          </Button>
          <Button disabled>执行模板更新（即将支持）</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
