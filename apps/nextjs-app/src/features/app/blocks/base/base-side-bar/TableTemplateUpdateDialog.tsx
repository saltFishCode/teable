'use client';

/* eslint-disable sonarjs/cognitive-complexity */

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { IConvertFieldRo, IFieldRo, IFieldVo, IRecord } from '@teable/core';
import { CellFormat, FieldKeyType, FieldType } from '@teable/core';
import {
  convertField,
  createField,
  duplicateTable,
  getTableById,
  getUserCollaborators,
  getFields,
  getRecords,
  isInvitationEmail,
} from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk/config';
import { useBaseId } from '@teable/sdk/hooks';
import { createFieldInstance } from '@teable/sdk/model';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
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
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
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
  orderIndex: number;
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
  fieldName: string;
  recordId: string;
  recordIndex: number;
  primaryValue: string;
  primaryFieldName?: string;
  beforeValue: string;
  afterValue: string;
  willBeEmpty: boolean;
  placeholderEmailsToCreate: string[];
}

interface IFieldConversionSummary {
  fieldName: string;
  nonEmptySourceCount: number;
  emptyAfterConversionCount: number;
}

type AnalysisTab = 'changes' | 'preview';
type IPreviewUser = { id: string; name: string; email: string };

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
const TEXT_TO_USER_SOURCE_TYPES = new Set<FieldType>([
  FieldType.SingleLineText,
  FieldType.LongText,
]);
const PLACEHOLDER_USER_ID_PREFIX = 'placeholder-user:';
const PLACEHOLDER_EMAIL_DOMAIN = '未注册';

const PREVIEW_RECORD_PAGE_SIZE = 1000;

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;

const isMatchedUser = (value: string, userSets: IPreviewUser[] = []) =>
  userSets.some(
    (user) =>
      value === user.id || value === user.name || value.toLowerCase() === user.email.toLowerCase()
  );

const toPlaceholderInvitationEmail = (value: string) => {
  const trimmedValue = value.trim();
  if (!trimmedValue) {
    return null;
  }

  const normalizedValue = trimmedValue.toLowerCase();
  if (isInvitationEmail(normalizedValue)) {
    return normalizedValue;
  }

  const placeholderEmail = `${trimmedValue}@${PLACEHOLDER_EMAIL_DOMAIN}`.toLowerCase();
  return isInvitationEmail(placeholderEmail) ? placeholderEmail : null;
};

const buildPlaceholderPreviewUsers = (value: string, userSets: IPreviewUser[] = []) =>
  Array.from(
    new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
        .filter((item) => !isMatchedUser(item, userSets))
        .map((item) => toPlaceholderInvitationEmail(item))
        .filter((item): item is string => Boolean(item))
    )
  ).map((email) => ({
    id: `${PLACEHOLDER_USER_ID_PREFIX}${email}`,
    name: email.split('@')[0],
    email,
  }));

const normalizePlaceholderUserPreviewValue = (value: string, userSets: IPreviewUser[] = []) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) =>
      isMatchedUser(item, userSets) ? item : toPlaceholderInvitationEmail(item) ?? item
    )
    .join(', ');

const getConvertedPlaceholderEmails = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.flatMap((item) => getConvertedPlaceholderEmails(item));
  }

  const user = asRecord(value);
  const id = typeof user?.id === 'string' ? user.id : '';
  const email = typeof user?.email === 'string' ? user.email : '';
  if (!id.startsWith(PLACEHOLDER_USER_ID_PREFIX) || !email) {
    return [];
  }

  return [email];
};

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

const describeFieldValueShape = (field: IFieldVo) => {
  const valueType = field.cellValueType;
  const valueCount = field.isMultipleCellValue === true ? '多值' : '单值';
  return [valueType, valueCount].filter(Boolean).join(' / ');
};

const formatBackupTimestamp = (date: Date) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
};

const getDefaultTemplateId = (templates: SingleTableTemplateItem[]) =>
  templates.find((template) => template.name === DEFAULT_PRODUCTION_TEMPLATE_NAME)?.resourceId ??
  templates[0]?.resourceId ??
  '';

const buildCreateFieldRo = (field: IFieldVo): IFieldRo => ({
  name: field.name,
  type: field.type,
  description: field.description,
  isLookup: field.isLookup,
  isConditionalLookup: field.isConditionalLookup,
  lookupOptions: field.lookupOptions,
  options: field.options,
  aiConfig: field.aiConfig,
  unique: field.unique,
  notNull: field.notNull,
});

