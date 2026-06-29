import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isValidRedirectPath } from './controller.adapter';

describe('isValidRedirectPath (login redirect guard, issue #98)', () => {
  const original = process.env.PUBLIC_ORIGIN;

  beforeEach(() => {
    process.env.PUBLIC_ORIGIN = 'https://teable.linkto.lan';
  });

  afterEach(() => {
    if (original === undefined) {
      delete process.env.PUBLIC_ORIGIN;
    } else {
      process.env.PUBLIC_ORIGIN = original;
    }
  });

  it('accepts relative paths', () => {
    expect(isValidRedirectPath('/share/shrxxx/view')).toBe(true);
    expect(isValidRedirectPath('/space')).toBe(true);
  });

  it('accepts same-origin absolute URLs matching PUBLIC_ORIGIN', () => {
    expect(isValidRedirectPath('https://teable.linkto.lan/share/shrxxx/view')).toBe(true);
  });

  it('rejects cross-origin absolute URLs (open redirect)', () => {
    expect(isValidRedirectPath('https://evil.com/phish')).toBe(false);
    expect(isValidRedirectPath('//evil.com')).toBe(false);
  });

  it('rejects dangerous protocols', () => {
    expect(isValidRedirectPath('javascript:alert(1)')).toBe(false);
    expect(isValidRedirectPath('data:text/html,evil')).toBe(false);
  });

  it('rejects when PUBLIC_ORIGIN is unset and the path is absolute', () => {
    delete process.env.PUBLIC_ORIGIN;
    expect(isValidRedirectPath('https://teable.linkto.lan/share/shrxxx/view')).toBe(false);
    // relative still works without PUBLIC_ORIGIN
    expect(isValidRedirectPath('/share/shrxxx/view')).toBe(true);
  });
});
