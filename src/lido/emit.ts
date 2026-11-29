// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// LIDO 1.0 exporter (http://www.lido-schema.org). Pure function of an ObjectRecord +
// Institution: no I/O, no clock, no host knowledge (every URL comes from the input).

import { termList } from '../cdwa-lite/emit';
import { planMeasurements } from '../dimensions';
import { institutionName } from '../institution';
import type { Institution, ObjectActor, ObjectPlace, ObjectRecord, ObjectResource } from '../types';
import { escapeXml as esc } from '../xml/escape';

// LIDO 1.0 targetNamespace has NO trailing slash (official XSD).
export const LIDO_NS = 'http://www.lido-schema.org';
export const LIDO_XSD = 'http://www.lido-schema.org/schema/v1.0/lido-v1.0.xsd';

/** ISO 8601 timestamp, or null when the value is absent/unparseable (never throws). */
function isoOrNull(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(v as string);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Date text/bound as a trimmed string ('' when absent); accepts finite numbers (e.g. -500). */
function dateText(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return '';
}

function roleTermsFor(predicate: string): { el: string; en: string } {
  switch (predicate) {
    case 'P14i_performed':
      return { el: 'εκτελεστής', en: 'performer' };
    case 'P94i_was_created_by':
    case 'P108i_was_produced_by':
    default:
      return { el: 'δημιουργός', en: 'creator' };
  }
}

function lidoTypeFor(crmClass: string): 'person' | 'group' {
  return crmClass === 'E74' ? 'group' : 'person';
}

function buildEventActorXml(actor: ObjectActor): string {
  const labels = actor.name || {};
  const ext = actor.external || {};
  const lidoType = lidoTypeFor(actor.crmClass);
  const role = roleTermsFor(actor.predicate);
  const displayName = labels.el || labels.en || '';
  // An actor without any name is omitted entirely: nameActorSet needs at least one
  // appellationValue, so an empty one is XSD-invalid.
  if (!labels.el && !labels.en) return '';

  const idNodes: string[] = [];
  if (ext.viaf) {
    const viafUrl = /^https?:\/\//.test(ext.viaf)
      ? ext.viaf
      : `https://viaf.org/viaf/${ext.viaf}`;
    idNodes.push(
      `          <lido:actorID lido:type="URI" lido:source="VIAF">${esc(viafUrl)}</lido:actorID>`,
    );
  }
  if (ext.wikidata) {
    const wdUrl = /^https?:\/\//.test(ext.wikidata)
      ? ext.wikidata
      : `https://www.wikidata.org/wiki/${ext.wikidata}`;
    idNodes.push(
      `          <lido:actorID lido:type="URI" lido:source="Wikidata">${esc(wdUrl)}</lido:actorID>`,
    );
  }
  if (ext.actorID) {
    idNodes.push(
      `          <lido:actorID lido:type="local">${esc(String(ext.actorID))}</lido:actorID>`,
    );
  }

  const appellations: string[] = [];
  if (labels.el) {
    appellations.push(
      `            <lido:appellationValue xml:lang="el" lido:pref="preferred">${esc(labels.el)}</lido:appellationValue>`,
    );
  }
  if (labels.en) {
    appellations.push(
      `            <lido:appellationValue xml:lang="en"${labels.el ? '' : ' lido:pref="preferred"'}>${esc(labels.en)}</lido:appellationValue>`,
    );
  }

  return `
          <lido:eventActor>
            <lido:displayActorInRole xml:lang="el">${esc(displayName)} (${esc(role.el)})</lido:displayActorInRole>
            <lido:actorInRole>
              <lido:actor lido:type="${lidoType}">
${idNodes.join('\n')}${idNodes.length ? '\n' : ''}                <lido:nameActorSet>
${appellations.join('\n')}
                </lido:nameActorSet>
              </lido:actor>
              <lido:roleActor>
                <lido:term xml:lang="el">${esc(role.el)}</lido:term>
                <lido:term xml:lang="en">${esc(role.en)}</lido:term>
              </lido:roleActor>
            </lido:actorInRole>
          </lido:eventActor>`;
}

/**
 * lido:source of a place URI: "TGN" when flagged or for a Getty TGN URL, "Wikidata" for a Wikidata
 * item URL, else none (it used to say "TGN" for every URL). Decided from the parsed host and path.
 */
function placeUriSource(id: string, tgn: unknown): string | undefined {
  if (tgn === true) return 'TGN';
  let url: URL;
  try {
    url = new URL(id);
  } catch {
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  if (host === 'vocab.getty.edu' && /^\/tgn\/[^/]+/.test(url.pathname)) return 'TGN';
  if ((host === 'www.wikidata.org' || host === 'wikidata.org') && /^\/(?:wiki|entity)\/Q\d+$/.test(url.pathname)) {
    return 'Wikidata';
  }
  return undefined;
}

function buildEventPlaceXml(place: ObjectPlace): string {
  const labels = place.name || {};
  const ext = place.external || {};
  const id = String(ext.placeID);
  const source = ext.placeID ? placeUriSource(id, ext.tgn) : undefined;
  const idNode = ext.placeID
    ? (/^https?:\/\//.test(id)
        ? `\n            <lido:placeID lido:type="URI"${source ? ` lido:source="${source}"` : ''}>${esc(id)}</lido:placeID>`
        : `\n            <lido:placeID lido:type="local">${esc(id)}</lido:placeID>`)
    : '';

  // Only the languages supplied are emitted; the preferred one is Greek if present, else
  // English — as for actors. No name → no namePlaceSet; no name and no id → no eventPlace.
  const appellations: string[] = [];
  if (labels.el) {
    appellations.push(
      `\n                <lido:appellationValue xml:lang="el" lido:pref="preferred">${esc(labels.el)}</lido:appellationValue>`,
    );
  }
  if (labels.en) {
    appellations.push(
      `\n                <lido:appellationValue xml:lang="en"${labels.el ? '' : ' lido:pref="preferred"'}>${esc(labels.en)}</lido:appellationValue>`,
    );
  }
  if (!appellations.length && !idNode) return '';
  const nameXml = appellations.length ? `
              <lido:namePlaceSet>${appellations.join('')}
              </lido:namePlaceSet>` : '';

  return `
          <lido:eventPlace>
            <lido:place>${idNode}${nameXml}
            </lido:place>
          </lido:eventPlace>`;
}

function resourceTypeFromMime(mime?: string | null): string {
  if (!mime) return 'image';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'application/pdf' || mime.startsWith('text/')) return 'document';
  if (mime.includes('gltf') || mime.startsWith('model/')) return '3d';
  return 'image';
}

function buildResourceSetXml(m: ObjectResource): string {
  const resourceType = resourceTypeFromMime(m.mimeType);
  const formatAttr = m.mimeType ? ` lido:formatResource="${esc(m.mimeType)}"` : '';
  const rightsXml = m.rights ? `
        <lido:rightsResource>
          <lido:rightsType>
            <lido:term>${esc(m.rights)}</lido:term>
          </lido:rightsType>
        </lido:rightsResource>` : '';
  return `
      <lido:resourceSet>
        <lido:resourceID lido:type="local">${esc(m.id)}</lido:resourceID>
        <lido:resourceRepresentation lido:type="${resourceType}_master">
          <lido:linkResource${formatAttr}>${esc(m.url)}</lido:linkResource>
        </lido:resourceRepresentation>
        <lido:resourceType>
          <lido:term>${resourceType}</lido:term>
        </lido:resourceType>${rightsXml}
      </lido:resourceSet>`;
}

/** One `lido:lido` record (LIDO 1.0). Wrap several in `lido:lidoWrap` for a document. */
export function toLido(r: ObjectRecord, inst: Institution): string {
  const labels = r.title || {};
  const tenantName = institutionName(inst);
  // The institution name inherits xml:lang="el" from its wrapper; an English-only name is
  // tagged xml:lang="en" instead of being passed off as Greek.
  const instName = inst?.name;
  const tenantLangAttr =
    typeof instName === 'object' && instName && !instName.el && instName.en ? ' xml:lang="en"' : '';
  // Title: only the languages supplied. With no title at all one empty appellationValue is
  // kept, because titleSet requires one.
  const titleAppellationsXml = labels.el || !labels.en ? `
          <lido:appellationValue xml:lang="el">${esc(labels.el || '')}</lido:appellationValue>${
            labels.en ? `
          <lido:appellationValue xml:lang="en">${esc(labels.en)}</lido:appellationValue>` : ''
          }` : `
          <lido:appellationValue xml:lang="en">${esc(labels.en)}</lido:appellationValue>`;
  const actors: ObjectActor[] = r.actors || [];

  // A measurement missing type or unit becomes display text only (no measurementsSet without
  // its mandatory children, no invented unit). Order and dedup of all sources: planMeasurements().
  const measurementSets = planMeasurements(r).map((m) => m.complete ? `
        <lido:objectMeasurementsSet>
          <lido:objectMeasurements>
            <lido:measurementsSet>
              <lido:measurementType>${esc(m.pair!.type)}</lido:measurementType>
              <lido:measurementUnit>${esc(m.pair!.unit as string)}</lido:measurementUnit>
              <lido:measurementValue>${esc(m.pair!.value)}</lido:measurementValue>
            </lido:measurementsSet>
          </lido:objectMeasurements>
        </lido:objectMeasurementsSet>` : `
        <lido:objectMeasurementsSet>
          <lido:displayObjectMeasurements>${esc(m.text)}</lido:displayObjectMeasurements>
        </lido:objectMeasurementsSet>`);
  const dimensionsXml = measurementSets.length
    ? `
      <lido:objectMeasurementsWrap>${measurementSets.join('')}
      </lido:objectMeasurementsWrap>`
    : '';

  // eventDate — emitted when there is display text OR at least one bound.
  // Partial-bounds rule (both children of lido:date are minOccurs=0 in the LIDO 1.0 XSD):
  //   earliest + latest → both;  only earliest → earliestDate only ("not before");
  //   only latest → latestDate only ("not after"). A missing bound is NEVER copied from the
  //   other one. Bounds may be strings or numbers (negative = BC); blank values count as absent.
  const displayDate = dateText(r.creationDateDisplay);
  const earliest = dateText(r.earliestDate);
  const latest = dateText(r.latestDate);
  const dateXml = displayDate || earliest || latest ? `
          <lido:eventDate>${displayDate ? `
            <lido:displayDate>${esc(displayDate)}</lido:displayDate>` : ''}${earliest || latest ? `
            <lido:date>${earliest ? `
              <lido:earliestDate>${esc(earliest)}</lido:earliestDate>` : ''}${latest ? `
              <lido:latestDate>${esc(latest)}</lido:latestDate>` : ''}
            </lido:date>` : ''}
          </lido:eventDate>` : '';

  // Materials & techniques. A scalar string is a one-element list (termList).
  // LIDO 1.0 materialsTechSetComplexType is a sequence displayMaterialsTech* → materialsTech?;
  // materialsTech holds termMaterialsTech (a concept with lido:type "material" / "technique").
  // One eventMaterialsTech: display text for every material then every technique (same order
  // as CDWA Lite), then one materialsTech that indexes each term with its type.
  const materials = termList(r.material).filter((m) => typeof m === 'string' && m.trim());
  const techniques = termList(r.technique);
  const mtTerms = [
    ...materials.map((t) => ({ t, type: 'material' })),
    ...techniques.filter((t) => typeof t === 'string' && t.trim()).map((t) => ({ t, type: 'technique' })),
  ];
  const techniqueXml = materials.length || techniques.length ? `
          <lido:eventMaterialsTech>${[...materials, ...techniques].map((t: string) => `
            <lido:displayMaterialsTech>${esc(t)}</lido:displayMaterialsTech>`).join('')}${mtTerms.length ? `
            <lido:materialsTech>${mtTerms.map(({ t, type }) => `
              <lido:termMaterialsTech lido:type="${type}">
                <lido:term>${esc(t)}</lido:term>
              </lido:termMaterialsTech>`).join('')}
            </lido:materialsTech>` : ''}
          </lido:eventMaterialsTech>` : '';

  const actorsXml = actors.map((a) => buildEventActorXml(a)).join('');
  const places: ObjectPlace[] = r.places || [];
  const placesXml = places.map((p) => buildEventPlaceXml(p)).join('');

  // Resources, in input order. The caller decides which resources are public and builds each URL.
  const resources: ObjectResource[] = r.resources || [];
  const resourceWrapXml = resources.length ? `
    <lido:resourceWrap>${resources.map((m) => buildResourceSetXml(m)).join('')}
    </lido:resourceWrap>` : '';

  // administrativeMetadata is an xsd:sequence: rightsWorkWrap → recordWrap → resourceWrap.
  // recordMetadataDate is optional in the XSD; an absent/unparseable modifiedAt omits the
  // whole recordInfoSet.
  const modifiedIso = isoOrNull(r.modifiedAt);
  const recordInfoSetXml = modifiedIso ? `
      <lido:recordInfoSet>
        <lido:recordMetadataDate>${modifiedIso}</lido:recordMetadataDate>
      </lido:recordInfoSet>` : '';

  const subjectLabels: string[] = r.subjects || [];
  const conceptSetsXml = subjectLabels.map((label) => `
        <lido:subjectSet>
          <lido:subject>
            <lido:subjectConcept>
              <lido:term>${esc(label)}</lido:term>
            </lido:subjectConcept>
          </lido:subject>
        </lido:subjectSet>`).join('');
  const hasSubjectContent = !!(r.description?.el || subjectLabels.length);
  const subjectXml = hasSubjectContent ? `
    <lido:objectRelationWrap>
      <lido:subjectWrap>${r.description?.el ? `
        <lido:subjectSet>
          <lido:displaySubject>${esc(r.description.el)}</lido:displaySubject>
        </lido:subjectSet>` : ''}${conceptSetsXml}
      </lido:subjectWrap>
    </lido:objectRelationWrap>` : '';

  return `<lido:lido xmlns:lido="${LIDO_NS}"
           xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
           xsi:schemaLocation="${LIDO_NS} ${LIDO_XSD}">
  <lido:lidoRecID lido:type="local">${esc(r.id)}</lido:lidoRecID>
  <lido:descriptiveMetadata xml:lang="el">
    <lido:objectClassificationWrap>
      <lido:objectWorkTypeWrap>
        <lido:objectWorkType>
          <lido:term>${esc(r.objectType || '')}</lido:term>
        </lido:objectWorkType>
      </lido:objectWorkTypeWrap>
    </lido:objectClassificationWrap>
    <lido:objectIdentificationWrap>
      <lido:titleWrap>
        <lido:titleSet>${titleAppellationsXml}
        </lido:titleSet>
      </lido:titleWrap>
      <lido:repositoryWrap>
        <lido:repositorySet>
          <lido:repositoryName>
            <lido:legalBodyName>
              <lido:appellationValue${tenantLangAttr}>${esc(tenantName)}</lido:appellationValue>
            </lido:legalBodyName>
          </lido:repositoryName>
          <lido:workID lido:type="inventory-number">${esc(r.id)}</lido:workID>
        </lido:repositorySet>
      </lido:repositoryWrap>${dimensionsXml}
    </lido:objectIdentificationWrap>
    <lido:eventWrap>
      <lido:eventSet>
        <lido:event>
          <lido:eventType>
            <lido:term>Production</lido:term>
          </lido:eventType>${actorsXml}${dateXml}${placesXml}${techniqueXml}
        </lido:event>
      </lido:eventSet>
    </lido:eventWrap>${subjectXml}
  </lido:descriptiveMetadata>
  <lido:administrativeMetadata xml:lang="el">
    <lido:rightsWorkWrap>
      <lido:rightsWorkSet>
        <lido:rightsType>
          <lido:term>${esc(r.rights || '')}</lido:term>
        </lido:rightsType>
      </lido:rightsWorkSet>
    </lido:rightsWorkWrap>
    <lido:recordWrap>
      <lido:recordID lido:type="local">${esc(r.id)}</lido:recordID>
      <lido:recordType>
        <lido:term>item</lido:term>
      </lido:recordType>
      <lido:recordSource>
        <lido:legalBodyName>
          <lido:appellationValue${tenantLangAttr}>${esc(tenantName)}</lido:appellationValue>
        </lido:legalBodyName>
      </lido:recordSource>${recordInfoSetXml}
    </lido:recordWrap>${resourceWrapXml}
  </lido:administrativeMetadata>
</lido:lido>`;
}
