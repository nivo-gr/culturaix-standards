// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import { XMLParser } from 'fast-xml-parser';
import { toCdwaLite } from '../../src';
import type { ObjectRecord } from '../../src';
import { escapeCdwa } from '../../src/xml/escape-cdwa';
import { FIXTURE_NAMES, INSTITUTION, loadRecord } from '../fixtures';

describe('toCdwaLite', () => {
  it.each(FIXTURE_NAMES)('%s: snapshot, well-formed, no undefined/null text', (name) => {
    const xml = toCdwaLite(loadRecord(name), INSTITUTION);
    expect(() => new XMLParser({ ignoreAttributes: false }).parse(xml, true)).not.toThrow();
    expect(xml).not.toMatch(/undefined|null|NaN|\[object Object\]/);
    expect(xml).toMatchSnapshot();
  });

  it('escapeCdwa also escapes the apostrophe and keeps 0/false as text', () => {
    expect(escapeCdwa('a&<>"\'')).toBe('a&amp;&lt;&gt;&quot;&apos;');
    expect(escapeCdwa(0)).toBe('0');
    expect(escapeCdwa(false)).toBe('false');
    expect(escapeCdwa(undefined)).toBe('');
    expect(escapeCdwa(null)).toBe('');
  });

  it('full record: creators, measurements, materials, resources', () => {
    const xml = toCdwaLite(loadRecord('a-full'), INSTITUTION);
    expect(xml).toContain('<cdwalite:displayCreator>Δοκιμαστικός Κεραμέας, Demo Workshop</cdwalite:displayCreator>');
    expect(xml).toContain('<cdwalite:roleCreator>εκτελεστής</cdwalite:roleCreator>');
    expect(xml).toContain('<cdwalite:measurementsSet cdwalite:unit="cm" cdwalite:type="height" cdwalite:value="42"/>');
    // the unparsed import text "30 εκ." is display text only, never an indexing measurementsSet
    expect(xml).not.toContain('cdwalite:value="30 εκ."');
    expect(xml).toContain('<cdwalite:measurementsSet cdwalite:unit="cm" cdwalite:type="diameter" cdwalite:value="28.5"/>');
    expect(xml).toContain('<cdwalite:displayMaterialsTech>πηλός, χρώμα, τροχήλατο, ερυθρόμορφη</cdwalite:displayMaterialsTech>');
    expect(xml).toContain('<cdwalite:linkResource cdwalite:type="3d_master" cdwalite:formatResource="model/gltf-binary">https://demo.example.org/api/v1/media-public/demo-museum/med-0002</cdwalite:linkResource>');
    expect(xml).toContain('<cdwalite:recordMetadataDate cdwalite:type="modified">2026-01-15T09:30:00.000Z</cdwalite:recordMetadataDate>');
  });

  it('nearly empty record: unknown creator, empty title and dates, no modified date', () => {
    const xml = toCdwaLite(loadRecord('c-nearly-empty'), INSTITUTION);
    expect(xml).toContain('<cdwalite:displayCreator>Άγνωστος</cdwalite:displayCreator>');
    expect(xml).toContain('<cdwalite:title></cdwalite:title>');
    expect(xml).toContain('<cdwalite:earliestDate></cdwalite:earliestDate>');
    expect(xml).not.toContain('recordMetadataDate');
    expect(xml).not.toContain('recordInfoWrap');
    expect(xml).not.toContain('<cdwalite:resourceWrap>');
  });

  it('plain-text dimensions are kept untrimmed; latest falls back to earliest', () => {
    const xml = toCdwaLite(loadRecord('e-dimension-text'), INSTITUTION);
    expect(xml).toContain('<cdwalite:displayMeasurements>  ύψος 30 εκ. &amp; πλάτος 20 εκ.  ; length: 40; 5 cm; depth: 3 εκ.; βάρος 2 κιλά</cdwalite:displayMeasurements>');
    expect(xml).toContain('<cdwalite:latestDate>1820</cdwalite:latestDate>');
  });

  it('BC bounds as numbers', () => {
    const xml = toCdwaLite(loadRecord('f-bc-bounds'), INSTITUTION);
    expect(xml).toContain('<cdwalite:earliestDate>-480</cdwalite:earliestDate>');
    expect(xml).toContain('<cdwalite:latestDate>-470</cdwalite:latestDate>');
  });

  it('modifiedAt absent or invalid: no recordInfoWrap; valid: the ISO date', () => {
    for (const name of ['c-nearly-empty', 'e-dimension-text', 'i-place-languages'] as const) {
      const xml = toCdwaLite(loadRecord(name), INSTITUTION);
      expect(xml).not.toContain('recordMetadataDate');
      expect(xml).toMatch(/<\/cdwalite:recordSource>\s*<\/cdwalite:recordWrap>/);
    }
    expect(toCdwaLite(loadRecord('a-full'), INSTITUTION)).toMatch(/<cdwalite:recordInfoWrap>\s*<cdwalite:recordMetadataDate cdwalite:type="modified">2026-01-15T09:30:00.000Z<\/cdwalite:recordMetadataDate>\s*<\/cdwalite:recordInfoWrap>/);
  });

  it('full record: material / technique as cdwalite:type on indexingMaterialsTechSet', () => {
    const xml = toCdwaLite(loadRecord('a-full'), INSTITUTION);
    expect(xml).toMatch(/<cdwalite:indexingMaterialsTechSet cdwalite:type="material">\s*<cdwalite:termMaterialsTech>πηλός<\/cdwalite:termMaterialsTech>\s*<\/cdwalite:indexingMaterialsTechSet>/);
    expect(xml).toMatch(/<cdwalite:indexingMaterialsTechSet cdwalite:type="technique">\s*<cdwalite:termMaterialsTech>ερυθρόμορφη<\/cdwalite:termMaterialsTech>\s*<\/cdwalite:indexingMaterialsTechSet>/);
    expect(xml.match(/<cdwalite:indexingMaterialsTechSet cdwalite:type="material">/g)).toHaveLength(2);
    expect(xml.match(/<cdwalite:indexingMaterialsTechSet cdwalite:type="technique">/g)).toHaveLength(2);
    expect(xml).not.toContain('extentMaterialsTech');
  });

  it('incomplete measurements (no unit / no type / unparsed text) are display-only', () => {
    const xml = toCdwaLite(loadRecord('e-dimension-text'), INSTITUTION);
    expect(xml).not.toContain('cdwalite:measurementsSet');
    expect(xml).not.toContain('cdwalite:indexingMeasurementsWrap');
  });

  it('indexing measurementsSet only for complete pairs with a numeric value', () => {
    const xml = toCdwaLite(loadRecord('g-nameless-actor-forbidden-chars'), INSTITUTION);
    expect(xml).toContain('<cdwalite:displayMeasurements>width: 100 cm; height: 30 εκ. cm; depth: 12,5 cm</cdwalite:displayMeasurements>');
    expect(xml.match(/<cdwalite:measurementsSet /g)).toHaveLength(1);
    expect(xml).toContain('<cdwalite:measurementsSet cdwalite:unit="cm" cdwalite:type="depth" cdwalite:value="12,5"/>');
    expect(xml).not.toContain('cdwalite:value="100 cm"');
    expect(xml).not.toContain('cdwalite:value="30 εκ."');
  });

  it('nameless actors are skipped; forbidden characters dropped', () => {
    const xml = toCdwaLite(loadRecord('g-nameless-actor-forbidden-chars'), INSTITUTION);
    expect(xml).toContain('<cdwalite:displayCreator>Εργαστήριο Επίδειξης</cdwalite:displayCreator>');
    expect(xml).toContain('<cdwalite:title cdwalite:lang="el" cdwalite:pref="preferred">Ανώνυμος δημιουργός 😀</cdwalite:title>');
    expect(xml).toContain('<cdwalite:inscriptions>ΑΒΓ</cdwalite:inscriptions>');
    expect(xml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });

  describe('date bounds: absent means null / undefined / empty string, not falsy', () => {
    const dates = (earliestDate: unknown, latestDate: unknown) => {
      const r = { ...loadRecord('c-nearly-empty'), earliestDate, latestDate } as ObjectRecord;
      const xml = toCdwaLite(r, INSTITUTION);
      return {
        earliest: (xml.match(/<cdwalite:earliestDate>([^<]*)<\/cdwalite:earliestDate>/) as RegExpMatchArray)[1],
        latest: (xml.match(/<cdwalite:latestDate>([^<]*)<\/cdwalite:latestDate>/) as RegExpMatchArray)[1],
      };
    };

    it('numeric 0 is a real bound', () => {
      expect(dates(0, 0)).toEqual({ earliest: '0', latest: '0' });
      expect(dates(0, undefined)).toEqual({ earliest: '0', latest: '0' });
      expect(dates(-5, 0)).toEqual({ earliest: '-5', latest: '0' });
    });

    it("string '0' is a real bound", () => {
      expect(dates('0', '0')).toEqual({ earliest: '0', latest: '0' });
      expect(dates('0', null)).toEqual({ earliest: '0', latest: '0' });
    });

    it('earliest -1, latest 0 keeps latest 0 (fixture g)', () => {
      expect(dates(-1, 0)).toEqual({ earliest: '-1', latest: '0' });
      const xml = toCdwaLite(loadRecord('g-nameless-actor-forbidden-chars'), INSTITUTION);
      expect(xml).toContain('<cdwalite:latestDate>0</cdwalite:latestDate>');
    });

    it('earliest 0 only: latest falls back to 0 (fixture h)', () => {
      const xml = toCdwaLite(loadRecord('h-zero-year'), INSTITUTION);
      expect(xml).toContain('<cdwalite:earliestDate>0</cdwalite:earliestDate>');
      expect(xml).toContain('<cdwalite:latestDate>0</cdwalite:latestDate>');
    });

    it("null / undefined / '' are absent; latest falls back to earliest", () => {
      expect(dates('1820', '')).toEqual({ earliest: '1820', latest: '1820' });
      expect(dates('1820', null)).toEqual({ earliest: '1820', latest: '1820' });
      expect(dates(undefined, undefined)).toEqual({ earliest: '', latest: '' });
      expect(dates('', '1750')).toEqual({ earliest: '', latest: '1750' });
    });
  });

  it('special characters: apostrophe escaped as &apos;', () => {
    const xml = toCdwaLite(loadRecord('d-special-chars'), INSTITUTION);
    expect(xml).toContain('&apos;απόστροφος&apos; 🏛️🚢');
    expect(xml).toContain('<cdwalite:inscriptions>ΑΒΓ &amp; &lt;Δ&gt; &apos;ε&apos;</cdwalite:inscriptions>');
  });
});
