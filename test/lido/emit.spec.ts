// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import { XMLParser } from 'fast-xml-parser';
import { toLido } from '../../src';
import { FIXTURE_NAMES, INSTITUTION, loadRecord } from '../fixtures';

const wellFormed = (xml: string) =>
  new XMLParser({ ignoreAttributes: false }).parse(xml, true) as unknown;

describe('toLido', () => {
  it.each(FIXTURE_NAMES)('%s: snapshot, well-formed, no undefined/null text', (name) => {
    const xml = toLido(loadRecord(name), INSTITUTION);
    expect(() => wellFormed(xml)).not.toThrow();
    expect(xml).not.toMatch(/undefined|null|NaN|\[object Object\]/);
    expect(xml).toMatchSnapshot();
  });

  it('uses the LIDO 1.0 namespace without trailing slash', () => {
    const xml = toLido(loadRecord('c-nearly-empty'), INSTITUTION);
    expect(xml.startsWith('<lido:lido xmlns:lido="http://www.lido-schema.org"\n')).toBe(true);
  });

  it('full record: actors with VIAF/Wikidata/local ids, roles and types', () => {
    const xml = toLido(loadRecord('a-full'), INSTITUTION);
    expect(xml).toContain('<lido:actorID lido:type="URI" lido:source="VIAF">https://viaf.org/viaf/000000001</lido:actorID>');
    expect(xml).toContain('<lido:actorID lido:type="URI" lido:source="Wikidata">https://www.wikidata.org/wiki/Q0000001</lido:actorID>');
    expect(xml).toContain('<lido:actorID lido:type="local">A-1</lido:actorID>');
    expect(xml).toContain('<lido:actorID lido:type="URI" lido:source="VIAF">https://viaf.org/viaf/000000002</lido:actorID>');
    expect(xml).toContain('<lido:actor lido:type="group">');
    expect(xml).toContain('<lido:displayActorInRole xml:lang="el">Demo Workshop (εκτελεστής)</lido:displayActorInRole>');
    expect(xml).toContain('<lido:appellationValue xml:lang="en" lido:pref="preferred">Demo Workshop</lido:appellationValue>');
  });

  // lido:source="TGN" used to be written for EVERY http(s) place id. Now: TGN only for a Getty TGN
  // URL (host vocab.getty.edu, path /tgn/…) or an explicit external.tgn === true; "Wikidata" for a
  // wikidata.org /wiki/Q… or /entity/Q… URL; any other URL → lido:type="URI" without lido:source.
  it.each([
    ['https://vocab.getty.edu/tgn/7001393', undefined, ' lido:source="TGN"'],
    ['http://vocab.getty.edu/tgn/7001393-place', undefined, ' lido:source="TGN"'],
    ['https://www.wikidata.org/wiki/Q1524', undefined, ' lido:source="Wikidata"'],
    ['http://www.wikidata.org/entity/Q41', undefined, ' lido:source="Wikidata"'],
    ['https://wikidata.org/wiki/Q41', undefined, ' lido:source="Wikidata"'],
    ['https://gazetteer.example.org/place/264371', undefined, ''],
    ['https://tgn-mirror.example.org/7001393', true, ' lido:source="TGN"'],
    ['https://tgn-mirror.example.org/7001393', false, ''],
    ['http://vocab.getty.edu/aat/300000000', undefined, ''],
    ['https://vocab.getty.edu/tgn/', undefined, ''],
    ['https://vocab.getty.edu.example.com/tgn/1', undefined, ''],
    ['https://www.wikidata.org/wiki/Special:Search', undefined, ''],
    ['https://www.wikidata.org.example.com/wiki/Q1', undefined, ''],
  ])('place id %s (tgn flag %s) → lido:type="URI"%s', (placeID, tgn, source) => {
    const rec = { id: 'DEMO-P', title: { el: 'Δοκιμή' }, places: [{ name: { el: 'Τόπος' }, external: { placeID, tgn } }] };
    const xml = toLido(rec, INSTITUTION);
    expect(xml).toContain(`<lido:placeID lido:type="URI"${source}>${placeID}</lido:placeID>`);
    expect(xml.match(/<lido:placeID /g)).toHaveLength(1);
  });

  it('a local id stays local, with or without the TGN flag', () => {
    const xml = toLido({ id: 'DEMO-P', title: { el: 'Δοκιμή' }, places: [{ name: { el: 'Τόπος' }, external: { placeID: 'PL-11', tgn: true } }] }, INSTITUTION);
    expect(xml).toContain('<lido:placeID lido:type="local">PL-11</lido:placeID>');
  });

  it('full record: TGN place URI and local place id', () => {
    const xml = toLido(loadRecord('a-full'), INSTITUTION);
    expect(xml).toContain('<lido:placeID lido:type="URI" lido:source="TGN">http://vocab.getty.edu/tgn/0000001</lido:placeID>');
    expect(xml).toContain('<lido:placeID lido:type="local">PL-7</lido:placeID>');
  });

  it('full record: structured, display-only and deduplicated measurements', () => {
    const xml = toLido(loadRecord('a-full'), INSTITUTION);
    expect(xml.match(/<lido:measurementType>height<\/lido:measurementType>/g)).toHaveLength(1);
    expect(xml).toContain('<lido:measurementValue>28.5</lido:measurementValue>');
    expect(xml).toContain('<lido:measurementType>weight</lido:measurementType>');
    expect(xml).toContain('<lido:displayObjectMeasurements>width: 30 εκ.</lido:displayObjectMeasurements>');
    expect(xml).toContain('<lido:displayObjectMeasurements>χωρητικότητα περ. 5 λίτρα</lido:displayObjectMeasurements>');
    expect(xml).not.toContain('<lido:displayObjectMeasurements>height: 42 cm</lido:displayObjectMeasurements>');
  });

  it('full record: materials and techniques with types, then resources from resources[]', () => {
    const xml = toLido(loadRecord('a-full'), INSTITUTION);
    expect(xml).toContain('<lido:termMaterialsTech lido:type="material">');
    expect(xml).toContain('<lido:termMaterialsTech lido:type="technique">');
    expect(xml).toContain('<lido:linkResource lido:formatResource="image/jpeg">https://demo.example.org/api/v1/media-public/demo-museum/med-0001</lido:linkResource>');
    expect(xml).toContain('<lido:resourceRepresentation lido:type="3d_master">');
    expect(xml.indexOf('<lido:recordWrap>')).toBeLessThan(xml.indexOf('<lido:resourceWrap>'));
  });

  it('English-only title: only the English appellation (no empty Greek one)', () => {
    const xml = toLido(loadRecord('b-english-only'), INSTITUTION);
    expect(xml).not.toContain('<lido:appellationValue xml:lang="el"></lido:appellationValue>');
    expect(xml).toContain('<lido:appellationValue xml:lang="en">English-only print</lido:appellationValue>');
  });

  it('nearly empty record: no optional wraps, no recordInfoSet', () => {
    const xml = toLido(loadRecord('c-nearly-empty'), INSTITUTION);
    for (const el of ['objectMeasurementsWrap', 'eventDate', 'eventActor', 'eventPlace', 'eventMaterialsTech', 'objectRelationWrap', 'recordInfoSet', 'resourceWrap']) {
      expect(xml).not.toContain(`<lido:${el}`);
    }
  });

  it('invalid modifiedAt: recordInfoSet omitted; plain-text dimensions trimmed', () => {
    const xml = toLido(loadRecord('e-dimension-text'), INSTITUTION);
    expect(xml).not.toContain('<lido:recordInfoSet>');
    expect(xml).toContain('<lido:displayObjectMeasurements>ύψος 30 εκ. &amp; πλάτος 20 εκ.</lido:displayObjectMeasurements>');
    expect(xml).toContain('<lido:displayObjectMeasurements>length: 40</lido:displayObjectMeasurements>');
    expect(xml).toContain('<lido:displayObjectMeasurements>5 cm</lido:displayObjectMeasurements>');
    expect(xml).not.toContain('<lido:measurementsSet>');
    expect(xml).toContain('<lido:earliestDate>1820</lido:earliestDate>');
    expect(xml).not.toContain('<lido:latestDate>');
    expect(xml).not.toContain('<lido:displayDate>');
  });

  it('BC bounds as numbers', () => {
    const xml = toLido(loadRecord('f-bc-bounds'), INSTITUTION);
    expect(xml).toContain('<lido:earliestDate>-480</lido:earliestDate>');
    expect(xml).toContain('<lido:latestDate>-470</lido:latestDate>');
  });

  it('special characters are escaped (apostrophe kept)', () => {
    const xml = toLido(loadRecord('d-special-chars'), INSTITUTION);
    expect(xml).toContain('<lido:lidoRecID lido:type="local">DEMO-0004 &amp; &lt;x&gt;</lido:lidoRecID>');
    expect(xml).toContain("&quot;εισαγωγικά&quot; 'απόστροφος' 🏛️🚢");
  });

  it('an actor without any name is omitted entirely (no empty nameActorSet)', () => {
    const xml = toLido(loadRecord('g-nameless-actor-forbidden-chars'), INSTITUTION);
    expect(xml.match(/<lido:eventActor>/g)).toHaveLength(1);
    expect(xml.match(/<lido:displayActorInRole/g)).toHaveLength(1);
    expect(xml).toContain('<lido:displayActorInRole xml:lang="el">Εργαστήριο Επίδειξης (εκτελεστής)</lido:displayActorInRole>');
    expect(xml).not.toContain('000000009');
    expect(xml).not.toMatch(/<lido:nameActorSet>\s*<\/lido:nameActorSet>/);
  });

  it('characters XML 1.0 forbids are dropped; Greek, emoji and TAB are kept', () => {
    const xml = toLido(loadRecord('g-nameless-actor-forbidden-chars'), INSTITUTION);
    expect(xml).toContain('<lido:appellationValue xml:lang="el">Ανώνυμος δημιουργός 😀</lido:appellationValue>');
    expect(xml).toContain('<lido:appellationValue xml:lang="en">Nameless actor</lido:appellationValue>');
    expect(xml).toContain('<lido:displaySubject>Περιγραφή με\ttab</lido:displaySubject>');
    expect(xml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/);
  });

  it('year 0 bounds are kept (numeric -1 / 0)', () => {
    const xml = toLido(loadRecord('g-nameless-actor-forbidden-chars'), INSTITUTION);
    expect(xml).toContain('<lido:earliestDate>-1</lido:earliestDate>');
    expect(xml).toContain('<lido:latestDate>0</lido:latestDate>');
  });

  it('no title at all: the required empty appellationValue is kept', () => {
    const xml = toLido(loadRecord('c-nearly-empty'), INSTITUTION);
    expect(xml).toMatch(/<lido:titleSet>\s*<lido:appellationValue xml:lang="el"><\/lido:appellationValue>\s*<\/lido:titleSet>/);
  });

  it('places: only supplied languages, en preferred without el; id-only place; nameless place dropped', () => {
    const xml = toLido(loadRecord('i-place-languages'), INSTITUTION);
    expect(xml.match(/<lido:eventPlace>/g)).toHaveLength(2);
    expect(xml).toContain('<lido:appellationValue xml:lang="en" lido:pref="preferred">Demo Town</lido:appellationValue>');
    expect(xml).not.toContain('xml:lang="el" lido:pref="preferred">Demo Town');
    expect(xml).toMatch(/<lido:place>\s*<lido:placeID lido:type="local">PL-9<\/lido:placeID>\s*<\/lido:place>/);
  });

  it('places with Greek and English: el preferred, then en', () => {
    const xml = toLido(loadRecord('a-full'), INSTITUTION);
    expect(xml).toMatch(/<lido:appellationValue xml:lang="el" lido:pref="preferred">Πόλη Επίδειξης<\/lido:appellationValue>\s*<lido:appellationValue xml:lang="en">Demo Town<\/lido:appellationValue>/);
  });

  it('English-only institution name is tagged xml:lang="en"; Greek or plain string inherits', () => {
    const r = loadRecord('c-nearly-empty');
    const legal = (xml: string) =>
      [...xml.matchAll(/<lido:legalBodyName>\s*<lido:appellationValue([^>]*)>([^<]*)</g)].map((m) => `${m[1].trim()}|${m[2]}`);
    expect(legal(toLido(r, { name: { en: 'Demo Museum' } }))).toEqual(['xml:lang="en"|Demo Museum', 'xml:lang="en"|Demo Museum']);
    expect(legal(toLido(r, INSTITUTION))).toEqual(['|Μουσείο Επίδειξης', '|Μουσείο Επίδειξης']);
    expect(legal(toLido(r, { name: 'Demo Museum' }))).toEqual(['|Demo Museum', '|Demo Museum']);
  });

  it('is deterministic and does not mutate its input', () => {
    const r = loadRecord('a-full');
    const before = JSON.stringify(r);
    expect(toLido(r, INSTITUTION)).toBe(toLido(r, INSTITUTION));
    expect(JSON.stringify(r)).toBe(before);
  });

  it('accepts a plain-string institution name', () => {
    expect(toLido(loadRecord('c-nearly-empty'), { name: 'Demo Museum' })).toContain(
      '<lido:appellationValue>Demo Museum</lido:appellationValue>',
    );
  });
});
