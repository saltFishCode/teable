import { PRODUCTION_BILLING_STAGES } from './production-billing-schema';

// 「价目表」查价(issue #113 引入,#145 改版):行语义 = 项目 × 定价下发时间(一次调价一行),
// 不再关联镜头号。查价规则:取「定价下发时间 ≤ 镜头下发时间」中最新的一行,晚于最后一次调价
// 自然取最新;定价下发时间留空(或不可解析)= 兜底价,优先级最低、任何时间的镜头都能命中(D2);
// 镜头下发时间为空 → 不取价计未匹配(D1);同项目同一时刻多行 → 后面的行生效并计入冲突数(D4)。

export const PRICE_LIST_TABLE_NAME = '价目表';
export const PRICE_LIST_PROJECT_FIELD_NAME = '项目名';
export const PRICE_LIST_PRICING_DATE_FIELD_NAME = '定价下发时间';

// 查价必需字段:项目名/定价下发时间 + 全部 6 个单价列(列名与请款表单价列逐字同名)。
export const PRICE_LIST_REQUIRED_FIELD_NAMES: string[] = [
  PRICE_LIST_PROJECT_FIELD_NAME,
  PRICE_LIST_PRICING_DATE_FIELD_NAME,
  ...PRODUCTION_BILLING_STAGES.map((stage) => stage.priceFieldName),
];

export interface IPriceBookEntry {
  // 定价生效时间(毫秒);null = 兜底行
  time: number | null;
  prices: Record<string, number>;
}

export interface IPriceBook {
  // 项目 → 价格行(保持表内出现顺序,便于同刻冲突时「后建生效」)
  byProject: Map<string, IPriceBookEntry[]>;
  // 同项目同一时刻(毫秒相等)重复定价的行数(每多一行 +1)
  sameTimeConflictCount: number;
}

export type IPriceLookupSource = 'timed' | 'fallback' | 'none';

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

// 时间解析:空/不可解析 → null(定价行视为兜底,镜头行视为无下发时间)。
export const toTimestamp = (value: unknown): number | null => {
  const text = toText(value);
  if (!text) {
    return null;
  }
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? ms : null;
};

// 全量价目表记录 → 项目分组价格序列(保持行序),并统计同刻重复定价。
export const buildPriceBook = (
  records: ReadonlyArray<{ fields: Record<string, unknown> }>
): IPriceBook => {
  const byProject = new Map<string, IPriceBookEntry[]>();
  let sameTimeConflictCount = 0;

  for (const record of records) {
    const project = toText(record.fields[PRICE_LIST_PROJECT_FIELD_NAME]);
    if (!project) {
      continue;
    }
    const time = toTimestamp(record.fields[PRICE_LIST_PRICING_DATE_FIELD_NAME]);
    const prices: Record<string, number> = {};
    for (const stage of PRODUCTION_BILLING_STAGES) {
      const price = toPriceNumber(record.fields[stage.priceFieldName]);
      if (price !== undefined) {
        prices[stage.priceFieldName] = price;
      }
    }

    const entries = byProject.get(project) ?? [];
    if (time !== null && entries.some((entry) => entry.time === time)) {
      sameTimeConflictCount += 1;
    }
    entries.push({ time, prices });
    byProject.set(project, entries);
  }

  return { byProject, sameTimeConflictCount };
};

// 单行查价:在该项目「定价时间 ≤ 镜头下发时间」的行里取时间最新的一行(同刻取后面的行);
// 没有任何带时间的行命中时回退兜底行(取最后一条兜底);镜头无下发时间 → none(D1)。
export const lookupPrices = (
  book: IPriceBook,
  project: string,
  shotTime: number | null
): IPriceLookupResult => {
  const entries = book.byProject.get(project);
  if (!entries?.length || shotTime === null) {
    return { source: 'none' };
  }

  let timed: IPriceBookEntry | undefined;
  let timedTime = Number.NEGATIVE_INFINITY;
  let fallback: IPriceBookEntry | undefined;
  for (const entry of entries) {
    if (entry.time === null) {
      fallback = entry;
    } else if (entry.time <= shotTime && entry.time >= timedTime) {
      timed = entry;
      timedTime = entry.time;
    }
  }

  if (timed) {
    return { source: 'timed', prices: timed.prices };
  }
  if (fallback) {
    return { source: 'fallback', prices: fallback.prices };
  }
  return { source: 'none' };
};
