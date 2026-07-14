import { cn } from '@teable/ui-lib';
import type { IStageFieldMeta, IUserStageStat } from './stage-workload';

// 形态 B(issue #112):候选人各工序卡/张数分开列出(不同单位不混加),当前工序高亮。
// 每个工序标签显示「前缀 已分配」,当前工序额外显示「剩余」(=已分配−已提交)。
export const StageWorkloadTags = (props: {
  stages: ReadonlyArray<IStageFieldMeta>;
  stats?: Map<string, IUserStageStat>;
  currentPersonFieldId: string;
}) => {
  const { stages, stats, currentPersonFieldId } = props;
  if (!stats || stats.size === 0) {
    return null;
  }

  // 按表中工序顺序展示,只列该用户有分配的工序;当前工序始终排最前。
  const items = stages
    .map((stage) => ({ stage, stat: stats.get(stage.personFieldId) }))
    .filter((item): item is { stage: IStageFieldMeta; stat: IUserStageStat } =>
      Boolean(item.stat && item.stat.assigned > 0)
    )
    .sort(
      (a, b) =>
        Number(b.stage.personFieldId === currentPersonFieldId) -
        Number(a.stage.personFieldId === currentPersonFieldId)
    );

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="mt-0.5 flex flex-wrap gap-1">
      {items.map(({ stage, stat }) => {
        const isCurrent = stage.personFieldId === currentPersonFieldId;
        const remaining = stat.assigned - stat.submitted;
        return (
          <span
            key={stage.personFieldId}
            className={cn(
              'rounded px-1.5 text-[11px] leading-4 whitespace-nowrap',
              isCurrent
                ? 'bg-blue-100 font-semibold text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                : 'border text-muted-foreground'
            )}
          >
            {stage.prefix} {stat.assigned}
            {isCurrent && remaining > 0 ? `·剩${remaining}` : ''}
          </span>
        );
      })}
    </div>
  );
};
