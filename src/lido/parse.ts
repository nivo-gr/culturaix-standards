// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// LIDO reader (1.0; also accepts the namespace with a trailing slash, any prefix, a bare
// lido:lido or a lidoWrap, a UTF-8 BOM). Pure: string/Buffer in, ParseResult out; never throws.
// Each row: raw = { lido_id, title }, mapped = the record fields (see mapToEntity).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { parseDateRange } from '../dates/parse';
import type { ParsedRow, ParseResult } from '../types';

interface LidoRecord {
  lidoRecID?: string;
  objectWorkType?: Array<{ term: Record<string, string>; conceptID?: string }>;
  titles: Array<{ lang: string; value: string; pref?: boolean }>;
  descriptions: Array<{ lang: string; value: string; type?: string }>;
  classifications: Array<{ term: string; lang: string; conceptID?: string; type?: string }>;
  measurements: Array<{ type: string; value: string; unit: string }>;
  /** displayObjectMeasurements texts, kept verbatim — never split into type/unit. */
  measurementDisplays: string[];
  productionEvents: Array<{
    actors: Array<{ name: string; role?: string; lang: string; actorID?: string }>;
    dates: Array<{ earliest?: string; latest?: string; displayDate?: string }>;
    places: Array<{ name: string; lang: string; placeID?: string }>;
    /** termMaterialsTech terms by lido:type (material / technique); other types are not read. */
    materials: string[];
    techniques: string[];
  }>;
  subjects: Array<{ term: string; lang: string; conceptID?: string }>;
  repository?: { name: string; lang: string; id?: string };
  resources: Array<{ url?: string; type?: string; description?: string }>;
  /** resources by link URL (O(1) merge instead of a linear search per resource). */
  resourceByUrl: Map<string, { url?: string; type?: string; description?: string }>;
  rightsWorkSet?: { type: string; holder?: string };
}

