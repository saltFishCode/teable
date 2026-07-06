import { describe, expect, it } from 'vitest';
import { buildPriceBook, lookupPrices } from './price-list-schema';

// 查价口径(issue #113):镜头号命中 → 整行特例价(缺列留空、不回退项目价);
// 未命中 → 项目默认价;都未命中 → none。

const priceRecord = (fields: Record<string, unknown>) => ({ fields });

describe('buildPriceBook / lookupPrices', () => {
  const book = buildPriceBook([
    // 项目默认行(镜头号空)
    priceRecord({
      项目名: 'NIKKE',
      镜头号: '',
      一原单价: 180,
      一原作监单价: 90,
      二原单价: 120,
      二原作监单价: 60,
      动画单价: 3.5,
      上色单价: 2.8,
    }),
    // 镜头特例行:只定了一原/动画,其他列留空
    priceRecord({
      项目名: 'NIKKE',
      镜头号: 'NIKKE_EP01_C028',
      一原单价: 260,
      动画单价: 5,
    }),
    priceRecord({ 项目名: 'DWs3', 镜头号: '', 一原单价: 160 }),
  ]);

  it('镜头号命中时整行使用特例价', () => {
    const result = lookupPrices(book, 'NIKKE_EP01_C028', 'NIKKE');
    expect(result.source).toBe('shot');
    expect(result.prices).toEqual({ 一原单价: 260, 动画单价: 5 });
  });

  it('特例行缺某工序单价时留空,不回退项目默认价', () => {
    const result = lookupPrices(book, 'NIKKE_EP01_C028', 'NIKKE');
    expect(result.prices?.['上色单价']).toBeUndefined();
  });

  it('镜头号未命中时回退项目默认价', () => {
    const result = lookupPrices(book, 'NIKKE_EP01_C030', 'NIKKE');
    expect(result.source).toBe('project');
    expect(result.prices?.['一原单价']).toBe(180);
    expect(result.prices?.['上色单价']).toBe(2.8);
  });

  it('镜头与项目都未命中时返回 none', () => {
    const result = lookupPrices(book, '新番X_02_C011', '新番X');
    expect(result.source).toBe('none');
    expect(result.prices).toBeUndefined();
  });

  it('同镜头号多条特例行时优先项目名一致的那条', () => {
    const multiBook = buildPriceBook([
      priceRecord({ 项目名: 'A项目', 镜头号: 'SHARED_01_C001', 一原单价: 100 }),
      priceRecord({ 项目名: 'B项目', 镜头号: 'SHARED_01_C001', 一原单价: 200 }),
    ]);
    expect(lookupPrices(multiBook, 'SHARED_01_C001', 'B项目').prices?.['一原单价']).toBe(200);
    // 项目名都对不上时取首条兜底
    expect(lookupPrices(multiBook, 'SHARED_01_C001', 'C项目').prices?.['一原单价']).toBe(100);
  });

  it('同项目多条默认行时首行生效', () => {
    const dupBook = buildPriceBook([
      priceRecord({ 项目名: 'NIKKE', 镜头号: '', 一原单价: 180 }),
      priceRecord({ 项目名: 'NIKKE', 镜头号: '', 一原单价: 999 }),
    ]);
    expect(lookupPrices(dupBook, 'NIKKE_EP01_C001', 'NIKKE').prices?.['一原单价']).toBe(180);
  });

  it('非数字/空单价忽略,数字字符串可解析,镜头号首尾空白剔除', () => {
    const dirtyBook = buildPriceBook([
      priceRecord({
        项目名: 'NIKKE',
        镜头号: ' NIKKE_EP01_C028 ',
        一原单价: '260',
        动画单价: 'abc',
        上色单价: null,
      }),
    ]);
    const result = lookupPrices(dirtyBook, 'NIKKE_EP01_C028', 'NIKKE');
    expect(result.source).toBe('shot');
    expect(result.prices).toEqual({ 一原单价: 260 });
  });

  it('项目名为空且镜头号为空的行不入索引', () => {
    const emptyBook = buildPriceBook([priceRecord({ 项目名: '', 镜头号: '', 一原单价: 100 })]);
    expect(emptyBook.byShot.size).toBe(0);
    expect(emptyBook.byProject.size).toBe(0);
  });
});
