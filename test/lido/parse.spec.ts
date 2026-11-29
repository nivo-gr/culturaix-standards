// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

/* eslint-disable @typescript-eslint/no-explicit-any */
import { XMLParser } from 'fast-xml-parser';
import { parseDateRange, parseLido, toLido } from '../../src';
import type { ObjectRecord } from '../../src';
import { planMeasurements } from '../../src/dimensions';
import { termList } from '../../src/cdwa-lite/emit';
import { stripXmlForbiddenChars } from '../../src/xml/chars';
import { FIXTURE_NAMES, INSTITUTION, loadRecord } from '../fixtures';

// Synthetic documents only ("Demo Museum", invented objects).
const NS = 'http://www.lido-schema.org/';
const NS_NO_SLASH = 'http://www.lido-schema.org';
const PREFIXES: Array<[string, string]> = [['lido', NS], ['x', NS], ['lido', NS_NO_SLASH], ['x', NS_NO_SLASH]];
const mappedOf = (xml: string | Buffer): any => parseLido(xml).rows[0].mapped;
const parseAny = (xml: string | Buffer): any => parseLido(xml);

function lidoDoc(p: string, ns: string, descInner: string, adminInner = ''): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<${p}:lidoWrap xmlns:${p}="${ns}">
  <${p}:lido>
    <${p}:lidoRecID ${p}:type="local">DEMO-1</${p}:lidoRecID>
    <${p}:descriptiveMetadata xml:lang="el">${descInner}
    </${p}:descriptiveMetadata>
    <${p}:administrativeMetadata xml:lang="el">${adminInner}
    </${p}:administrativeMetadata>
  </${p}:lido>
</${p}:lidoWrap>`;
}

function lidoRecord(idno: string, title: string): string {
  return `  <lido:lido>
    <lido:lidoRecID lido:type="local">${idno}</lido:lidoRecID>
    <lido:descriptiveMetadata xml:lang="el">
      <lido:objectIdentificationWrap>
        <lido:titleWrap>
          <lido:titleSet>
            <lido:appellationValue xml:lang="el">${title}</lido:appellationValue>
          </lido:titleSet>
        </lido:titleWrap>
      </lido:objectIdentificationWrap>
    </lido:descriptiveMetadata>
  </lido:lido>`;
}

describe('parseLido — documents from other systems (Review Focus 3)', () => {
  const single = (open: string, p: string, close: string) => `${open}
  <${p}lidoRecID>DEMO-9</${p}lidoRecID>
  <${p}descriptiveMetadata xml:lang="el">
    <${p}objectIdentificationWrap><${p}titleWrap><${p}titleSet>
      <${p}appellationValue xml:lang="el">Τίτλος δείγματος</${p}appellationValue>
    </${p}titleSet></${p}titleWrap></${p}objectIdentificationWrap>
  </${p}descriptiveMetadata>
${close}`;

  it.each([
    ['lido: prefix, namespace without slash', single(`<lido:lido xmlns:lido="${NS_NO_SLASH}">`, 'lido:', '</lido:lido>')],
    ['lido: prefix, namespace with slash', single(`<lido:lido xmlns:lido="${NS}">`, 'lido:', '</lido:lido>')],
    ['other prefix (ns0:)', single(`<ns0:lido xmlns:ns0="${NS_NO_SLASH}">`, 'ns0:', '</ns0:lido>')],
    ['default namespace, no prefix', single(`<lido xmlns="${NS_NO_SLASH}">`, '', '</lido>')],
    ['XML declaration + BOM', '﻿<?xml version="1.0" encoding="UTF-8"?>\n' + single(`<l:lido xmlns:l="${NS}">`, 'l:', '</l:lido>')],
    ['BOM without declaration', '﻿' + single(`<lido:lido xmlns:lido="${NS_NO_SLASH}">`, 'lido:', '</lido:lido>')],
  ])('a single record (not a list): %s', (_label, xml) => {
    for (const input of [xml, Buffer.from(xml, 'utf8')]) {
      const r = parseLido(input);
      expect(r.errors).toEqual([]);
      expect(r.total).toBe(1);
      expect(r.rows[0].raw).toEqual({ lido_id: 'DEMO-9', title: 'Τίτλος δείγματος' });
      expect((r.rows[0].mapped as any).labels).toEqual({ el: 'Τίτλος δείγματος' });
    }
  });

  it('malformed XML → no rows and a parse error, never throws', () => {
    const r = parseLido('<lido:lido xmlns:lido="x"><broken');
    expect(r.rows).toEqual([]);
    expect(r.total).toBe(0);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^XML parse error: /);
  });

  it('no lido element → "No lido:lido elements found"', () => {
    expect(parseLido('<root><other/></root>')).toEqual({ format: 'lido', rows: [], headers: [], total: 0, errors: ['No lido:lido elements found'] });
  });

  it('headers and format', () => {
    const r = parseLido(single(`<lido:lido xmlns:lido="${NS}">`, 'lido:', '</lido:lido>'));
    expect(r.format).toBe('lido');
    expect(r.headers).toEqual(['lido_id', 'title', 'type', 'date', 'actor']);
    expect(r.rows[0].line).toBe(1);
  });
});

describe('parseLido — lidoWrap / namespace handling', () => {
  it('parses a single record wrapped in <lidoWrap xmlns:lido> as exactly one record', () => {
    // xmlns:lido on the wrapper must NOT be mistaken for a <lido:lido> element (phantom record).
    const r = parseLido(`<?xml version="1.0" encoding="UTF-8"?>
<lido:lidoWrap xmlns:lido="${NS}">
${lidoRecord('OBJ-1', 'Title One')}
</lido:lidoWrap>`);
    expect(r.total).toBe(1);
    expect(r.format).toBe('lido');
    expect(r.rows.map((row) => row.raw.lido_id)).toEqual(['OBJ-1']);
  });

  it('parses multiple records in a lidoWrap without phantom nodes', () => {
    const r = parseLido(`<?xml version="1.0" encoding="UTF-8"?>
<lido:lidoWrap xmlns:lido="${NS}">
${lidoRecord('OBJ-1', 'Title One')}
${lidoRecord('OBJ-2', 'Title Two')}
</lido:lidoWrap>`);
    expect(r.total).toBe(2);
    expect(r.rows.map((row) => row.raw.lido_id).sort()).toEqual(['OBJ-1', 'OBJ-2']);
    expect(r.rows.map((row) => row.line)).toEqual([1, 2]);
  });

  it('still parses a bare <lido:lido xmlns:lido> (export shape) as one record', () => {
    const r = parseLido(`<?xml version="1.0" encoding="UTF-8"?>
<lido:lido xmlns:lido="${NS}">
  <lido:lidoRecID lido:type="local">OBJ-9</lido:lidoRecID>
</lido:lido>`);
    expect(r.total).toBe(1);
    expect(r.rows[0].raw.lido_id).toBe('OBJ-9');
  });
});

describe('eventPlace parsing', () => {
  const lidoWithPlace = (placeIdLine: string) => `<?xml version="1.0" encoding="UTF-8"?>
<lido:lido xmlns:lido="${NS}">
  <lido:lidoRecID lido:type="local">PLACE-TEST-1</lido:lidoRecID>
  <lido:descriptiveMetadata xml:lang="el">
    <lido:eventWrap>
      <lido:eventSet>
        <lido:event>
          <lido:eventType><lido:term>Production</lido:term></lido:eventType>
          <lido:eventPlace>
            <lido:place>${placeIdLine}
              <lido:namePlaceSet>
                <lido:appellationValue xml:lang="el">Πόλη Δείγματος</lido:appellationValue>
              </lido:namePlaceSet>
            </lido:place>
          </lido:eventPlace>
        </lido:event>
      </lido:eventSet>
    </lido:eventWrap>
  </lido:descriptiveMetadata>
</lido:lido>`;

  it('captures place name, lang, and placeID into production.place', () => {
    const m = mappedOf(lidoWithPlace(
      '\n              <lido:placeID lido:type="URI" lido:source="TGN">http://vocab.getty.edu/tgn/0000001</lido:placeID>',
    ));
    expect(m.production.place).toEqual({ name: 'Πόλη Δείγματος', lang: 'el', placeID: 'http://vocab.getty.edu/tgn/0000001' });
  });

  it('leaves placeID undefined when absent', () => {
    const place = mappedOf(lidoWithPlace('')).production.place;
    expect(place.name).toBe('Πόλη Δείγματος');
    expect(place.lang).toBe('el');
    expect(place.placeID).toBeUndefined();
  });
});

describe('eventDate displayDate → parsed bounds', () => {
  const lidoWithDate = (dateInner: string) => `<?xml version="1.0" encoding="UTF-8"?>
