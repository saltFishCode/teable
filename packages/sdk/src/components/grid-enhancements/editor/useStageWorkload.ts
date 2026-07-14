import { useQuery } from '@tanstack/react-query';
import { FieldKeyType } from '@teable/core';
import { getRecords } from '@teable/openapi';
import { useMemo } from 'react';
import type { IStageFieldMeta, IWorkloadByUser } from './stage-workload';
import { aggregateWorkload, resolveStageFields } from './stage-workload';

const PAGE_SIZE = 1000;
// 全量拉取上限:超大表不做逐页无限拉,避免拖慢/内存膨胀,超出则不显示统计(降级)。
const MAX_RECORDS = 5000;

interface IFieldLite {
  id: string;
  name: string;
  type: string;
}

// 指派人员卡数预览(issue #112,形态 B):打开选人器时按 用户×工序 一次性聚合全表记录。
// D4=全表:不传 viewId(ignoreViewQuery),统计不受当前视图筛选影响。
export const useStageWorkload = (params: {
  tableId?: string;
  fields: ReadonlyArray<IFieldLite>;
  enabled: boolean;
}): { stages: IStageFieldMeta[]; workloadByUser: IWorkloadByUser; isLoading: boolean } => {
  const { tableId, fields, enabled } = params;

  const stages = useMemo(() => resolveStageFields(fields), [fields]);
  // 只取聚合需要的列,减小传输体积。
  const projection = useMemo(() => {
    const ids = new Set<string>();
    for (const stage of stages) {
      ids.add(stage.personFieldId);
      ids.add(stage.countFieldId);
      if (stage.statusFieldId) ids.add(stage.statusFieldId);
    }
    return [...ids];
  }, [stages]);

  const { data, isLoading } = useQuery({
    queryKey: ['stage-workload', tableId, projection],
    enabled: enabled && Boolean(tableId) && stages.length > 0,
    // 面板停留期间复用,避免每个候选人 hover 重复拉取。
    staleTime: 30_000,
    queryFn: async () => {
      const records: { fields: Record<string, unknown> }[] = [];
      let skip = 0;
      // 全表分页拉取(fieldKeyType=id 与聚合函数按 fieldId 取值一致)。
      while (skip < MAX_RECORDS) {
        const res = await getRecords(tableId as string, {
          take: PAGE_SIZE,
          skip,
          fieldKeyType: FieldKeyType.Id,
          projection,
        });
        const page = res.data.records;
        records.push(...page.map((record) => ({ fields: record.fields })));
        if (page.length < PAGE_SIZE) break;
        skip += PAGE_SIZE;
      }
      return records;
    },
  });

  const workloadByUser = useMemo(() => aggregateWorkload(data ?? [], stages), [data, stages]);

  return { stages, workloadByUser, isLoading };
};
