import { describe, expect, it } from 'vitest';
import { isKey } from '../src/ui/keys.js';

describe('the keys R and M', () => {
  it('are found on an English keyboard, small or capital', () => {
    expect(isKey({ code: 'KeyR', key: 'r' }, 'r')).toBe(true);
    expect(isKey({ code: 'KeyM', key: 'M' }, 'm')).toBe(true);
    expect(isKey({ code: 'KeyT', key: 't' }, 'r')).toBe(false);
  });

  it('are found by their place when the keyboard writes Russian, Georgian or Greek', () => {
    expect(isKey({ code: 'KeyR', key: 'к' }, 'r')).toBe(true);
    expect(isKey({ code: 'KeyM', key: 'მ' }, 'm')).toBe(true);
    expect(isKey({ code: 'KeyR', key: 'ρ' }, 'r')).toBe(true);
    expect(isKey({ code: 'KeyT', key: 'е' }, 'r')).toBe(false);
  });

  it('are found by their letter where a layout moves the Latin letters', () => {
    expect(isKey({ code: 'KeyO', key: 'r' }, 'r')).toBe(true);
  });

  it('are not found in an event without a key, such as a press of the mouse', () => {
    expect(isKey({}, 'm')).toBe(false);
  });
});
