// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// Greek and English date expressions → earliest/latest bounds. Pure function; no clock, no locale.
import type { ParsedDateRange } from '../types';

// Conventions: a BC year N is stored as the historical year -N ("-480-01-01",
// not astronomical -479, no zero padding). A century needs an explicit marker (ordinal suffix
// ος/ου/th/st/nd/rd and/or a century word) — a bare "480 π.Χ." is a year, not century 80.
// Like the AD rule (19ος αι. → 1800..1899), BC century N = -N*100 .. -((N-1)*100+1).
//
// Free text is read by a single linear scan into tokens (no backtracking regex over the
// whole input), then matched against ONE expression:
//   [circa] endpoint [ separator [circa] endpoint ]      endpoint = number [century word] [era]
// Descriptive words may stand before or after the expression ("αρχές 19ου αι.", "ύστερη
// αρχαϊκή, 6ος–5ος αιώνας π.Χ. (;)"); anything else — a word between its parts, a third endpoint,
// an extra number or era marker, a number glued to a word ("1850s") — gives null bounds.
// A range is read whole or not at all. Not supported (null bounds): ranges across the era
// (π.Χ. → μ.Χ.), ascending BC / descending AD ends, a shortened second year ("480–50 π.Χ."),
// an era marker on the first end only, a year paired with a century.

/** Longer input is not a date expression (and bounds the work done on it). */
export const MAX_DATE_EXPRESSION_LENGTH = 200;

type Tok =
  | { t: 'num'; v: string; ord: boolean }
  | { t: 'cent' }
  | { t: 'bc' }
  | { t: 'ad' }
  | { t: 'circa' }
  | { t: 'sep' }
  | { t: 'word' }
  | { t: 'bad' };

// Sticky patterns tried at the current position. Each is a short alternation of literals with at
// most one bounded \s? — none can backtrack over more than a few characters.
const ERA_BC = /(?:π\.\s?[ΧX]\.?|B\.?C\.?(?:E\.?)?)(?!\p{L})/iuy;
const ERA_AD = /(?:μ\.\s?[ΧX]\.?|A\.?D\.?|C\.?E\.?)(?!\p{L})/iuy;
const CENT_WORD = /(?:αιώνας|αιώνα|αι\.?|century|cent\.?)(?!\p{L})/iuy;
const C_DOT = /c\.?(?!\p{L})/iuy; // after a number: century ("2nd c."); otherwise circa
const CIRCA_WORD = /(?:περίπου|περ\.?|π\.|circa|ca\.?)(?!\p{L})/iuy;
const SEP_WORD = /(?:έως|to)(?!\p{L})/iuy;
const WORD = /\p{L}+\.?/uy;
const DIGITS = /\d+/y;
const ORDINAL = /(?:ος|ου|th|st|nd|rd)(?!\p{L})/iuy;
const LETTER = /\p{L}/u;

function stick(re: RegExp, s: string, i: number): number {
  re.lastIndex = i;
  const m = re.exec(s);
  return m ? m[0].length : 0;
}

function tokenize(s: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    let n: number;
    if ((n = stick(DIGITS, s, i))) {
      const v = s.slice(i, i + n);
      i += n;
      const o = stick(ORDINAL, s, i);
      let era: number;
      if (o) {
        i += o;
        out.push({ t: 'num', v, ord: true });
      } else if ((era = stick(ERA_BC, s, i)) || (era = stick(ERA_AD, s, i))) {
        // A complete era marker glued to the number ("480BC", "480π.Χ.").
        out.push({ t: 'num', v, ord: false }, stick(ERA_BC, s, i) ? { t: 'bc' } : { t: 'ad' });
        i += era;
      } else if (i < s.length && LETTER.test(s[i])) {
        out.push({ t: 'bad' }); // "1850s", "1η"
        i += stick(WORD, s, i);
      } else {
        out.push({ t: 'num', v, ord: false });
      }
    } else if (ch === '-' || ch === '–' || ch === '—' || ch === '/') {
      out.push({ t: 'sep' });
      i++;
    } else if (ch === '~') {
      out.push({ t: 'circa' });
      i++;
    } else if (LETTER.test(ch)) {
      const prev = out[out.length - 1];
      if ((n = stick(ERA_BC, s, i))) out.push({ t: 'bc' });
      else if ((n = stick(ERA_AD, s, i))) out.push({ t: 'ad' });
      else if ((n = stick(CENT_WORD, s, i))) out.push({ t: 'cent' });
      else if ((n = stick(C_DOT, s, i))) out.push(prev && prev.t === 'num' ? { t: 'cent' } : { t: 'circa' });
      else if ((n = stick(CIRCA_WORD, s, i))) out.push({ t: 'circa' });
      else if ((n = stick(SEP_WORD, s, i))) out.push({ t: 'sep' });
      else {
        n = stick(WORD, s, i);
        out.push({ t: 'word' });
      }
      i += n;
    } else {
      i++; // whitespace and punctuation
    }
  }
  return out;
}

interface Endpoint {
  num: string;
  century: boolean;
  era?: 'bc' | 'ad';
  circa: boolean;
}

