// SPDX-License-Identifier: GPL-3.0-or-later
// Không còn số phiên bản của khuôn dựng (0.2.x) trong file phát hành; launcher lấy số theo package.json.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const ver = JSON.parse(read('package.json')).version as string;
const num = (v: string) => v.split('.').map(Number).reduce((a, n, i) => a + n * 1000 ** (2 - i), 0);

describe('số phiên bản sót từ khuôn', () => {
  it('manifest của launcher không mang số phiên bản lạ; build.ps1 ghi số theo package.json', () => {
    const m = /<assemblyIdentity version="([\d.]+)" name="LaundryHoloAI\.Launcher"/.exec(read('launcher/app.manifest'));
    expect(m).not.toBeNull();
    expect(num(m![1]!.split('.').slice(0, 3).join('.'))).toBeLessThanOrEqual(num(ver));
    expect(read('launcher/build.ps1')).toMatch(/assemblyIdentity version=.*\$ver\.0/);
  });
  it('ví dụ ghim phiên bản ảnh Docker trong .env.example không vượt bản hiện tại', () => {
    const ex = [...read('deploy/.env.example').matchAll(/\b(\d+\.\d+(?:\.\d+)?)\b/g)].map((x) => x[1]!);
    for (const v of ex) expect(num(v.split('.').length === 2 ? `${v}.0` : v)).toBeLessThanOrEqual(num(ver));
  });
});
