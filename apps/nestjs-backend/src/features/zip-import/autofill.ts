import path from 'node:path';
import type { ShotFile, ShotFilesByRole, ShotFolder } from './parser/delivery-types';
import { processTokenToStage, type ISettlementStage } from './shot-table-schema';

// 从交付根目录名里的 6 位日期码推月份：…_260508 → 2026-05。抓不到返回 ''（不报错）。
export const deriveMonthFromName = (name: string): string => {
  const matches = name.match(/\d{6}/g);
  if (!matches || matches.length === 0) {
    return '';
  }
  const last = matches[matches.length - 1] as string;
  return `20${last.slice(0, 2)}-${last.slice(2, 4)}`;
};

// 连号原画图文件名：A1.jpg / 1.png / abc12.tga 等。
const serialFramePattern = /^[a-z]{0,3}\d+\.(?:jpg|png|tga)$/i;

const flattenFiles = (files: ShotFilesByRole): ShotFile[] => [
  ...files.bg,
  ...files.engine,
  ...files.lo,
  ...files.other,
  ...files.preview,
];

// 张数估算（确定性、与文件顺序无关）：主数 engine 里的 .tga 赛璐珞文件；
// 若为 0 则回退数全部文件里的连号原画图；仍为 0 则返回 0。
export const estimateShotCount = (shot: ShotFolder): number => {
  const tgaCount = shot.files.engine.filter(
    (file) => path.extname(file.name).toLowerCase() === '.tga'
  ).length;
  if (tgaCount > 0) {
    return tgaCount;
  }
  return flattenFiles(shot.files).filter((file) => serialFramePattern.test(file.name)).length;
};

// 把导入词表 processes 映射到唯一结算工序张数列；零个或多于一个命中 → undefined（不回填）。
export const resolveUniqueStage = (processes: readonly string[]): ISettlementStage | undefined => {
  const stages = new Set<ISettlementStage>();
  for (const token of processes) {
    const stage = processTokenToStage[token];
    if (stage) {
      stages.add(stage);
    }
  }
  return stages.size === 1 ? [...stages][0] : undefined;
};