<lido:lido xmlns:lido="${NS}">
  <lido:lidoRecID lido:type="local">DATE-TEST-1</lido:lidoRecID>
  <lido:descriptiveMetadata xml:lang="el">
    <lido:eventWrap>
      <lido:eventSet>
        <lido:event>
          <lido:eventType><lido:term>Production</lido:term></lido:eventType>
          <lido:eventDate>${dateInner}</lido:eventDate>
        </lido:event>
      </lido:eventSet>
    </lido:eventWrap>
  </lido:descriptiveMetadata>
</lido:lido>`;
  const prodOf = (inner: string) => mappedOf(lidoWithDate(inner)).production;

  it('fills earliest/latest by parsing displayDate when explicit bounds are absent', () => {
    const prod = prodOf('<lido:displayDate>1850</lido:displayDate>');
    expect(prod.date_display).toBe('1850');
    expect(prod.date_earliest).toBe('1850-01-01');
    expect(prod.date_latest).toBe('1850-12-31');
  });

  it.each([
    ['19ος αι.', '1800-01-01', '1899-12-31'],
    ['αρχές 19ου αι.', '1800-01-01', '1899-12-31'],
    ['480 π.Χ.', '-480-01-01', '-480-12-31'],
    ['5ος αι. π.Χ.', '-500-01-01', '-401-12-31'],
    ['5ος αιώνας π.Χ.', '-500-01-01', '-401-12-31'],
  ])('displayDate %s → %s … %s', (d, e, l) => {
    const prod = prodOf(`<lido:displayDate>${d}</lido:displayDate>`);
    expect([prod.date_earliest, prod.date_latest]).toEqual([e, l]);
  });

  it.each([
    ['480–450 π.Χ.', '-480-01-01', '-450-12-31'],
    ['6ος–5ος αι. π.Χ.', '-600-01-01', '-401-12-31'],
    ['18ος–19ος αι.', '1700-01-01', '1899-12-31'],
  ])('a range displayDate %s is read whole → %s … %s', (d, e, l) => {
    const prod = prodOf(`<lido:displayDate>${d}</lido:displayDate>`);
    expect([prod.date_earliest, prod.date_latest]).toEqual([e, l]);
  });

  it.each(['100 π.Χ. – 100 μ.Χ.', '6ος–5ος αι. π.Χ. – 1ος αι. μ.Χ.', '480–450 π.Χ. και 300 π.Χ.'])(
    'an unclear compound displayDate gives no bounds (never one end of it): %s',
    (d) => {
      const prod = prodOf(`<lido:displayDate>${d}</lido:displayDate>`);
      expect(prod.date_display).toBe(d);
      expect(prod.date_earliest).toBeUndefined();
      expect(prod.date_latest).toBeUndefined();
    },
  );

  it('descriptive words around a complete range are allowed', () => {
    const prod = prodOf('<lido:displayDate>ύστερη αρχαϊκή, 6ος–5ος αιώνας π.Χ. (;)</lido:displayDate>');
    expect([prod.date_earliest, prod.date_latest]).toEqual(['-600-01-01', '-401-12-31']);
  });

  it('does NOT blend: one explicit bound present → missing bound stays unfilled', () => {
    const prod = prodOf('<lido:displayDate>1850</lido:displayDate><lido:date><lido:earliestDate>1800</lido:earliestDate></lido:date>');
    expect(prod.date_earliest).toBe('1800');
    expect(prod.date_latest).toBeUndefined();
  });

  it('leaves both bounds undefined when the displayDate is unparseable', () => {
    const prod = prodOf('<lido:displayDate>αδιάγνωστο</lido:displayDate>');
    expect(prod.date_display).toBe('αδιάγνωστο');
    expect(prod.date_earliest).toBeUndefined();
    expect(prod.date_latest).toBeUndefined();
  });

  it('keeps explicit LIDO earliest/latest, ignoring the displayDate parse', () => {
    const prod = prodOf('<lido:displayDate>circa 1810</lido:displayDate><lido:date><lido:earliestDate>1800</lido:earliestDate><lido:latestDate>1820</lido:latestDate></lido:date>');
    expect(prod.date_earliest).toBe('1800');
    expect(prod.date_latest).toBe('1820');
    expect(prod.date_display).toBe('circa 1810');
  });
});

describe('rightsHolder', () => {
  it('reads the holder name from rightsHolder > legalBodyName > appellationValue', () => {
    const m = mappedOf(lidoDoc('lido', NS, '', `
      <lido:rightsWorkWrap>
        <lido:rightsWorkSet>
          <lido:rightsType><lido:term>Copyright</lido:term></lido:rightsType>
          <lido:rightsHolder>
            <lido:legalBodyName>
              <lido:appellationValue>Demo Museum</lido:appellationValue>
            </lido:legalBodyName>
          </lido:rightsHolder>
        </lido:rightsWorkSet>
      </lido:rightsWorkWrap>`));
    expect(m.rights).toEqual({ type: 'Copyright', holder: 'Demo Museum' });
  });

  it('picks the preferred holder appellation', () => {
    const m = mappedOf(lidoDoc('lido', NS, '', `
      <lido:rightsWorkWrap>
        <lido:rightsWorkSet>
          <lido:rightsHolder>
            <lido:legalBodyName>
              <lido:appellationValue xml:lang="en">Demo Museum</lido:appellationValue>
              <lido:appellationValue xml:lang="el" lido:pref="preferred">Μουσείο Δείγματος</lido:appellationValue>
            </lido:legalBodyName>
          </lido:rightsHolder>
        </lido:rightsWorkSet>
      </lido:rightsWorkWrap>`));
    expect(m.rights.holder).toBe('Μουσείο Δείγματος');
  });
});

describe('pref="preferred" is found whatever the namespace prefix', () => {
  const doc = (p: string, ns: string) => lidoDoc(p, ns, `
      <${p}:eventWrap>
        <${p}:eventSet>
          <${p}:event>
            <${p}:eventType><${p}:term>Production</${p}:term></${p}:eventType>
            <${p}:eventPlace>
              <${p}:place>
                <${p}:namePlaceSet>
                  <${p}:appellationValue xml:lang="en">Demo Town</${p}:appellationValue>
                  <${p}:appellationValue xml:lang="el" ${p}:pref="preferred">Πόλη Δείγματος</${p}:appellationValue>
                </${p}:namePlaceSet>
              </${p}:place>
            </${p}:eventPlace>
          </${p}:event>
        </${p}:eventSet>
      </${p}:eventWrap>`, `
      <${p}:recordWrap>
        <${p}:recordSource>
          <${p}:legalBodyName>
            <${p}:appellationValue xml:lang="en">Demo Museum</${p}:appellationValue>
            <${p}:appellationValue xml:lang="el" ${p}:pref="preferred">Μουσείο Δείγματος</${p}:appellationValue>
          </${p}:legalBodyName>
        </${p}:recordSource>
      </${p}:recordWrap>`);

  it.each(PREFIXES)('prefix %s:, namespace %s → Greek preferred appellation chosen', (p, ns) => {
    const m = mappedOf(doc(p, ns));
    expect(m.repository).toEqual(expect.objectContaining({ name: 'Μουσείο Δείγματος', lang: 'el' }));
    expect(m.production.place).toEqual(expect.objectContaining({ name: 'Πόλη Δείγματος', lang: 'el' }));
  });
});

describe('title per language = the preferred one', () => {
  const titles = (p: string, ns: string, inner: string) => lidoDoc(p, ns, `
      <${p}:objectIdentificationWrap>
        <${p}:titleWrap>${inner}
        </${p}:titleWrap>
      </${p}:objectIdentificationWrap>`);

  it.each(PREFIXES)('prefix %s:, namespace %s → preferred second title wins in labels and raw.title', (p, ns) => {
    const row = parseLido(titles(p, ns, `
          <${p}:titleSet>
            <${p}:appellationValue xml:lang="en">Demo vase (alternative)</${p}:appellationValue>
            <${p}:appellationValue xml:lang="el">Αγγείο (εναλλακτικός)</${p}:appellationValue>
          </${p}:titleSet>
          <${p}:titleSet>
            <${p}:appellationValue xml:lang="el" ${p}:pref="preferred">Αγγείο δείγματος</${p}:appellationValue>
            <${p}:appellationValue xml:lang="en" ${p}:pref="preferred">Demo vase</${p}:appellationValue>
          </${p}:titleSet>`)).rows[0];
    expect((row.mapped as any).labels).toEqual({ el: 'Αγγείο δείγματος', en: 'Demo vase' });
    expect(row.raw.title).toBe('Αγγείο δείγματος');
  });

  it('without any preferred flag the first non-empty title per language is kept', () => {
    const row = parseLido(titles('lido', NS, `
          <lido:titleSet>
            <lido:appellationValue xml:lang="el"></lido:appellationValue>
            <lido:appellationValue xml:lang="el">Πρώτος</lido:appellationValue>
            <lido:appellationValue xml:lang="el">Δεύτερος</lido:appellationValue>
          </lido:titleSet>`)).rows[0];
    expect((row.mapped as any).labels).toEqual({ el: 'Πρώτος' });
    expect(row.raw.title).toBe('Πρώτος');
  });
});

describe('display-only measurements', () => {
  it('toLido → parseLido keeps structured measurements and display-only texts, inventing no type or unit', () => {
    const rec: ObjectRecord = {
      id: 'DEMO-M1',
      title: { el: 'Εργαλείο δείγματος' },
      modifiedAt: '2026-01-15T09:30:00.000Z',
      dimensions: [
        { type: 'height', unit: 'cm', value: 30 }, // complete → structured
        { type: 'length', value: '40' }, // no unit → display only
        { dimensions_depth: [{ lang: 'el', text: '3 εκ.' }] }, // import shape → display only
      ],
    };
    const xml = toLido(rec, INSTITUTION);
    expect(xml).toContain('displayObjectMeasurements'); // precondition
    const m = mappedOf(xml);
    expect(m.measurements).toEqual([{ type: 'height', value: '30', unit: 'cm' }]);
    expect(m.measurements_display).toEqual(['length: 40', 'depth: 3 εκ.']);
  });

  it.each(PREFIXES)('third-party set with only displayObjectMeasurements (prefix %s:, ns %s)', (p, ns) => {
    const m = mappedOf(lidoDoc(p, ns, `
      <${p}:objectIdentificationWrap>
        <${p}:objectMeasurementsWrap>
          <${p}:objectMeasurementsSet>
            <${p}:displayObjectMeasurements>ύψος 12 εκ.</${p}:displayObjectMeasurements>
          </${p}:objectMeasurementsSet>
        </${p}:objectMeasurementsWrap>
      </${p}:objectIdentificationWrap>`));
    expect(m.measurements).toEqual([]);
    expect(m.measurements_display).toEqual(['ύψος 12 εκ.']);
  });

  it('a record without any measurement text has an empty measurements_display', () => {
    expect(mappedOf(lidoDoc('lido', NS, '')).measurements_display).toEqual([]);
  });
});

describe('lexical text is preserved', () => {
  const withDisplays = (p: string, ns: string, texts: string[], attrs = '') => lidoDoc(p, ns, `
      <${p}:objectIdentificationWrap>
        <${p}:objectMeasurementsWrap>${texts.map((t) => `
          <${p}:objectMeasurementsSet>
            <${p}:displayObjectMeasurements${attrs}>${t}</${p}:displayObjectMeasurements>
          </${p}:objectMeasurementsSet>`).join('')}
        </${p}:objectMeasurementsWrap>
      </${p}:objectIdentificationWrap>`);
  const TEXTS = ['0', '3.00', '007', '12,5 εκ.', 'true', '1e3'];

  it.each(PREFIXES)('display measurements (prefix %s:, namespace %s) kept verbatim', (p, ns) => {
    expect(mappedOf(withDisplays(p, ns, TEXTS)).measurements_display).toEqual(TEXTS);
  });

  it('also when the element carries xml:lang', () => {
    expect(mappedOf(withDisplays('lido', NS, TEXTS, ' xml:lang="el"')).measurements_display).toEqual(TEXTS);
  });

  it('an attribute-less title "0" is kept as "0"', () => {
    const row = parseLido(lidoDoc('lido', NS, `
      <lido:objectIdentificationWrap>
        <lido:titleWrap><lido:titleSet>
          <lido:appellationValue>0</lido:appellationValue>
        </lido:titleSet></lido:titleWrap>
      </lido:objectIdentificationWrap>`)).rows[0];
    expect((row.mapped as any).labels).toEqual({ el: '0' }); // inherited from descriptiveMetadata xml:lang="el"
    expect(row.raw.title).toBe('0');
  });

  const everyElement = (p: string, ns: string) => `<?xml version="1.0" encoding="UTF-8"?>