class LidoReader {
  private parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    removeNSPrefix: false,
    parseAttributeValue: false,
    trimValues: true,
    // Element text is kept LEXICALLY for every element — ids ("007"),
    // measurement values ("3.00"), dates ("-0500"), numeric-looking titles. LIDO text is text;
    // coercing it to numbers lost leading zeros, trailing decimals and signs' padding.
    parseTagValue: false,
    // Element names are reduced to their local name while parsing, so equivalent
    // prefixes (lido:x, x:x, unprefixed x) become ONE key and repeated elements keep DOCUMENT order
    // in one array. Grouping by qualified name put lido:'' , x:'A', lido:'B' in the order
    // ['', 'B', 'A']. The reader already matched elements by local name only (any prefix), so this
    // changes no lookup — only order. Attribute names (xml:lang, lido:pref, xmlns:*) are kept.
    transformTagName: (name: string) => {
      const colon = name.indexOf(':');
      return colon < 0 ? name : name.slice(colon + 1);
    },
  });

  parse(input: string | Buffer): ParseResult {
    const errors: string[] = [];
    const xml = typeof input === 'string' ? input : input.toString('utf8');

    // The parser is lenient (a truncated or mismatched document still yields a tree, and part of
    // the data with no error): check well-formedness first and refuse the whole document.
    const valid = XMLValidator.validate(xml);
    if (valid !== true) {
      return {
        format: 'lido',
        rows: [],
        headers: [],
        total: 0,
        errors: ['XML parse error: ' + valid.err.msg + ' (line ' + valid.err.line + ')'],
      };
    }

    let doc: any;
    try {
      doc = this.parser.parse(xml);
    } catch (err: any) {
      return {
        format: 'lido',
        rows: [],
        headers: [],
        total: 0,
        errors: ['XML parse error: ' + err.message],
      };
    }

    // XMLValidator accepts several top-level elements; an XML document has exactly one root.
    const roots = Object.keys(doc).filter((k) => !k.startsWith('?') && !k.startsWith('#'));
    if (roots.length !== 1 || Array.isArray(doc[roots[0]])) {
      return {
        format: 'lido',
        rows: [],
        headers: [],
        total: 0,
        errors: ['XML parse error: a document must have exactly one root element'],
      };
    }
    doc = this.inheritLang(doc, undefined);

    const lidoNodes = this.extractLidoNodes(doc);
    if (!lidoNodes.length) {
      return {
        format: 'lido',
        rows: [],
        headers: [],
        total: 0,
        errors: ['No lido:lido elements found'],
      };
    }

    const rows: ParsedRow[] = lidoNodes.map((node, i) => {
      try {
        const rec = this.parseLidoRecord(node);
        return {
          raw: {
            lido_id: rec.lidoRecID || '',
            title: this.primaryTitle(rec.titles),
          },
          mapped: this.mapToEntity(rec),
          errors: [],
          line: i + 1,
        } as ParsedRow;
      } catch (err: any) {
        return {
          raw: {},
          errors: ['Record ' + (i + 1) + ': ' + err.message],
          line: i + 1,
        } as ParsedRow;
      }
    });

    const headers = ['lido_id', 'title', 'type', 'date', 'actor'];
    return { format: 'lido', rows, headers, total: rows.length, errors };
  }

  private extractLidoNodes(doc: any): any[] {
    const findByLocalName = (obj: any, local: string): any[] => {
      if (!obj || typeof obj !== 'object') return [];
      const results: any[] = [];
      for (const key of Object.keys(obj)) {
        if (key.startsWith('@_')) continue; // attributes (e.g. @_xmlns:lido) are never elements
        const localName = key.includes(':') ? key.split(':')[1] : key;
        if (localName === local) {
          const v = obj[key];
          // Loops, not push(...spread): a spread of a huge list (many records) exceeds the
          // engine's argument limit.
          if (Array.isArray(v)) for (const x of v) results.push(x);
          else results.push(v);
        } else if (typeof obj[key] === 'object') {
          for (const x of findByLocalName(obj[key], local)) results.push(x);
        }
      }
      return results;
    };

    const wrapped = findByLocalName(doc, 'lidoWrap');
    if (wrapped.length) {
      return wrapped.flatMap((w) => findByLocalName(w, 'lido'));
    }
    return findByLocalName(doc, 'lido');
  }

  /**
   * xml:lang applies to the element and everything inside it unless a descendant sets its own
   * (XML 1.0 §2.12). Copies the in-scope language onto every element of the parsed tree; a text-only
   * element becomes { '#text', '@_xml:lang' } (getText/getLang read both shapes). xml:lang=""
   * means "no language" and is inherited as such. Without any xml:lang the tree is unchanged.
   */
  private inheritLang(node: any, lang: string | undefined): any {
    if (node === null || node === undefined) return node;
    if (Array.isArray(node)) return node.map((n) => this.inheritLang(n, lang));
    if (typeof node !== 'object') return lang === undefined ? node : { '#text': node, '@_xml:lang': lang };
    const own = node['@_xml:lang'];
    const here = own !== undefined ? own : lang;
    if (own === undefined && lang !== undefined) node['@_xml:lang'] = lang;
    for (const key of Object.keys(node)) {
      if (key.startsWith('@_') || key === '#text') continue;
      node[key] = this.inheritLang(node[key], here);
    }
    return node;
  }

  private getText(node: any): string {
    // Only null/undefined are "no text" — a parsed numeric 0 (or boolean) is real text.
    if (node === null || node === undefined) return '';
    if (typeof node === 'string') return node.trim();
    if (typeof node === 'number' || typeof node === 'boolean') return String(node);
    if (Array.isArray(node)) {
      // When the same local name occurs multiple times (e.g. multilingual appellations),
      // fast-xml-parser emits an array: the text of the node pickNode chooses.
      const picked = this.pickNode(node);
      return picked === null ? '' : this.getText(picked);
    }
    if (typeof node === 'object') {
      if (node['#text'] !== undefined) return String(node['#text']).trim();
    }
    return '';
  }

  /** pref="preferred" under ANY namespace prefix (lido:, x:, none). */
  private isPreferred(node: any): boolean {
    return this.attr(node, 'pref') === 'preferred';
  }

  /**
   * ONE node of a repeated element: the first preferred one with text, else the first with text,
   * else null. Text and language are then both read from this node — choosing them separately
   * labelled a Greek name 'en' when the English appellation was empty.
   */
  private pickNode(nodes: any): any {
    const list = this.asArray(nodes);
    for (const n of list) if (this.isPreferred(n) && this.getText(n)) return n;
    for (const n of list) if (this.getText(n)) return n;
    return null;
  }

  private getLang(node: any): string {
    if (!node) return 'und';
    if (Array.isArray(node)) {
      const picked = this.pickNode(node);
      return picked === null ? 'und' : this.getLang(picked);
    }
    if (typeof node !== 'object') return 'und';
    return node['@_xml:lang'] || node['@_lang'] || 'und';
  }

  private asArray<T>(v: T | T[] | undefined | null): T[] {
    if (v === undefined || v === null) return [];
    return Array.isArray(v) ? v : [v];
  }

  /**
   * The first child element with this local name (any prefix). A repeated parent (an array) is
   * searched element by element — it used to give null, so a repeated container lost its children.
   */
  private findLocal(node: any, local: string): any {
    if (!node || typeof node !== 'object') return null;
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = this.findLocal(item, local);
        if (found !== null && found !== undefined) return found;
      }
      return null;
    }
    for (const key of Object.keys(node)) {
      if (key.startsWith('@_')) continue; // attributes (e.g. @_xmlns:lido) are never elements
      const localName = key.includes(':') ? key.split(':')[1] : key;
      if (localName === local) return node[key];
    }
    return null;
  }

  /**
   * Every child element with this local name, flattened: under EVERY prefix bound to the namespace
   * (lido:x and x:x are both read — only the first used to be), and in every element of a repeated
   * parent, in document order (the parser keys elements by local name — see transformTagName).
   */
  private findAllLocal(node: any, local: string): any[] {
    if (!node || typeof node !== 'object') return [];
    const out: any[] = [];
    if (Array.isArray(node)) {
      for (const item of node) for (const x of this.findAllLocal(item, local)) out.push(x);
      return out;
    }
    for (const key of Object.keys(node)) {
      if (key.startsWith('@_')) continue;
      const localName = key.includes(':') ? key.split(':')[1] : key;
      if (localName !== local) continue;
      const v = node[key];
      if (Array.isArray(v)) for (const x of v) out.push(x);
      else if (v !== null && v !== undefined) out.push(v);
    }
    return out;
  }

  private attr(node: any, attrLocal: string): string | undefined {
    if (!node || typeof node !== 'object') return undefined;
    for (const key of Object.keys(node)) {
      if (!key.startsWith('@_')) continue;
      const rest = key.slice(2);
      const localName = rest.includes(':') ? rest.split(':')[1] : rest;
      if (localName === attrLocal) return node[key];
    }
    return undefined;
  }

  private parseLidoRecord(node: any): LidoRecord {
    const rec: LidoRecord = {
      titles: [],
      descriptions: [],
      classifications: [],
      measurements: [],
      measurementDisplays: [],
      productionEvents: [],
      subjects: [],
      resources: [],
      resourceByUrl: new Map(),
    };

    const recID = this.findLocal(node, 'lidoRecID');
    rec.lidoRecID = this.getText(recID);

    // descriptiveMetadata / administrativeMetadata may repeat (e.g. one block per language): every
    // block is read into the same record. Lists are concatenated in document order; per-language
    // values then follow the usual policy (first preferred, else first non-empty — mapToEntity);
    // single values (rights, repository) come from the first block that has them.
    for (const desc of this.findAllLocal(node, 'descriptiveMetadata')) {
      if (desc && typeof desc === 'object') this.readDescriptive(desc, rec);
    }
    for (const admin of this.findAllLocal(node, 'administrativeMetadata')) {
      if (admin && typeof admin === 'object') this.readAdministrative(admin, rec);
    }
    return rec;
  }

  private readDescriptive(desc: any, rec: LidoRecord): void {

    const classWrap = this.findLocal(desc, 'objectClassificationWrap');
    if (classWrap) {
      const typeWrap = this.findLocal(classWrap, 'objectWorkTypeWrap');
      if (typeWrap) {
        const workTypes = this.findAllLocal(typeWrap, 'objectWorkType');
        rec.objectWorkType = (rec.objectWorkType || []).concat(workTypes.map((wt) => {
          const terms = this.findAllLocal(wt, 'term');
          const termMap: Record<string, string> = {};
          terms.forEach((t) => {
            const txt = this.getText(t);
            if (txt) termMap[this.getLang(t)] = txt;
          });
          return {
            term: termMap,
            conceptID: this.getText(this.findLocal(wt, 'conceptID')),
          };
        }));
      }

      const classifWrap = this.findLocal(classWrap, 'classificationWrap');
      if (classifWrap) {
        const classifs = this.findAllLocal(classifWrap, 'classification');
        classifs.forEach((c) => {
          const terms = this.findAllLocal(c, 'term');
          // Per-classification values once, not once per term (no terms × ids work).
          const conceptID = this.getText(this.findLocal(c, 'conceptID'));
          const type = this.attr(c, 'type');
          terms.forEach((t) => {
            rec.classifications.push({
              term: this.getText(t),
              lang: this.getLang(t),
              conceptID,
              type,
            });
          });
        });
      }
    }

    const idWrap = this.findLocal(desc, 'objectIdentificationWrap');
    if (idWrap) {
      const titleWrap = this.findLocal(idWrap, 'titleWrap');
      if (titleWrap) {
        const titleSets = this.findAllLocal(titleWrap, 'titleSet');
        titleSets.forEach((ts) => {
          const appellations = this.findAllLocal(ts, 'appellationValue');
          appellations.forEach((a) => {
            const v = this.getText(a);
            if (!v) return;
            rec.titles.push({
              lang: this.getLang(a),
              value: v,
              pref: this.attr(a, 'pref') === 'preferred',
            });
          });
        });
      }

      const descWrap = this.findLocal(idWrap, 'objectDescriptionWrap');
      if (descWrap) {
        const descSets = this.findAllLocal(descWrap, 'objectDescriptionSet');
        descSets.forEach((ds) => {
          const notes = this.findAllLocal(ds, 'descriptiveNoteValue');
          notes.forEach((n) => {
            const v = this.getText(n);
            if (!v) return;
            rec.descriptions.push({
              lang: this.getLang(n),
              value: v,
              type: this.attr(ds, 'type'),
            });
          });
        });
      }

      const measWrap = this.findLocal(idWrap, 'objectMeasurementsWrap');
      if (measWrap) {
        const measSets = this.findAllLocal(measWrap, 'objectMeasurementsSet');
        measSets.forEach((ms) => {
          // A set may carry only display text (our exporter does this for a measurement without
          // type or unit); keep it instead of dropping the set.
          this.findAllLocal(ms, 'displayObjectMeasurements').forEach((d) => {
            const t = this.getText(d);
            if (t) rec.measurementDisplays.push(t);
          });
          const meas = this.findLocal(ms, 'objectMeasurements');
          if (!meas) return;
          const mSets = this.findAllLocal(meas, 'measurementsSet');
          mSets.forEach((m) => {
            rec.measurements.push({
              type: this.getText(this.findLocal(m, 'measurementType')),
              value: this.getText(this.findLocal(m, 'measurementValue')),
              unit: this.getText(this.findLocal(m, 'measurementUnit')),
            });
          });
        });
      }
    }

    const eventWrap = this.findLocal(desc, 'eventWrap');
    if (eventWrap) {
      const eventSets = this.findAllLocal(eventWrap, 'eventSet');
      eventSets.forEach((es) => {
        const event = this.findLocal(es, 'event');
        if (!event) return;

        const eventTypeNode = this.findLocal(event, 'eventType');
        const eventTypeTerms = this.findAllLocal(eventTypeNode, 'term');
        const eventType = this.getText(eventTypeTerms[0]).toLowerCase();

        if (
          eventType !== 'production' &&
          eventType !== 'creation' &&
          eventType !== 'παραγωγή' &&
          eventType !== 'δημιουργία'
        )
          return;

        const actors: LidoRecord['productionEvents'][number]['actors'] = [];
        const eventActors = this.findAllLocal(event, 'eventActor');
        eventActors.forEach((ea) => {
          const actorInRole = this.findLocal(ea, 'actorInRole');
          if (!actorInRole) return;
          const actor = this.findLocal(actorInRole, 'actor');
          if (!actor) return;

          // Per-actor values once, not once per name (no names × ids work).
          const actorID = this.getText(this.findLocal(actor, 'actorID'));
          const roleNode = this.findLocal(actorInRole, 'roleActor');
          const role = this.getText(this.findLocal(roleNode, 'term'));

          const names = this.findAllLocal(actor, 'nameActorSet');
          names.forEach((ns) => {
            const appel = this.pickNode(this.findAllLocal(ns, 'appellationValue'));
            const nm = this.getText(appel);
            if (!nm) return;
            actors.push({
              name: nm,
              lang: this.getLang(appel),
              actorID,
              role,
            });
          });
        });

        const dates: LidoRecord['productionEvents'][number]['dates'] = [];
        const eventDates = this.findAllLocal(event, 'eventDate');
        eventDates.forEach((ed) => {
          const date = this.findLocal(ed, 'date');
          dates.push({
            earliest: this.getText(this.findLocal(date, 'earliestDate')),
            latest: this.getText(this.findLocal(date, 'latestDate')),
            displayDate: this.getText(this.findLocal(ed, 'displayDate')),
          });
        });

        const places: LidoRecord['productionEvents'][number]['places'] = [];
        const eventPlaces = this.findAllLocal(event, 'eventPlace');
        eventPlaces.forEach((ep) => {
          const place = this.findLocal(ep, 'place');
          const placeID = this.findLocal(place, 'placeID');
          // One name over every namePlaceSet (a repeated set used to give no name at all).
          const appel = this.pickNode(this.findAllLocal(this.findAllLocal(place, 'namePlaceSet'), 'appellationValue'));
          const nm = this.getText(appel);
          if (!nm) return;
          places.push({
            name: nm,
            lang: this.getLang(appel),
            placeID: this.getText(placeID) || undefined,
          });
        });

        // Materials & techniques (our exporter writes them; reading them back was
        // missing, so a LIDO round trip lost them). Only typed terms are read: lido:type is
        // "material" / "technique" (any case) or a URI ending in /material, /technique.
        // displayMaterialsTech (free text, no type) is not split.
        const materials: string[] = [];
        const techniques: string[] = [];
        this.findAllLocal(event, 'eventMaterialsTech').forEach((emt) => {
          this.findAllLocal(emt, 'materialsTech').forEach((mt) => {
            this.findAllLocal(mt, 'termMaterialsTech').forEach((tmt) => {
              const type = String(this.attr(tmt, 'type') || '').trim().toLowerCase().split('/').pop();
              const list = type === 'material' ? materials : type === 'technique' ? techniques : null;
              if (!list) return;
              const v = this.getText(this.findLocal(tmt, 'term'));
              if (v) list.push(v);
            });
          });
        });

        rec.productionEvents.push({ actors, dates, places, materials, techniques });
      });
    }

    const subjectWrap = this.findLocal(desc, 'objectRelationWrap');
    if (subjectWrap) {
      const subjSetsWrap = this.findLocal(subjectWrap, 'subjectWrap');
      const subjSets = this.findAllLocal(subjSetsWrap || subjectWrap, 'subjectSet');
      subjSets.forEach((ss) => {
        const subject = this.findLocal(ss, 'subject');
        if (!subject) return;
        const concepts = this.findAllLocal(subject, 'subjectConcept');
        concepts.forEach((sc) => {
          const terms = this.findAllLocal(sc, 'term');
          const conceptID = this.getText(this.findLocal(sc, 'conceptID')); // once per concept
          terms.forEach((t) => {
            const v = this.getText(t);
            if (!v) return;
            rec.subjects.push({
              term: v,
              lang: this.getLang(t),
              conceptID,
            });
          });
        });
      });
    }

  }

  private readAdministrative(admin: any, rec: LidoRecord): void {
    {
      // rightsWorkSet may repeat (in a block and across blocks): the first set that names a type
      // or a holder wins; when none does, the first set (empty values) — a repeated set used to
      // give empty values even when one of them had content.
      for (const rightsSet of this.findAllLocal(this.findLocal(admin, 'rightsWorkWrap'), 'rightsWorkSet')) {
        const said = rec.rightsWorkSet && (rec.rightsWorkSet.type || rec.rightsWorkSet.holder);
        if (said) break;
        const rightsType = this.findLocal(rightsSet, 'rightsType');
        const holderNode = this.findLocal(rightsSet, 'rightsHolder');
        // The name lives in legalBodyName/appellationValue (as for the repository
        // below); reading legalBodyName itself lost it. Bare text in legalBodyName is still accepted.
        const holderName = this.findLocal(holderNode, 'legalBodyName');
        const set = {
          type: this.getText(this.findLocal(rightsType, 'term')),
          holder: this.getText(this.pickNode(this.findAllLocal(holderName, 'appellationValue'))) || this.getText(holderName),
        };
        if (!rec.rightsWorkSet || set.type || set.holder) rec.rightsWorkSet = set;
      }

      // recordSource may repeat: the first one with a name (name and language from one node).
      for (const source of this.findAllLocal(this.findLocal(admin, 'recordWrap'), 'recordSource')) {
        if (rec.repository) break;
        const nameNode = this.findLocal(source, 'legalBodyName');
        const appel = this.pickNode(this.findAllLocal(nameNode, 'appellationValue'));
        const nm = this.getText(appel);
        if (nm) {
          rec.repository = {
            name: nm,
            lang: this.getLang(appel),
            id: this.getText(this.findLocal(source, 'legalBodyID')),
          };
        }
      }

      const resourceWrap = this.findLocal(admin, 'resourceWrap');
      if (resourceWrap) {
        const resSets = this.findAllLocal(resourceWrap, 'resourceSet');
        resSets.forEach((rs) => {
          // Every resourceRepresentation of the set (a repeated one used to drop them all); the
          // set's description applies to each.
          const reps = this.findAllLocal(rs, 'resourceRepresentation');
          if (!reps.length) return;
          const description = this.getText(this.findLocal(rs, 'resourceDescription'));
          for (const rep of reps) {
            const url = this.getText(this.findLocal(rep, 'linkResource'));
            if (!url) continue;
            const type = this.attr(rep, 'type');
            // The same file listed again (another block / language, or repeated in one
            // block) is ONE resource — one media row on import. Identity = link URL; the first
            // non-empty type and description win. Distinct URLs stay distinct, in document order.
            const same = rec.resourceByUrl.get(url);
            if (same) {
              if (!same.type && type) same.type = type;
              if (!same.description && description) same.description = description;
              continue;
            }
            const res = { url, type, description };
            rec.resourceByUrl.set(url, res);
            rec.resources.push(res);
          }
        });
      }
    }
  }

  /** Same policy as the per-language labels: first preferred non-empty title, else first non-empty. */
  private primaryTitle(titles: LidoRecord['titles']): string {
    return (titles.find((t) => t.pref && t.value) || titles.find((t) => t.value))?.value || '';
  }

  private mapToEntity(rec: LidoRecord): Record<string, any> {
    // Per language the preferred title wins; otherwise the first non-empty one.
    const labels: Record<string, string> = {};
    rec.titles.forEach((t) => {
      if (t.value && t.pref && !labels[t.lang]) labels[t.lang] = t.value;
    });
    rec.titles.forEach((t) => {
      if (t.value && !labels[t.lang]) labels[t.lang] = t.value;
    });

    const descriptions: Record<string, string> = {};
    rec.descriptions.forEach((d) => {
      if (d.value && !descriptions[d.lang]) descriptions[d.lang] = d.value;
    });

    // Work type: the Greek term of any work type, else the English one, else the first term.
    const workTerms = (rec.objectWorkType || []).map((w) => w.term || {});
    const entityTypeLabel =
      workTerms.map((t) => t['el']).find(Boolean) ||
      workTerms.map((t) => t['en']).find(Boolean) ||
      workTerms.map((t) => Object.values(t)[0]).find(Boolean) ||
      'Object';

    const primaryActor = rec.productionEvents[0]?.actors[0];
    const dateInfo = rec.productionEvents[0]?.dates[0];
    const placeInfo = rec.productionEvents[0]?.places[0];

    // Date bounds: explicit LIDO earliest/latest always win. Only when a record
    // carries NO explicit bounds at all do we fall back to parsing the human
    // displayDate (e.g. "1850", "19ος αι.") so display-only records still get
    // structured bounds the OAI emitter can serialise as <lido:date>. We never
    // blend an explicit bound with a parsed one from the displayDate field — that
    // mixes two sources and could yield an unasserted / inverted range.
    let dateEarliest = dateInfo?.earliest || undefined;
    let dateLatest = dateInfo?.latest || undefined;
    if (dateInfo?.displayDate && !dateEarliest && !dateLatest) {
      const parsed = parseDateRange(dateInfo.displayDate);
      dateEarliest = parsed.earliest || undefined;
      dateLatest = parsed.latest || undefined;
    }

    return {
      crm_class: 'E22',
      entity_type_label: entityTypeLabel,
      labels,
      descriptions,
      measurements: rec.measurements,
      measurements_display: rec.measurementDisplays,
      // From every production event, in document order, without duplicates.
      materials: [...new Set(rec.productionEvents.flatMap((e) => e.materials))],
      techniques: [...new Set(rec.productionEvents.flatMap((e) => e.techniques))],
      classifications: rec.classifications,
      subjects: rec.subjects,
      production: rec.productionEvents[0]
        ? {
            actor: primaryActor
              ? {
                  name: primaryActor.name,
                  lang: primaryActor.lang,
                  actorID: primaryActor.actorID,
                  role: primaryActor.role,
                }
              : null,
            date_earliest: dateEarliest,
            date_latest: dateLatest,
            date_display: dateInfo?.displayDate,
            place: placeInfo
              ? { name: placeInfo.name, lang: placeInfo.lang, placeID: placeInfo.placeID }
              : null,
          }
        : null,
      repository: rec.repository,
      resources: rec.resources,
      rights: rec.rightsWorkSet,
      external_ids: rec.lidoRecID ? { lido_id: rec.lidoRecID } : {},
    };
  }
}

const reader = new LidoReader();

/** Parse a LIDO document (one lido:lido or a lidoWrap of many) into rows. Never throws. */
export function parseLido(xml: string | Buffer): ParseResult {
  return reader.parse(xml);
}
