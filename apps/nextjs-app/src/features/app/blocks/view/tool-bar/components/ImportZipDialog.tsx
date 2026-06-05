import { useMutation } from '@tanstack/react-query';
import { axios } from '@teable/openapi';
import { useBaseId } from '@teable/sdk';
import { useFields, useTableId, useViewId } from '@teable/sdk/hooks';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Spin,
} from '@teable/ui-lib';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { useMemo, useRef, useState } from 'react';

interface IImportZipDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface IZipImportSummary {
  tableId: string;
  tableName: string;
  shotCount: number;
  recordCount: number;
  attachmentCount: number;
  billingTableId?: string;
}

interface IZipImportPreviewField {
  name: string;
  type: string;
}

interface IZipImportPreview {
  shotCount: number;
  attachmentFileCount: number;
  sourceFields: IZipImportPreviewField[];
}

type MappingAction = 'map' | 'insert' | 'discard';

interface IFieldMappingState {
  sourceFieldName: string;
  action: MappingAction;
  targetFieldId?: string;
  insertAfterFieldId?: string;
  insertAfterOrderIndex?: number;
}

export const ImportZipDialog: React.FC<IImportZipDialogProps> = ({ open, onOpenChange }) => {
  const baseId = useBaseId();
  const tableId = useTableId();
  const viewId = useViewId();
  const currentFields = useFields({ withHidden: true, withDenied: true });
  const [file, setFile] = useState<File | null>(null);
  const [autoGenStats, setAutoGenStats] = useState(true);
  const [preview, setPreview] = useState<IZipImportPreview | null>(null);
  const [mappings, setMappings] = useState<IFieldMappingState[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const buildDefaultMappings = (sourceFields: IZipImportPreviewField[]): IFieldMappingState[] => {
    const lastField = currentFields[currentFields.length - 1];
    return sourceFields.map((field) => {
      const matchedField = currentFields.find((currentField) => currentField.name === field.name);
      if (matchedField) {
        return {
          sourceFieldName: field.name,
          action: 'map',
          targetFieldId: matchedField.id,
        };
      }
      return {
        sourceFieldName: field.name,
        action: lastField ? 'insert' : 'discard',
        insertAfterFieldId: lastField?.id,
        insertAfterOrderIndex: lastField ? currentFields.length - 1 : undefined,
      };
    });
  };

  const { mutate: previewZip, isPending: isPreviewPending } = useMutation({
    mutationFn: async ({ baseId, file }: { baseId: string; file: File }) => {
      const formData = new FormData();
      formData.append('file', file);
      const { data } = await axios.post<IZipImportPreview>(`/zip-import/${baseId}/preview`, formData);
      return data;
    },
    onSuccess: (data) => {
      setPreview(data);
      setMappings(buildDefaultMappings(data.sourceFields));
    },
    onError: (error: { message?: string }) => {
      setPreview(null);
      setMappings([]);
      toast.error(`解析失败：${error?.message ?? '未知错误'}`);
    },
  });

  const { mutate: importZip, isPending } = useMutation({
    mutationFn: async ({
      baseId,
      tableId,
      file,
      autoGenStats,
      mappings,
      viewId,
    }: {
      baseId: string;
      tableId: string;
      file: File;
      autoGenStats: boolean;
      mappings: IFieldMappingState[];
      viewId?: string;
    }) => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('autoGenStats', String(autoGenStats));
      formData.append(
        'mappingConfig',
        JSON.stringify({
          viewId,
          mappings,
        })
      );
      const { data } = await axios.post<IZipImportSummary>(
        `/zip-import/${baseId}/${tableId}`,
        formData
      );
      return data;
    },
    onSuccess: (data) => {
      const statsNote = data.billingTableId ? '，已生成请款表' : '';
      toast.success(
        `导入成功：${data.tableName}（${data.shotCount} 个镜头，${data.recordCount} 条记录，${data.attachmentCount} 个附件）${statsNote}`
      );
      setFile(null);
      setPreview(null);
      setMappings([]);
      onOpenChange(false);
    },
    onError: (error: { message?: string }) => {
      toast.error(`导入失败：${error?.message ?? '未知错误'}`);
    },
  });

  const handleImport = () => {
    if (!baseId || !tableId || !file || !preview) {
      return;
    }
    importZip({ baseId, tableId, file, autoGenStats, mappings, viewId });
  };

  const usedMappedFieldIds = useMemo(
    () =>
      new Set(
        mappings
          .filter((mapping) => mapping.action === 'map' && mapping.targetFieldId)
          .map((mapping) => mapping.targetFieldId as string)
      ),
    [mappings]
  );

  const updateMapping = (sourceFieldName: string, updater: Partial<IFieldMappingState>) => {
    setMappings((prev) =>
      prev.map((mapping) =>
        mapping.sourceFieldName === sourceFieldName ? { ...mapping, ...updater } : mapping
      )
    );
  };

  const canImport =
    Boolean(file && preview && tableId) &&
    mappings.every((mapping) => {
      if (mapping.action === 'map') {
        return Boolean(mapping.targetFieldId);
      }
      if (mapping.action === 'insert') {
        return Boolean(mapping.insertAfterFieldId);
      }
      return true;
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isPending) {
          return;
        }
        if (!next) {
          setFile(null);
          setPreview(null);
          setMappings([]);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="max-w-md"
        onPointerDownOutside={(e) => isPending && e.preventDefault()}
        onInteractOutside={(e) => isPending && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>导入制品包(ZIP / RAR)</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-2">
          <input
            ref={inputRef}
            type="file"
            accept=".zip,.rar,application/zip,application/x-rar-compressed,application/vnd.rar"
            className="hidden"
            onChange={(e) => {
              const nextFile = e.target.files?.[0] ?? null;
              setFile(nextFile);
              setPreview(null);
              setMappings([]);
              if (baseId && nextFile) {
                previewZip({ baseId, file: nextFile });
              }
            }}
          />
          <Button
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={isPending || isPreviewPending}
          >
            {file ? file.name : '选择 .zip / .rar 文件'}
          </Button>
          {file && (
            <p className="text-xs text-muted-foreground">
              大小：{(file.size / 1024 / 1024).toFixed(1)} MB
            </p>
          )}
          {isPreviewPending && (
            <div className="flex items-center text-xs text-muted-foreground">
              <Spin className="mr-1 size-4" />
              正在解析压缩包字段...
            </div>
          )}
          {preview && (
            <div className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
              共解析出 {preview.shotCount} 个镜头，{preview.attachmentFileCount} 个附件文件
            </div>
          )}
          <div className="flex items-center gap-2">
            <Checkbox
              id="auto-gen-stats"
              checked={autoGenStats}
              onCheckedChange={(checked) => setAutoGenStats(checked === true)}
              disabled={isPending || isPreviewPending}
            />
            <Label htmlFor="auto-gen-stats" className="text-sm font-normal">
              导入后自动生成请款表
            </Label>
          </div>
          {preview && (
            <div className="max-h-80 space-y-2 overflow-y-auto rounded-md border p-2">
              {preview.sourceFields.map((field) => {
                const mapping = mappings.find((item) => item.sourceFieldName === field.name);
                if (!mapping) {
                  return null;
                }
                return (
                  <div key={field.name} className="rounded-md border px-3 py-2">
                    <div className="mb-2 text-sm font-medium">
                      {field.name}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        {field.type}
                      </span>
                    </div>
                    <div className="grid gap-2 md:grid-cols-[140px_minmax(0,1fr)]">
                      <select
                        className="h-9 rounded-md border bg-background px-2 text-sm"
                        value={mapping.action}
                        disabled={isPending}
                        onChange={(e) => {
                          const nextAction = e.target.value as MappingAction;
                          if (nextAction === 'map') {
                            updateMapping(field.name, {
                              action: nextAction,
                              targetFieldId: undefined,
                            });
                            return;
                          }
                          if (nextAction === 'insert') {
                            const lastField = currentFields[currentFields.length - 1];
                            updateMapping(field.name, {
                              action: nextAction,
                              targetFieldId: undefined,
                              insertAfterFieldId: lastField?.id,
                              insertAfterOrderIndex:
                                lastField != null ? currentFields.length - 1 : undefined,
                            });
                            return;
                          }
                          updateMapping(field.name, {
                            action: nextAction,
                            targetFieldId: undefined,
                            insertAfterFieldId: undefined,
                            insertAfterOrderIndex: undefined,
                          });
                        }}
                      >
                        <option value="map">映射</option>
                        <option value="insert">插入</option>
                        <option value="discard">遗弃</option>
                      </select>
                      {mapping.action === 'map' ? (
                        <select
                          className="h-9 rounded-md border bg-background px-2 text-sm"
                          value={mapping.targetFieldId ?? ''}
                          disabled={isPending}
                          onChange={(e) =>
                            updateMapping(field.name, {
                              targetFieldId: e.target.value || undefined,
                            })
                          }
                        >
                          <option value="">选择已有字段</option>
                          {currentFields
                            .filter(
                              (currentField) =>
                                !usedMappedFieldIds.has(currentField.id) ||
                                currentField.id === mapping.targetFieldId
                            )
                            .map((currentField) => (
                              <option key={currentField.id} value={currentField.id}>
                                {currentField.name}
                              </option>
                            ))}
                        </select>
                      ) : mapping.action === 'insert' ? (
                        <select
                          className="h-9 rounded-md border bg-background px-2 text-sm"
                          value={mapping.insertAfterFieldId ?? ''}
                          disabled={isPending}
                          onChange={(e) => {
                            const selectedIndex = currentFields.findIndex(
                              (currentField) => currentField.id === e.target.value
                            );
                            updateMapping(field.name, {
                              insertAfterFieldId: e.target.value || undefined,
                              insertAfterOrderIndex:
                                selectedIndex >= 0 ? selectedIndex : undefined,
                            });
                          }}
                        >
                          <option value="">选择插入位置</option>
                          {currentFields.map((currentField) => (
                            <option key={currentField.id} value={currentField.id}>
                              插入到 {currentField.name} 之后
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="flex h-9 items-center rounded-md border border-dashed px-2 text-xs text-muted-foreground">
                          本次导入忽略该字段
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            variant="secondary"
            onClick={() => onOpenChange(false)}
            disabled={isPending || isPreviewPending}
          >
            取消
          </Button>
          <Button onClick={handleImport} disabled={!canImport || isPending || isPreviewPending}>
            {isPending && <Spin className="mr-1 size-4" />}
            导入
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
