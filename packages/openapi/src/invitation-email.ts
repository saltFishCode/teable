import { z } from './zod';

const NORMAL_LOCAL_PART_SYMBOLS = ".!#$%&'*+/=?^_`{|}~-";

const isAsciiAlphaNumeric = (char: string) =>
  (char >= 'A' && char <= 'Z') || (char >= 'a' && char <= 'z') || (char >= '0' && char <= '9');

const isHanChar = (char: string) => char >= '\u4e00' && char <= '\u9fff';

const isNormalLocalPart = (localPart: string) =>
  [...localPart].every(
    (char) => isAsciiAlphaNumeric(char) || NORMAL_LOCAL_PART_SYMBOLS.includes(char)
  );

const isHanText = (text: string) => [...text].every(isHanChar);

const isDomainLabel = (label: string) => {
  const chars = [...label];
  if (!chars.length || chars.length > 63) {
    return false;
  }
  if (!chars.every((char) => isAsciiAlphaNumeric(char) || isHanChar(char) || char === '-')) {
    return false;
  }
  return chars[0] !== '-' && chars[chars.length - 1] !== '-';
};

const isNormalDomain = (domain: string) => {
  const labels = domain.split('.');
  if (labels.length < 2) {
    return false;
  }
  return labels.every(isDomainLabel);
};

export const isInvitationEmail = (email: string) => {
  const parts = email.split('@');
  if (parts.length !== 2) {
    return false;
  }

  const [localPart, domain] = parts;
  if (!localPart || !domain) {
    return false;
  }

  const isSupportedLocalPart = isNormalLocalPart(localPart) || isHanText(localPart);
  const isSupportedDomain = domain === '未注册' || isNormalDomain(domain);
  return isSupportedLocalPart && isSupportedDomain;
};

export const invitationEmailSchema = z.string().refine(isInvitationEmail);