<${p}:lidoWrap xmlns:${p}="${ns}">
  <${p}:lido>
    <${p}:lidoRecID ${p}:type="local">007</${p}:lidoRecID>
    <${p}:descriptiveMetadata xml:lang="el">
      <${p}:objectIdentificationWrap>
        <${p}:titleWrap><${p}:titleSet>
          <${p}:appellationValue>1821</${p}:appellationValue>
        </${p}:titleSet></${p}:titleWrap>
        <${p}:objectMeasurementsWrap><${p}:objectMeasurementsSet><${p}:objectMeasurements><${p}:measurementsSet>
          <${p}:measurementType>height</${p}:measurementType>
          <${p}:measurementUnit>cm</${p}:measurementUnit>
          <${p}:measurementValue>3.00</${p}:measurementValue>
        </${p}:measurementsSet></${p}:objectMeasurements></${p}:objectMeasurementsSet></${p}:objectMeasurementsWrap>
      </${p}:objectIdentificationWrap>
      <${p}:eventWrap><${p}:eventSet><${p}:event>
        <${p}:eventType><${p}:term>Production</${p}:term></${p}:eventType>
        <${p}:eventDate><${p}:date><${p}:earliestDate>-0500</${p}:earliestDate><${p}:latestDate>1850</${p}:latestDate></${p}:date></${p}:eventDate>
      </${p}:event></${p}:eventSet></${p}:eventWrap>
    </${p}:descriptiveMetadata>
  </${p}:lido>
