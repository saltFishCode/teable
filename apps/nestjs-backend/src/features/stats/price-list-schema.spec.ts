import { describe, expect, it } from 'vitest';
import { buildPriceBook, lookupPrices, toTimestamp } from './price-list-schema';

// 查价口径(issue #145):项目 × 定价下发时间区间取价——取「定价时间 ≤ 镜头下发时间」中最新的一行,
// 晚于最后一次调价自然取最新;定价时间空 = 兜底行(D2);镜头无下发时间 → 未匹配(D1);
// 同项目同刻多行 → 后面的行生效并计冲突(D4)。

const priceRecord = (fields: Record<string, unknown>) => ({ fields });
const ts = (date: string) => Date.parse(date);
// 抽常量避免 sonarjs/no-duplicate-string
const MAY_6 = '2026-05-06';
const MAY_8 = '2026-05-08';
const MAY_19 = '2026-05-19';

describe('buildPriceBook / lookupPrices(issue #145 时间区间)', () => {
  // issue 原例:GC 5/6 定价 2,5/19 调价 3(动画单价)
  const book = buildPriceBook([
    priceRecord({ 项目名: 'GC', 定价下发时间: MAY_6, 一原单价: 180, 动画单价: 2 }),
    priceRecord({ 项目名: 'GC', 定价下发时间: MAY_19, 一原单价: 200, 动画单价: 3 }),
    priceRecord({ 项目名: 'DNF', 定价下发时间: '2026-06-01', 动画单价: 3.5 }),
  ]);

  it('镜头下发时间落在区间内取该区间价(issue 例:镜头A 5/8 → 2)', () => {
    const result = lookupPrices(book, 'GC', ts(MAY_8));
    expect(result.source).toBe('timed');
    expect(result.prices?.['动画单价']).toBe(2);
  });

  it('晚于最新定价取最新(issue 例:镜头B 5/20 → 3)', () => {
    const result = lookupPrices(book, 'GC', ts('2026-05-20'));
    expect(result.source).toBe('timed');
    expect(result.prices?.['动画单价']).toBe(3);
  });

  it('调价当天生效(5/19 下发 → 取 3)', () => {
    expect(lookupPrices(book, 'GC', ts(MAY_19)).prices?.['动画单价']).toBe(3);
  });

  it('早于最早定价且无兜底行 → 未匹配', () => {
    expect(lookupPrices(book, 'GC', ts('2026-05-01')).source).toBe('none');
  });

  it('早于最早定价但有兜底行 → 取兜底价', () => {
    const withFallback = buildPriceBook([
      priceRecord({ 项目名: 'GC', 定价下发时间: '', 动画单价: 1.5 }),
      priceRecord({ 项目名: 'GC', 定价下发时间: MAY_6, 动画单价: 2 }),
    ]);
    const result = lookupPrices(withFallback, 'GC', ts('2026-05-01'));
    expect(result.source).toBe('fallback');
    expect(result.prices?.['动画单价']).toBe(1.5);
  });

  it('镜头无下发时间 → 未匹配,即使有兜底行(D1)', () => {
    const withFallback = buildPriceBook([
      priceRecord({ 项目名: 'GC', 定价下发时间: '', 动画单价: 1.5 }),
    ]);
    expect(lookupPrices(withFallback, 'GC', null).source).toBe('none');
  });

  it('同项目同一时刻两条定价 → 后面的行生效并计入冲突数(D4)', () => {
    const conflictBook = buildPriceBook([
      priceRecord({ 项目名: 'GC', 定价下发时间: MAY_6, 动画单价: 2 }),
      priceRecord({ 项目名: 'GC', 定价下发时间: MAY_6, 动画单价: 9 }),
    ]);
    expect(conflictBook.sameTimeConflictCount).toBe(1);
    expect(lookupPrices(conflictBook, 'GC', ts('2026-05-10')).prices?.['动画单价']).toBe(9);
  });

  it('价目行录入顺序打乱不影响取价', () => {
    const shuffled = buildPriceBook([
      priceRecord({ 项目名: 'GC', 定价下发时间: MAY_19, 动画单价: 3 }),
      priceRecord({ 项目名: 'GC', 定价下发时间: MAY_6, 动画单价: 2 }),
    ]);
    expect(lookupPrices(shuffled, 'GC', ts(MAY_8)).prices?.['动画单价']).toBe(2);
    expect(lookupPrices(shuffled, 'GC', ts('2026-05-25')).prices?.['动画单价']).toBe(3);
  });

  it('多项目互相隔离;未知项目 → 未匹配', () => {
    expect(lookupPrices(book, 'DNF', ts('2026-06-05')).prices?.['动画单价']).toBe(3.5);
    expect(lookupPrices(book, '新番X', ts('2026-06-05')).source).toBe('none');
  });

  it('不可解析的定价时间视为兜底行;缺某工序单价该列留空、不跨行混合', () => {
    const dirty = buildPriceBook([
      priceRecord({ 项目名: 'GC', 定价下发时间: '不是日期', 动画单价: 1.5 }),
      priceRecord({ 项目名: 'GC', 定价下发时间: MAY_6, 一原单价: 180 }),
    ]);
    // 5/8 命中 5/6 行(只有一原单价):动画单价留空,不回退兜底行的 1.5
    const result = lookupPrices(dirty, 'GC', ts(MAY_8));
    expect(result.source).toBe('timed');
    expect(result.prices).toEqual({ 一原单价: 180 });
  });

  it('toTimestamp:空/不可解析返回 null,ISO 字符串可解析', () => {
    expect(toTimestamp('')).toBeNull();
    expect(toTimestamp(undefined)).toBeNull();
    expect(toTimestamp('abc')).toBeNull();
    expect(toTimestamp('2026-05-06T00:00:00.000Z')).toBe(ts('2026-05-06T00:00:00.000Z'));
  });
});