/** The token list as one expression, or null. */
function readExpression(toks: Tok[]): { a: Endpoint; b?: Endpoint } | null {
  let lo = 0;
  let hi = toks.length;
  while (lo < hi && toks[lo].t === 'word') lo++;
  while (hi > lo && toks[hi - 1].t === 'word') hi--;
  let p = lo;
  const endpoint = (): Endpoint | null => {
    let circa = false;
    if (p < hi && toks[p].t === 'circa') {
      circa = true;
      p++;
    }
    const n = toks[p];
    if (p >= hi || n.t !== 'num') return null;
    p++;
    let century = n.ord;
    if (p < hi && toks[p].t === 'cent') {
      century = true;
      p++;
    }
    let era: Endpoint['era'];
    const e = toks[p];
    if (p < hi && (e.t === 'bc' || e.t === 'ad')) {
      era = e.t;
      p++;
    }
    return { num: n.v, century, era, circa };
  };
  const a = endpoint();
  if (!a) return null;
  let b: Endpoint | undefined;
  if (p < hi && toks[p].t === 'sep') {
    p++;
    const e = endpoint();
    if (!e) return null;
    b = e;
  }
  return p === hi ? { a, b } : null;
}

const bcYear = (y: number, z: number, s: string): ParsedDateRange =>
  ({ display: s, earliest: `-${y}-01-01`, latest: `-${z}-12-31`, is_bc: true });
const bcCentury = (from: number, to: number, s: string): ParsedDateRange =>
  ({ display: s, earliest: `${-(from * 100)}-01-01`, latest: `${-((to - 1) * 100 + 1)}-12-31`, is_bc: true });
const adCentury = (from: number, to: number, s: string): ParsedDateRange =>
  ({ display: s, earliest: `${(from - 1) * 100}-01-01`, latest: `${(to - 1) * 100 + 99}-12-31` });

function interpret(x: { a: Endpoint; b?: Endpoint }, s: string): ParsedDateRange | null {
  const { a, b } = x;
  if (!b) {
    const v = parseInt(a.num);
    if (a.century) {
      if (a.num.length > 2 || v < 1) return null;
      return a.era === 'bc' ? bcCentury(v, v, s) : adCentury(v, v, s);
    }
    if (a.era === 'bc') return a.num.length <= 4 ? bcYear(v, v, s) : null;
    // A plain AD year is only read anchored (see parseDateRange) or with circa: ±5 years.
    if (a.circa && a.num.length === 4) return { display: s, earliest: `${v - 5}-01-01`, latest: `${v + 5}-12-31` };
    return null;
  }

  if (a.era && b.era && a.era !== b.era) return null; // across the era: not supported
  if (a.era && !b.era) return null; // "480 π.Χ. – 450": unclear
  const era = b.era;
  // A bare 1–2 digit number next to a century is a century ("6–5ος αι. π.Χ.").
  const aCent = a.century || (b.century && a.num.length <= 2);
  const bCent = b.century || (a.century && b.num.length <= 2);
  if (aCent !== bCent) return null; // a year with a century
  const from = parseInt(a.num);
  const to = parseInt(b.num);
  if (aCent) {
    if (a.num.length > 2 || b.num.length > 2 || from < 1 || to < 1) return null;
    if (era === 'bc') return from >= to ? bcCentury(from, to, s) : null;
    return from <= to ? adCentury(from, to, s) : null;
  }
  if (era === 'bc') {
    // BC years count down; an ascending pair or a shortened second year ("480–50") is unclear.
    if (a.num.length > 4 || from < to || b.num.length < a.num.length) return null;
    return bcYear(from, to, s);
  }
  // AD year range outside the anchored form: only with circa, four digits each, not descending.
  if ((a.circa || b.circa) && a.num.length === 4 && b.num.length === 4 && from <= to) {
    return { display: s, earliest: `${from}-01-01`, latest: `${to}-12-31` };
  }
  return null;
}

/** Gregorian calendar: month 1–12, day within the month, 29 February only in a leap year. */
function isCalendarDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return d <= days;
}

/**
 * Greek / English date expression → earliest/latest bounds.
 * A range is read whole (both ends) or not at all; see the grammar above.
 */
export function parseDateRange(input: string): ParsedDateRange {
  if (!input?.trim()) return { display: '', earliest: null, latest: null };

  const s = input.trim();
  const none: ParsedDateRange = { display: s, earliest: null, latest: null };
  if (s.length > MAX_DATE_EXPRESSION_LENGTH) return none;

  // Anchored forms (fixed shapes, no backtracking).
  if (/^\d{4}$/.test(s)) {
    return { display: s, earliest: `${s}-01-01`, latest: `${s}-12-31` };
  }
  const yearRange = s.match(/^(\d{4})(?:\s*[-/–—]\s*|\s+(?:έως|to)\s+)(\d{4})$/iu);
  if (yearRange) {
    if (parseInt(yearRange[1]) > parseInt(yearRange[2])) return none;
    return { display: s, earliest: `${yearRange[1]}-01-01`, latest: `${yearRange[2]}-12-31` };
  }
  const fullDate = s.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
  // A full date that is not in the calendar ("31/02/2025", "2025-13-01") gives no bounds.
  if (fullDate) {
    if (!isCalendarDate(+fullDate[3], +fullDate[2], +fullDate[1])) return none;
    const iso = `${fullDate[3]}-${fullDate[2].padStart(2, '0')}-${fullDate[1].padStart(2, '0')}`;
    return { display: s, earliest: iso, latest: iso };
  }
  const isoDate = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDate) {
    if (!isCalendarDate(+isoDate[1], +isoDate[2], +isoDate[3])) return none;
    return { display: s, earliest: s, latest: s };
  }

  const expr = readExpression(tokenize(s));
  return (expr && interpret(expr, s)) || none;
}