</${p}:lidoWrap>`;

  it.each(PREFIXES)('id, title, measurement value and dates (prefix %s:, namespace %s) kept verbatim', (p, ns) => {
    const row = parseLido(everyElement(p, ns)).rows[0];
    const m = row.mapped as any;
    expect(row.raw.lido_id).toBe('007');
    expect(m.external_ids).toEqual({ lido_id: '007' });
    expect(row.raw.title).toBe('1821');
    expect(m.labels).toEqual({ el: '1821' }); // inherited xml:lang
    expect(m.measurements).toEqual([{ type: 'height', value: '3.00', unit: 'cm' }]);
    expect(m.production.date_earliest).toBe('-0500');
    expect(m.production.date_latest).toBe('1850');
  });
});

describe('materials and techniques', () => {
  it.each(PREFIXES)('typed termMaterialsTech (prefix %s:, ns %s): type word or URI, any case; other types ignored', (p, ns) => {
    const m = mappedOf(lidoDoc(p, ns, `
      <${p}:eventWrap><${p}:eventSet><${p}:event>
        <${p}:eventType><${p}:term>Production</${p}:term></${p}:eventType>
        <${p}:eventMaterialsTech>
          <${p}:displayMaterialsTech>marble, carved</${p}:displayMaterialsTech>
          <${p}:materialsTech>
            <${p}:termMaterialsTech ${p}:type="http://terminology.lido-schema.org/termMaterialsTech_type/material">
              <${p}:term xml:lang="en">marble</${p}:term>
            </${p}:termMaterialsTech>
            <${p}:termMaterialsTech ${p}:type="Technique">
              <${p}:term xml:lang="en">carving</${p}:term>
            </${p}:termMaterialsTech>
            <${p}:termMaterialsTech ${p}:type="colour">
              <${p}:term>white</${p}:term>
            </${p}:termMaterialsTech>
          </${p}:materialsTech>
        </${p}:eventMaterialsTech>
      </${p}:event></${p}:eventSet></${p}:eventWrap>`));
    expect(m.materials).toEqual(['marble']);
    expect(m.techniques).toEqual(['carving']);
  });

  it('a record without materials has empty lists', () => {
    const m = mappedOf(lidoDoc('lido', NS, ''));
    expect(m.materials).toEqual([]);
    expect(m.techniques).toEqual([]);
  });
});

describe('well-formedness is checked before reading (XMLValidator)', () => {

  it.each([
    ['truncated document', `<lido:lido xmlns:lido="${NS}"><lido:lidoRecID>DEMO-T1</lido:lidoRecID>`, "XML parse error: Unclosed tag 'lido:lido'. (line 1)"],
    ['mismatched closing tag', `<lido:lido xmlns:lido="${NS}"><lido:lidoRecID>DEMO-T2</lido:recID></lido:lido>`,
      "XML parse error: Expected closing tag 'lido:lidoRecID' (opened in line 1, col 53) instead of closing tag 'lido:recID'. (line 1)"],
    ['two root elements', `<lido:lido xmlns:lido="${NS}"/><lido:lido xmlns:lido="${NS}"/>`,
      'XML parse error: a document must have exactly one root element'],
    ['two different root elements', `<lido:lido xmlns:lido="${NS}"/><other/>`,
      'XML parse error: a document must have exactly one root element'],
  ])('%s → document error, no rows', (_label, xml, error) => {
    expect(parseAny(Buffer.from(xml, 'utf8'))).toEqual({ format: 'lido', rows: [], headers: [], total: 0, errors: [error] });
  });

  it('empty input is a document error too', () => {
    expect(parseAny(Buffer.from('', 'utf8')).errors).toEqual(['XML parse error: Start tag expected. (line 1)']);
  });

  it('a well-formed document with a BOM is still read', () => {
    const r = parseAny(Buffer.from(`﻿<lido:lido xmlns:lido="${NS}"><lido:lidoRecID>DEMO-B</lido:lidoRecID></lido:lido>`, 'utf8'));
    expect(r.errors).toEqual([]);
    expect(r.rows[0].raw.lido_id).toBe('DEMO-B');
  });
});

describe('repeated descriptiveMetadata / administrativeMetadata blocks are all read', () => {
  const doc = (p: string, ns: string) => Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<${p}:lido xmlns:${p}="${ns}">
  <${p}:lidoRecID ${p}:type="local">DEMO-ML</${p}:lidoRecID>
  <${p}:descriptiveMetadata xml:lang="el">
    <${p}:objectClassificationWrap><${p}:objectWorkTypeWrap><${p}:objectWorkType>
      <${p}:term>αγγείο</${p}:term>
    </${p}:objectWorkType></${p}:objectWorkTypeWrap></${p}:objectClassificationWrap>
    <${p}:objectIdentificationWrap>
      <${p}:titleWrap><${p}:titleSet><${p}:appellationValue>Αγγείο δείγματος</${p}:appellationValue></${p}:titleSet></${p}:titleWrap>
      <${p}:objectDescriptionWrap><${p}:objectDescriptionSet>
        <${p}:descriptiveNoteValue>Ελληνική περιγραφή.</${p}:descriptiveNoteValue>
      </${p}:objectDescriptionSet></${p}:objectDescriptionWrap>
    </${p}:objectIdentificationWrap>
    <${p}:eventWrap><${p}:eventSet><${p}:event>
      <${p}:eventType><${p}:term>Παραγωγή</${p}:term></${p}:eventType>
      <${p}:eventActor><${p}:actorInRole><${p}:actor>
        <${p}:nameActorSet><${p}:appellationValue>Δοκιμαστικός Κεραμέας</${p}:appellationValue></${p}:nameActorSet>
      </${p}:actor></${p}:actorInRole></${p}:eventActor>
    </${p}:event></${p}:eventSet></${p}:eventWrap>
  </${p}:descriptiveMetadata>
  <${p}:descriptiveMetadata xml:lang="en">
    <${p}:objectClassificationWrap><${p}:objectWorkTypeWrap><${p}:objectWorkType>
      <${p}:term>vessel</${p}:term>
    </${p}:objectWorkType></${p}:objectWorkTypeWrap></${p}:objectClassificationWrap>
    <${p}:objectIdentificationWrap>
      <${p}:titleWrap><${p}:titleSet><${p}:appellationValue>Demo vessel</${p}:appellationValue></${p}:titleSet></${p}:titleWrap>
      <${p}:objectDescriptionWrap><${p}:objectDescriptionSet>
        <${p}:descriptiveNoteValue>English description.</${p}:descriptiveNoteValue>
      </${p}:objectDescriptionSet></${p}:objectDescriptionWrap>
      <${p}:objectMeasurementsWrap><${p}:objectMeasurementsSet>
        <${p}:displayObjectMeasurements>height 12 cm</${p}:displayObjectMeasurements>
      </${p}:objectMeasurementsSet></${p}:objectMeasurementsWrap>
    </${p}:objectIdentificationWrap>
    <${p}:eventWrap><${p}:eventSet><${p}:event>
      <${p}:eventType><${p}:term>Production</${p}:term></${p}:eventType>
      <${p}:eventActor><${p}:actorInRole><${p}:actor>
        <${p}:nameActorSet><${p}:appellationValue>Test Potter</${p}:appellationValue></${p}:nameActorSet>
      </${p}:actor></${p}:actorInRole></${p}:eventActor>
    </${p}:event></${p}:eventSet></${p}:eventWrap>
  </${p}:descriptiveMetadata>
  <${p}:administrativeMetadata xml:lang="el">
    <${p}:rightsWorkWrap><${p}:rightsWorkSet><${p}:rightsType><${p}:term>CC-BY-4.0</${p}:term></${p}:rightsType></${p}:rightsWorkSet></${p}:rightsWorkWrap>
  </${p}:administrativeMetadata>
  <${p}:administrativeMetadata xml:lang="en">
    <${p}:rightsWorkWrap><${p}:rightsWorkSet><${p}:rightsType><${p}:term>public-domain</${p}:term></${p}:rightsType></${p}:rightsWorkSet></${p}:rightsWorkWrap>
    <${p}:recordWrap><${p}:recordSource><${p}:legalBodyName>
      <${p}:appellationValue>Demo Museum</${p}:appellationValue>
    </${p}:legalBodyName></${p}:recordSource></${p}:recordWrap>
  </${p}:administrativeMetadata>
</${p}:lido>`, 'utf8');

  it.each(PREFIXES)('prefix %s:, ns %s → values of both blocks, per language; first block wins for single values', (p, ns) => {
    const r = parseAny(doc(p, ns));
    expect(r.errors).toEqual([]);
    const row = r.rows[0];
    const m = row.mapped;
    expect(row.raw).toEqual({ lido_id: 'DEMO-ML', title: 'Αγγείο δείγματος' });
    expect(m.labels).toEqual({ el: 'Αγγείο δείγματος', en: 'Demo vessel' });
    expect(m.descriptions).toEqual({ el: 'Ελληνική περιγραφή.', en: 'English description.' });
    expect(m.entity_type_label).toBe('αγγείο');
    expect(m.measurements_display).toEqual(['height 12 cm']);
    expect(m.production.actor).toEqual({ name: 'Δοκιμαστικός Κεραμέας', lang: 'el', actorID: '', role: '' });
    expect(m.rights).toEqual({ type: 'CC-BY-4.0', holder: '' });
    expect(m.repository).toEqual({ name: 'Demo Museum', lang: 'en', id: '' });
  });

  it('work type: the Greek term of any work type, else English, else the first', () => {
    const m = parseAny(Buffer.from(lidoDoc('lido', NS, `
      <lido:objectClassificationWrap><lido:objectWorkTypeWrap>
        <lido:objectWorkType><lido:term xml:lang="en">vessel</lido:term></lido:objectWorkType>
        <lido:objectWorkType><lido:term xml:lang="el">αγγείο</lido:term></lido:objectWorkType>
      </lido:objectWorkTypeWrap></lido:objectClassificationWrap>`).toString().replace('xml:lang="el">', '>'), 'utf8')).rows[0].mapped;
    expect(m.entity_type_label).toBe('αγγείο');
  });
});

describe('xml:lang is inherited from the enclosing elements (child overrides)', () => {

  it.each(PREFIXES)('prefix %s:, ns %s → titles, descriptions, actor/place names, terms', (p, ns) => {
    const m = parseAny(lidoDoc(p, ns, `
      <${p}:objectClassificationWrap><${p}:classificationWrap><${p}:classification>
        <${p}:term>κεραμική</${p}:term>
      </${p}:classification></${p}:classificationWrap></${p}:objectClassificationWrap>
      <${p}:objectIdentificationWrap>
        <${p}:titleWrap>
          <${p}:titleSet>
            <${p}:appellationValue>Αγγείο δείγματος</${p}:appellationValue>
          </${p}:titleSet>
          <${p}:titleSet xml:lang="en">
            <${p}:appellationValue>Demo vessel</${p}:appellationValue>
            <${p}:appellationValue xml:lang="fr">Vase de démonstration</${p}:appellationValue>
          </${p}:titleSet>
        </${p}:titleWrap>
        <${p}:objectDescriptionWrap><${p}:objectDescriptionSet>
          <${p}:descriptiveNoteValue>Περιγραφή.</${p}:descriptiveNoteValue>
        </${p}:objectDescriptionSet></${p}:objectDescriptionWrap>
      </${p}:objectIdentificationWrap>
      <${p}:eventWrap><${p}:eventSet><${p}:event>
        <${p}:eventType><${p}:term>Production</${p}:term></${p}:eventType>
        <${p}:eventActor><${p}:actorInRole><${p}:actor>
          <${p}:nameActorSet><${p}:appellationValue>Δοκιμαστικός Κεραμέας</${p}:appellationValue></${p}:nameActorSet>
        </${p}:actor></${p}:actorInRole></${p}:eventActor>
        <${p}:eventPlace><${p}:place><${p}:namePlaceSet>
          <${p}:appellationValue>Πόλη Δείγματος</${p}:appellationValue>
        </${p}:namePlaceSet></${p}:place></${p}:eventPlace>
      </${p}:event></${p}:eventSet></${p}:eventWrap>
      <${p}:objectRelationWrap><${p}:subjectWrap><${p}:subjectSet><${p}:subject><${p}:subjectConcept>
        <${p}:term>καθημερινή ζωή</${p}:term>
      </${p}:subjectConcept></${p}:subject></${p}:subjectSet></${p}:subjectWrap></${p}:objectRelationWrap>`, `
      <${p}:recordWrap><${p}:recordSource><${p}:legalBodyName>
        <${p}:appellationValue>Μουσείο Δείγματος</${p}:appellationValue>
      </${p}:legalBodyName></${p}:recordSource></${p}:recordWrap>`)).rows[0].mapped;
    expect(m.labels).toEqual({ el: 'Αγγείο δείγματος', en: 'Demo vessel', fr: 'Vase de démonstration' });
    expect(m.descriptions).toEqual({ el: 'Περιγραφή.' });
    expect(m.production.actor).toEqual(expect.objectContaining({ name: 'Δοκιμαστικός Κεραμέας', lang: 'el' }));
    expect(m.production.place).toEqual(expect.objectContaining({ name: 'Πόλη Δείγματος', lang: 'el' }));
    expect(m.classifications).toEqual([expect.objectContaining({ term: 'κεραμική', lang: 'el' })]);
    expect(m.subjects).toEqual([{ term: 'καθημερινή ζωή', lang: 'el', conceptID: '' }]);
    expect(m.repository).toEqual({ name: 'Μουσείο Δείγματος', lang: 'el', id: '' });
  });

  it('without any xml:lang the language stays "und"', () => {
    const m = parseAny(Buffer.from(`<lido:lido xmlns:lido="${NS}"><lido:descriptiveMetadata>
      <lido:objectIdentificationWrap><lido:titleWrap><lido:titleSet>
        <lido:appellationValue>Χωρίς γλώσσα</lido:appellationValue>
      </lido:titleSet></lido:titleWrap></lido:objectIdentificationWrap>
    </lido:descriptiveMetadata></lido:lido>`, 'utf8')).rows[0].mapped;
    expect(m.labels).toEqual({ und: 'Χωρίς γλώσσα' });
  });
});