const buildConvertFieldRo = (
  field: IFieldVo,
  name: string,
  options?: {
    sourceFieldType?: FieldType;
    autoCreatePlaceholderUsers?: boolean;
  }
): IConvertFieldRo => {
  const autoCreatePlaceholderUsers =
    options?.autoCreatePlaceholderUsers === true &&
    field.type === FieldType.User &&
    TEXT_TO_USER_SOURCE_TYPES.has(options.sourceFieldType as FieldType);

  return {
    name,
    type: field.type,
    description: field.description,
    isLookup: field.isLookup,
    isConditionalLookup: field.isConditionalLookup,
    lookupOptions: field.lookupOptions,
    options: field.options ?? null,
    cellValueType: field.cellValueType,
    isMultipleCellValue: field.isMultipleCellValue,
    aiConfig: field.aiConfig,
    unique: field.unique,
    notNull: field.notNull,
    ...(autoCreatePlaceholderUsers ? { autoCreatePlaceholderUsers: true } : {}),
  };
};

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
      orderIndex: insertIndex,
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
    const valueShapeChanged =
      currentField.cellValueType !== templateField.cellValueType ||
      Boolean(currentField.isMultipleCellValue) !== Boolean(templateField.isMultipleCellValue);

    if (!typeChanged && !optionsChanged && !valueShapeChanged) {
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
    if (valueShapeChanged) {
      diffLines.push(
        `列属性：${describeFieldValueShape(currentField)} -> ${describeFieldValueShape(templateField)}`
      );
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

const fetchAllPreviewRecords = async (tableId: string, projection: string[]) => {
  const records: IRecord[] = [];

  for (let skip = 0; ; skip += PREVIEW_RECORD_PAGE_SIZE) {
    const { data } = await getRecords(tableId, {
      projection,
      fieldKeyType: FieldKeyType.Name,
      cellFormat: CellFormat.Json,
      take: PREVIEW_RECORD_PAGE_SIZE,
      skip,
    });

    if (!data.records.length) {
      break;
    }

    records.push(...data.records);

    if (data.records.length < PREVIEW_RECORD_PAGE_SIZE) {
      break;
    }
  }

  return records;
};

const buildPreviewRowsForField = (
  records: IRecord[] | undefined,
  mismatchField: IFieldMismatchDiff | undefined,
  primaryField: IFieldVo | undefined,
  userSets: IPreviewUser[] | undefined,
  autoCreatePlaceholderUsers: boolean
): IPreviewRow[] => {
  if (!records?.length || !mismatchField) {
    return [];
  }

  const sourceField = createFieldInstance(mismatchField.currentField);
  const targetField = createFieldInstance(mismatchField.templateField);
  const primaryFieldInstance = primaryField ? createFieldInstance(primaryField) : undefined;
  const isTypeChange = mismatchField.currentField.type !== mismatchField.templateField.type;
  if (!isTypeChange || !mismatchField.canPreview) {
    return [];
  }

  return records.flatMap((record, recordIndex) => {
    const currentCell = record.fields?.[mismatchField.name];
    const beforeValue = sourceField.cellValue2String(currentCell).trim();
    if (!beforeValue) {
      return [];
    }

    const previewUserSets =
      mismatchField.templateField.type === FieldType.User && autoCreatePlaceholderUsers
        ? [...(userSets ?? []), ...buildPlaceholderPreviewUsers(beforeValue, userSets)]
        : userSets;
    const previewSourceValue =
      mismatchField.templateField.type === FieldType.User && autoCreatePlaceholderUsers
        ? normalizePlaceholderUserPreviewValue(beforeValue, userSets)
        : beforeValue;
    const converted = targetField.convertStringToCellValue(
      previewSourceValue,
      mismatchField.templateField.type === FieldType.User
        ? { userSets: previewUserSets }
        : undefined
    );
    const afterValue = converted == null ? '' : targetField.cellValue2String(converted);
    const placeholderEmailsToCreate =
      mismatchField.templateField.type === FieldType.User && autoCreatePlaceholderUsers
        ? getConvertedPlaceholderEmails(converted)
        : [];

    return {
      fieldName: mismatchField.name,
      recordId: record.id,
      recordIndex: recordIndex + 1,
      primaryValue:
        primaryFieldInstance && primaryField
          ? primaryFieldInstance.cellValue2String(record.fields?.[primaryField.name]).trim()
          : '',
      primaryFieldName: primaryField?.name,
      beforeValue,
      afterValue,
      willBeEmpty: Boolean(beforeValue) && !afterValue,
      placeholderEmailsToCreate,
    };
  });
};

const buildPreviewRows = (
  records: IRecord[] | undefined,
  mismatchFields: IFieldMismatchDiff[],
  primaryField: IFieldVo | undefined,
  userSets: IPreviewUser[] | undefined,
  autoCreatePlaceholderUsers: boolean
) =>
  mismatchFields.flatMap((field) =>
    buildPreviewRowsForField(records, field, primaryField, userSets, autoCreatePlaceholderUsers)
  );

const buildConversionSummaries = (previewRows: IPreviewRow[]) => {
  return previewRows.reduce<Record<string, IFieldConversionSummary>>((result, row) => {
    const summary = result[row.fieldName] ?? {
      fieldName: row.fieldName,
      nonEmptySourceCount: 0,
      emptyAfterConversionCount: 0,
    };

    summary.nonEmptySourceCount += 1;
    if (row.willBeEmpty) {
      summary.emptyAfterConversionCount += 1;
    }
    result[row.fieldName] = summary;
    return result;
  }, {});
};

const getConversionRiskLabel = (
  field: IFieldMismatchDiff,
  summary: IFieldConversionSummary | undefined,
  isLoading: boolean
) => {
  if (field.currentField.type === field.templateField.type) {
    return '仅设置变化，不执行值转换';
  }

  if (!field.canPreview) {
    return '当前类型暂不支持转换预览';
  }

  if (isLoading) {
    return '转换后为空：统计中…';
  }

  return `转换后为空：${summary?.emptyAfterConversionCount ?? 0} 条`;
};

const getPreviewRecordTitle = (row: IPreviewRow) => {
  if (row.primaryValue && row.primaryFieldName) {
    return `第 ${row.recordIndex} 条 · ${row.primaryFieldName}：${row.primaryValue}`;
  }

  return `第 ${row.recordIndex} 条`;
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
  const queryClient = useQueryClient();
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = onOpenChange ?? setInnerOpen;
  const [selectedTemplateId, setSelectedTemplateId] = useState(() =>
    getDefaultTemplateId(templates)
  );
  const [fillMissingFields, setFillMissingFields] = useState(true);
  const [updateFieldTypes, setUpdateFieldTypes] = useState(false);
  const [autoCreatePlaceholderUsers, setAutoCreatePlaceholderUsers] = useState(false);
  const [backupBeforeUpdate, setBackupBeforeUpdate] = useState(true);
  const [selectedPreviewFieldName, setSelectedPreviewFieldName] = useState<string | null>(null);
  const [activeAnalysisTab, setActiveAnalysisTab] = useState<AnalysisTab>('changes');
  const [backupClock, setBackupClock] = useState(() => new Date());
  const [isExecuting, setIsExecuting] = useState(false);
  const [riskConfirmOpen, setRiskConfirmOpen] = useState(false);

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
  const currentTableQuery = useQuery({
    queryKey: ['table-template-update', 'current-table', baseId, tableId],
    queryFn: async () => (await getTableById(baseId, tableId)).data,
    enabled: open && Boolean(baseId) && Boolean(tableId),
  });

  const missingFieldDiffs = useMemo(
    () => buildMissingFieldDiffs(currentFieldsQuery.data, templateFieldsQuery.data),
    [currentFieldsQuery.data, templateFieldsQuery.data]
  );

  const fieldMismatchDiffs = useMemo(
    () => buildFieldMismatchDiffs(currentFieldsQuery.data, templateFieldsQuery.data),
    [currentFieldsQuery.data, templateFieldsQuery.data]
  );
  const primaryField = useMemo(
    () => currentFieldsQuery.data?.find((field) => field.isPrimary),
    [currentFieldsQuery.data]
  );

  const selectedMismatchField = useMemo(
    () => fieldMismatchDiffs.find((field) => field.name === selectedPreviewFieldName),
    [fieldMismatchDiffs, selectedPreviewFieldName]
  );
  const previewableTypeChangeFields = useMemo(
    () =>
      fieldMismatchDiffs.filter(
        (field) => field.currentField.type !== field.templateField.type && field.canPreview
      ),
    [fieldMismatchDiffs]
  );
  const previewProjection = useMemo(() => {
    if (!previewableTypeChangeFields.length) {
      return [];
    }

    return Array.from(
      new Set([
        ...previewableTypeChangeFields.map((field) => field.name),
        ...(primaryField ? [primaryField.name] : []),
      ])
    );
  }, [previewableTypeChangeFields, primaryField]);
  const hasUserConversion = previewableTypeChangeFields.some(
    (field) => field.templateField.type === FieldType.User
  );
  const textToUserMismatchFields = useMemo(
    () =>
      fieldMismatchDiffs.filter(
        (field) =>
          field.templateField.type === FieldType.User &&
          TEXT_TO_USER_SOURCE_TYPES.has(field.currentField.type)
      ),
    [fieldMismatchDiffs]
  );
  const canAutoCreatePlaceholderUsers = textToUserMismatchFields.length > 0;

  useEffect(() => {
    if (!canAutoCreatePlaceholderUsers && autoCreatePlaceholderUsers) {
      setAutoCreatePlaceholderUsers(false);
    }
  }, [autoCreatePlaceholderUsers, canAutoCreatePlaceholderUsers]);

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
    queryKey: ['table-template-update', 'preview-records', tableId, previewProjection],
    queryFn: async () => fetchAllPreviewRecords(tableId, previewProjection),
    enabled: open && updateFieldTypes && previewProjection.length > 0,
  });

  const collaboratorsQuery = useQuery({
    queryKey: ['table-template-update', 'collaborators', baseId],
    queryFn: async () => (await getUserCollaborators(baseId, { take: 500 })).data.users,
    enabled: open && updateFieldTypes && hasUserConversion,
  });

  const allPreviewRows = useMemo(
    () =>
      buildPreviewRows(
        previewRecordsQuery.data,
        previewableTypeChangeFields,
        primaryField,
        collaboratorsQuery.data,
        autoCreatePlaceholderUsers
      ),
    [
      autoCreatePlaceholderUsers,
      collaboratorsQuery.data,
      previewRecordsQuery.data,
      previewableTypeChangeFields,
      primaryField,
    ]
  );
  const conversionSummaries = useMemo(
    () => buildConversionSummaries(allPreviewRows),
    [allPreviewRows]
  );
  const previewRows = useMemo(
    () =>
      selectedMismatchField
        ? allPreviewRows.filter((row) => row.fieldName === selectedMismatchField.name)
        : [],
    [allPreviewRows, selectedMismatchField]
  );
  const emptyPreviewCount = previewRows.filter((row) => row.willBeEmpty).length;
  const totalEmptyAfterConversionCount = allPreviewRows.filter((row) => row.willBeEmpty).length;
  const selectedPreviewPlaceholderUsersToCreate = useMemo(
    () => Array.from(new Set(previewRows.flatMap((row) => row.placeholderEmailsToCreate))),
    [previewRows]
  );
  const placeholderUsersToCreate = useMemo(
    () =>
      Array.from(
        new Set(allPreviewRows.flatMap((row) => row.placeholderEmailsToCreate).filter(Boolean))
      ),
    [allPreviewRows]
  );
  const isPreviewStatsLoading = previewRecordsQuery.isLoading || collaboratorsQuery.isLoading;
  const backupName = `${tableName}-模板更新备份-${formatBackupTimestamp(backupClock)}`;
  const isLoading = currentFieldsQuery.isLoading || templateFieldsQuery.isLoading;
  const executionMissingFieldDiffs = fillMissingFields ? missingFieldDiffs : [];
  const executionFieldMismatchDiffs = updateFieldTypes ? fieldMismatchDiffs : [];
  const executionChangeCount =
    executionMissingFieldDiffs.length + executionFieldMismatchDiffs.length;
  const isExecuteDisabled =
    isLoading || isPreviewStatsLoading || isExecuting || executionChangeCount === 0;
  const selectedMismatchIsTypeChange = Boolean(
    selectedMismatchField &&
      selectedMismatchField.currentField.type !== selectedMismatchField.templateField.type
  );

  const handleSelectPreviewField = (fieldName: string) => {
    setSelectedPreviewFieldName(fieldName);
    setActiveAnalysisTab('preview');
  };

  const invalidateTemplateUpdateQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['table-template-update'] }),
      queryClient.invalidateQueries({ queryKey: ReactQueryKeys.fieldList(tableId) }),
      queryClient.invalidateQueries({ queryKey: ReactQueryKeys.field(tableId) }),
      queryClient.invalidateQueries({ queryKey: ReactQueryKeys.tableList(baseId) }),
      queryClient.invalidateQueries({ queryKey: ReactQueryKeys.baseNodeTree(baseId) }),
    ]);
  };

  const executeTemplateUpdate = async () => {
    if (!currentFieldsQuery.data || !templateFieldsQuery.data) {
      toast.error('字段分析尚未完成，无法执行模板更新');
      return;
    }

    const templateFieldMap = new Map(templateFieldsQuery.data.map((field) => [field.name, field]));
    const toastId = toast.loading('正在执行模板更新…');
    setIsExecuting(true);

    try {
      if (backupBeforeUpdate) {
        await duplicateTable(baseId, tableId, {
          name: backupName,
          includeRecords: true,
        });
      }

      for (const diff of executionMissingFieldDiffs) {
        const templateField = templateFieldMap.get(diff.name);
        if (!templateField) {
          throw new Error(`模板字段不存在：${diff.name}`);
        }
        const fieldRo = buildCreateFieldRo(templateField);
        const defaultViewId = currentTableQuery.data?.defaultViewId;
        if (defaultViewId) {
          fieldRo.order = {
            viewId: defaultViewId,
            orderIndex: diff.orderIndex,
          };
        }
        await createField(tableId, fieldRo);
      }

      for (const diff of executionFieldMismatchDiffs) {
        await convertField(
          tableId,
          diff.currentField.id,
          buildConvertFieldRo(diff.templateField, diff.currentField.name, {
            sourceFieldType: diff.currentField.type,
            autoCreatePlaceholderUsers,
          })
        );
      }

      await invalidateTemplateUpdateQueries();
      toast.success(`模板更新完成：处理 ${executionChangeCount} 项变更`, { id: toastId });
      setOpen(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(`模板更新失败：${message}`, { id: toastId });
    } finally {
      setIsExecuting(false);
      setRiskConfirmOpen(false);
    }
  };

  const handleExecuteClick = () => {
    if (
      updateFieldTypes &&
      (totalEmptyAfterConversionCount > 0 || placeholderUsersToCreate.length > 0)
    ) {
      setRiskConfirmOpen(true);
      return;
    }

    executeTemplateUpdate();
  };

  return (
    <>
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
              当前表：{tableName}
              。可按选中模板补齐字段、转换字段类型与设置，并可在执行前备份当前表。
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

                  {canAutoCreatePlaceholderUsers ? (
                    <div className="rounded-md border border-dashed bg-background p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-medium">未注册人员自动生成占位用户</div>
                          <div className="text-xs text-muted-foreground">
                            仅对“文本 -&gt; 用户”的人员列生效。未匹配内容会补成 `@未注册`
                            后预览，并在执行时自动邀请为用户。
                          </div>
                        </div>
                        <Switch
                          checked={autoCreatePlaceholderUsers}
                          onCheckedChange={setAutoCreatePlaceholderUsers}
                          disabled={!updateFieldTypes}
                        />
                      </div>
                    </div>
                  ) : null}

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
                    <span className="truncate text-foreground">
                      {selectedTemplate?.name ?? '-'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span>本次范围</span>
                    <span className="text-foreground">
                      {(fillMissingFields ? missingFieldDiffs.length : 0) +
                        (updateFieldTypes ? fieldMismatchDiffs.length : 0)}
                      项
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <span>转换后为空</span>
                    <span
                      className={cn(
                        'text-foreground',
                        totalEmptyAfterConversionCount > 0 && 'font-medium text-destructive'
                      )}
                    >
                      {isPreviewStatsLoading
                        ? '统计中…'
                        : `${updateFieldTypes ? totalEmptyAfterConversionCount : 0} 条`}
                    </span>
                  </div>
                  {canAutoCreatePlaceholderUsers ? (
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <span>占位用户</span>
                      <span className="text-foreground">
                        {isPreviewStatsLoading
                          ? '统计中…'
                          : `${updateFieldTypes && autoCreatePlaceholderUsers ? placeholderUsersToCreate.length : 0} 个`}
                      </span>
                    </div>
                  ) : null}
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
                  <TabsList>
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
                                {autoCreatePlaceholderUsers &&
                                field.templateField.type === FieldType.User &&
                                TEXT_TO_USER_SOURCE_TYPES.has(field.currentField.type) ? (
                                  <div className="text-xs text-muted-foreground">
                                    未匹配内容会自动补成 `@未注册` 后创建用户。
                                  </div>
                                ) : null}
                                <div
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs',
                                    conversionSummaries[field.name]?.emptyAfterConversionCount
                                      ? 'border-destructive/40 bg-destructive/10 text-destructive'
                                      : 'border-muted bg-muted/30 text-muted-foreground'
                                  )}
                                >
                                  <AlertTriangle className="size-3.5" />
                                  {getConversionRiskLabel(
                                    field,
                                    conversionSummaries[field.name],
                                    isPreviewStatsLoading
                                  )}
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
                          {autoCreatePlaceholderUsers &&
                          selectedPreviewPlaceholderUsersToCreate.length > 0 ? (
                            <Alert>
                              <WandSparkles className="size-4" />
                              <AlertTitle>将自动创建占位用户</AlertTitle>
                              <AlertDescription>
                                当前字段预览涉及 {selectedPreviewPlaceholderUsersToCreate.length}{' '}
                                个未注册人员：
                                {formatList(selectedPreviewPlaceholderUsersToCreate)}。
                              </AlertDescription>
                            </Alert>
                          ) : null}

                          {emptyPreviewCount > 0 && (
                            <Alert variant="destructive">
                              <AlertTriangle className="size-4" />
                              <AlertTitle>检测到空值风险</AlertTitle>
                              <AlertDescription>
                                全表有 {emptyPreviewCount}{' '}
                                条原值非空记录在转换后会变为空，需要重点确认。
                              </AlertDescription>
                            </Alert>
                          )}

                          {isPreviewStatsLoading ? (
                            <EmptyAnalysisState>加载样本记录中…</EmptyAnalysisState>
                          ) : previewRows.length === 0 ? (
                            <EmptyAnalysisState>
                              当前字段没有“原值非空”的可预览样本记录。
                            </EmptyAnalysisState>
                          ) : (
                            <div className="space-y-3">
                              <div className="text-xs text-muted-foreground">
                                全表原值非空 {previewRows.length} 条，已展示全部条目。
                              </div>
                              <div className="grid gap-3">
                                {previewRows.map((row) => (
                                  <div
                                    key={row.recordId}
                                    className={cn(
                                      'rounded-md border p-3',
                                      row.willBeEmpty && 'border-destructive/50 bg-destructive/5'
                                    )}
                                  >
                                    <div className="mb-2 space-y-0.5">
                                      <div className="break-all text-sm font-medium">
                                        {getPreviewRecordTitle(row)}
                                      </div>
                                      <div className="break-all text-xs text-muted-foreground">
                                        记录 ID：{row.recordId}
                                      </div>
                                    </div>
                                    <div className="grid gap-2 md:grid-cols-2">
                                      <div className="min-w-0 rounded-md bg-muted/40 p-3">
                                        <div className="mb-1 text-xs text-muted-foreground">
                                          转换前
                                        </div>
                                        <div className="break-all text-sm">{row.beforeValue}</div>
                                      </div>
                                      <div className="min-w-0 rounded-md bg-background p-3">
                                        <div className="mb-1 text-xs text-muted-foreground">
                                          转换后
                                        </div>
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
                                    {row.placeholderEmailsToCreate.length > 0 ? (
                                      <div className="mt-2 text-xs text-muted-foreground">
                                        将创建占位用户：{formatList(row.placeholderEmailsToCreate)}
                                      </div>
                                    ) : null}
                                  </div>
                                ))}
                              </div>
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
            <Button variant="ghost" onClick={() => setOpen(false)} disabled={isExecuting}>
              关闭
            </Button>
            <Button disabled={isExecuteDisabled} onClick={handleExecuteClick}>
              {isExecuting ? '执行中…' : '执行模板更新'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={riskConfirmOpen} onOpenChange={setRiskConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认执行模板更新？</AlertDialogTitle>
            <AlertDialogDescription>
              {totalEmptyAfterConversionCount > 0
                ? `当前检测到 ${totalEmptyAfterConversionCount} 条原值非空记录在字段转换后会变为空。`
                : null}
              {totalEmptyAfterConversionCount > 0 && placeholderUsersToCreate.length > 0
                ? ' '
                : null}
              {placeholderUsersToCreate.length > 0
                ? `同时将自动创建 ${placeholderUsersToCreate.length} 个未注册占位用户：${formatList(
                    placeholderUsersToCreate
                  )}。`
                : null}
              {totalEmptyAfterConversionCount > 0 || placeholderUsersToCreate.length > 0
                ? ' '
                : null}
              继续执行会按当前模板补齐字段并转换字段类型/设置。建议先确认右侧转换预览，必要时保持“更新前备份”开启。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isExecuting}>取消</AlertDialogCancel>
            <AlertDialogAction onClick={executeTemplateUpdate} disabled={isExecuting}>
              {isExecuting ? '执行中…' : '确认执行'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
