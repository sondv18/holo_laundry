// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { fmtNum, fmtVnd } from './format.ts';

const plain = (s: string) => s.replace(/\s/g, ' ');

describe('định dạng số', () => {
  it('số 0 mang dấu âm không hiện "-0"', () => {
    expect(plain(fmtVnd(-0))).toBe('0 ₫');
    expect(plain(fmtVnd(-0.4))).toBe('0 ₫');
    expect(plain(fmtVnd(0 * -5000))).toBe('0 ₫');
    expect(fmtNum(-0)).toBe('0');
    expect(fmtNum(-0.0001)).toBe('0');
  });
  it('số âm thật vẫn giữ dấu', () => {
    expect(plain(fmtVnd(-5000))).toBe('-5.000 ₫');
    expect(fmtNum(-1.5)).toBe('-1,5');
  });
});
