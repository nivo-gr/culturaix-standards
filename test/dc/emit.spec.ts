// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import { XMLParser } from 'fast-xml-parser';
import { toDublinCore, toDublinCoreElements } from '../../src';
import { FIXTURE_NAMES, INSTITUTION, loadRecord } from '../fixtures';

describe('toDublinCoreElements / toDublinCore', () => {
  it.each(FIXTURE_NAMES)('%s: snapshot of the elements and the full document', (name) => {
    const r = loadRecord(name);
    const elements = toDublinCoreElements(r, INSTITUTION);
    const doc = toDublinCore(r, INSTITUTION);
    expect(elements).not.toMatch(/undefined|null|NaN/);
    expect(doc).toContain(elements);
    expect(() => new XMLParser().parse(doc, true)).not.toThrow();
    expect(elements).toMatchSnapshot('elements');
    expect(doc).toMatchSnapshot('document');
  });

  it('full record: the eight dc elements in order', () => {
    expect(toDublinCoreElements(loadRecord('a-full'), INSTITUTION)).toBe(
      [
        '<dc:title>Συνθετικός αμφορέας</dc:title>',
        '<dc:identifier>DEMO-0001</dc:identifier>',
        '<dc:type>Κεραμική</dc:type>',
        '<dc:description>Επινοημένο τεκμήριο για δοκιμές.</dc:description>',
        '<dc:date>περ. 1890-1900</dc:date>',
        '<dc:rights>CC-BY-4.0</dc:rights>',
        '<dc:source>Μουσείο Επίδειξης</dc:source>',
        '<dc:language>el</dc:language>',
      ].join('\n          '),
    );
  });

  it('English-only: falls back to English title/description, objectType for dc:type', () => {
    const xml = toDublinCoreElements(loadRecord('b-english-only'), INSTITUTION);
    expect(xml).toContain('<dc:title>English-only print</dc:title>');
    expect(xml).toContain('<dc:type>print</dc:type>');
    expect(xml).toContain('<dc:description>A description in English only.</dc:description>');
  });

  it('full document has the oai_dc root and namespaces', () => {
    const doc = toDublinCore(loadRecord('c-nearly-empty'), { name: { en: 'Demo Museum' } });
    expect(doc.startsWith('<oai_dc:dc xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/"')).toBe(true);
    expect(doc).toContain('xmlns:dc="http://purl.org/dc/elements/1.1/"');
    expect(doc).toContain('<dc:source>Demo Museum</dc:source>');
    expect(doc.endsWith('</oai_dc:dc>')).toBe(true);
  });
});