describe('materials and techniques from every production event', () => {
  const mt = (p: string, type: string, term: string) => `
            <${p}:termMaterialsTech ${p}:type="${type}"><${p}:term>${term}</${p}:term></${p}:termMaterialsTech>`;
  const event = (p: string, type: string, terms: string) => `
        <${p}:eventSet><${p}:event>
          <${p}:eventType><${p}:term>${type}</${p}:term></${p}:eventType>${terms ? `
          <${p}:eventMaterialsTech><${p}:materialsTech>${terms}
          </${p}:materialsTech></${p}:eventMaterialsTech>` : ''}
        </${p}:event></${p}:eventSet>`;

  it.each(PREFIXES)('prefix %s:, ns %s → terms only in the 2nd event are read; order kept, duplicates removed', (p, ns) => {
    const m = parseAny(lidoDoc(p, ns, `
      <${p}:eventWrap>${event(p, 'Production', '')}${event(p, 'Acquisition', mt(p, 'material', 'χρυσός'))}${
        event(p, 'Creation', mt(p, 'material', 'πηλός') + mt(p, 'technique', 'τροχήλατο') + mt(p, 'material', 'χρώμα'))}${
        event(p, 'Δημιουργία', mt(p, 'material', 'πηλός') + mt(p, 'technique', 'ερυθρόμορφη'))}
      </${p}:eventWrap>`)).rows[0].mapped;
    expect(m.materials).toEqual(['πηλός', 'χρώμα']);
    expect(m.techniques).toEqual(['τροχήλατο', 'ερυθρόμορφη']);
  });
});

