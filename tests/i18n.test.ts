// SPDX-License-Identifier: GPL-3.0-or-later
// Mọi câu t('...') trong giao diện phải có bản tiếng Anh.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from '../packages/shared/src/i18n/en.ts';

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : /\.tsx?$/.test(d.name) ? [p] : [];
  });
}

const unescape = (s: string) => s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));

describe('i18n', () => {
  it('has an English translation for every t() string in the web app', () => {
    const missing = new Set<string>();
    for (const f of files(path.resolve(__dirname, '../apps/web/src'))) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) {
        const key = unescape(m[1]!);
        if (!(key in EN)) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('không còn chữ của ngành khác sót từ khuôn (tóc, sửa chữa) trong bản dịch và giao diện', () => {
    const other = /xoay tua|thợ|cắt tóc|sửa chữa|barber|haircut|repair shop|technician|mechanic/i;
    const en = fs.readFileSync(path.resolve(__dirname, '../packages/shared/src/i18n/en.ts'), 'utf8');
    expect(en.split(/\r?\n/).filter((l) => other.test(l))).toEqual([]);
    const hits: string[] = [];
    for (const f of files(path.resolve(__dirname, '../apps/web/src'))) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) if (other.test(m[1]!)) hits.push(m[1]!);
    }
    expect(hits).toEqual([]);
  });

  it('cảnh báo máy chủ trả về (warnings) đều có bản tiếng Anh', () => {
    const missing: string[] = [];
    for (const f of files(path.resolve(__dirname, '../apps/server/src'))) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/warnings\.push\(\s*'((?:[^'\\]|\\.)*)'/g)) if (!(unescape(m[1]!) in EN)) missing.push(m[1]!);
    }
    expect(missing).toEqual([]);
  });
});
