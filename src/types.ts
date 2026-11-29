// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// Public input/output types of the library.
//
// ObjectRecord is the plain input of every exporter. Each field corresponds to one value that
// the CulturaIX exporters read from a stored record; the comment after each field names that
// source property ("core." = the record's core data, "actor." / "place." / "media." = rows
// attached to it). Nothing is fetched by the library: the caller builds the object, including
// every URL.

/** Text in Greek and/or English. */
export interface LocalizedText {
  el?: string;
  en?: string;
}

/** External identifiers of a person or group (LIDO actorID). */
export interface ActorExternalIds {
  /** VIAF id or full URL; a bare id becomes https://viaf.org/viaf/<id>.   ← actor.external_ids.viaf */
  viaf?: string;
  /** Wikidata QID or full URL; a bare id becomes https://www.wikidata.org/wiki/<id>.   ← actor.external_ids.wikidata */
  wikidata?: string;
  /** Local actor id (emitted as lido:type="local").   ← actor.external_ids.actorID */
  actorID?: string | number;
}

/** A person or group linked to the production event. */
export interface ObjectActor {
  /** Name; Greek preferred, English as fallback.   ← actor.labels */
  name: LocalizedText;
  /** CIDOC-CRM property of the link, e.g. "P14_carried_out_by", "P14i_performed" (selects the role term).   ← actor.predicate */
  predicate: string;
  /** CIDOC-CRM class of the actor; "E74" (group) → LIDO type "group", anything else → "person".   ← actor.crm_class */
  crmClass: string;
  external?: ActorExternalIds;
}

/** A place linked to the production event. */
export interface ObjectPlace {
  /** Place name; Greek preferred, English as fallback.   ← place.labels */
  name: LocalizedText;
  external?: {
    /**
     * A full http(s) URL is emitted as lido:type="URI" — with lido:source="TGN" for a Getty TGN URL
     * (vocab.getty.edu/tgn/…) or when `tgn` is true, lido:source="Wikidata" for a wikidata.org
     * /wiki/Q… or /entity/Q… URL, no lido:source otherwise; any other value as a local id.
     * ← place.core_data.external_ids.placeID
     */
    placeID?: string | number;
    /** true: the placeID URL is a TGN id (lido:source="TGN") whatever its host.   ← place.core_data.external_ids.tgn */
    tgn?: boolean;
  };
}

/** A digital resource (image, video, document, 3D model) of the object. */
export interface ObjectResource {
  /** Resource id.   ← media.id */
  id: string;
  /** Public URL of the file. Built by the caller (the library knows no host).   ← built by the API from media.id */
  url: string;
  /** MIME type; selects the resource type (image/video/audio/document/3d).   ← media.mimetype */
  mimeType?: string;
  /** Rights statement of the resource.   ← media.rights_status */
  rights?: string;
}

/** One museum object, as read by the exporters. */
export interface ObjectRecord {
  /** Inventory number / record id.   ← idno */
  id: string;
  /** Title.   ← labels */
  title: LocalizedText;
  /**
   * Last modification time, ISO 8601 string or Date. Absent or unparseable → the
   * modification date is omitted (LIDO recordInfoSet) / left empty (CDWA Lite).   ← updated_at
   */
  modifiedAt?: string | Date;
  /** Object / work type.   ← core.object_type */
  objectType?: string;
  /** Classification category (preferred over objectType for dc:type).   ← core.ekt_category */
  ektCategory?: string;
  /** Description.   ← core.description */
  description?: LocalizedText;
  /** Public description (CDWA Lite descriptiveNote).   ← core.public_description */
  publicDescription?: LocalizedText | string;
  /** Inscription text (CDWA Lite inscriptions).   ← core.inscription */
  inscription?: LocalizedText | string;
  /** Material(s); a single string is one material.   ← core.material */
  material?: string | string[];
  /** Technique(s); a single string is one technique.   ← core.technique */
  technique?: string | string[];
  /** Date as written, e.g. "αρχές 19ου αι.".   ← core.creation_date_display */
  creationDateDisplay?: string;
  /** Earliest date bound; a number is a year (negative = BC).   ← core.creation_date_earliest */
  earliestDate?: string | number;
  /** Latest date bound; a number is a year (negative = BC).   ← core.creation_date_latest */
  latestDate?: string | number;
  /**
   * Dimensions in any of the stored shapes, normalised inside the library:
   * a list of `{ type, unit, value }`, a list of `{ dimensions_<type>: [{ lang, text }] }`,
   * or one plain text.   ← core.dimensions
   */
  dimensions?: unknown;
  /** Structured measurements written by imports; same shapes as `dimensions`.   ← core.measurements */
  measurements?: unknown;
  /** Measurement texts written by imports (display only, never parsed).   ← core.measurements_display */
  measurementsDisplay?: string | string[];
  /** Rights statement of the object.   ← core.rights_status */
  rights?: string;
  /** People and groups of the production event.   ← __production_actors */
  actors?: ObjectActor[];
  /** Places of the production event.   ← __production_places */
  places?: ObjectPlace[];
  /** Subject terms (one label per subject).   ← __subject_labels (Greek label of each subject term) */
  subjects?: string[];
  /** Digital resources, in output order.   ← __media */
  resources?: ObjectResource[];
}

/** The holding institution (repository / record source). */
export interface Institution {
  /** Name; Greek preferred, then English, or one plain string.   ← tenant.name */
  name: LocalizedText | string;
  /** Institution URI. Not emitted by the current exporters; reserved for callers.   ← (none) */
  uri?: string;
}

// ---------- import (CSV / LIDO readers) ----------

/** Input format of a parse result. */
export type ImportFormat = 'csv' | 'lido';

/** One parsed input row. */
export interface ParsedRow {
  /** The row as read (CSV: column → cell; LIDO: extracted raw fields). */
  raw: Record<string, string>;
  /** The row mapped to record fields (LIDO reader). */
  mapped?: Record<string, unknown>;
  /** Problems found in this row. */
  errors: string[];
  /** CSV: 1-based line of the row (the header is line 1). LIDO: 1-based record number. */
  line?: number;
}

/** Result of parsing one CSV or LIDO document. Parsers never throw; errors are reported here. */
export interface ParseResult {
  format: ImportFormat;
  rows: ParsedRow[];
  headers: string[];
  total: number;
  errors: string[];
  meta?: Record<string, unknown>;
}

// ---------- dates ----------

/** A date expression and its bounds as ISO-like dates ("1821-01-01", "-480-12-31"). */
export interface ParsedDateRange {
  /** The input, trimmed. */
  display: string;
  earliest: string | null;
  latest: string | null;
  /** true when the expression is BC (π.Χ. / BC / BCE). */
  is_bc?: boolean;
}
