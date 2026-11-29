// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// `npm run test:xsd`: validates the exporters' output against the official schemas, offline
// (xmllint --nonet + XML catalog). Every record is synthetic ("Demo Museum").
// Skips with a message when xmllint, the GML schemas (LIDO), the oai_dc schemas (Dublin Core) or
// CDWA_LITE_XSD (CDWA Lite) are missing.

import { spawnSync } from 'child_process';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { toCdwaLite, toDublinCore, toLido } from '../../src';
import { FIXTURE_NAMES, INSTITUTION, loadRecord } from '../fixtures';

const HERE = __dirname;
const LIDO_DIR = path.join(HERE, 'lido-1.0');
const DC_DIR = path.join(HERE, 'oai_dc');
const GML_ENTRY = path.join(LIDO_DIR, 'schemas.opengis.net/gml/3.1.1/base/feature.xsd');
const DC_ENTRY = path.join(DC_DIR, 'www.openarchives.org/OAI/2.0/oai_dc.xsd');
const CDWA_XSD = process.env.CDWA_LITE_XSD;

function findXmllint(): string | null {
  const r = spawnSync('xmllint', ['--version'], { encoding: 'utf8' });
  return r.status === 0 ? 'xmllint' : null;
}
const XMLLINT = findXmllint();
const HAS_GML = fs.existsSync(GML_ENTRY);
const HAS_OAI_DC = fs.existsSync(DC_ENTRY);

/* eslint-disable no-console */
if (!XMLLINT) console.warn('test:xsd: xmllint not found — ALL XSD validation SKIPPED (install libxml2 / libxml2-utils).');
else if (!HAS_GML) console.warn('test:xsd: GML 3.1.1 schemas not present — LIDO validation SKIPPED. Run test/xsd/fetch-ogc-gml.sh once (see test/xsd/README.md).');
if (XMLLINT && !HAS_OAI_DC) console.warn('test:xsd: oai_dc schemas not present — Dublin Core validation SKIPPED. Run test/xsd/fetch-oai-dc.sh once (see test/xsd/README.md).');
if (XMLLINT && !CDWA_XSD) console.warn('test:xsd: CDWA_LITE_XSD not set — CDWA Lite validation SKIPPED (the Getty XSD is not redistributable; see test/xsd/README.md).');
/* eslint-enable no-console */

function validate(cwd: string, schema: string, catalog: string | null, xml: string): { ok: boolean; errors: string } {
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (catalog) env.XML_CATALOG_FILES = catalog;
  else delete env.XML_CATALOG_FILES;
  const args = ['--noout', '--nonet', ...(catalog ? ['--catalogs'] : []), '--schema', schema, '-'];
  const r = spawnSync(XMLLINT as string, args, { cwd, input: xml, encoding: 'utf8', env });
  // Keep only real problems, not the expected "skipping import" schema warnings.
  const errors = (r.stderr || '')
    .split('\n')
    .filter((l) => /error|fails to validate|failed to compile/i.test(l))
    .join('\n');
  return { ok: r.status === 0, errors };
}

const xmlDecl = '<?xml version="1.0" encoding="UTF-8"?>\n';
const wrapLido = (records: string[]) =>
  `${xmlDecl}<lido:lidoWrap xmlns:lido="http://www.lido-schema.org">\n${records.join('\n')}\n</lido:lidoWrap>\n`;

describe('pinned schema files', () => {
  it('every file listed in SHA256SUMS matches its hash', () => {
    const lines = fs.readFileSync(path.join(HERE, 'SHA256SUMS'), 'utf8').trim().split('\n');
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) {
      const [hash, rel] = line.split(/\s+/);
      const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(HERE, rel))).digest('hex');
      expect(`${rel} ${actual}`).toBe(`${rel} ${hash}`);
    }
  });

  (HAS_GML ? it : it.skip)('fetched GML files match SHA256SUMS.ogc', () => {
    for (const line of fs.readFileSync(path.join(HERE, 'SHA256SUMS.ogc'), 'utf8').trim().split('\n')) {
      const [hash, rel] = line.split(/\s+/);
      const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(HERE, rel))).digest('hex');
      expect(`${rel} ${actual}`).toBe(`${rel} ${hash}`);
    }
  });

  (HAS_OAI_DC ? it : it.skip)('fetched oai_dc files match SHA256SUMS.oai-dc', () => {
    for (const line of fs.readFileSync(path.join(HERE, 'SHA256SUMS.oai-dc'), 'utf8').trim().split('\n')) {
      const [hash, rel] = line.split(/\s+/);
      const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(HERE, rel))).digest('hex');
      expect(`${rel} ${actual}`).toBe(`${rel} ${hash}`);
    }
  });
});

(XMLLINT && HAS_GML ? describe : describe.skip)('toLido — LIDO 1.0 XSD', () => {
  const catalog = path.join(LIDO_DIR, 'catalog.xml');

  it('sanity: the schema set compiles and rejects an invalid record', () => {
    const bad = validate(LIDO_DIR, 'lido-offline.xsd', catalog, wrapLido(['<lido:lido><lido:nope/></lido:lido>']));
    expect(bad.ok).toBe(false);
    expect(bad.errors).not.toMatch(/failed to compile/);
  });

  it.each(FIXTURE_NAMES)('%s is valid', (name) => {
    const res = validate(LIDO_DIR, 'lido-offline.xsd', catalog, wrapLido([toLido(loadRecord(name), INSTITUTION)]));
    expect(res.errors).toBe('');
    expect(res.ok).toBe(true);
  });

  it('all fixtures in one lidoWrap are valid', () => {
    const res = validate(LIDO_DIR, 'lido-offline.xsd', catalog, wrapLido(FIXTURE_NAMES.map((n) => toLido(loadRecord(n), INSTITUTION))));
    expect(res.errors).toBe('');
    expect(res.ok).toBe(true);
  });
});

(XMLLINT && HAS_OAI_DC ? describe : describe.skip)('toDublinCore — oai_dc XSD', () => {
  const catalog = path.join(DC_DIR, 'catalog.xml');
  const schema = 'www.openarchives.org/OAI/2.0/oai_dc.xsd';

  it('sanity: the schema set compiles and rejects an invalid document', () => {
    const bad = validate(
      DC_DIR,
      schema,
      catalog,
      `${xmlDecl}<oai_dc:dc xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:nope/></oai_dc:dc>`,
    );
    expect(bad.ok).toBe(false);
    expect(bad.errors).not.toMatch(/failed to compile/);
  });

  it.each(FIXTURE_NAMES)('%s is valid', (name) => {
    const res = validate(DC_DIR, schema, catalog, xmlDecl + toDublinCore(loadRecord(name), INSTITUTION));
    expect(res.errors).toBe('');
    expect(res.ok).toBe(true);
  });
});

(XMLLINT && CDWA_XSD ? describe : describe.skip)('toCdwaLite — CDWA Lite 1.1 XSD (local copy via CDWA_LITE_XSD)', () => {
  it.each(FIXTURE_NAMES)('%s is valid', (name) => {
    const xsd = path.resolve(CDWA_XSD as string);
    const res = validate(path.dirname(xsd), xsd, null, xmlDecl + toCdwaLite(loadRecord(name), INSTITUTION));
    expect(res.errors).toBe('');
    expect(res.ok).toBe(true);
  });
});
