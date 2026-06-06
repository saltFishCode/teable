import { useMutation } from '@tanstack/react-query';
import { FieldType, generateAttachmentId } from '@teable/core';
import { AlertCircle } from '@teable/icons';
import { UploadType, analyzeFile, axios, importTypeMap, SUPPORTEDTYPE } from '@teable/openapi';
import { AttachmentManager, useBaseId, useFieldStaticGetter } from '@teable/sdk';
import { useFields, useTableId, useViewId } from '@teable/sdk/hooks';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Spin,
} from '@teable/ui-lib';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { useMemo, useRef, useState } from 'react';
import { useDropArea } from 'react-use';
import { SearchableOptionSelect } from './SearchableOptionSelect';

interface IImportExcelDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface IAnalyzeColumn {
  name: string;
  type: string;
}

interface IAnalyzeVo {
  worksheets: Record<
    string,
    {
      name: string;
      columns: IAnalyzeColumn[];
    }
  >;
}

interface IFieldMappingState {
  sourceColumnName: string;
  sourceColumnIndex: number;
  sourceFieldType: string;
  action: 'map' | 'insert' | 'discard';
  targetFieldId?: string;
  insertAfterFieldId?: string;
  insertAfterOrderIndex?: number;
}

interface ICurrentTableImportSummary {
  tableId: string;
  tableName: string;
  importedRowCount: number;
  insertedFieldCount: number;
  sourceWorkSheetKey: string;
}

const attachmentManager = new AttachmentManager(1);

