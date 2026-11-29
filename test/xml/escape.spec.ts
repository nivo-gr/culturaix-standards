// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import { escapeXml } from '../../src';
import { escapeCdwa } from '../../src/xml/escape-cdwa';

// Expected values are literals: escapeXml must stay byte-identical to the escaping used by the
// CulturaIX OAI-PMH Dublin Core and LIDO exporters. That code lives in a separate (non-public)
// code base and cannot be imported here; the cross-check against it runs on the CulturaIX side.
describe('escapeXml', () => {
  it('escapes & < > " and leaves the apostrophe as is', () => {
    expect(escapeXml('a&<>"\'')).toBe('a&amp;&lt;&gt;&quot;\'');
  });

  it('escapes & first, so existing entities are escaped again (no double-unescape)', () => {
    expect(escapeXml('&amp; &lt;')).toBe('&amp;amp; &amp;lt;');
  });

  it('returns an empty string for undefined, null and the empty string', () => {
    expect(escapeXml(undefined)).toBe('');
    expect(escapeXml(null)).toBe('');
    expect(escapeXml('')).toBe('');
  });

  it('treats falsy values (0, NaN, false) as empty, like the exporters', () => {
    expect(escapeXml(0)).toBe('');
    expect(escapeXml(NaN)).toBe('');
    expect(escapeXml(false)).toBe('');
  });

  it('renders other numbers as text', () => {
    expect(escapeXml(5)).toBe('5');
    expect(escapeXml(-1.5)).toBe('-1.5');
    expect(escapeXml(1821)).toBe('1821');
  });

  it('leaves Greek text, guillemets and emoji unchanged', () => {
    expect(escapeXml('Πορτρέτο «ναυάρχου» — Ά ΐ ΰ 🚢🏛️')).toBe('Πορτρέτο «ναυάρχου» — Ά ΐ ΰ 🚢🏛️');
    expect(escapeXml('Demo Museum & Αρχείο <νέο>')).toBe('Demo Museum &amp; Αρχείο &lt;νέο&gt;');
  });

  it('does not touch whitespace (TAB, LF, CR, spaces)', () => {
    expect(escapeXml('  a\nb\t\r ')).toBe('  a\nb\t\r ');
  });

  it('drops characters XML 1.0 forbids (C0 controls, U+FFFE/U+FFFF, lone surrogates)', () => {
    expect(escapeXml('A\u0000B')).toBe('AB');
    expect(escapeXml('\u0001')).toBe('');
    expect(escapeXml('x\u0008\u000B\u000C\u000E\u001Fy')).toBe('xy');
    expect(escapeXml('a\uFFFEb\uFFFFc')).toBe('abc');
    expect(escapeXml('\uD800')).toBe('');
    expect(escapeXml('a\uDC00b')).toBe('ab');
    expect(escapeXml('\uD800\uD83D\uDE00')).toBe('😀');
    expect(escapeXml('<\u0000&>"')).toBe('&lt;&amp;&gt;&quot;');
  });

  it('keeps Greek and emoji (proper surrogate pairs) next to dropped characters', () => {
    expect(escapeXml('😀 Αμφορέας\u0000 «ά» 🏛️')).toBe('😀 Αμφορέας «ά» 🏛️');
  });
});

describe('escapeCdwa', () => {
  it('drops characters XML 1.0 forbids and keeps valid text', () => {
    expect(escapeCdwa('A\u0000B')).toBe('AB');
    expect(escapeCdwa('\u0001')).toBe('');
    expect(escapeCdwa('a\uFFFEb\uFFFFc')).toBe('abc');
    expect(escapeCdwa('\uD800')).toBe('');
    expect(escapeCdwa('a\uDC00b')).toBe('ab');
    expect(escapeCdwa('😀 Αμφορέας «ά» 🏛️')).toBe('😀 Αμφορέας «ά» 🏛️');
    expect(escapeCdwa('a\tb\nc\rd')).toBe('a\tb\nc\rd');
    expect(escapeCdwa("<\u0000&>'")).toBe('&lt;&amp;&gt;&apos;');
  });
});
