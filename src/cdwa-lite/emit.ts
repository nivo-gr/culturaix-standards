// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// CDWA Lite v1.1 exporter (Getty: http://www.getty.edu/CDWA/CDWALite).
// Pure function of an ObjectRecord + Institution: no I/O, no clock, no host knowledge.
// The schema is elementFormDefault=qualified AND attributeFormDefault=qualified
//   → every element AND attribute carries the cdwalite: prefix.
// descriptiveMetadata is an xsd:sequence — sections are emitted in CDWA Lite order.

import { DimensionPair, isNumericValue, planMeasurements } from '../dimensions';
import { institutionName } from '../institution';
import type { Institution, ObjectActor, ObjectRecord, ObjectResource } from '../types';
import { escapeCdwa as esc } from '../xml/escape-cdwa';

const NS = 'http://www.getty.edu/CDWA/CDWALite';
const XSI = 'http://www.w3.org/2001/XMLSchema-instance';
const SCHEMA_LOC =
  'http://www.getty.edu/CDWA/CDWALite http://www.getty.edu/CDWA/CDWALite/CDWALite-xsd-public-v1-1.xsd';

const UNKNOWN_CREATOR_EL = 'Άγνωστος';
const DEFAULT_ROLE = { el: 'δημιουργός', en: 'creator' };

/**
 * material / technique arrive either as a list or as one plain string. A non-empty string is
 * a one-element list. Arrays pass through unchanged; anything else is empty.
 */
export function termList(v: unknown): string[] {
  if (Array.isArray(v)) return v;
  if (typeof v === 'string' && v.trim()) return [v.trim()];
  return [];
}

// Safe ISO timestamp — never throws on a malformed/absent value.
function isoOrEmpty(v: unknown): string {
  if (!v) return '';
  const d = new Date(v as string);
  return isNaN(d.getTime()) ? '' : d.toISOString();
}

function roleFor(predicate: string): { el: string; en: string } {
  if (predicate === 'P14i_performed') return { el: 'εκτελεστής', en: 'performer' };
  return DEFAULT_ROLE;
}

// 1. objectWorkType (required; empty term when absent — no invented type)
function objectWorkTypeXml(r: ObjectRecord): string {
  return `
    <cdwalite:objectWorkTypeWrap>
      <cdwalite:objectWorkType>${esc(r.objectType || '')}</cdwalite:objectWorkType>
    </cdwalite:objectWorkTypeWrap>`;
}

// 2. title (required; one titleSet per language; cdwalite:lang)
function titleXml(labels: ObjectRecord['title']): string {
  const sets: string[] = [];
  if (labels.el) {
    sets.push(`
      <cdwalite:titleSet>
        <cdwalite:title cdwalite:lang="el" cdwalite:pref="preferred">${esc(labels.el)}</cdwalite:title>
      </cdwalite:titleSet>`);
  }
  if (labels.en) {
    sets.push(`
      <cdwalite:titleSet>
        <cdwalite:title cdwalite:lang="en"${labels.el ? '' : ' cdwalite:pref="preferred"'}>${esc(labels.en)}</cdwalite:title>
      </cdwalite:titleSet>`);
  }
  if (!sets.length) {
    sets.push(`
      <cdwalite:titleSet>
        <cdwalite:title></cdwalite:title>
      </cdwalite:titleSet>`);
  }
  return `
    <cdwalite:titleWrap>${sets.join('')}
    </cdwalite:titleWrap>`;
}

