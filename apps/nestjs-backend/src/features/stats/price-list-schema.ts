import { PRODUCTION_BILLING_STAGES } from './production-billing-schema';

// 「价目表」(清算空间默认模板,issue #113) 的字段名约定与查价纯函数。
// 行语义:镜头号留空 = 项目默认价行;镜头号非空 = 该镜头特例价行。
// 查价优先级(按请款行执行):镜头号命中 → 整行用特例价(缺列留空、不回退项目价);
// 未命中 → 按项目名用默认价;都未命中 → 单价留空人工补填。

export const PRICE_LIST_TABLE_NAME = '价目表';
export const PRICE_LIST_PROJECT_FIELD_NAME = '项目名';
export const PRICE_LIST_SHOT_NO_FIELD_NAME = '镜头号';

// 查价必需字段:项目名/镜头号 + 全部 6 个单价列(列名与请款表单价列逐字同名)。
export const PRICE_LIST_REQUIRED_FIELD_NAMES: string[] = [
  PRICE_LIST_PROJECT_FIELD_NAME,
  PRICE_LIST_SHOT_NO_FIELD_NAME,
  ...PRODUCTION_BILLING_STAGES.map((stage) => stage.priceFieldName),
];

export interface IPriceBookEntry {
  project: string;
  prices: Record<string, number>;
}

export interface IPriceBook {
  byShot: Map<string, IPriceBookEntry[]>;
  byProject: Map<string, Record<string, number>>;
}

export type IPriceLookupSource = 'shot' | 'project' | 'none';

export interface IPriceLookupResult {
  source: IPriceLookupSource;
  prices?: Record<string, number>;
}

const toText = (value: unknown): string => String(value ?? '').trim();

// 单价解析:空值/非数字返回 undefined(该格留空,不写 0)。
const toPriceNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined || value === '') {
    return undefined;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

// 全量价目表记录 → 双索引:byShot(特例行,同镜头号可多条待按项目消歧)、byProject(默认行,首行生效)。
export const buildPriceBook = (
  records: ReadonlyArray<{ fields: Record<string, unknown> }>
): IPriceBook => {
  const byShot = new Map<string, IPriceBookEntry[]>();
  const byProject = new Map<string, Record<string, number>>();

  for (const record of records) {
    const project = toText(record.fields[PRICE_LIST_PROJECT_FIELD_NAME]);
    const shotNo = toText(record.fields[PRICE_LIST_SHOT_NO_FIELD_NAME]);
    const prices: Record<string, number> = {};
    for (const stage of PRODUCTION_BILLING_STAGES) {
      const price = toPriceNumber(record.fields[stage.priceFieldName]);
      if (price !== undefined) {
        prices[stage.priceFieldName] = price;
      }
    }

    if (shotNo) {
      const entries = byShot.get(shotNo) ?? [];
      entries.push({ project, prices });
      byShot.set(shotNo, entries);
    } else if (project && !byProject.has(project)) {
      byProject.set(project, prices);
    }
  }

  return { byShot, byProject };
};

// 单行查价:镜头号命中即整行采用(同镜头号多条时优先项目名一致的那条);否则回退项目默认价。
export const lookupPrices = (
  book: IPriceBook,
  shotNo: string,
  project: string
): IPriceLookupResult => {
  const shotEntries = book.byShot.get(shotNo);
  if (shotEntries?.length) {
    const entry = shotEntries.find((item) => item.project === project) ?? shotEntries[0];
    return { source: 'shot', prices: entry.prices };
  }

  const projectPrices = book.byProject.get(project);
  if (projectPrices) {
    return { source: 'project', prices: projectPrices };
  }

  return { source: 'none' };
};