describe('resources are merged by link URL across administrativeMetadata blocks', () => {
  const resourceSet = (p: string, url: string, type: string, desc: string) => `
        <${p}:resourceSet>
          <${p}:resourceRepresentation${type ? ` ${p}:type="${type}"` : ''}>
            <${p}:linkResource>${url}</${p}:linkResource>
          </${p}:resourceRepresentation>${desc ? `
          <${p}:resourceDescription>${desc}</${p}:resourceDescription>` : ''}
        </${p}:resourceSet>`;
  const doc = (p: string, ns: string) => Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<${p}:lido xmlns:${p}="${ns}">
  <${p}:lidoRecID>DEMO-R</${p}:lidoRecID>
  <${p}:administrativeMetadata xml:lang="el">
    <${p}:resourceWrap>${resourceSet(p, 'https://demo.example.org/img/1.jpg', '', 'Πρόσοψη')}${
      resourceSet(p, 'https://demo.example.org/img/2.jpg', 'image_master', '')}${
      resourceSet(p, 'https://demo.example.org/img/1.jpg', '', '')}
    </${p}:resourceWrap>
  </${p}:administrativeMetadata>
  <${p}:administrativeMetadata xml:lang="en">
    <${p}:resourceWrap>${resourceSet(p, 'https://demo.example.org/img/1.jpg', 'image_master', 'Front view')}${
      resourceSet(p, 'https://demo.example.org/img/3.jpg', 'image_thumb', 'Detail')}
    </${p}:resourceWrap>
  </${p}:administrativeMetadata>
</${p}:lido>`, 'utf8');

  it.each(PREFIXES)('prefix %s:, ns %s → one entry per URL, first non-empty type/description, document order', (p, ns) => {
    const m = parseAny(doc(p, ns)).rows[0].mapped;
    expect(m.resources).toEqual([
      { url: 'https://demo.example.org/img/1.jpg', type: 'image_master', description: 'Πρόσοψη' },
      { url: 'https://demo.example.org/img/2.jpg', type: 'image_master', description: '' },
      { url: 'https://demo.example.org/img/3.jpg', type: 'image_thumb', description: 'Detail' },
    ]);
  });
});

const READ = (xml: string): any => parseLido(xml);
// Repeatable containers, several prefixes for the LIDO namespace, and
// text + language taken from ONE node. Synthetic documents only.
describe('repeatable containers are read element by element', () => {
  const NSR = 'http://www.lido-schema.org/';
  const doc = (p: string, desc: string, admin = '') => `<?xml version="1.0" encoding="UTF-8"?>
<${p}:lido xmlns:${p}="${NSR}">
  <${p}:lidoRecID>DEMO-R</${p}:lidoRecID>
  <${p}:descriptiveMetadata xml:lang="el">${desc}</${p}:descriptiveMetadata>
  <${p}:administrativeMetadata xml:lang="el">${admin}</${p}:administrativeMetadata>
</${p}:lido>`;
  const event = (p: string, inner: string) =>
    `<${p}:eventWrap><${p}:eventSet><${p}:event><${p}:eventType><${p}:term>Production</${p}:term></${p}:eventType>${inner}</${p}:event></${p}:eventSet></${p}:eventWrap>`;

  it.each([['lido'], ['x']])('prefix %s: a resourceSet with two resourceRepresentation → both resources (URL-merged)', (p) => {
    const m = READ(doc(p, '', `
      <${p}:resourceWrap>
        <${p}:resourceSet>
          <${p}:resourceRepresentation ${p}:type="image_master"><${p}:linkResource>https://demo.example.org/img/1.jpg</${p}:linkResource></${p}:resourceRepresentation>
          <${p}:resourceRepresentation ${p}:type="image_thumb"><${p}:linkResource>https://demo.example.org/img/1-thumb.jpg</${p}:linkResource></${p}:resourceRepresentation>
          <${p}:resourceDescription>Πρόσοψη</${p}:resourceDescription>
        </${p}:resourceSet>
        <${p}:resourceSet>
          <${p}:resourceRepresentation><${p}:linkResource>https://demo.example.org/img/1.jpg</${p}:linkResource></${p}:resourceRepresentation>
          <${p}:resourceRepresentation><${p}:linkResource>https://demo.example.org/img/2.jpg</${p}:linkResource></${p}:resourceRepresentation>
          <${p}:resourceRepresentation><${p}:linkResource></${p}:linkResource></${p}:resourceRepresentation>
        </${p}:resourceSet>
      </${p}:resourceWrap>`)).rows[0].mapped;
    expect(m.resources).toEqual([
      { url: 'https://demo.example.org/img/1.jpg', type: 'image_master', description: 'Πρόσοψη' },
      { url: 'https://demo.example.org/img/1-thumb.jpg', type: 'image_thumb', description: 'Πρόσοψη' },
      { url: 'https://demo.example.org/img/2.jpg', type: undefined, description: '' },
    ]);
  });

  it('repeated rightsWorkSet → the first set that says something', () => {
    const rights = (sets: string) => READ(doc('lido', '', `<lido:rightsWorkWrap>${sets}</lido:rightsWorkWrap>`)).rows[0].mapped.rights;
    const set = (type: string, holder?: string) => `<lido:rightsWorkSet><lido:rightsType><lido:term>${type}</lido:term></lido:rightsType>${
      holder === undefined ? '' : `<lido:rightsHolder><lido:legalBodyName><lido:appellationValue>${holder}</lido:appellationValue></lido:legalBodyName></lido:rightsHolder>`}</lido:rightsWorkSet>`;
    expect(rights(set('CC BY 4.0', 'Μουσείο Δείγματος') + set('In Copyright'))).toEqual({ type: 'CC BY 4.0', holder: 'Μουσείο Δείγματος' });
    expect(rights(set('') + set('CC0 1.0'))).toEqual({ type: 'CC0 1.0', holder: '' });
    expect(rights(set('', '') + set('', 'Μουσείο Δείγματος'))).toEqual({ type: '', holder: 'Μουσείο Δείγματος' });
    expect(rights(set('') + set(''))).toEqual({ type: '', holder: '' });
  });

  it('repeated namePlaceSet → one name over all sets (preferred first, else first non-empty)', () => {
    const place = (sets: string) => READ(doc('lido', event('lido', `<lido:eventPlace><lido:place>
      <lido:placeID lido:type="local">PL-1</lido:placeID>${sets}</lido:place></lido:eventPlace>`))).rows[0].mapped.production.place;
    const nps = (inner: string) => `<lido:namePlaceSet>${inner}</lido:namePlaceSet>`;
    expect(place(nps('<lido:appellationValue xml:lang="en"></lido:appellationValue>') + nps('<lido:appellationValue xml:lang="el">Πόλη Δείγματος</lido:appellationValue>')))
      .toEqual({ name: 'Πόλη Δείγματος', lang: 'el', placeID: 'PL-1' });
    expect(place(nps('<lido:appellationValue xml:lang="el">Πόλη Δείγματος</lido:appellationValue>') + nps('<lido:appellationValue xml:lang="en" lido:pref="preferred">Demo Town</lido:appellationValue>')))
      .toEqual({ name: 'Demo Town', lang: 'en', placeID: 'PL-1' });
  });

  it('repeated roleActor → the first role term', () => {
    const m = READ(doc('lido', event('lido', `<lido:eventActor><lido:actorInRole>
      <lido:actor><lido:nameActorSet><lido:appellationValue>Δοκιμαστικός Κεραμέας</lido:appellationValue></lido:nameActorSet></lido:actor>
      <lido:roleActor><lido:term>κεραμέας</lido:term></lido:roleActor>
      <lido:roleActor><lido:term xml:lang="en">potter</lido:term></lido:roleActor>
    </lido:actorInRole></lido:eventActor>`))).rows[0].mapped;
    expect(m.production.actor).toEqual({ name: 'Δοκιμαστικός Κεραμέας', lang: 'el', actorID: '', role: 'κεραμέας' });
  });
});

describe('two prefixes bound to the LIDO namespace: every matching element is read', () => {
  const NSR = 'http://www.lido-schema.org/';
  const doc = (desc: string, admin = '') => `<?xml version="1.0" encoding="UTF-8"?>
<lido:lido xmlns:lido="${NSR}" xmlns:x="${NSR}">
  <lido:lidoRecID>DEMO-P</lido:lidoRecID>
  <lido:descriptiveMetadata xml:lang="el">${desc}</lido:descriptiveMetadata>
  <lido:administrativeMetadata xml:lang="el">${admin}</lido:administrativeMetadata>
</lido:lido>`;

  it('titleSet with lido:appellationValue then x:appellationValue pref="preferred" → the preferred one wins', () => {
    const r = READ(doc(`<lido:objectIdentificationWrap><lido:titleWrap><lido:titleSet>
      <lido:appellationValue>Πρώτος τίτλος</lido:appellationValue>
      <x:appellationValue x:pref="preferred">Προτιμώμενος τίτλος</x:appellationValue>
      <x:appellationValue xml:lang="en">Demo title</x:appellationValue>
    </lido:titleSet></lido:titleWrap></lido:objectIdentificationWrap>`));
    expect(r.rows[0].raw).toEqual({ lido_id: 'DEMO-P', title: 'Προτιμώμενος τίτλος' });
    expect(r.rows[0].mapped.labels).toEqual({ el: 'Προτιμώμενος τίτλος', en: 'Demo title' });
  });

  it('actor names, place names and resources under both prefixes', () => {
    const m = READ(doc(`<lido:eventWrap><lido:eventSet><lido:event>
      <lido:eventType><lido:term>Production</lido:term></lido:eventType>
      <lido:eventActor><lido:actorInRole><lido:actor><lido:nameActorSet>
        <lido:appellationValue xml:lang="en"></lido:appellationValue>
        <x:appellationValue x:pref="preferred">Δοκιμαστικός Κεραμέας</x:appellationValue>
      </lido:nameActorSet></lido:actor></lido:actorInRole></lido:eventActor>
      <lido:eventPlace><lido:place>
        <lido:namePlaceSet><lido:appellationValue xml:lang="en"></lido:appellationValue></lido:namePlaceSet>
        <x:namePlaceSet><x:appellationValue>Πόλη Δείγματος</x:appellationValue></x:namePlaceSet>
      </lido:place></lido:eventPlace>
    </lido:event></lido:eventSet></lido:eventWrap>`, `<lido:resourceWrap><lido:resourceSet>
      <lido:resourceRepresentation><lido:linkResource>https://demo.example.org/img/1.jpg</lido:linkResource></lido:resourceRepresentation>
      <x:resourceRepresentation><x:linkResource>https://demo.example.org/img/2.jpg</x:linkResource></x:resourceRepresentation>
    </lido:resourceSet></lido:resourceWrap>`)).rows[0].mapped;
    expect(m.production.actor).toEqual({ name: 'Δοκιμαστικός Κεραμέας', lang: 'el', actorID: '', role: '' });
    expect(m.production.place).toEqual({ name: 'Πόλη Δείγματος', lang: 'el', placeID: undefined });
    expect(m.resources).toEqual([
      { url: 'https://demo.example.org/img/1.jpg', type: undefined, description: '' },
      { url: 'https://demo.example.org/img/2.jpg', type: undefined, description: '' },
    ]);
  });
});

// Elements under two prefixes bound to the LIDO namespace are read in DOCUMENT
// order (they used to be grouped by prefix: lido:'' , x:'A', lido:'B' → ['', 'B', 'A'] → title B).
describe('two prefixes, interleaved: document order is kept', () => {
  const NSR = 'http://www.lido-schema.org/';
  const doc = (desc: string, admin = '') => `<?xml version="1.0" encoding="UTF-8"?>
<lido:lido xmlns:lido="${NSR}" xmlns:x="${NSR}">
  <lido:lidoRecID>DEMO-O</lido:lidoRecID>
  <lido:descriptiveMetadata xml:lang="el">${desc}</lido:descriptiveMetadata>
  <lido:administrativeMetadata xml:lang="el">${admin}</lido:administrativeMetadata>
</lido:lido>`;
  const titles = (a: string, b: string, c: string) => READ(doc(`<lido:objectIdentificationWrap><lido:titleWrap><lido:titleSet>
      <lido:appellationValue${a}></lido:appellationValue>
      <x:appellationValue${b}>A</x:appellationValue>
      <lido:appellationValue${c}>B</lido:appellationValue>
    </lido:titleSet></lido:titleWrap></lido:objectIdentificationWrap>`)).rows[0];

  it("lido:'' , x:'A', lido:'B' → the first non-empty is A", () => {
    const r = titles('', '', '');
    expect(r.raw).toEqual({ lido_id: 'DEMO-O', title: 'A' });
    expect(r.mapped.labels).toEqual({ el: 'A' });
  });

  it('a preferred one still wins, whatever its prefix or position', () => {
    expect(titles('', '', ' lido:pref="preferred"').mapped.labels).toEqual({ el: 'B' });
    expect(titles('', ' x:pref="preferred"', '').mapped.labels).toEqual({ el: 'A' });
  });

  it('actor name and resources in document order across prefixes', () => {
    const m = READ(doc(`<lido:eventWrap><lido:eventSet><lido:event>
      <lido:eventType><lido:term>Production</lido:term></lido:eventType>
      <lido:eventActor><lido:actorInRole><lido:actor><lido:nameActorSet>
        <lido:appellationValue xml:lang="en"></lido:appellationValue>
        <x:appellationValue>Άλφα</x:appellationValue>
        <lido:appellationValue>Βήτα</lido:appellationValue>
      </lido:nameActorSet></lido:actor></lido:actorInRole></lido:eventActor>
    </lido:event></lido:eventSet></lido:eventWrap>`, `<lido:resourceWrap><lido:resourceSet>
      <lido:resourceRepresentation><lido:linkResource>https://demo.example.org/img/1.jpg</lido:linkResource></lido:resourceRepresentation>
      <x:resourceRepresentation><x:linkResource>https://demo.example.org/img/2.jpg</x:linkResource></x:resourceRepresentation>
      <lido:resourceRepresentation><lido:linkResource>https://demo.example.org/img/3.jpg</lido:linkResource></lido:resourceRepresentation>
    </lido:resourceSet></lido:resourceWrap>`)).rows[0].mapped;
    expect(m.production.actor).toEqual({ name: 'Άλφα', lang: 'el', actorID: '', role: '' });
    expect(m.resources.map((r: any) => r.url)).toEqual([
      'https://demo.example.org/img/1.jpg', 'https://demo.example.org/img/2.jpg', 'https://demo.example.org/img/3.jpg',
    ]);
  });
});

describe('name and language come from the same element', () => {
  const NSR = 'http://www.lido-schema.org/';
  const doc = (desc: string, admin = '') => `<?xml version="1.0" encoding="UTF-8"?>
<lido:lido xmlns:lido="${NSR}">
  <lido:lidoRecID>DEMO-L</lido:lidoRecID>
  <lido:descriptiveMetadata>${desc}</lido:descriptiveMetadata>
  <lido:administrativeMetadata>${admin}</lido:administrativeMetadata>
</lido:lido>`;
  // An empty English appellation first, the Greek name second: the Greek name used to come back
  // labelled 'en' (text and language were chosen independently); with pref="preferred" on the
  // empty one the name was lost.
  const pair = (enAttrs = '') =>
    `<lido:appellationValue xml:lang="en"${enAttrs}></lido:appellationValue><lido:appellationValue xml:lang="el">Ελληνικό όνομα</lido:appellationValue>`;

  it.each([[''], [' lido:pref="preferred"']])('empty en appellation (attrs %j) → the Greek name, lang el', (attrs) => {
    const m = READ(doc(`<lido:eventWrap><lido:eventSet><lido:event>
      <lido:eventType><lido:term>Production</lido:term></lido:eventType>
      <lido:eventActor><lido:actorInRole><lido:actor><lido:nameActorSet>${pair(attrs)}</lido:nameActorSet></lido:actor></lido:actorInRole></lido:eventActor>
      <lido:eventPlace><lido:place><lido:namePlaceSet>${pair(attrs)}</lido:namePlaceSet></lido:place></lido:eventPlace>
    </lido:event></lido:eventSet></lido:eventWrap>`, `
      <lido:rightsWorkWrap><lido:rightsWorkSet><lido:rightsType><lido:term>CC BY 4.0</lido:term></lido:rightsType>
        <lido:rightsHolder><lido:legalBodyName>${pair(attrs)}</lido:legalBodyName></lido:rightsHolder></lido:rightsWorkSet></lido:rightsWorkWrap>
      <lido:recordWrap><lido:recordSource><lido:legalBodyID>LB-1</lido:legalBodyID><lido:legalBodyName>${pair(attrs)}</lido:legalBodyName></lido:recordSource></lido:recordWrap>`)).rows[0].mapped;
    expect(m.production.actor).toEqual({ name: 'Ελληνικό όνομα', lang: 'el', actorID: '', role: '' });
    expect(m.production.place).toEqual({ name: 'Ελληνικό όνομα', lang: 'el', placeID: undefined });
    expect(m.repository).toEqual({ name: 'Ελληνικό όνομα', lang: 'el', id: 'LB-1' });
    expect(m.rights).toEqual({ type: 'CC BY 4.0', holder: 'Ελληνικό όνομα' });
  });

  it('a non-empty preferred appellation still wins, with its own language', () => {
    const m = READ(doc(`<lido:eventWrap><lido:eventSet><lido:event>
      <lido:eventType><lido:term>Production</lido:term></lido:eventType>
      <lido:eventActor><lido:actorInRole><lido:actor><lido:nameActorSet>
        <lido:appellationValue xml:lang="el">Ελληνικό όνομα</lido:appellationValue>
        <lido:appellationValue xml:lang="en" lido:pref="preferred">English name</lido:appellationValue>
      </lido:nameActorSet></lido:actor></lido:actorInRole></lido:eventActor>
    </lido:event></lido:eventSet></lido:eventWrap>`)).rows[0].mapped;
    expect(m.production.actor).toEqual({ name: 'English name', lang: 'en', actorID: '', role: '' });
  });

  it('no language anywhere → und', () => {
    const m = READ(doc(`<lido:eventWrap><lido:eventSet><lido:event>
      <lido:eventType><lido:term>Production</lido:term></lido:eventType>
      <lido:eventActor><lido:actorInRole><lido:actor><lido:nameActorSet>
        <lido:appellationValue></lido:appellationValue><lido:appellationValue>Όνομα</lido:appellationValue>
      </lido:nameActorSet></lido:actor></lido:actorInRole></lido:eventActor>
    </lido:event></lido:eventSet></lido:eventWrap>`)).rows[0].mapped;
    expect(m.production.actor).toEqual({ name: 'Όνομα', lang: 'und', actorID: '', role: '' });
  });
});

const READ_FOR_COUNT = (xml: string): any => parseLido(xml);
describe('no per-item linear search over the input', () => {
  // DETERMINISTIC work count instead of wall-clock time (a single-sample time ratio was flaky on a
  // loaded machine). While one parse runs, every read of the parsed XML tree is counted (a Proxy
  // around the tree that XMLParser.parse returns: property reads + keys listed), plus the length of
  // every array that is searched (find / findIndex / some / every / filter / indexOf / includes /
  // lastIndexOf — e.g. a linear search through the resources read so far). Production code is not
  // touched. Linear work grows ~10x from n to 10n; a per-item linear search
  // grows ~100x. The same input shape is counted at n and 10n and the ratio must stay < 12.
  const SEARCHES = ['find', 'findIndex', 'some', 'every', 'filter', 'indexOf', 'includes', 'lastIndexOf'] as const;
  function countWork(xml: string): { work: number; m: any } {
    let work = 0;
    const proxies = new WeakSet<object>();
    const cache = new WeakMap<object, object>();
    const wrap = (v: any): any => {
      if (v === null || typeof v !== 'object' || proxies.has(v)) return v;
      const known = cache.get(v);
      if (known) return known;
      const p: object = new Proxy(v, {
        get(t, k, r) {
          work++;
          return wrap(Reflect.get(t, k, r));
        },
        ownKeys(t) {
          const own = Reflect.ownKeys(t);
          work += own.length;
          return own;
        },
      });
      proxies.add(p);
      cache.set(v, p);
      return p;
    };
    const realParse = XMLParser.prototype.parse;
    const parseSpy = jest.spyOn(XMLParser.prototype, 'parse').mockImplementation(function (this: any, ...args: any[]) {
      return wrap((realParse as any).apply(this, args));
    });
    const searchSpies = SEARCHES.map((name) => {
      const real = (Array.prototype as any)[name] as (...a: any[]) => any;
      return jest.spyOn(Array.prototype as any, name).mockImplementation(function (this: any[], ...args: any[]) {
        work += this.length;
        return real.apply(this, args);
      });
    });
    try {
      const r = READ_FOR_COUNT(xml);
      return { work, m: r.rows[0].mapped };
    } finally {
      parseSpy.mockRestore();
      searchSpies.forEach((s) => s.mockRestore());
    }
  }
  const growth = (build: (n: number) => string, n: number) => {
    const small = countWork(build(n));
    const big = countWork(build(10 * n));
    return { ratio: big.work / small.work, small, big };
  };

  const many = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
  const rec = (desc: string, admin = '') =>
    `<lido:lido xmlns:lido="${NS}"><lido:lidoRecID>DEMO-N</lido:lidoRecID><lido:descriptiveMetadata xml:lang="el">${desc}</lido:descriptiveMetadata><lido:administrativeMetadata xml:lang="el">${admin}</lido:administrativeMetadata></lido:lido>`;
  const resources = (n: number, url: (i: number) => string) => `<lido:resourceWrap>${many(n, (i) =>
    `<lido:resourceSet><lido:resourceRepresentation><lido:linkResource>${url(i)}</lido:linkResource></lido:resourceRepresentation></lido:resourceSet>`)}</lido:resourceWrap>`;
  const event = (inner: string) =>
    `<lido:eventWrap><lido:eventSet><lido:event><lido:eventType><lido:term>Production</lido:term></lido:eventType>${inner}</lido:event></lido:eventSet></lido:eventWrap>`;
  const actor = (n: number) => rec(event(`<lido:eventActor><lido:actorInRole><lido:actor>${
    many(n, (i) => `<lido:actorID>A-${i}</lido:actorID>`)}${
    many(n, (i) => `<lido:nameActorSet><lido:appellationValue>Όνομα ${i}</lido:appellationValue></lido:nameActorSet>`)
  }</lido:actor><lido:roleActor><lido:term>δημιουργός</lido:term></lido:roleActor></lido:actorInRole></lido:eventActor>`));
  const concepts = (n: number) => {
    const terms = many(n, (i) => `<lido:term>όρος ${i}</lido:term>`);
    const ids = many(n, (i) => `<lido:conceptID>C-${i}</lido:conceptID>`);
    return rec(
      `<lido:objectClassificationWrap><lido:classificationWrap><lido:classification lido:type="demo">${ids}${terms}</lido:classification></lido:classificationWrap></lido:objectClassificationWrap>` +
      `<lido:objectRelationWrap><lido:subjectWrap><lido:subjectSet><lido:subject><lido:subjectConcept>${ids}${terms}</lido:subjectConcept></lido:subject></lido:subjectSet></lido:subjectWrap></lido:objectRelationWrap>`,
    );
  };

  it('distinct resources: work grows linearly (300 → 3,000 under 12x)', () => {
    const { ratio, big } = growth((n) => rec('', resources(n, (i) => `https://demo.example.org/img/${i}.jpg`)), 300);
    expect(big.m.resources).toHaveLength(3000);
    expect(ratio).toBeLessThan(12);
  });

  it('resource sets repeating 10 URLs: work grows linearly, 10 resources', () => {
    const { ratio, big } = growth((n) => rec('', resources(n, (i) => `https://demo.example.org/img/${i % 10}.jpg`)), 300);
    expect(big.m.resources.map((r: any) => r.url)).toEqual(Array.from({ length: 10 }, (_, i) => `https://demo.example.org/img/${i}.jpg`));
    expect(ratio).toBeLessThan(12);
  });

  it('one actor with n names and n ids: work grows linearly (200 → 2,000 under 12x)', () => {
    const { ratio, big } = growth(actor, 200);
    expect(big.m.production.actor).toEqual({ name: 'Όνομα 0', lang: 'el', actorID: 'A-0', role: 'δημιουργός' });
    expect(ratio).toBeLessThan(12);
  });

  it('one subject concept and one classification with n terms and n ids: work grows linearly', () => {
    const { ratio, big } = growth(concepts, 200);
    expect(big.m.subjects).toHaveLength(2000);
    expect(big.m.classifications).toHaveLength(2000);
    expect(ratio).toBeLessThan(12);
  });

  it('positive control: a linear search per resource is caught (ratio > 40; measured ~64)', () => {
    // Stand-in for the regression this guards against: the URL-merge map looks each URL up by
    // scanning every resource read so far.
    const realGet = Map.prototype.get;
    const spy = jest.spyOn(Map.prototype, 'get').mockImplementation(function (this: Map<any, any>, key: any) {
      const hit = [...this.keys()].find((k) => k === key);
      return hit === undefined ? undefined : realGet.call(this, hit);
    });
    try {
      const { ratio, big } = growth((n) => rec('', resources(n, (i) => `https://demo.example.org/img/${i}.jpg`)), 300);
      expect(big.m.resources).toHaveLength(3000);
      expect(ratio).toBeGreaterThan(40);
    } finally {
      spy.mockRestore();
    }
  });

  // Full-size inputs: read completely (no time bound — the work counts above are the complexity check).
  it('50,000 distinct resources are all read', () => {
    const r = READ_FOR_COUNT(rec('', resources(50000, (i) => `https://demo.example.org/img/${i}.jpg`)));
    const m = r.rows[0].mapped;
    expect(m.resources).toHaveLength(50000);
    expect(m.resources[49999]).toEqual({ url: 'https://demo.example.org/img/49999.jpg', type: undefined, description: '' });
  });

  it('one actor with 20,000 names and 20,000 ids is read', () => {
    expect(READ_FOR_COUNT(actor(20000)).rows[0].mapped.production.actor)
      .toEqual({ name: 'Όνομα 0', lang: 'el', actorID: 'A-0', role: 'δημιουργός' });
  });

  it('one subject concept and one classification with 20,000 terms and 20,000 ids are read', () => {
    const m = READ_FOR_COUNT(concepts(20000)).rows[0].mapped;
    expect(m.subjects).toHaveLength(20000);
    expect(m.subjects[19999]).toEqual({ term: 'όρος 19999', lang: 'el', conceptID: 'C-0' });
    expect(m.classifications).toHaveLength(20000);
    expect(m.classifications[5]).toEqual({ term: 'όρος 5', lang: 'el', conceptID: 'C-0', type: 'demo' });
  });

  it('a lidoWrap with 120,000 records (more than a spread argument list allows) is read', () => {
    const xml = `<lido:lidoWrap xmlns:lido="${NS}">${many(120000, (i) => `<lido:lido><lido:lidoRecID>R${i}</lido:lidoRecID></lido:lido>`)}</lido:lidoWrap>`;
    const r = READ_FOR_COUNT(xml);
    expect(r.errors).toEqual([]);
    expect(r.total).toBe(120000);
    expect(r.rows[119999].raw.lido_id).toBe('R119999');
  });
});

