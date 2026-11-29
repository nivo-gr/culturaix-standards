// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import { stripXmlForbiddenChars } from './chars';

/**
 * Escaping used by the CDWA Lite exporter (it differs from `escapeXml` on purpose, to keep
 * the CDWA Lite output byte-identical to the CulturaIX exporter):
 *  - also escapes the apostrophe (`'` → `&apos;`), so the text is safe in any attribute quoting;
 *  - only `undefined` and `null` give `''`; every other value is converted with `String()`,
 *    so `0` → `"0"` and `false` → `"false"`.
 * Like `escapeXml`, it drops the characters XML 1.0 forbids (see `stripXmlForbiddenChars`).
 */
export function escapeCdwa(s: unknown): string {
  return stripXmlForbiddenChars(String(s ?? ''))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
