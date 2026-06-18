import { cn } from '@teable/ui-lib';
import { Badge } from '@teable/ui-lib/shadcn';

// 复用「统计生成」那套表校验卡片的样式，做成共享组件（当前单选 · 仅当前 base；统计生成 dialog 暂未接入）。
export interface ITemplateTableItem {
  tableId: string;
  tableName: string;
  // 是否在「单表模板」文件夹下（前端由 getBaseNodeTree 判定）
  isSingleTableTemplate: boolean;
  // 后端 validate-tables 校验结果
  isValid: boolean;
  missingRequiredFields: string[];
  matchedStageCount: number;
  availableDateFields: string[];
  missingTemplateColumns: string[];
}

type TableStatus = 'template' | 'valid' | 'fixable' | 'invalid';

const resolveStatus = (item: ITemplateTableItem): TableStatus => {
  if (item.isSingleTableTemplate) return 'template';
  if (!item.isValid) return 'invalid';
  if (item.missingTemplateColumns.length > 0) return 'fixable';
  return 'valid';
};

const isSelectable = (status: TableStatus) => status === 'valid' || status === 'fixable';

interface ITemplateTablePickerProps {
  tables: ITemplateTableItem[];
  value: string;
  onChange: (tableId: string) => void;
  className?: string;
}

export const TemplateTablePicker: React.FC<ITemplateTablePickerProps> = ({
  tables,
  value,
  onChange,
  className,
}) => {
  if (tables.length === 0) {
    return (
      <div className="rounded-md border p-4 text-center text-sm text-muted-foreground">
        当前数据库没有可用的表
      </div>
    );
  }

  return (
    <div
      className={cn(
        'max-h-72 space-y-2 overflow-y-auto rounded-md border bg-muted/20 p-2',
        className
      )}
    >
      {tables.map((item) => {
        const status = resolveStatus(item);
        const selectable = isSelectable(status);
        const selected = value === item.tableId;
        return (
          <button
            key={item.tableId}
            type="button"
            disabled={!selectable}
            onClick={() => selectable && onChange(item.tableId)}
            className={cn(
              'flex w-full items-start gap-3 rounded-md border bg-background p-3 text-left transition',
              selected && 'border-primary ring-1 ring-primary',
              !selectable && 'cursor-not-allowed bg-muted/30 opacity-70'
            )}
          >
            <span
              className={cn(
                'mt-0.5 size-4 shrink-0 rounded-full border',
                selected ? 'border-[5px] border-primary' : 'border-input'
              )}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-medium">{item.tableName}</span>
                {status === 'template' && (
                  <Badge className="border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-50">
                    单表模板
                  </Badge>
                )}
                {status === 'invalid' && <Badge variant="secondary">不符合模板</Badge>}
                {status === 'valid' && <Badge>符合模板</Badge>}
                {status === 'fixable' && (
                  <Badge className="border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-50">
                    缺 {item.missingTemplateColumns.length} 列 · 可补全
                  </Badge>
                )}
                {(status === 'valid' || status === 'fixable') && (
                  <Badge variant="outline">工序 {item.matchedStageCount}</Badge>
                )}
                {item.availableDateFields.length > 0 && (
                  <Badge variant="outline">日期字段 {item.availableDateFields.length}</Badge>
                )}
              </div>
              {status === 'template' && (
                <div className="text-xs text-muted-foreground">模板表，不能当数据表填</div>
              )}
              {status === 'invalid' && item.missingRequiredFields.length > 0 && (
                <div className="text-xs leading-5 text-muted-foreground">
                  缺少：{item.missingRequiredFields.join('、')}
                </div>
              )}
              {status === 'fixable' && (
                <div className="text-xs leading-5 text-amber-700">
                  缺各工序「产物/纳期」列 → 选中后点「补全缺失模板列」
                </div>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
};
