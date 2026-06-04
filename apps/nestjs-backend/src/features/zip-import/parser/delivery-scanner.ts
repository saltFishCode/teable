import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import {
  isUnderOldDirectory,
  normalizeNfc,
  relativeDisplayPath,
  shouldIgnoreRelativePath,
} from './fs-utils';
import { parseShotName } from './shot-name';
import type {
  DeliveryScanResult,
  ShotFile,
  ShotFileRole,
  ShotFilesByRole,
  ShotFolder,
} from './delivery-types';

const ENGINE_EXTENSIONS = new Set(['.mn6', '.mng', '.sxf', '.tsf', '.tga', '.clip']);

const classifyFileRole = (fileName: string): ShotFileRole => {
  const normalizedName = normalizeNfc(fileName).toLowerCase();
  const extension = path.extname(normalizedName);

  if (normalizedName === 'lo.jpg' || /_lo\.jpg$/i.test(normalizedName)) {
    return 'lo';
  }

  if (normalizedName === 'book.jpg' || /_bg\.[^.]+$/i.test(normalizedName)) {
    return 'bg';
  }

  if (normalizedName.endsWith('.mp4')) {
    return 'preview';
  }

  if (ENGINE_EXTENSIONS.has(extension)) {
    return 'engine';
  }

  return 'other';
};

const emptyFileGroups = (): ShotFilesByRole => ({
  bg: [],
  engine: [],
  lo: [],
  other: [],
  preview: [],
});

const sortShots = (shots: ShotFolder[]): ShotFolder[] =>
  shots.sort((left, right) => left.parsed.cardNo.localeCompare(right.parsed.cardNo, 'zh-Hans-CN'));

const sortFiles = (files: ShotFile[]): ShotFile[] =>
  files.sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'zh-Hans-CN'));

const walkFiles = async (rootPath: string): Promise<string[]> => {
  const results: string[] = [];

  const walk = async (dir: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const absolutePath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(absolutePath);
      } else if (entry.isFile()) {
        results.push(absolutePath);
      }
    }
  };

  await walk(rootPath);
  return results;
};

const isShotDirectory = (name: string): boolean => {
  try {
    parseShotName(name);
    return true;
  } catch {
    return false;
  }
};

const resolveDeliveryRoot = async (inputPath: string): Promise<string> => {
  const entries = await readdir(inputPath, { withFileTypes: true });
  const shotDirectories = entries.filter(
    (entry) => entry.isDirectory() && isShotDirectory(entry.name)
  );

  if (shotDirectories.length > 0) {
    return inputPath;
  }

  const directoryEntries = entries.filter((entry) => entry.isDirectory());
  if (directoryEntries.length !== 1) {
    return inputPath;
  }

  const nestedPath = path.join(inputPath, directoryEntries[0]?.name ?? '');
  const nestedEntries = await readdir(nestedPath, { withFileTypes: true });
  const nestedShotDirectories = nestedEntries.filter(
    (entry) => entry.isDirectory() && isShotDirectory(entry.name)
  );

  return nestedShotDirectories.length > 0 ? nestedPath : inputPath;
};

const collectShotFiles = async (shotRootPath: string): Promise<ShotFilesByRole> => {
  const files = await walkFiles(shotRootPath);
  const groupedFiles = emptyFileGroups();

  for (const absolutePath of files) {
    const relativePath = relativeDisplayPath(shotRootPath, absolutePath);
    if (shouldIgnoreRelativePath(relativePath)) {
      continue;
    }

    const role = isUnderOldDirectory(relativePath)
      ? 'other'
      : classifyFileRole(path.basename(absolutePath));

    const fileStats = await stat(absolutePath);
    groupedFiles[role].push({
      absolutePath: normalizeNfc(absolutePath),
      name: normalizeNfc(path.basename(absolutePath)),
      relativePath,
      role,
      size: fileStats.size,
    });
  }

  return {
    bg: sortFiles(groupedFiles.bg),
    engine: sortFiles(groupedFiles.engine),
    lo: sortFiles(groupedFiles.lo),
    other: sortFiles(groupedFiles.other),
    preview: sortFiles(groupedFiles.preview),
  };
};

export const scanDelivery = async (inputPath: string): Promise<DeliveryScanResult> => {
  const normalizedInputPath = normalizeNfc(path.resolve(inputPath));
  const deliveryRootPath = await resolveDeliveryRoot(normalizedInputPath);

  const entries = await readdir(deliveryRootPath, { withFileTypes: true });
  const shots: ShotFolder[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }

    try {
      const absolutePath = path.join(deliveryRootPath, entry.name);
      const parsed = parseShotName(entry.name);
      const files = await collectShotFiles(absolutePath);

      shots.push({
        absolutePath: normalizeNfc(absolutePath),
        files,
        parsed,
        relativePath: relativeDisplayPath(deliveryRootPath, absolutePath),
      });
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'ShotNameParseError') {
        continue;
      }

      throw error;
    }
  }

  return {
    deliveryRootPath: normalizeNfc(deliveryRootPath),
    shots: sortShots(shots),
  };
};
