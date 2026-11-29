// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// Dublin Core (simple, unqualified) for OAI-PMH metadataPrefix=oai_dc.

import { institutionName } from '../institution';
import type { Institution, ObjectRecord } from '../types';
import { escapeXml as esc } from '../xml/escape';

export const OAI_DC_NS = 'http://www.openarchives.org/OAI/2.0/oai_dc/';
export const DC_NS = 'http://purl.org/dc/elements/1.1/';
export const OAI_DC_XSD = 'http://www.openarchives.org/OAI/2.0/oai_dc.xsd';

/**
 * The `dc:*` elements of one record, as siblings without a root element (for embedding in a
 * caller's own `oai_dc:dc` / OAI-PMH `<metadata>`). Use `toDublinCore` for a complete document.
 */
export function toDublinCoreElements(r: ObjectRecord, inst: Institution): string {
  const labels = r.title || {};
  return [
    `<dc:title>${esc(labels.el || labels.en || '')}</dc:title>`,
    `<dc:identifier>${esc(r.id)}</dc:identifier>`,
    `<dc:type>${esc(r.ektCategory || r.objectType || '')}</dc:type>`,
    `<dc:description>${esc(r.description?.el || r.description?.en || '')}</dc:description>`,
    `<dc:date>${esc(r.creationDateDisplay || '')}</dc:date>`,
    `<dc:rights>${esc(r.rights || '')}</dc:rights>`,
    `<dc:source>${esc(institutionName(inst))}</dc:source>`,
    `<dc:language>el</dc:language>`,
  ].join('\n          ');
}

/** One complete `oai_dc:dc` document (root element + namespaces + schemaLocation). */
export function toDublinCore(r: ObjectRecord, inst: Institution): string {
  return `<oai_dc:dc xmlns:oai_dc="${OAI_DC_NS}"
                   xmlns:dc="${DC_NS}"
                   xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
                   xsi:schemaLocation="${OAI_DC_NS} ${OAI_DC_XSD}">
          ${toDublinCoreElements(r, inst)}
        </oai_dc:dc>`;
}
