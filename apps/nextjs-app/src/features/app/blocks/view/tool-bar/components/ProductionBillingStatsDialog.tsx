import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Calendar as CalendarIcon, ChevronRight, Table2 } from '@teable/icons';
import {
  axios,
  BaseNodeResourceType,
  getBaseList,
  getBaseNodeTree,
  getFields,
  getSpaceList,
  getTableList,
} from '@teable/openapi';
import { useBase } from '@teable/sdk';
import { ReactQueryKeys } from '@teable/sdk/config';
import { AppContext } from '@teable/sdk/context';
import {
  Button,
  cn,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@teable/ui-lib';
import {
  Alert,
  AlertDescription,
  Badge,
  Calendar as DatePicker,
  Checkbox,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@teable/ui-lib/shadcn';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { format } from 'date-fns';
import { enUS, zhCN, ja, ru, fr } from 'date-fns/locale';
import { useRouter } from 'next/router';
import { useContext, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_PRICE_LIST_TABLE_NAME,
  PRICE_LIST_REQUIRED_FIELD_NAMES,
  SETTLEMENT_SPACE_NAME_PREFIX,
  SINGLE_TABLE_TEMPLATE_FOLDER_NAME,
} from '@/features/app/blocks/base/base-side-bar/singleTableTemplate';

interface IProductionBillingStatsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ISourceTableValidationItem {
  baseId: string;
  baseName: string;
  tableId: string;
  tableName: string;
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStageCount: number;
  availableDateFields: string[];
}

interface ISourceTableItem {
  tableId: string;
  tableName: string;
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStageCount: number;
  availableDateFields: string[];
  isSingleTableTemplate: boolean;
}

interface ISourceBaseItem {
  baseId: string;
  baseName: string;
  tables: ISourceTableItem[];
}

interface IProductionBillingSummary {
  targetTableId: string;
  targetTableName: string;
  selectedTableCount: number;
  generatedRowCount: number;
  sourceRecordCount: number;
  priceMatched: number;
  priceMatchedFallback: number;
  priceUnmatched: number;
  priceSameTimeConflicts: number;
}

interface IPriceTableOption {
  baseId: string;
  baseName: string;
  tableId: string;
  tableName: string;
}

interface ISpaceItem {
  id: string;
  name: string;
}

interface IBaseItem {
  id: string;
  name: string;
}

const NO_DATE_FILTER_VALUE = '__no_date_filter__';
const NO_PRICE_TABLE_VALUE = '__no_price_table__';
const DATE_PICKER_LOCAL_MAP = {
  zh: zhCN,
  en: enUS,
  ja: ja,
  ru: ru,
  fr: fr,
};

export const ProductionBillingStatsDialog: React.FC<IProductionBillingStatsDialogProps> = ({
  open,
  onOpenChange,
}) => {
  const base = useBase();
  const { lang = 'en' } = useContext(AppContext);
  const router = useRouter();
  const queryClient = useQueryClient();
  const [sourceSpaceId, setSourceSpaceId] = useState<string>('');
  const [targetSpaceId, setTargetSpaceId] = useState<string>('');
  const [targetBaseId, setTargetBaseId] = useState<string>('');
  const [targetTableName, setTargetTableName] = useState('请款表');
  const [availableSpaces, setAvailableSpaces] = useState<ISpaceItem[]>([]);
  const [targetBases, setTargetBases] = useState<IBaseItem[]>([]);
  const [sourceBases, setSourceBases] = useState<ISourceBaseItem[]>([]);
  const [selectedTableKeys, setSelectedTableKeys] = useState<string[]>([]);
  const [expandedBaseMap, setExpandedBaseMap] = useState<Record<string, boolean>>({});
  const [showSingleTableTemplates, setShowSingleTableTemplates] = useState(false);
  const [dateFieldName, setDateFieldName] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [isLoadingSources, setIsLoadingSources] = useState(false);
  const [isLoadingTargetBases, setIsLoadingTargetBases] = useState(false);
  // 单价来源可选择(issue #122):候选=目标空间内全部表,默认自动选中定位到的「价目表」。
  const [priceTableOptions, setPriceTableOptions] = useState<IPriceTableOption[]>([]);
  const [priceTableKey, setPriceTableKey] = useState<string>(NO_PRICE_TABLE_VALUE);
  const [priceTableMissingFields, setPriceTableMissingFields] = useState<string[]>([]);
  const [isLocatingPriceTable, setIsLocatingPriceTable] = useState(false);

  const loadSourceTables = async (nextSourceSpaceId: string) => {
    if (!base.id || !nextSourceSpaceId) {
      setSourceBases([]);
      setSelectedTableKeys([]);
      return;
    }

    setIsLoadingSources(true);
    try {
      const { data: bases } = await getBaseList({ spaceId: nextSourceSpaceId });
      const tablesByBase = await Promise.all(
        bases.map(async (item) => {
          const [tableList, nodeTree] = await Promise.all([
            getTableList(item.id),
            getBaseNodeTree(item.id).catch(() => undefined),
          ]);
          const templateFolderId = nodeTree?.data.nodes.find(
            (node) =>
              node.resourceType === BaseNodeResourceType.Folder &&
              node.parentId == null &&
              node.resourceMeta.name === SINGLE_TABLE_TEMPLATE_FOLDER_NAME
          )?.id;
          const templateTableIds = new Set(
            nodeTree?.data.nodes
              .filter(
                (node) =>
                  node.resourceType === BaseNodeResourceType.Table &&
                  node.parentId === templateFolderId
              )
              .map((node) => node.resourceId) ?? []
          );

          return {
            baseId: item.id,
            baseName: item.name,
            tables: tableList.data,
            templateTableIds,
          };
        })
      );

      const validationPayload = tablesByBase.flatMap((item) =>
        item.tables.map((tableItem) => ({
          baseId: item.baseId,
          tableId: tableItem.id,
        }))
      );
      const validationMap = new Map<string, ISourceTableValidationItem>();

      if (validationPayload.length > 0) {
        const { data } = await axios.post<ISourceTableValidationItem[]>(
          `/stats/${base.id}/production-billing/validate-sources`,
          {
            sourceSpaceId: nextSourceSpaceId,
            sourceTables: validationPayload,
          }
        );
        data.forEach((item) => {
          validationMap.set(`${item.baseId}:${item.tableId}`, item);
        });
      }

      setSourceBases(
        tablesByBase.map((item) => ({
          baseId: item.baseId,
          baseName: item.baseName,
          tables: item.tables.map((tableItem) => {
            const validation = validationMap.get(`${item.baseId}:${tableItem.id}`);
            return {
              tableId: tableItem.id,
              tableName: tableItem.name,
              isValid: validation?.isValid ?? false,
              missingRequiredFields: validation?.missingRequiredFields ?? ['校验结果不可用'],
              matchedStageCount: validation?.matchedStageCount ?? 0,
              availableDateFields: validation?.availableDateFields ?? [],
              isSingleTableTemplate: item.templateTableIds.has(tableItem.id),
            };
          }),
        }))
      );
      setExpandedBaseMap(
        Object.fromEntries(tablesByBase.map((item, index) => [item.baseId, index === 0]))
      );
      setSelectedTableKeys([]);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`加载来源表失败：${message}`);
      setSourceBases([]);
      setExpandedBaseMap({});
      setSelectedTableKeys([]);
    } finally {
      setIsLoadingSources(false);
    }
  };

  const loadTargetBases = async (spaceId: string) => {
    if (!spaceId) {
      setTargetBases([]);
      setTargetBaseId('');
      return;
    }

    setIsLoadingTargetBases(true);
    try {
      const { data } = await getBaseList({ spaceId });
      setTargetBases(data.map((item) => ({ id: item.id, name: item.name })));
      setTargetBaseId((prev) => {
        if (prev && data.some((item) => item.id === prev)) {
          return prev;
        }
        return data[0]?.id ?? '';
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`加载目标数据库失败：${message}`);
      setTargetBases([]);
      setTargetBaseId('');
    } finally {
      setIsLoadingTargetBases(false);
    }
  };

  useEffect(() => {
    if (!open) {
      return;
    }

    setSourceSpaceId(base.spaceId);
    setTargetSpaceId('');
    setTargetBaseId('');
    setTargetTableName('请款表');
    setDateFieldName('');
    setDateFrom('');
    setDateTo('');
    setShowSingleTableTemplates(false);
    void getSpaceList()
      .then((res) => {
        setAvailableSpaces(res.data);
        // 目标空间默认锁定清算空间(issue #113):当前空间就是清算则用当前,否则取第一个「清算」前缀空间。
        const current = res.data.find((space) => space.id === base.spaceId);
        const settlementSpace = current?.name?.startsWith(SETTLEMENT_SPACE_NAME_PREFIX)
          ? current
          : res.data.find((space) => space.name?.startsWith(SETTLEMENT_SPACE_NAME_PREFIX));
        if (settlementSpace) {
          setTargetSpaceId(settlementSpace.id);
          if (settlementSpace.id === base.spaceId) {
            setTargetBaseId(base.id);
          }
        }
      })
      .catch(() => setAvailableSpaces([]));
  }, [base.id, base.spaceId, open]);

  useEffect(() => {
    if (!open || !sourceSpaceId) {
      return;
    }

    void loadSourceTables(sourceSpaceId);
  }, [open, sourceSpaceId]);

  useEffect(() => {
    if (!open || !targetSpaceId) {
      return;
    }

    void loadTargetBases(targetSpaceId);
  }, [open, targetSpaceId]);

  // 单价来源候选(issue #113/#122):收集目标空间内全部表(优先目标数据库),默认自动选中
  // 第一张名为「价目表」的表;也可手动换成任意表或「不使用」。
  useEffect(() => {
    if (!open || !targetSpaceId || targetBases.length === 0) {
      setPriceTableOptions([]);
      setPriceTableKey(NO_PRICE_TABLE_VALUE);
      return;
    }

    let cancelled = false;
    const locatePriceTables = async () => {
      setIsLocatingPriceTable(true);
      try {
        const orderedBases = [...targetBases].sort(
          (a, b) => Number(b.id === targetBaseId) - Number(a.id === targetBaseId)
        );
        const options: IPriceTableOption[] = [];
        for (const baseItem of orderedBases) {
          const { data: tableList } = await getTableList(baseItem.id);
          if (cancelled) {
            return;
          }
          tableList.forEach((tableItem) => {
            options.push({
              baseId: baseItem.id,
              baseName: baseItem.name,
              tableId: tableItem.id,
              tableName: tableItem.name,
            });
          });
        }
        setPriceTableOptions(options);
        const located = options.find(
          (option) => option.tableName === DEFAULT_PRICE_LIST_TABLE_NAME
        );
        setPriceTableKey(located ? `${located.baseId}:${located.tableId}` : NO_PRICE_TABLE_VALUE);
      } catch {
        if (!cancelled) {
          setPriceTableOptions([]);
          setPriceTableKey(NO_PRICE_TABLE_VALUE);
        }
      } finally {
        if (!cancelled) {
          setIsLocatingPriceTable(false);
        }
      }
    };
    void locatePriceTables();
    return () => {
      cancelled = true;
    };
  }, [open, targetSpaceId, targetBases, targetBaseId]);

  const selectedPriceTable = useMemo(
    () =>
      priceTableOptions.find((option) => `${option.baseId}:${option.tableId}` === priceTableKey) ??
      null,
    [priceTableOptions, priceTableKey]
  );

  // 选中的单价来源表即时校验必需列,缺列黄字提示(不阻塞,后端生成时仍兜底校验)。
  useEffect(() => {
    if (!selectedPriceTable) {
      setPriceTableMissingFields([]);
      return;
    }

    let cancelled = false;
    void getFields(selectedPriceTable.tableId)
      .then((res) => {
        if (cancelled) {
          return;
        }
        const fieldNames = new Set(res.data.map((field) => field.name));
        setPriceTableMissingFields(
          PRICE_LIST_REQUIRED_FIELD_NAMES.filter((name) => !fieldNames.has(name))
        );
      })
      .catch(() => {
        if (!cancelled) {
          setPriceTableMissingFields([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedPriceTable]);

  const selectedSourceTables = useMemo(() => {
    const selected = new Set(selectedTableKeys);
    return sourceBases.flatMap((baseItem) =>
      baseItem.tables
        .filter((tableItem) => selected.has(`${baseItem.baseId}:${tableItem.tableId}`))
        .map((tableItem) => ({
          baseId: baseItem.baseId,
          tableId: tableItem.tableId,
        }))
    );
  }, [selectedTableKeys, sourceBases]);

  const selectedSourceTableDetails = useMemo(() => {
    const selected = new Set(selectedTableKeys);
    return sourceBases.flatMap((baseItem) =>
      baseItem.tables
        .filter((tableItem) => selected.has(`${baseItem.baseId}:${tableItem.tableId}`))
        .map((tableItem) => ({
          baseId: baseItem.baseId,
          baseName: baseItem.baseName,
          ...tableItem,
        }))
    );
  }, [selectedTableKeys, sourceBases]);

  const visibleSourceBases = useMemo(() => {
    return sourceBases
      .map((baseItem) => ({
        ...baseItem,
        tables: baseItem.tables.filter(
          (tableItem) => showSingleTableTemplates || !tableItem.isSingleTableTemplate
        ),
      }))
      .filter((baseItem) => baseItem.tables.length > 0);
  }, [showSingleTableTemplates, sourceBases]);

  const hiddenSingleTableTemplateCount = useMemo(() => {
    if (showSingleTableTemplates) {
      return 0;
    }
    return sourceBases.reduce(
      (count, baseItem) =>
        count + baseItem.tables.filter((tableItem) => tableItem.isSingleTableTemplate).length,
      0
    );
  }, [showSingleTableTemplates, sourceBases]);

  const selectedTargetSpace = useMemo(
    () => availableSpaces.find((space) => space.id === targetSpaceId),
    [availableSpaces, targetSpaceId]
  );
  const selectedSourceSpace = useMemo(
    () => availableSpaces.find((space) => space.id === sourceSpaceId),
    [availableSpaces, sourceSpaceId]
  );

  const validTableCount = useMemo(
    () =>
      visibleSourceBases.reduce(
        (count, item) => count + item.tables.filter((tableItem) => tableItem.isValid).length,
        0
      ),
    [visibleSourceBases]
  );

  const invalidTableCount = useMemo(
    () =>
      visibleSourceBases.reduce(
        (count, item) => count + item.tables.filter((tableItem) => !tableItem.isValid).length,
        0
      ),
    [visibleSourceBases]
  );

  const availableDateFieldOptions = useMemo(() => {
    const candidateTables = selectedSourceTableDetails.length
      ? selectedSourceTableDetails.filter((item) => item.isValid)
      : visibleSourceBases.flatMap((baseItem) => baseItem.tables.filter((item) => item.isValid));
    if (!candidateTables.length) {
      return [];
    }

    return candidateTables.reduce<string[]>((commonFields, tableItem, index) => {
      if (index === 0) {
        return [...tableItem.availableDateFields];
      }
      return commonFields.filter((fieldName) => tableItem.availableDateFields.includes(fieldName));
    }, []);
  }, [selectedSourceTableDetails, visibleSourceBases]);

  useEffect(() => {
    setDateFieldName((prev) => {
      if (prev && availableDateFieldOptions.includes(prev)) {
        return prev;
      }
      if (availableDateFieldOptions.includes('下发日期')) {
        return '下发日期';
      }
      return availableDateFieldOptions[0] ?? '';
    });
  }, [availableDateFieldOptions]);

  const { mutate: generateStats, isPending: isGenerating } = useMutation({
    mutationFn: async () => {
      if (!base.id) {
        throw new Error('当前数据库上下文不完整');
      }
      if (!sourceSpaceId) {
        throw new Error('请选择来源空间');
      }
      if (!targetBaseId) {
        throw new Error('请选择目标数据库');
      }
      if (!selectedTargetSpace?.name?.startsWith(SETTLEMENT_SPACE_NAME_PREFIX)) {
        throw new Error('目标空间名称必须以“清算”开头');
      }
      if (!selectedSourceTables.length) {
        throw new Error('请至少选择一张符合模板的来源表');
      }
      if (!targetTableName.trim()) {
        throw new Error('请输入新建表名称');
      }
      if (!dateFieldName && (dateFrom || dateTo)) {
        throw new Error('请选择日期字段后再设置时间范围');
      }

      const { data } = await axios.post<IProductionBillingSummary>(
        `/stats/${targetBaseId}/production-billing`,
        {
          sourceSpaceId,
          sourceTables: selectedSourceTables,
          targetTableName: targetTableName.trim(),
          dateFieldName: dateFieldName || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          priceTable: selectedPriceTable
            ? { baseId: selectedPriceTable.baseId, tableId: selectedPriceTable.tableId }
            : undefined,
        }
      );
      return data;
    },
    onSuccess: async (data) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ReactQueryKeys.base(targetBaseId) }),
        queryClient.invalidateQueries({ queryKey: ReactQueryKeys.baseNodeTree(targetBaseId) }),
      ]);
      // 传了价目表才展示匹配统计(未传时全为 0)。issue #145 口径:命中定价/其中兜底/未匹配。
      const priceMatchedTotal = data.priceMatched + data.priceUnmatched;
      const fallbackHint =
        data.priceMatchedFallback > 0 ? `（其中兜底 ${data.priceMatchedFallback} 行）` : '';
      const conflictHint =
        data.priceSameTimeConflicts > 0
          ? `；价目表同刻重复定价 ${data.priceSameTimeConflicts} 处，已取后建行`
          : '';
      const priceSummary =
        priceMatchedTotal > 0
          ? `；单价匹配：命中定价 ${data.priceMatched} 行${fallbackHint} / 未匹配 ${data.priceUnmatched} 行${conflictHint}`
          : '';
      toast.success(
        `请款表生成完成：写入 ${data.targetTableName}，共 ${data.generatedRowCount} 行，来自 ${data.selectedTableCount} 张表 / ${data.sourceRecordCount} 条源记录${priceSummary}`
      );
      onOpenChange(false);
      await router.push(`/base/${targetBaseId}/table/${data.targetTableId}`);
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : '未知错误';
      toast.error(`请款表生成失败：${message}`);
    },
  });

  const toggleTable = (baseId: string, tableId: string, checked: boolean) => {
    const key = `${baseId}:${tableId}`;
    setSelectedTableKeys((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return [...next];
    });
  };

  const toggleBase = (baseItem: ISourceBaseItem, checked: boolean) => {
    const validKeys = baseItem.tables
      .filter((tableItem) => tableItem.isValid)
      .map((tableItem) => `${baseItem.baseId}:${tableItem.tableId}`);
    setSelectedTableKeys((prev) => {
      const next = new Set(prev);
      validKeys.forEach((key) => {
        if (checked) {
          next.add(key);
        } else {
          next.delete(key);
        }
      });
      return [...next];
    });
  };

  const toggleBaseExpanded = (baseId: string, open: boolean) => {
    setExpandedBaseMap((prev) => ({ ...prev, [baseId]: open }));
  };

  const handleDateFieldChange = (value: string) => {
    if (value === NO_DATE_FILTER_VALUE) {
      setDateFieldName('');
      setDateFrom('');
      setDateTo('');
      return;
    }
    setDateFieldName(value);
  };

  const parsePickerDate = (value: string) => {
    if (!value) {
      return undefined;
    }
    return new Date(`${value}T00:00:00`);
  };

  const renderDatePickerButton = (
    value: string,
    placeholder: string,
    onSelect: (value: string) => void
  ) => {
    const selectedDate = parsePickerDate(value);

    return (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            className="justify-start gap-2 bg-background text-left font-normal"
            disabled={!dateFieldName}
          >
            <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className={cn('truncate', !value && 'text-muted-foreground')}>
              {selectedDate ? format(selectedDate, 'yyyy-MM-dd') : placeholder}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <DatePicker
            mode="single"
            initialFocus
            locale={DATE_PICKER_LOCAL_MAP[lang as keyof typeof DATE_PICKER_LOCAL_MAP]}
            selected={selectedDate}
            defaultMonth={selectedDate}
            onSelect={(date) => onSelect(date ? format(date, 'yyyy-MM-dd') : '')}
          />
        </PopoverContent>
      </Popover>
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col overflow-hidden sm:max-w-6xl">
        <DialogHeader>
          <DialogTitle>请款表</DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
          <Alert>
            <AlertDescription className="space-y-2 text-sm leading-6">
              <p>
                将选中的符合制片模板要求的表按镜头明细生成请款表（一镜头一行）；各工序卡数 / 张数
                来自源表，单价自动从清算空间「价目表」按 项目 × 定价下发时间区间
                读取（镜头下发时间落在哪个定价区间取哪个价，查不到留空人工填），合计金额自动计算。
              </p>
            </AlertDescription>
          </Alert>

          <div className="grid min-h-0 gap-4 lg:grid-cols-[minmax(300px,340px)_minmax(0,1fr)]">
            <div className="flex min-h-0 flex-col gap-4">
              <div className="grid gap-3 rounded-lg border p-4">
                <div className="grid gap-2">
                  <Label>目标空间</Label>
                  <Select value={targetSpaceId} onValueChange={setTargetSpaceId}>
                    <SelectTrigger className="bg-background">
                      <SelectValue placeholder="请选择目标空间" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableSpaces.map((space) => (
                        <SelectItem key={space.id} value={space.id}>
                          {space.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {targetSpaceId &&
                    !selectedTargetSpace?.name?.startsWith(SETTLEMENT_SPACE_NAME_PREFIX) && (
                      <div className="text-xs text-destructive">
                        仅允许生成到名称以“清算”开头的空间
                      </div>
                    )}
                  {!targetSpaceId &&
                    availableSpaces.length > 0 &&
                    !availableSpaces.some((space) =>
                      space.name?.startsWith(SETTLEMENT_SPACE_NAME_PREFIX)
                    ) && (
                      <div className="text-xs text-destructive">
                        未找到清算空间：请管理员创建名称以“清算”开头的空间，并将你加为协作者
                      </div>
                    )}
                </div>
                <div className="grid gap-2">
                  <Label>目标数据库</Label>
                  <Select
                    value={targetBaseId}
                    onValueChange={setTargetBaseId}
                    disabled={isLoadingTargetBases}
                  >
                    <SelectTrigger className="bg-background">
                      <SelectValue
                        placeholder={isLoadingTargetBases ? '加载中...' : '请选择目标数据库'}
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {targetBases.map((targetBase) => (
                        <SelectItem key={targetBase.id} value={targetBase.id}>
                          {targetBase.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="production-billing-target-table-name">新建表名称</Label>
                  <div className="relative">
                    <Table2 className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="production-billing-target-table-name"
                      className="pl-9"
                      value={targetTableName}
                      onChange={(e) => setTargetTableName(e.target.value)}
                      placeholder="请输入新建表名称"
                    />
                  </div>
                </div>
                <div className="grid gap-2">
                  <Label>单价来源</Label>
                  <Select
                    value={priceTableKey}
                    onValueChange={setPriceTableKey}
                    disabled={isLocatingPriceTable}
                  >
                    <SelectTrigger className="bg-background">
                      <SelectValue
                        placeholder={
                          isLocatingPriceTable ? '正在定位价目表...' : '请选择单价来源表'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_PRICE_TABLE_VALUE}>不使用（单价留空）</SelectItem>
                      {priceTableOptions.map((option) => (
                        <SelectItem
                          key={`${option.baseId}:${option.tableId}`}
                          value={`${option.baseId}:${option.tableId}`}
                        >
                          {option.baseName} / {option.tableName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedPriceTable ? (
                    priceTableMissingFields.length > 0 ? (
                      <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs leading-5 text-amber-800">
                        该表缺少查价必需列：{priceTableMissingFields.join('、')}，生成时将报错。
                      </div>
                    ) : (
                      <div className="rounded-md border border-emerald-200 bg-emerald-50 p-2.5 text-xs leading-5 text-emerald-800">
                        ✓ 必需列齐全，生成时按 项目 × 定价下发时间区间
                        自动填入各工序单价，查不到留空
                      </div>
                    )
                  ) : (
                    <div className="rounded-md border border-dashed p-2.5 text-xs leading-5 text-muted-foreground">
                      不查价：6 个单价列全部留空，可生成后手动补填。
                    </div>
                  )}
                </div>
              </div>

              <div className="grid gap-3 rounded-lg border p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm font-medium">筛选日期</div>
                </div>
                <div className="grid gap-2">
                  <Select
                    value={dateFieldName || NO_DATE_FILTER_VALUE}
                    onValueChange={handleDateFieldChange}
                    disabled={availableDateFieldOptions.length === 0}
                  >
                    <SelectTrigger className="bg-background">
                      <SelectValue
                        placeholder={
                          availableDateFieldOptions.length === 0
                            ? '无可用日期字段'
                            : '请选择日期字段'
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_DATE_FILTER_VALUE}>关闭筛选</SelectItem>
                      {availableDateFieldOptions.map((fieldName) => (
                        <SelectItem key={fieldName} value={fieldName}>
                          {fieldName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-2">
                  <Label>时间范围</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {renderDatePickerButton(dateFrom, '开始日期', setDateFrom)}
                    {renderDatePickerButton(dateTo, '结束日期', setDateTo)}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex min-h-0 flex-col gap-4 rounded-lg border p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="text-sm font-medium">来源数据库与表格</div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {
                    <>
                      <span>
                        {showSingleTableTemplates
                          ? ''
                          : `已隐藏 ${hiddenSingleTableTemplateCount} 张模板`}
                      </span>
                      <Button
                        variant="ghost"
                        size="xs"
                        className="h-6 px-2 text-xs"
                        onClick={() => setShowSingleTableTemplates((prev) => !prev)}
                      >
                        {showSingleTableTemplates ? '隐藏模板' : '显示模板'}
                      </Button>
                    </>
                  }
                </div>
              </div>
              <div className="grid max-w-xs gap-2">
                <Label>来源空间</Label>
                <Select
                  value={sourceSpaceId}
                  onValueChange={setSourceSpaceId}
                  disabled={availableSpaces.length === 0 || isLoadingSources}
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue placeholder="请选择来源空间" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableSpaces.map((space) => (
                      <SelectItem key={space.id} value={space.id}>
                        {space.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <ScrollArea className="min-h-0 flex-1 rounded-md border">
                <div className="space-y-3 p-3">
                  {isLoadingSources && (
                    <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                      正在加载数据库和表格...
                    </div>
                  )}

                  {!isLoadingSources && visibleSourceBases.length === 0 && (
                    <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
                      {selectedSourceSpace?.name
                        ? `“${selectedSourceSpace.name}”下没有可用数据库或表格。`
                        : '所选来源空间下没有可用数据库或表格。'}
                    </div>
                  )}

                  {!isLoadingSources &&
                    visibleSourceBases.map((baseItem) => {
                      const validTables = baseItem.tables.filter((tableItem) => tableItem.isValid);
                      const selectedCount = validTables.filter((tableItem) =>
                        selectedTableKeys.includes(`${baseItem.baseId}:${tableItem.tableId}`)
                      ).length;
                      const baseChecked =
                        validTables.length > 0 && selectedCount === validTables.length
                          ? true
                          : selectedCount > 0
                            ? 'indeterminate'
                            : false;

                      return (
                        <Collapsible
                          key={baseItem.baseId}
                          open={expandedBaseMap[baseItem.baseId] ?? false}
                          onOpenChange={(open) => toggleBaseExpanded(baseItem.baseId, open)}
                        >
                          <div className="rounded-md border">
                            <div className="flex items-center gap-2 border-b bg-muted/30 px-3 py-2">
                              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                                <Checkbox
                                  checked={baseChecked}
                                  disabled={validTables.length === 0}
                                  onCheckedChange={(checked) =>
                                    toggleBase(baseItem, checked === true)
                                  }
                                />
                                <div className="min-w-0">
                                  <div className="truncate text-sm font-medium">
                                    {baseItem.baseName}
                                  </div>
                                  <div className="text-xs text-muted-foreground">
                                    共 {baseItem.tables.length} 张表，可选 {validTables.length} 张
                                  </div>
                                </div>
                              </label>
                              <CollapsibleTrigger asChild>
                                <Button variant="ghost" size="xs" className="shrink-0 px-2">
                                  <ChevronRight
                                    className={cn(
                                      'size-4 transition-transform',
                                      expandedBaseMap[baseItem.baseId] ? 'rotate-90' : 'rotate-0'
                                    )}
                                  />
                                </Button>
                              </CollapsibleTrigger>
                            </div>

                            <CollapsibleContent className="space-y-2 p-3">
                              {baseItem.tables.map((tableItem) => {
                                const tableKey = `${baseItem.baseId}:${tableItem.tableId}`;
                                return (
                                  <label
                                    key={tableItem.tableId}
                                    className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 ${
                                      tableItem.isValid ? 'bg-background' : 'bg-muted/20 opacity-70'
                                    }`}
                                  >
                                    <Checkbox
                                      checked={selectedTableKeys.includes(tableKey)}
                                      disabled={!tableItem.isValid}
                                      onCheckedChange={(checked) =>
                                        toggleTable(
                                          baseItem.baseId,
                                          tableItem.tableId,
                                          checked === true
                                        )
                                      }
                                    />
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="truncate text-sm font-medium">
                                          {tableItem.tableName}
                                        </span>
                                        {tableItem.isSingleTableTemplate ? (
                                          <Badge className="border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-50">
                                            单表模板
                                          </Badge>
                                        ) : (
                                          <Badge
                                            variant={tableItem.isValid ? 'default' : 'secondary'}
                                          >
                                            {tableItem.isValid ? '符合模板' : '不符合模板'}
                                          </Badge>
                                        )}
                                        {tableItem.isValid && (
                                          <Badge variant="outline">
                                            工序 {tableItem.matchedStageCount}
                                          </Badge>
                                        )}
                                        {tableItem.availableDateFields.length > 0 && (
                                          <Badge variant="outline">
                                            日期字段 {tableItem.availableDateFields.length}
                                          </Badge>
                                        )}
                                      </div>
                                      {!tableItem.isValid &&
                                        tableItem.missingRequiredFields.length > 0 && (
                                          <div className="text-xs leading-5 text-muted-foreground">
                                            缺少：{tableItem.missingRequiredFields.join('、')}
                                          </div>
                                        )}
                                    </div>
                                  </label>
                                );
                              })}
                            </CollapsibleContent>
                          </div>
                        </Collapsible>
                      );
                    })}
                </div>
              </ScrollArea>

              <div className="flex min-h-0 flex-col gap-2 rounded-md border bg-muted/10 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-sm font-medium">已选中表</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">有效 {validTableCount}</Badge>
                    <Badge variant="outline">无效 {invalidTableCount}</Badge>
                    <Badge variant="outline">已选 {selectedSourceTables.length}</Badge>
                  </div>
                </div>
                <ScrollArea className="max-h-28 rounded-md">
                  {selectedSourceTableDetails.length === 0 ? (
                    <div className="text-sm text-muted-foreground">尚未选择来源表。</div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {selectedSourceTableDetails.map((tableItem) => (
                        <Badge
                          key={`${tableItem.baseId}:${tableItem.tableId}`}
                          variant="secondary"
                          className="max-w-full gap-1 rounded-md px-2 py-1 text-xs"
                        >
                          <span className="truncate">{tableItem.baseName}</span>
                          <span className="text-muted-foreground">/</span>
                          <span className="truncate">{tableItem.tableName}</span>
                        </Badge>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button
            disabled={
              isLoadingSources ||
              isLoadingTargetBases ||
              isGenerating ||
              selectedSourceTables.length === 0 ||
              !targetBaseId ||
              !targetTableName.trim()
            }
            onClick={() => generateStats()}
          >
            {isGenerating ? '生成中...' : '生成请款表'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
