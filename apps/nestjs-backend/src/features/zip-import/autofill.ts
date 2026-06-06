import path from 'node:path';
import type { ShotFile, ShotFilesByRole, ShotFolder } from './parser/delivery-types';

// 交付根目录名里最后一段 6 位日期码 → 「M月D日」。…_260508 → 5月8日。抓不到返回 ''（不报错）。
export const deriveDispatchDate = (name: string): string => {
  const matches = name.match(/\d{6}/g);
  if (!matches || matches.length === 0) {
    return '';
  }
  const code = matches[matches.length - 1] as string;
  const month = Number(code.slice(2, 4));
  const day = Number(code.slice(4, 6));
  if (!month || !day) {
    return '';
  }
  return `${month}月${day}日`;
};

// 项目码：【TOAI】PROJECT_04_下动着_260508 → PROJECT。抓不到返回 ''（不报错）。
export const deriveProjectFromName = (name: string): string => {
  const m = name.match(/】\s*([^_】]+)_/);
  return m ? m[1].trim() : '';
};

// 分类段（项目_集数_<分类>_日期）：【TOAI】PROJECT_04_下动着_260508 → 下动着。抓不到返回 ''（不报错）。
export const deriveCategory = (name: string): string => {
  const m = name.match(/】\s*[^_】]+_[^_]+_([^_]+)_\d{6}/);
  return m ? m[1].trim() : '';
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
// 若为 0 则回退数全部文件里的连号原画图；仍为 0 则返回 0。导入时写进「关键帧张数」当初值，人可改。
export const estimateShotCount = (shot: ShotFolder): number => {
  const tgaCount = shot.files.engine.filter(
    (file) => path.extname(file.name).toLowerCase() === '.tga'
  ).length;
  if (tgaCount > 0) {
    return tgaCount;
  }
  return flattenFiles(shot.files).filter((file) => serialFramePattern.test(file.name)).length;
};
