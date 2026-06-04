import { normalizeNfc } from './fs-utils';
import { PROCESS_TOKENS, type ParsedShotName, type ProcessToken } from './delivery-types';

const CUT_TOKEN_PATTERN = /^[A-Z]\d+[A-Za-z]?$/;
const processTokenSet = new Set<string>(PROCESS_TOKENS);

export class ShotNameParseError extends Error {
  constructor(input: string) {
    super(`Invalid shot folder name: ${input}`);
    this.name = 'ShotNameParseError';
  }
}

const isCutToken = (token: string): boolean => CUT_TOKEN_PATTERN.test(token);

export const parseShotName = (input: string): ParsedShotName => {
  const normalized = normalizeNfc(input).trim();
  const tokens = normalized.split('_').filter(Boolean);

  if (tokens.length < 3 || tokens[0] !== 'GC' || !/^\d+$/.test(tokens[1] ?? '')) {
    throw new ShotNameParseError(input);
  }

  const cuts: string[] = [];
  let index = 2;
  while (index < tokens.length && isCutToken(tokens[index] ?? '')) {
    cuts.push(tokens[index] as string);
    index += 1;
  }

  if (cuts.length === 0) {
    throw new ShotNameParseError(input);
  }

  const processes: ProcessToken[] = [];
  const authorTokens: string[] = [];

  while (index < tokens.length) {
    const token = tokens[index] as string;

    if (authorTokens.length === 0 && processTokenSet.has(token)) {
      const typedToken = token as ProcessToken;
      if (!processes.includes(typedToken)) {
        processes.push(typedToken);
      }
    } else {
      authorTokens.push(token);
    }

    index += 1;
  }

  return {
    author: authorTokens.length > 0 ? authorTokens.join('_') : undefined,
    cardNo: cuts.join('_'),
    cuts,
    episode: `GC_${tokens[1]}`,
    processes,
    rawName: normalized,
  };
};
