import path from 'node:path';

const IGNORED_FILE_NAMES = new Set(['.DS_Store', 'Thumbs.db']);
const IGNORED_DIRECTORY_NAMES = new Set(['__MACOSX']);
const OLD_DIRECTORY_NAMES = new Set(['_old', 'old']);

export const normalizeNfc = (value: string): string => value.normalize('NFC');

export const normalizeRelativePath = (value: string): string =>
  normalizeNfc(value).split(path.sep).join('/');

export const isIgnoredEntryName = (name: string): boolean =>
  IGNORED_FILE_NAMES.has(normalizeNfc(name));

export const isUnderOldDirectory = (relativePath: string): boolean => {
  const normalized = normalizeRelativePath(relativePath);
  return normalized
    .split('/')
    .filter(Boolean)
    .some((segment) => OLD_DIRECTORY_NAMES.has(segment));
};

export const shouldIgnoreRelativePath = (relativePath: string): boolean => {
  const normalized = normalizeRelativePath(relativePath);
  const segments = normalized.split('/').filter(Boolean);

  if (segments.length === 0) {
    return false;
  }

  const basename = segments.at(-1);
  if (basename && isIgnoredEntryName(basename)) {
    return true;
  }

  return segments.some((segment) => IGNORED_DIRECTORY_NAMES.has(segment));
};

export const relativeDisplayPath = (rootPath: string, targetPath: string): string =>
  normalizeRelativePath(path.relative(rootPath, targetPath));