// 3+4. displayCreator (plain string, no lang) + indexingCreatorWrap.
// CCO fallback: no creator → "Άγνωστος" / role "δημιουργός".
function creatorsXml(actors: ObjectActor[]): string {
  const named = (actors || []).filter((a) => a.name?.el || a.name?.en);
  const display = named.length
    ? named.map((a) => a.name.el || a.name.en).join(', ')
    : UNKNOWN_CREATOR_EL;
  const sets = named.length
    ? named
        .map((a) => {
          const role = roleFor(a.predicate);
          const name = a.name.el || a.name.en;
          return `
      <cdwalite:indexingCreatorSet>
        <cdwalite:nameCreatorSet>
          <cdwalite:nameCreator>${esc(name)}</cdwalite:nameCreator>
        </cdwalite:nameCreatorSet>
        <cdwalite:roleCreator>${esc(role.el)}</cdwalite:roleCreator>
      </cdwalite:indexingCreatorSet>`;
        })
        .join('')
    : `
      <cdwalite:indexingCreatorSet>
        <cdwalite:nameCreatorSet>
          <cdwalite:nameCreator>${esc(UNKNOWN_CREATOR_EL)}</cdwalite:nameCreator>
        </cdwalite:nameCreatorSet>
        <cdwalite:roleCreator>${esc(DEFAULT_ROLE.el)}</cdwalite:roleCreator>
      </cdwalite:indexingCreatorSet>`;
  return `
    <cdwalite:displayCreator>${esc(display)}</cdwalite:displayCreator>
    <cdwalite:indexingCreatorWrap>${sets}
    </cdwalite:indexingCreatorWrap>`;
}

// 7+8. displayMaterialsTech (required) + indexingMaterialsTechWrap (optional)
function materialsTechXml(r: ObjectRecord): string {
  const materials: string[] = termList(r.material);
  const techniques: string[] = termList(r.technique);
  const display = [...materials, ...techniques].filter(Boolean).join(', ');
  let xml = `
    <cdwalite:displayMaterialsTech>${esc(display)}</cdwalite:displayMaterialsTech>`;
  xml += indexingMaterialsTechXml(materials, techniques);
  return xml;
}

// 12+13. displayCreationDate (required) + indexingDatesWrap (required; both dates required).
// A bound is absent only when null / undefined / '' — numeric 0 and '0' are real years.
function isAbsent(v: unknown): boolean {
  return v === null || v === undefined || v === '';
}

function datesXml(r: ObjectRecord): string {
  const earliest = isAbsent(r.earliestDate) ? '' : r.earliestDate;
  const latest = isAbsent(r.latestDate) ? earliest : r.latestDate;
  return `
    <cdwalite:displayCreationDate>${esc(r.creationDateDisplay || '')}</cdwalite:displayCreationDate>
    <cdwalite:indexingDatesWrap>
      <cdwalite:indexingDatesSet>
        <cdwalite:earliestDate>${esc(earliest)}</cdwalite:earliestDate>
        <cdwalite:latestDate>${esc(latest)}</cdwalite:latestDate>
      </cdwalite:indexingDatesSet>
    </cdwalite:indexingDatesWrap>`;
}

// 14. locationWrap (required). Current repository = the institution (legal body).
function locationXml(inst: Institution, idno: string): string {
  return `
    <cdwalite:locationWrap>
      <cdwalite:locationSet>
        <cdwalite:locationName>${esc(institutionName(inst))}</cdwalite:locationName>
        <cdwalite:workID cdwalite:type="inventory-number">${esc(idno)}</cdwalite:workID>
      </cdwalite:locationSet>
    </cdwalite:locationWrap>`;
}

// 5+6. displayMeasurements + indexingMeasurementsWrap — order and dedup: planMeasurements().
// displayMeasurements carries every measurement text. indexingMeasurementsSet (a retrieval
// index) gets ONLY complete pairs (type + unit + value) whose value is a plain number; an
// unparsed text such as "100 cm" is display text only — no unit is ever inferred from it.
function measurementsXml(r: ObjectRecord): string {
  const items = planMeasurements(r);
  if (!items.length) return '';
  const plainDims = typeof r.dimensions === 'string' && r.dimensions.trim() ? r.dimensions : '';
  // plain-text dimensions are written untrimmed
  const texts = items.map((i) => (!i.pair && plainDims && i.text === plainDims.trim() ? plainDims : i.text));
  const displayXml = `
    <cdwalite:displayMeasurements>${esc(texts.join('; '))}</cdwalite:displayMeasurements>`;
  const pairs = items
    .filter((i) => i.complete && isNumericValue((i.pair as DimensionPair).value))
    .map((i) => i.pair as DimensionPair);
  if (!pairs.length) return displayXml;
  const sets = pairs
    .map((p) => {
      const unitAttr = p.unit ? ` cdwalite:unit="${esc(p.unit)}"` : '';
      const typeAttr = p.type ? ` cdwalite:type="${esc(p.type)}"` : '';
      return `
      <cdwalite:indexingMeasurementsSet>
        <cdwalite:measurementsSet${unitAttr}${typeAttr} cdwalite:value="${esc(p.value)}"/>
      </cdwalite:indexingMeasurementsSet>`;
    })
    .join('');
  return `${displayXml}
    <cdwalite:indexingMeasurementsWrap>${sets}
    </cdwalite:indexingMeasurementsWrap>`;
}

