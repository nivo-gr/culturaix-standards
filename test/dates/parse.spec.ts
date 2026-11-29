// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import { parseDateRange } from '../../src';

// Conventions: BC years are negative historical years without zero padding, "-480-01-01"
// (480 BC → -480, not the astronomical -479). Centuries: 19ος αι. → 1800..1899, so a BC
// century N spans N*100 BC .. (N-1)*100+1 BC: 5ος αι. π.Χ. → -500-01-01 .. -401-12-31.
const range = (s: string) => {
  const r = parseDateRange(s);
  return [r.earliest, r.latest, !!r.is_bc];
};

describe('parseDateRange', () => {
  describe('BC years (a bare BC year is never a century)', () => {
    it.each([
      ['480 π.Χ.', '-480-01-01', '-480-12-31'],
      ['80 π.Χ.', '-80-01-01', '-80-12-31'],
      ['5 π.Χ.', '-5-01-01', '-5-12-31'],
      ['480 BC', '-480-01-01', '-480-12-31'],
      ['1200 BCE', '-1200-01-01', '-1200-12-31'],
      ['480 π.X.', '-480-01-01', '-480-12-31'],
      ['480 π.Χ', '-480-01-01', '-480-12-31'],
      ['480 B.C.', '-480-01-01', '-480-12-31'],
      ['480 B.C.E.', '-480-01-01', '-480-12-31'],
    ])('%s → %s … %s', (s, e, l) => {
      expect(range(s)).toEqual([e, l, true]);
    });
  });

  describe('BC centuries need an explicit century marker', () => {
    it.each([
      ['5ος αι. π.Χ.', '-500-01-01', '-401-12-31'],
      ['5ος π.Χ.', '-500-01-01', '-401-12-31'],
      ['1ος αι. π.Χ.', '-100-01-01', '-1-12-31'],
      ['5th century BC', '-500-01-01', '-401-12-31'],
      ['4th century BCE', '-400-01-01', '-301-12-31'],
      ['5ος αιώνας π.Χ.', '-500-01-01', '-401-12-31'],
      ['5ος αιώνα π.Χ.', '-500-01-01', '-401-12-31'],
      ['2nd c. BC', '-200-01-01', '-101-12-31'],
      ['5th cent. BC', '-500-01-01', '-401-12-31'],
      ['5ος αι. π.X.', '-500-01-01', '-401-12-31'],
      ['5ος αι. π. Χ.', '-500-01-01', '-401-12-31'],
    ])('%s → %s … %s', (s, e, l) => {
      expect(range(s)).toEqual([e, l, true]);
    });
  });

  describe('a BC marker never yields AD bounds', () => {
    it.each(['ύστερη αρχαϊκή, 6ος–5ος αιώνας π.Χ. (;)', 'μέσα 2ου αι. προ Χριστού π.Χ.?'])('%s', (s) => {
      const r = parseDateRange(s);
      expect(r.earliest === null || r.earliest.startsWith('-')).toBe(true);
      expect(r.latest === null || r.latest.startsWith('-')).toBe(true);
    });

    it('unreadable BC text gives null bounds', () => {
      expect(range('ρωμαϊκή εποχή π.Χ.')).toEqual([null, null, false]);
    });

    it('AD markers and words containing "bc" are unaffected', () => {
      expect(range('5ος αι. μ.Χ.')).toEqual(['400-01-01', '499-12-31', false]);
      expect(range('19th century, abcd')).toEqual(['1800-01-01', '1899-12-31', false]);
    });
  });

  describe('AD forms', () => {
    it.each([
      ['1821', '1821-01-01', '1821-12-31'],
      ['1821-1830', '1821-01-01', '1830-12-31'],
      ['1821–1830', '1821-01-01', '1830-12-31'],
      ['1821/1830', '1821-01-01', '1830-12-31'],
      ['19ος αι.', '1800-01-01', '1899-12-31'],
      ['αρχές 19ου αι.', '1800-01-01', '1899-12-31'],
      ['c. 1850', '1845-01-01', '1855-12-31'],
      ['circa 1850', '1845-01-01', '1855-12-31'],
      ['περ. 1850', '1845-01-01', '1855-12-31'],
      ['~1850', '1845-01-01', '1855-12-31'],
      ['18th century', '1700-01-01', '1799-12-31'],
      ['5/3/1821', '1821-03-05', '1821-03-05'],
      ['25.03.1821', '1821-03-25', '1821-03-25'],
      ['1821-03-25', '1821-03-25', '1821-03-25'],
    ])('%s → %s … %s', (s, e, l) => {
      expect(range(s)).toEqual([e, l, false]);
    });
  });

  // A full date must exist in the calendar (month 1–12, day within the month, 29 February only in
  // a leap year); otherwise no bounds — they used to be invalid ISO dates ("2025-02-31").
  describe('full dates are checked against the calendar', () => {
    it.each([
      ['31/02/2025'], ['30.02.2024'], ['29/02/2023'], ['29/02/1900'], ['31/04/2025'], ['0/3/1821'],
      ['5/0/1821'], ['1/13/1821'], ['2025-13-01'], ['2025-00-10'], ['2025-02-30'], ['2023-02-29'],
      ['1900-02-29'], ['2025-04-31'], ['2025-01-00'],
    ])('%s → no bounds, display kept', (s) => {
      expect(parseDateRange(s)).toEqual({ display: s, earliest: null, latest: null });
    });

    it.each([
      ['29/02/2024', '2024-02-29'],
      ['29.02.2000', '2000-02-29'],
      ['2024-02-29', '2024-02-29'],
      ['2000-02-29', '2000-02-29'],
      ['31/12/2025', '2025-12-31'],
      ['31/01/2025', '2025-01-31'],
      ['30/04/2025', '2025-04-30'],
      ['28/02/2023', '2023-02-28'],
      ['2025-12-31', '2025-12-31'],
    ])('%s → %s', (s, iso) => {
      expect(parseDateRange(s)).toEqual({ display: s, earliest: iso, latest: iso });
    });
  });

  describe('ranges are read whole, never narrowed to one end (compound expressions)', () => {
    it.each([
      ['480–450 π.Χ.', '-480-01-01', '-450-12-31'],
      ['480-450 π.Χ.', '-480-01-01', '-450-12-31'],
      ['480 — 450 π.Χ.', '-480-01-01', '-450-12-31'],
      ['480 π.Χ. – 450 π.Χ.', '-480-01-01', '-450-12-31'],
      ['480 έως 450 π.Χ.', '-480-01-01', '-450-12-31'],
      ['480 to 450 BC', '-480-01-01', '-450-12-31'],
      ['525–500 π.Χ.', '-525-01-01', '-500-12-31'],
      ['π. 460–450 π.Χ.', '-460-01-01', '-450-12-31'],
      ['6ος–5ος αι. π.Χ.', '-600-01-01', '-401-12-31'],
      ['6ος–5ος αιώνας π.Χ.', '-600-01-01', '-401-12-31'],
      ['6ος αι. π.Χ. – 5ος αι. π.Χ.', '-600-01-01', '-401-12-31'],
      ['6th-5th century BC', '-600-01-01', '-401-12-31'],
      ['ύστερη αρχαϊκή, 6ος–5ος αιώνας π.Χ. (;)', '-600-01-01', '-401-12-31'],
    ])('BC %s → %s … %s', (s, e, l) => {
      expect(range(s)).toEqual([e, l, true]);
    });

    it.each([
      ['18ος–19ος αι.', '1700-01-01', '1899-12-31'],
      ['18th-19th century', '1700-01-01', '1899-12-31'],
      ['1821 - 1830', '1821-01-01', '1830-12-31'],
      ['1821 έως 1830', '1821-01-01', '1830-12-31'],
      ['περ. 1890-1900', '1890-01-01', '1900-12-31'],
      ['c. 1850–1860', '1850-01-01', '1860-12-31'],
    ])('AD %s → %s … %s', (s, e, l) => {
      expect(range(s)).toEqual([e, l, false]);
    });

    it.each([
      '450–480 π.Χ.', // ascending BC years: unclear
      '480–50 π.Χ.', // abbreviated second year: unclear
      '5ος–6ος αι. π.Χ.', // ascending BC centuries
      '100 π.Χ. – 100 μ.Χ.', // crosses the era
      '1ος αι. π.Χ. – 1ος αι. μ.Χ.',
      '19ος–18ος αι.', // descending AD centuries
      '1830-1821', // descending AD years
      'αρχές 18ου – τέλη 19ου αι.', // words between the two ends
      'c. 1850-60',
    ])('compound that cannot be read safely → null bounds: %s', (s) => {
      expect(range(s)).toEqual([null, null, false]);
    });
  });

  describe('a range must consume every date endpoint and era marker', () => {
    it.each([
      '6ος–5ος αι. π.Χ. – 1ος αι. μ.Χ.', // a third endpoint after a complete BC range
      '480–450 π.Χ. – 100 μ.Χ.',
      '480–450 π.Χ. και 300 π.Χ.', // an extra date after the range
      'περ. 1890-1900 ή 1910', // an extra year after a circa range
      'c. 1850–1860–1870',
      '18ος–19ος αι. – 20ός',
      '18ος–19ος αι. 1850',
      '5ος αι. π.Χ. 300 π.Χ.',
      '480 π.Χ. – 450', // era on the first end only
      '1850–19ος αι.', // a year and a century
      '1850s', // a number glued to a word
      '1η δεκαετία',
    ])('%s → null bounds', (s) => {
      expect(range(s)).toEqual([null, null, false]);
    });

    it('cross-era ranges (π.Χ. → μ.Χ.) are not supported: null bounds', () => {
      expect(range('100 π.Χ. – 100 μ.Χ.')).toEqual([null, null, false]);
      expect(range('6ος αι. π.Χ. – 1ος αι. μ.Χ.')).toEqual([null, null, false]);
    });

    it.each([
      ['ύστερη αρχαϊκή, 6ος–5ος αιώνας π.Χ. (;)', '-600-01-01', '-401-12-31', true],
      ['μέσα 5ου αι. π.Χ.', '-500-01-01', '-401-12-31', true],
      ['περίοδος: 480–450 π.Χ.', '-480-01-01', '-450-12-31', true],
      ['τέλη 18ου αι.', '1700-01-01', '1799-12-31', false],
      ['5ος αι. μ.Χ.', '400-01-01', '499-12-31', false],
      ['c. 1850 – c. 1860', '1850-01-01', '1860-12-31', false],
    ])('descriptive words around one complete expression are allowed: %s', (s, e, l, bc) => {
      expect(range(s)).toEqual([e, l, bc]);
    });

    it('words between the parts of an expression → null bounds', () => {
      expect(range('5ος αι. προ Χριστού π.Χ.')).toEqual([null, null, false]);
      expect(range('480 και 450 π.Χ.')).toEqual([null, null, false]);
    });
  });

  describe('an era marker glued to the number is read', () => {
    it.each([
      ['480BC', '-480-01-01', '-480-12-31'],
      ['480BCE', '-480-01-01', '-480-12-31'],
      ['480B.C.', '-480-01-01', '-480-12-31'],
      ['480π.Χ.', '-480-01-01', '-480-12-31'],
      ['480π.X.', '-480-01-01', '-480-12-31'],
      ['480π.Χ', '-480-01-01', '-480-12-31'],
      ['480–450BC', '-480-01-01', '-450-12-31'],
      ['480-450π.Χ.', '-480-01-01', '-450-12-31'],
      ['480π.Χ.–450π.Χ.', '-480-01-01', '-450-12-31'],
      ['5ος αι.π.Χ.', '-500-01-01', '-401-12-31'],
    ])('%s → %s … %s', (s, e, l) => {
      expect(range(s)).toEqual([e, l, true]);
    });

    it.each([
      ['5ος αι.μ.Χ.', '400-01-01', '499-12-31'],
      ['18ος–19ος αι.μ.Χ.', '1700-01-01', '1899-12-31'],
    ])('%s → %s … %s', (s, e, l) => {
      expect(range(s)).toEqual([e, l, false]);
    });

    it.each(['1850s', '1η δεκαετία', '480BCD', '480πΧ', '1850AD', '1850 CE', '100BC–100AD'])('%s → null bounds', (s) => {
      expect(range(s)).toEqual([null, null, false]);
    });
  });

  describe('linear time and a length cap', () => {
    it('200 characters are read; 201 give null bounds', () => {
      expect(range('x'.repeat(191) + ' 480 π.Χ.')).toEqual(['-480-01-01', '-480-12-31', true]);
      expect(('x'.repeat(191) + ' 480 π.Χ.').length).toBe(200);

      expect(parseDateRange('x'.repeat(192) + ' 480 π.Χ.')).toEqual({
        display: 'x'.repeat(192) + ' 480 π.Χ.', earliest: null, latest: null,
      });
    });

    it.each([
      ['20k hyphens', '1' + '-'.repeat(20000) + ' π.Χ.'],
      ['20k digits and hyphens', '1-'.repeat(10000) + '2 π.Χ.'],
      ['20k spaces', '1' + ' '.repeat(20000) + '–2 π.Χ.'],
    ])('adversarial input (%s) completes within 50 ms', (_label, s) => {
      const t0 = process.hrtime.bigint();
      const r = parseDateRange(s);
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      expect([r.earliest, r.latest]).toEqual([null, null]);
      expect(ms).toBeLessThan(50);
    });

    it('a 199-character adversarial expression is tokenised in linear time', () => {
      const s = '1' + '-'.repeat(190) + ' π.Χ.';
      expect(s.length).toBeLessThanOrEqual(200);
      const t0 = process.hrtime.bigint();
      for (let i = 0; i < 200; i++) parseDateRange(s);
      expect(Number(process.hrtime.bigint() - t0) / 1e6).toBeLessThan(50);
    });
  });

  it('keeps the trimmed input as display', () => {
    expect(parseDateRange('  1821 ').display).toBe('1821');
  });

  it('empty and unparseable input yield null bounds', () => {
    expect(parseDateRange('')).toEqual({ display: '', earliest: null, latest: null });
    expect(parseDateRange('   ')).toEqual({ display: '', earliest: null, latest: null });
    expect(range('αδιάγνωστο')).toEqual([null, null, false]);
  });
});
