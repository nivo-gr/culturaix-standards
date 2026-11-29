// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// Every source file that ships must be listed in INVENTORY.lock (the approved file list + sha256):
// each relative import in src/ must resolve to an existing file, and that file must be listed.
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.ts') ? [path.join(dir, d.name)] : [],
  );
}

function resolveImport(from: string, spec: string): string | null {
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [`${base}.ts`, path.join(base, 'index.ts'), base]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

const rel = (abs: string) => path.relative(ROOT, abs).split(path.sep).join('/');
const lockPaths = new Set(
  fs.readFileSync(path.join(ROOT, 'INVENTORY.lock'), 'utf8')
    .split('\n')
    .filter((l) => l && !l.startsWith('#'))
    .map((l) => l.replace(/^[0-9a-f]{64} {2}/, '')),
);
const listed = (file: string) => lockPaths.has(file);

describe('INVENTORY.lock', () => {
  const files = walk(SRC);

  it('finds the source files', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it.each(files.map(rel))('%s: every relative import resolves to a file listed in INVENTORY.lock', (file) => {
    const abs = path.join(ROOT, file);
    const text = fs.readFileSync(abs, 'utf8');
    const specs = [...text.matchAll(/(?:import|export)[^'"]*?from\s+['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of specs) {
      const target = resolveImport(abs, spec);
      expect(`${file} → ${spec}: ${target ? 'resolves' : 'MISSING'}`).toBe(`${file} → ${spec}: resolves`);
      const t = rel(target as string);
      expect(`${t}: ${listed(t) ? 'listed' : 'NOT in INVENTORY.lock'}`).toBe(`${t}: listed`);
    }
    expect(`${file}: ${listed(file) ? 'listed' : 'NOT in INVENTORY.lock'}`).toBe(`${file}: listed`);
  });
});
