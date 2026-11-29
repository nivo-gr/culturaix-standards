// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import { stripXmlForbiddenChars } from './chars';

/**
 * Escape a value for use as XML text or inside a double-quoted attribute.
 *
 * Replaces `&`, `<`, `>` and `"` (in that order). The apostrophe is NOT escaped: every
 * attribute the exporters write is double-quoted.
 *
 * Empty input: `undefined`, `null`, `''` and every other falsy value (`0`, `NaN`, `false`)
 * give `''`, exactly like the escaping of the CulturaIX Dublin Core / LIDO exporters.
 * Any other non-string value (e.g. a non-zero number) is converted with `String()` first;
 * the original escaping throws a TypeError for such values, so no existing output differs.
 *
 * Characters XML 1.0 forbids (C0 controls other than TAB/LF/CR, U+FFFE, U+FFFF, lone UTF-16
 * surrogates) are dropped — they cannot be escaped. Greek, emoji and TAB/LF/CR are kept.
 */
export function escapeXml(s: unknown): string {
  if (!s) return '';
  return stripXmlForbiddenChars(String(s))
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