// 8. indexingMaterialsTechWrap — material vs technique via the cdwalite:type attribute of
// indexingMaterialsTechSet (CDWA Lite 1.1 XSD: "repeat this element with the type attribute").
// extentMaterialsTech is the PART of the work a term applies to, not its kind.
function indexingMaterialsTechXml(materials: string[], techniques: string[]): string {
  const sets: string[] = [];
  for (const m of materials.filter(Boolean)) {
    sets.push(`
      <cdwalite:indexingMaterialsTechSet cdwalite:type="material">
        <cdwalite:termMaterialsTech>${esc(m)}</cdwalite:termMaterialsTech>
      </cdwalite:indexingMaterialsTechSet>`);
  }
  for (const t of techniques.filter(Boolean)) {
    sets.push(`
      <cdwalite:indexingMaterialsTechSet cdwalite:type="technique">
        <cdwalite:termMaterialsTech>${esc(t)}</cdwalite:termMaterialsTech>
      </cdwalite:indexingMaterialsTechSet>`);
  }
  if (!sets.length) return '';
  return `
    <cdwalite:indexingMaterialsTechWrap>${sets.join('')}
    </cdwalite:indexingMaterialsTechWrap>`;
}

// 15. indexingSubjectWrap ← description (mirrors the LIDO subject mapping). No lang attr.
function subjectXml(r: ObjectRecord): string {
  const terms: string[] = [];
  if (r.description?.el) terms.push(r.description.el);
  if (r.description?.en) terms.push(r.description.en);
  if (!terms.length) return '';
  const t = terms
    .map((s) => `
        <cdwalite:subjectTerm>${esc(s)}</cdwalite:subjectTerm>`)
    .join('');
  return `
    <cdwalite:indexingSubjectWrap>
      <cdwalite:indexingSubjectSet>${t}
      </cdwalite:indexingSubjectSet>
    </cdwalite:indexingSubjectWrap>`;
}

// 16. classWrap ← ektCategory
function classificationXml(r: ObjectRecord): string {
  if (!r.ektCategory) return '';
  return `
    <cdwalite:classWrap>
      <cdwalite:classification>${esc(r.ektCategory)}</cdwalite:classification>
    </cdwalite:classWrap>`;
}

// 17. descriptiveNoteWrap ← publicDescription. descriptiveNote has no lang attr.
function descriptiveNoteXml(r: ObjectRecord): string {
  const notes: string[] = [];
  const pd = r.publicDescription;
  if (pd && typeof pd === 'object') {
    if (pd.el) notes.push(pd.el);
    if (pd.en) notes.push(pd.en);
  } else if (typeof pd === 'string' && pd.trim()) {
    notes.push(pd);
  }
  if (!notes.length) return '';
  const sets = notes
    .map((n) => `
      <cdwalite:descriptiveNoteSet>
        <cdwalite:descriptiveNote>${esc(n)}</cdwalite:descriptiveNote>
      </cdwalite:descriptiveNoteSet>`)
    .join('');
  return `
    <cdwalite:descriptiveNoteWrap>${sets}
    </cdwalite:descriptiveNoteWrap>`;
}

// 18. inscriptionsWrap ← inscription. Accepts string or {el,en}.
function inscriptionsXml(r: ObjectRecord): string {
  const ins = r.inscription;
  let text = '';
  if (ins && typeof ins === 'object') text = ins.el || ins.en || '';
  else if (typeof ins === 'string') text = ins;
  if (!text.trim()) return '';
  return `
    <cdwalite:inscriptionsWrap>
      <cdwalite:inscriptions>${esc(text)}</cdwalite:inscriptions>
    </cdwalite:inscriptionsWrap>`;
}