export const ImportExcelDialog: React.FC<IImportExcelDialogProps> = ({ open, onOpenChange }) => {
  const baseId = useBaseId();
  const tableId = useTableId();
  const viewId = useViewId();
  const currentFields = useFields({ withHidden: true, withDenied: true });
  const fieldStaticGetter = useFieldStaticGetter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [attachmentUrl, setAttachmentUrl] = useState<string>();
  const [analyzeResult, setAnalyzeResult] = useState<IAnalyzeVo | null>(null);
  const [selectedSheetKey, setSelectedSheetKey] = useState<string>();
  const [mappingBySheet, setMappingBySheet] = useState<Record<string, IFieldMappingState[]>>({});
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);

  const buildDefaultMappings = (columns: IAnalyzeColumn[]): IFieldMappingState[] => {
    const lastField = currentFields[currentFields.length - 1];
    return columns.map((column, index) => {
      const matchedField = currentFields.find((field) => field.name === column.name);
      if (matchedField) {
        return {
          sourceColumnName: column.name,
          sourceColumnIndex: index,
          sourceFieldType: column.type,
          action: 'map',
          targetFieldId: matchedField.id,
        };
      }
      return {
        sourceColumnName: column.name,
        sourceColumnIndex: index,
        sourceFieldType: column.type,
        action: lastField ? 'insert' : 'discard',
        insertAfterFieldId: lastField?.id,
        insertAfterOrderIndex: lastField ? currentFields.length - 1 : undefined,
      };
    });
  };

  const resetState = () => {
    setFile(null);
    setAttachmentUrl(undefined);
    setAnalyzeResult(null);
    setSelectedSheetKey(undefined);
    setMappingBySheet({});
    setUploadProgress(0);
    setIsUploading(false);
  };

  const ensureSheetMappings = (worksheets: IAnalyzeVo['worksheets'], sheetKey: string) => {
    setMappingBySheet((prev) => {
      if (prev[sheetKey]) {
        return prev;
      }
      const columns = worksheets[sheetKey]?.columns ?? [];
      return {
        ...prev,
        [sheetKey]: buildDefaultMappings(columns),
      };
    });
  };

  const { mutate: analyzeWorkbook, isPending: isAnalyzing } = useMutation({
    mutationFn: analyzeFile,
    onSuccess: ({ data }, params) => {
      setAttachmentUrl(params.attachmentUrl);
      setAnalyzeResult(data as IAnalyzeVo);
      const firstSheetKey = Object.keys(data.worksheets)[0];
      setSelectedSheetKey(firstSheetKey);
      if (firstSheetKey) {
        ensureSheetMappings(data.worksheets as IAnalyzeVo['worksheets'], firstSheetKey);
      }
    },
    onError: (error: { message?: string }) => {
      toast.error(`解析失败：${error?.message ?? '未知错误'}`);
    },
  });

  const { mutate: importExcel, isPending: isImporting } = useMutation({
    mutationFn: async () => {
      if (!baseId || !tableId || !attachmentUrl || !selectedSheetKey) {
        throw new Error('导入上下文不完整');
      }
      const mappings = mappingBySheet[selectedSheetKey] ?? [];
      const { data } = await axios.post<ICurrentTableImportSummary>(
        `/import/${baseId}/${tableId}/current-table`,
        {
          attachmentUrl,
          fileType: SUPPORTEDTYPE.EXCEL,
          sourceWorkSheetKey: selectedSheetKey,
          excludeFirstRow: true,
          viewId,
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
          mappings: mappings.map((mapping) => ({
            sourceColumnName: mapping.sourceColumnName,
            sourceColumnIndex: mapping.sourceColumnIndex,
            sourceFieldType: mapping.sourceFieldType,
            action: mapping.action,
            targetFieldId: mapping.targetFieldId,
            insertAfterFieldId: mapping.insertAfterFieldId,
            insertAfterOrderIndex: mapping.insertAfterOrderIndex,
          })),
        }
      );
      return data;
    },
    onSuccess: (data) => {
      toast.success(
        `导入成功：${data.tableName}（工作表 ${data.sourceWorkSheetKey}，${data.importedRowCount} 行，新增 ${data.insertedFieldCount} 列）`
      );
      resetState();
      onOpenChange(false);
    },
    onError: (error: { message?: string }) => {
      toast.error(`导入失败：${error?.message ?? '未知错误'}`);
    },
  });

  const isAcceptedExcelFile = (nextFile: File) => {
    const lowerName = nextFile.name.toLowerCase();
    return (
      lowerName.endsWith('.xlsx') ||
      lowerName.endsWith('.xls') ||
      importTypeMap[SUPPORTEDTYPE.EXCEL].accept.split(',').includes(nextFile.type)
    );
  };

  const handleFileSelected = (nextFile: File | null) => {
    setFile(nextFile);
    setAttachmentUrl(undefined);
    setAnalyzeResult(null);
    setSelectedSheetKey(undefined);
    setMappingBySheet({});
    setUploadProgress(0);

    if (!nextFile) {
      return;
    }
    if (!isAcceptedExcelFile(nextFile)) {
      toast.error('仅支持 Excel 文件');
      return;
    }

    setIsUploading(true);
    attachmentManager.upload([{ id: generateAttachmentId(), instance: nextFile }], UploadType.Import, {
      successCallback: (_, result) => {
        setIsUploading(false);
        analyzeWorkbook({
          attachmentUrl: result.presignedUrl,
          fileType: SUPPORTEDTYPE.EXCEL,
        });
      },
      progressCallback: (_, progress) => {
        setUploadProgress(progress);
      },
      errorCallback: () => {
        setIsUploading(false);
        toast.error('上传失败');
      },
    });
  };

  const currentMappings = selectedSheetKey ? mappingBySheet[selectedSheetKey] ?? [] : [];

  const updateCurrentMapping = (
    sourceColumnIndex: number,
    updater: Partial<IFieldMappingState>
  ) => {
    if (!selectedSheetKey) {
      return;
    }
    setMappingBySheet((prev) => ({
      ...prev,
      [selectedSheetKey]: (prev[selectedSheetKey] ?? []).map((mapping) =>
        mapping.sourceColumnIndex === sourceColumnIndex ? { ...mapping, ...updater } : mapping
      ),
    }));
  };

  const usedMappedFieldIds = useMemo(
    () =>
      new Set(
        currentMappings
          .filter((mapping) => mapping.action === 'map' && mapping.targetFieldId)
          .map((mapping) => mapping.targetFieldId as string)
      ),
    [currentMappings]
  );

  const fieldOptions = useMemo(
    () =>
      currentFields.map((field) => {
        const { Icon } = fieldStaticGetter(field.type, {
          isLookup: false,
          hasAiConfig: Boolean(field.aiConfig),
        });
        return {
          value: field.id,
          label: field.name,
          icon: Icon,
        };
      }),
    [currentFields, fieldStaticGetter]
  );

  const canImport =
    Boolean(tableId && attachmentUrl && selectedSheetKey) &&
    currentMappings.every((mapping) => {
      if (mapping.action === 'map') {
        return Boolean(mapping.targetFieldId);
      }
      if (mapping.action === 'insert') {
        return Boolean(mapping.insertAfterFieldId);
      }
      return true;
    });

  const isBusy = isUploading || isAnalyzing || isImporting;

  const [dropBound, dropState] = useDropArea({
    onFiles: (files) => {
      const nextFile = files[0];
      if (nextFile) {
        handleFileSelected(nextFile);
      }
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isBusy) {
          return;
        }
        if (!next) {
          resetState();
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="max-w-3xl"
        onPointerDownOutside={(e) => isBusy && e.preventDefault()}
        onInteractOutside={(e) => isBusy && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>导入 Excel 到当前表</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-2">
          <input
            ref={inputRef}
            type="file"
            accept={importTypeMap[SUPPORTEDTYPE.EXCEL].accept}
            className="hidden"
            onChange={(e) => handleFileSelected(e.target.files?.[0] ?? null)}
          />
          <div
            {...dropBound}
            role="button"
            tabIndex={0}
            className="rounded-md border-2 border-dashed p-4 text-left transition hover:border-secondary focus:outline-none focus:ring-2 focus:ring-ring"
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">
                  {file ? file.name : '选择或拖放 Excel 文件'}
                </div>
                <div className="text-xs text-muted-foreground">
                  {dropState.over ? '松开以上传并解析' : '支持点击选择，也支持将文件直接拖放到这里'}
                </div>
              </div>
              <Button
                variant="outline"
                type="button"
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  inputRef.current?.click();
                }}
              >
                选择文件
              </Button>
            </div>
          </div>
          {file && (
            <p className="text-xs text-muted-foreground">
              大小：{(file.size / 1024 / 1024).toFixed(1)} MB
            </p>
          )}
          {isUploading && (
            <div className="flex items-center text-xs text-muted-foreground">
              <Spin className="mr-1 size-4" />
              正在上传文件... {Math.round(uploadProgress)}%
            </div>
          )}
          {isAnalyzing && (
            <div className="flex items-center text-xs text-muted-foreground">
              <Spin className="mr-1 size-4" />
              正在解析工作表...
            </div>
          )}
          {analyzeResult && selectedSheetKey && (
            <>
              <div className="space-y-3 rounded-lg border-2 border-primary/30 bg-primary/5 p-4">
                <div className="flex items-start gap-3">
                  <div className="rounded-full bg-primary/10 p-2 text-primary">
                    <AlertCircle className="size-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-foreground">确认导入的 Excel 表名</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      当前文件共 {Object.keys(analyzeResult.worksheets).length} 个工作表。导入会使用你这里选中的表名，请先确认再继续做字段映射。
                    </div>
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="text-xs font-medium uppercase tracking-wide text-primary">表名选择</div>
                  <div className="rounded-md bg-background p-2">
                    <Select
                      value={selectedSheetKey}
                      onValueChange={(value) => {
                        setSelectedSheetKey(value);
                        ensureSheetMappings(analyzeResult.worksheets, value);
                      }}
                      disabled={isImporting}
                    >
                      <SelectTrigger className="h-11 border-primary/30 bg-background text-sm font-medium shadow-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Object.entries(analyzeResult.worksheets).map(([sheetKey, worksheet]) => (
                          <SelectItem key={sheetKey} value={sheetKey}>
                            {worksheet.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
              <div className="max-h-[28rem] space-y-2 overflow-y-auto rounded-md border p-2">
                {currentMappings.map((mapping) => (
                  <div key={mapping.sourceColumnIndex} className="rounded-md border px-3 py-2">
                    <div className="mb-2 flex items-center gap-2 text-sm font-medium">
                      {(() => {
                        const { Icon } = fieldStaticGetter(mapping.sourceFieldType as FieldType, {
                          isLookup: false,
                          hasAiConfig: false,
                        });
                        return <Icon className="size-4 shrink-0 text-muted-foreground" />;
                      })()}
                      <span className="truncate">{mapping.sourceColumnName}</span>
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {mapping.sourceFieldType}
                      </span>
                    </div>
                    <div className="grid gap-2 md:grid-cols-[140px_minmax(0,1fr)]">
                      <Select
                        value={mapping.action}
                        onValueChange={(value) => {
                          const nextAction = value as IFieldMappingState['action'];
                          if (nextAction === 'map') {
                            updateCurrentMapping(mapping.sourceColumnIndex, {
                              action: nextAction,
                              targetFieldId: undefined,
                              insertAfterFieldId: undefined,
                              insertAfterOrderIndex: undefined,
                            });
                            return;
                          }
                          if (nextAction === 'insert') {
                            const lastField = currentFields[currentFields.length - 1];
                            updateCurrentMapping(mapping.sourceColumnIndex, {
                              action: nextAction,
                              targetFieldId: undefined,
                              insertAfterFieldId: lastField?.id,
                              insertAfterOrderIndex:
                                lastField != null ? currentFields.length - 1 : undefined,
                            });
                            return;
                          }
                          updateCurrentMapping(mapping.sourceColumnIndex, {
                            action: nextAction,
                            targetFieldId: undefined,
                            insertAfterFieldId: undefined,
                            insertAfterOrderIndex: undefined,
                          });
                        }}
                        disabled={isImporting}
                      >
                        <SelectTrigger className="bg-background">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="map">映射</SelectItem>
                          <SelectItem value="insert">插入</SelectItem>
                          <SelectItem value="discard">遗弃</SelectItem>
                        </SelectContent>
                      </Select>
                      {mapping.action === 'map' ? (
                        <SearchableOptionSelect
                          options={fieldOptions.filter(
                            (option) =>
                              !usedMappedFieldIds.has(option.value) ||
                              option.value === mapping.targetFieldId
                          )}
                          value={mapping.targetFieldId ?? ''}
                          placeholder="选择已有字段"
                          disabled={isImporting}
                          onSelect={(value) =>
                            updateCurrentMapping(mapping.sourceColumnIndex, {
                              targetFieldId: value,
                            })
                          }
                        />
                      ) : mapping.action === 'insert' ? (
                        <SearchableOptionSelect
                          options={fieldOptions.map((option, index) => ({
                            ...option,
                            label: `插入到 ${option.label} 之后`,
                            value: `${option.value}::${index}`,
                          }))}
                          value={
                            mapping.insertAfterFieldId != null &&
                            mapping.insertAfterOrderIndex != null
                              ? `${mapping.insertAfterFieldId}::${mapping.insertAfterOrderIndex}`
                              : ''
                          }
                          placeholder="选择插入位置"
                          disabled={isImporting}
                          onSelect={(value) => {
                            if (!value) {
                              updateCurrentMapping(mapping.sourceColumnIndex, {
                                insertAfterFieldId: undefined,
                                insertAfterOrderIndex: undefined,
                              });
                              return;
                            }
                            const [insertAfterFieldId, orderIndex] = value.split('::');
                            updateCurrentMapping(mapping.sourceColumnIndex, {
                              insertAfterFieldId,
                              insertAfterOrderIndex: Number(orderIndex),
                            });
                          }}
                        />
                      ) : (
                        <div className="flex h-9 items-center rounded-md border border-dashed px-2 text-xs text-muted-foreground">
                          本次导入忽略该字段
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={isBusy}>
            取消
          </Button>
          <Button onClick={() => importExcel()} disabled={!canImport || isBusy}>
            {isImporting && <Spin className="mr-1 size-4" />}
            导入
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
