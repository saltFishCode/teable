import { describe, expect, it } from 'vitest';
import { aggregateWorkload, resolveStageFields } from './stage-workload';

// 工序识别与聚合(issue #112,形态 B):按命名规律识别 X人员/X卡数(张数)/X制作状态(状态),
// 按 用户×工序 聚合全量记录;已提交部分单算。

const uf = (id: string, name: string) => ({ id, name, type: 'user' });
const nf = (id: string, name: string) => ({ id, name, type: 'number' });
const sf = (id: string, name: string) => ({ id, name, type: 'singleSelect' });

describe('resolveStageFields', () => {
  it('识别卡数工序(一原)与张数工序(动画),并带对应状态字段', () => {
    const fields = [
      uf('fp1', '一原人员'),
      nf('fc1', '一原卡数'),
      sf('fs1', '一原制作状态'),
      uf('fp2', '动画人员'),
      nf('fc2', '动画张数'),
      sf('fs2', '动画制作状态'),
    ];
    const stages = resolveStageFields(fields);
    expect(stages).toHaveLength(2);
    const yi = stages.find((s) => s.prefix === '一原')!;
    expect(yi.countFieldId).toBe('fc1');
    expect(yi.countUnit).toBe('卡');
    expect(yi.statusFieldId).toBe('fs1');
    const dong = stages.find((s) => s.prefix === '动画')!;
    expect(dong.countFieldId).toBe('fc2');
    expect(dong.countUnit).toBe('张');
  });

  it('检查工序状态字段名为「X状态」也能识别(动检)', () => {
    const stages = resolveStageFields([
      uf('fp', '动检人员'),
      nf('fc', '动检张数'),
      sf('fs', '动检状态'),
    ]);
    expect(stages[0].statusFieldId).toBe('fs');
  });

  it('无对应计数字段的人员字段跳过(制片人员/一原检查人员)', () => {
    const stages = resolveStageFields([
      uf('fp0', '制片人员'),
      uf('fp1', '一原检查人员'),
      uf('fp2', '一原人员'),
      nf('fc2', '一原卡数'),
    ]);
    expect(stages.map((s) => s.personFieldName)).toEqual(['一原人员']);
  });

  it('非 User 类型的人员字段(导入文本表)不识别', () => {
    const stages = resolveStageFields([
      { id: 'fp', name: '一原人员', type: 'singleLineText' },
      nf('fc', '一原卡数'),
    ]);
    expect(stages).toHaveLength(0);
  });

  it('缺状态字段时 statusFieldId 为 undefined(不阻断)', () => {
    const stages = resolveStageFields([uf('fp', '一原人员'), nf('fc', '一原卡数')]);
    expect(stages[0].statusFieldId).toBeUndefined();
  });
});

describe('aggregateWorkload', () => {
  const stages = resolveStageFields([
    uf('fp1', '一原人员'),
    nf('fc1', '一原卡数'),
    sf('fs1', '一原制作状态'),
    uf('fp2', '动画人员'),
    nf('fc2', '动画张数'),
    sf('fs2', '动画制作状态'),
  ]);

  it('按 用户×工序 累加计数;已提交部分另计', () => {
    const records = [
      { fields: { fp1: { id: 'u1', title: '张' }, fc1: 3, fs1: '制作中' } },
      { fields: { fp1: { id: 'u1', title: '张' }, fc1: 2, fs1: '已提交' } },
      { fields: { fp2: { id: 'u1', title: '张' }, fc2: 40, fs2: '已提交' } },
    ];
    const byUser = aggregateWorkload(records, stages);
    const u1 = byUser.get('u1')!;
    expect(u1.get('fp1')).toEqual({ assigned: 5, submitted: 2 });
    expect(u1.get('fp2')).toEqual({ assigned: 40, submitted: 40 });
  });

  it('跨工序的人在两个工序都有条目', () => {
    const records = [
      { fields: { fp2: { id: 'u2', title: '谢' }, fc2: 42 } },
      { fields: { fp1: { id: 'u2', title: '谢' }, fc1: 3 } },
    ];
    const u2 = aggregateWorkload(records, stages).get('u2')!;
    expect(u2.size).toBe(2);
    expect(u2.get('fp1')!.assigned).toBe(3);
    expect(u2.get('fp2')!.assigned).toBe(42);
  });

  it('人员为空的工序不计;计数空按 0', () => {
    const records = [
      { fields: { fp1: null, fc1: 5 } },
      { fields: { fp1: { id: 'u1', title: '张' }, fc1: null } },
    ];
    const byUser = aggregateWorkload(records, stages);
    expect(byUser.get('u1')!.get('fp1')).toEqual({ assigned: 0, submitted: 0 });
  });

  it('多值 User 单元格:每个 id 都计入', () => {
    const records = [
      {
        fields: {
          fp1: [
            { id: 'u1', title: 'A' },
            { id: 'u2', title: 'B' },
          ],
          fc1: 4,
        },
      },
    ];
    const byUser = aggregateWorkload(records, stages);
    expect(byUser.get('u1')!.get('fp1')!.assigned).toBe(4);
    expect(byUser.get('u2')!.get('fp1')!.assigned).toBe(4);
  });

  it('状态为对象({title})时也能判定已提交', () => {
    const records = [{ fields: { fp1: { id: 'u1' }, fc1: 7, fs1: { title: '已提交' } } }];
    expect(aggregateWorkload(records, stages).get('u1')!.get('fp1')).toEqual({
      assigned: 7,
      submitted: 7,
    });
  });
});
