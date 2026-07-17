import { useQuery } from '@tanstack/react-query';
import { Search } from '@teable/icons';
import { getBaseSearch } from '@teable/openapi';
import { Spin } from '@teable/ui-lib/base';
import { cn } from '@teable/ui-lib/shadcn';
import { useRouter } from 'next/router';

interface IGlobalSearchPanelProps {
  baseId: string;
  search: string;
  className?: string;
  onNavigate?: () => void;
}

/**
 * Results panel for base-wide ("整个数据库") search. Groups hits by table and lets the user jump
 * straight to a matching record. Tables with no matches are dropped server-side; empty template
 * tables therefore never show up.
 */
export const GlobalSearchPanel = (props: IGlobalSearchPanelProps) => {
  const { baseId, search, className, onNavigate } = props;
  const router = useRouter();

  const { data, isFetching } = useQuery({
    queryKey: ['base-search', baseId, search],
    queryFn: () => getBaseSearch(baseId, { search }).then((res) => res.data),
    enabled: Boolean(baseId && search),
    refetchOnWindowFocus: false,
  });

  const tables = data?.tables ?? [];
  const total = data?.total ?? 0;

  const openRecord = (tableId: string, recordId: string) => {
    onNavigate?.();
    router.push({ pathname: `/base/${baseId}/table/${tableId}`, query: { recordId } });
  };

  return (
    <div
      className={cn(
        'w-96 max-w-[80vw] overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-lg',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
        <span className="truncate">
          {isFetching ? '搜索中…' : `在 ${tables.length} 张表中找到 ${total} 处匹配`}
        </span>
        {isFetching && <Spin className="size-3 shrink-0" />}
      </div>

      <div className="max-h-80 overflow-y-auto">
        {!isFetching && tables.length === 0 && (
          <div className="px-3 py-6 text-center text-xs text-muted-foreground">未找到匹配结果</div>
        )}

        {tables.map((table) => (
          <div key={table.tableId}>
            <div className="flex items-center gap-2 bg-muted/30 px-3 py-1.5 text-xs font-semibold">
              <span className="truncate">{table.name}</span>
              <span className="ml-auto shrink-0 font-normal text-muted-foreground">
                {table.count} 处
              </span>
            </div>
            {table.hits.map((hit) => (
              <button
                key={hit.recordId}
                type="button"
                onClick={() => openRecord(table.tableId, hit.recordId)}
                className="flex w-full items-center gap-2 px-3 py-1.5 pl-6 text-left text-xs hover:bg-accent"
              >
                <Search className="size-3 shrink-0 text-muted-foreground" />
                <span className="truncate">{hit.title || '(空标题)'}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};