// administrative: rightsWork ← rights
function rightsWorkXml(r: ObjectRecord): string {
  if (!r.rights) return '';
  return `
    <cdwalite:rightsWork>${esc(r.rights)}</cdwalite:rightsWork>`;
}

// administrative: resourceWrap ← resources (the caller decides which resources are public)
function resourceTypeFromMime(mime?: string | null): string {
  if (!mime) return 'image';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf' || mime.startsWith('text/')) return 'document';
  if (mime.includes('gltf') || mime.startsWith('model/')) return '3d';
  return 'image';
}

function resourceWrapXml(resources: ObjectResource[]): string {
  if (!resources || !resources.length) return '';
  const sets = resources
    .map((m) => {
      const rtype = resourceTypeFromMime(m.mimeType);
      const fmt = m.mimeType ? ` cdwalite:formatResource="${esc(m.mimeType)}"` : '';
      const rights = m.rights
        ? `
        <cdwalite:rightsResource>${esc(m.rights)}</cdwalite:rightsResource>`
        : '';
      return `
      <cdwalite:resourceSet>
        <cdwalite:linkResource cdwalite:type="${rtype}_master"${fmt}>${esc(m.url)}</cdwalite:linkResource>
        <cdwalite:resourceID cdwalite:type="local">${esc(m.id)}</cdwalite:resourceID>
        <cdwalite:resourceType>${esc(rtype)}</cdwalite:resourceType>${rights}
      </cdwalite:resourceSet>`;
    })
    .join('');
  return `
    <cdwalite:resourceWrap>${sets}
    </cdwalite:resourceWrap>`;
}

// recordWrap (administrative; emitted always). recordInfoWrap (minOccurs=0) only when the
// modification date is known — never an empty recordMetadataDate.
function recordWrapXml(r: ObjectRecord, inst: Institution): string {
  const dateIso = isoOrEmpty(r.modifiedAt);
  return `
    <cdwalite:recordWrap>
      <cdwalite:recordID cdwalite:type="local">${esc(r.id)}</cdwalite:recordID>
      <cdwalite:recordType>item</cdwalite:recordType>
      <cdwalite:recordSource>${esc(institutionName(inst))}</cdwalite:recordSource>${dateIso ? `
      <cdwalite:recordInfoWrap>
        <cdwalite:recordMetadataDate cdwalite:type="modified">${esc(dateIso)}</cdwalite:recordMetadataDate>
      </cdwalite:recordInfoWrap>` : ''}
    </cdwalite:recordWrap>`;
}

/** One `cdwalite:cdwalite` record (CDWA Lite 1.1). */
export function toCdwaLite(r: ObjectRecord, inst: Institution): string {
  const labels = r.title || {};
  const actors: ObjectActor[] = r.actors || [];
  const resources: ObjectResource[] = r.resources || [];

  // descriptiveMetadata — xsd:sequence order is mandatory.
  const descriptive =
    objectWorkTypeXml(r) +           // 1
    titleXml(labels) +               // 2
    creatorsXml(actors) +            // 3 + 4
    measurementsXml(r) +             // 5 + 6 (before materials!)
    materialsTechXml(r) +            // 7 + 8
    datesXml(r) +                    // 12 + 13
    locationXml(inst, r.id) +        // 14
    subjectXml(r) +                  // 15
    classificationXml(r) +           // 16
    descriptiveNoteXml(r) +          // 17
    inscriptionsXml(r);              // 18

  const administrative =
    rightsWorkXml(r) +
    recordWrapXml(r, inst) +
    resourceWrapXml(resources);

  return `<cdwalite:cdwalite xmlns:cdwalite="${NS}"
                   xmlns:xsi="${XSI}"
                   xsi:schemaLocation="${SCHEMA_LOC}">
  <cdwalite:descriptiveMetadata>${descriptive}
  </cdwalite:descriptiveMetadata>
  <cdwalite:administrativeMetadata>${administrative}
  </cdwalite:administrativeMetadata>
</cdwalite:cdwalite>`;
}
