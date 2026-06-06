export const PROCESS_TOKENS = ['一原', '二原', '下动', '原撮', 'TK2', 'TKL', 'Key'] as const;

export type ProcessToken = (typeof PROCESS_TOKENS)[number];
export type ShotFileRole = 'lo' | 'bg' | 'preview' | 'engine' | 'other';

export interface ParsedShotName {
  author?: string | undefined;
  cardNo: string;
  cuts: string[];
  episode: string;
  projectPrefix: string;
  processes: ProcessToken[];
  rawName: string;
}

export interface ShotFile {
  absolutePath: string;
  name: string;
  relativePath: string;
  role: ShotFileRole;
  size: number;
}

export interface ShotFilesByRole {
  bg: ShotFile[];
  engine: ShotFile[];
  lo: ShotFile[];
  other: ShotFile[];
  preview: ShotFile[];
}

export interface ShotFolder {
  absolutePath: string;
  files: ShotFilesByRole;
  parsed: ParsedShotName;
  relativePath: string;
}

export interface DeliveryScanResult {
  deliveryRootPath: string;
  shots: ShotFolder[];
}