// Round trip: what toLido writes, parseLido reads back.
describe('round trip toLido → parseLido (every exporter fixture)', () => {
  const nameOf = (t: { el?: string; en?: string } | undefined) => t?.el || t?.en || '';
  const asText = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

  it.each(FIXTURE_NAMES)('%s: id, titles, actor, place, dates, measurements, material/technique survive', (name) => {
    const rec = loadRecord(name);
    const r = parseLido(toLido(rec, INSTITUTION));
    expect(r.errors).toEqual([]);
    expect(r.total).toBe(1);
    const row = r.rows[0];
    const m = row.mapped as any;

    expect(row.raw.lido_id).toBe(rec.id);
    expect(m.external_ids).toEqual(rec.id ? { lido_id: rec.id } : {});

    // titles: every non-empty language (minus the characters XML 1.0 forbids, which the exporter drops)
    const labels: Record<string, string> = {};
    if (rec.title.el) labels.el = stripXmlForbiddenChars(rec.title.el).trim();
    if (rec.title.en) labels.en = stripXmlForbiddenChars(rec.title.en).trim();
    expect(m.labels).toEqual(labels);

    // first named actor / place (the reader maps the first of each)
    const actor = (rec.actors || []).find((a) => nameOf(a.name));
    expect(m.production.actor?.name ?? null).toBe(actor ? nameOf(actor.name) : null);
    const place = (rec.places || []).find((p) => nameOf(p.name));
    expect(m.production.place?.name ?? null).toBe(place ? nameOf(place.name) : null);

    // dates: explicit bounds verbatim; display-only → parsed from the display text
    const display = asText(rec.creationDateDisplay);
    const earliest = asText(rec.earliestDate);
    const latest = asText(rec.latestDate);
    expect(m.production.date_display || '').toBe(display);
    if (earliest || latest) {
      expect([m.production.date_earliest, m.production.date_latest]).toEqual([earliest || undefined, latest || undefined]);
    } else {
      const parsed = parseDateRange(display);
      expect([m.production.date_earliest, m.production.date_latest]).toEqual([parsed.earliest || undefined, parsed.latest || undefined]);
    }

    // measurements: structured ones and display-only texts, in export order
    const plan = planMeasurements(rec);
    expect(m.measurements).toEqual(plan.filter((x) => x.complete).map((x) => ({
      type: x.pair!.type, value: String(x.pair!.value), unit: x.pair!.unit,
    })));
    expect(m.measurements_display).toEqual(plan.filter((x) => !x.complete).map((x) => x.text));

    // material / technique
    const clean = (v: unknown) => termList(v).filter((t) => typeof t === 'string' && t.trim());
    expect(m.materials).toEqual(clean(rec.material));
    expect(m.techniques).toEqual(clean(rec.technique));
  });

  it('a-full: concrete values', () => {
    const m = mappedOf(toLido(loadRecord('a-full'), INSTITUTION));
    expect(m.labels).toEqual({ el: 'Συνθετικός αμφορέας', en: 'Synthetic amphora' });
    expect(m.production.actor).toEqual({
      name: 'Δοκιμαστικός Κεραμέας', lang: 'el', actorID: 'https://viaf.org/viaf/000000001', role: 'δημιουργός',
    });
    expect(m.production.place).toEqual({ name: 'Πόλη Επίδειξης', lang: 'el', placeID: 'http://vocab.getty.edu/tgn/0000001' });
    expect([m.production.date_display, m.production.date_earliest, m.production.date_latest]).toEqual(['περ. 1890-1900', '1890', '1900']);
    expect(m.measurements).toEqual([
      { type: 'height', value: '42', unit: 'cm' },
      { type: 'diameter', value: '28.5', unit: 'cm' },
      { type: 'weight', value: '3.2', unit: 'kg' },
    ]);
    expect(m.measurements_display).toEqual(['width: 30 εκ.', 'χωρητικότητα περ. 5 λίτρα']);
    expect(m.materials).toEqual(['πηλός', 'χρώμα']);
    expect(m.techniques).toEqual(['τροχήλατο', 'ερυθρόμορφη']);
    expect(m.rights).toEqual({ type: 'CC-BY-4.0', holder: '' });
    expect(m.resources.map((x: any) => x.type)).toEqual(['image_master', '3d_master']);
    // xml:lang inherited from descriptiveMetadata / administrativeMetadata xml:lang="el"
    expect(m.subjects).toEqual([
      { term: 'κεραμική', lang: 'el', conceptID: '' },
      { term: 'καθημερινή ζωή', lang: 'el', conceptID: '' },
    ]);
    expect(m.repository).toEqual({ name: 'Μουσείο Επίδειξης', lang: 'el', id: '' });
  });
});
