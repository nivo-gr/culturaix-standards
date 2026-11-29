// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// Characters that XML 1.0 forbids anywhere in a document (the `Char` production:
// #x9 | #xA | #xD | [#x20-#xD7FF] | [#xE000-#xFFFD] | [#x10000-#x10FFFF]). They cannot be
// escaped either (`&#0;` is just as invalid), so the exporters DROP them: C0 controls other than
// TAB/LF/CR, U+FFFE, U+FFFF, and UTF-16 surrogates that are not part of a proper pair.
// Valid text — Greek, emoji written as surrogate pairs, TAB/LF/CR — is left untouched.
const XML_FORBIDDEN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Remove every character XML 1.0 does not allow; everything else is returned unchanged. */
export function stripXmlForbiddenChars(s: string): string {
  return s.replace(XML_FORBIDDEN, '');
}
