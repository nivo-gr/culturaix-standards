// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import { parseCsv } from '../../src';

// Synthetic rows only.
describe('parseCsv', () => {
  it('comma (default): header row → columns, trimmed cells, line numbers from 2', () => {
    const r = parseCsv('idno,title\nDEMO-1, Αμφορέας \nDEMO-2,Λύχνος\n');
    expect(r.format).toBe('csv');
    expect(r.errors).toEqual([]);
    expect(r.headers).toEqual(['idno', 'title']);
    expect(r.total).toBe(2);
    expect(r.rows).toEqual([
      { raw: { idno: 'DEMO-1', title: 'Αμφορέας' }, errors: [], line: 2 },
      { raw: { idno: 'DEMO-2', title: 'Λύχνος' }, errors: [], line: 3 },
    ]);
  });

  it.each([
    [';', 'idno;title\nDEMO-1;Αμφορέας, μικρός\n'],
    ['\t', 'idno\ttitle\nDEMO-1\tΑμφορέας, μικρός\n'],
  ])('delimiter %j', (delimiter, text) => {
    const r = parseCsv(text, { delimiter });
    expect(r.errors).toEqual([]);
    expect(r.rows[0].raw).toEqual({ idno: 'DEMO-1', title: 'Αμφορέας, μικρός' });
  });

  it('strips a UTF-8 BOM (string and Buffer input)', () => {
    const text = '﻿idno,title\nDEMO-1,Αμφορέας\n';
    for (const input of [text, Buffer.from(text, 'utf8')]) {
      const r = parseCsv(input);
      expect(r.headers).toEqual(['idno', 'title']);
      expect(r.rows[0].raw.idno).toBe('DEMO-1');
    }
  });

  it('quoted field over several lines, with an escaped quote', () => {
    const r = parseCsv('idno,description\nDEMO-1,"Πρώτη γραμμή\nδεύτερη ""γραμμή"""\nDEMO-2,x\n');
    expect(r.errors).toEqual([]);
    expect(r.rows[0].raw.description).toBe('Πρώτη γραμμή\nδεύτερη "γραμμή"');
    expect(r.total).toBe(2);
  });

  it('skips empty lines', () => {
    const r = parseCsv('idno\n\nDEMO-1\n\n\nDEMO-2\n');
    expect(r.rows.map((x) => x.raw.idno)).toEqual(['DEMO-1', 'DEMO-2']);
  });

  it('header only / empty input → "Empty file"', () => {
    for (const t of ['idno,title\n', '']) {
      expect(parseCsv(t)).toEqual({ format: 'csv', rows: [], headers: [], total: 0, errors: ['Empty file'] });
    }
  });

  // A repeated column name used to keep only the last cell (errors: []). The header row must name
  // each column once, after trimming; a blank name is refused too. Whole file refused, no rows.
  it.each([
    ['title,title\nFirst,Second\n', 'Duplicate column name "title" (columns 1 and 2)'],
    ['idno, title ,title\nDEMO-1,a,b\n', 'Duplicate column name "title" (columns 2 and 3)'],
    ['idno,title,title\n', 'Duplicate column name "title" (columns 2 and 3)'],
    ['idno,,title\nDEMO-1,a,b\n', 'Blank column name (column 2)'],
    ['idno,title, \nDEMO-1,a,b\n', 'Blank column name (column 3)'],
    ['a,a,,a\n1,2,3,4\n', 'Duplicate column name "a" (columns 1 and 2); Blank column name (column 3); Duplicate column name "a" (columns 1 and 4)'],
  ])('header %j → no rows, error %j', (text, error) => {
    for (const input of [text, Buffer.from(text, 'utf8')]) {
      expect(parseCsv(input)).toEqual({ format: 'csv', rows: [], headers: [], total: 0, errors: [error] });
    }
  });

  it('same name with another delimiter, and after a BOM', () => {
    expect(parseCsv('﻿idno;idno\nA;B\n', { delimiter: ';' }).errors).toEqual(['Duplicate column name "idno" (columns 1 and 2)']);
  });

  it('distinct names that differ only in case are two columns', () => {
    const r = parseCsv('Title,title\nA,B\n');
    expect(r.errors).toEqual([]);
    expect(r.rows[0].raw).toEqual({ Title: 'A', title: 'B' });
  });

  it.each([
    ['unclosed quote', 'idno,title\nDEMO-1,"never closed\n'],
    ['wrong number of columns', 'idno,title\nDEMO-1,a,b\n'],
  ])('malformed input (%s) → no rows, one error, never throws', (_label, text) => {
    const r = parseCsv(text);
    expect(r.rows).toEqual([]);
    expect(r.total).toBe(0);
    expect(r.errors).toHaveLength(1);
    expect(typeof r.errors[0]).toBe('string');
  });
});

// ParsedRow.line = the PHYSICAL line where the record starts (1-based; header = line 1 when the
// file starts with it), counting blank lines and the extra lines of quoted multi-line cells.
describe('parseCsv — line numbers', () => {
  const lines = (text: string | Buffer) => parseCsv(text).rows.map((r) => [r.raw.idno, r.line]);

  it('plain file: data rows start at line 2', () => {
    expect(lines('idno,title\nDEMO-1,a\nDEMO-2,b\n')).toEqual([['DEMO-1', 2], ['DEMO-2', 3]]);
  });

  it('blank and whitespace-only lines are counted, also before the header', () => {
    expect(lines('\n\nidno,title\n\nDEMO-1,a\n  \n\nDEMO-2,b\n')).toEqual([['DEMO-1', 5], ['DEMO-2', 8]]);
  });

  it.each([['\n'], ['\r\n']])('quoted multi-line cells (line ending %j), string and Buffer', (nl) => {
    const text = ['idno,description', 'DEMO-1,"one', 'two', 'three"', '', 'DEMO-2,x', 'DEMO-3,"a', 'b"', 'DEMO-4,y', ''].join(nl);
    const expected = [['DEMO-1', 2], ['DEMO-2', 6], ['DEMO-3', 7], ['DEMO-4', 9]];
    expect(lines(text)).toEqual(expected);
    expect(lines(Buffer.from(text, 'utf8'))).toEqual(expected);
  });

  it('BOM and a header spanning two lines', () => {
    expect(lines('﻿idno,"long\nname"\nDEMO-1,a\n')).toEqual([['DEMO-1', 3]]);
  });

  it('other delimiter', () => {
    const r = parseCsv('idno;title\n\nDEMO-1;a\n', { delimiter: ';' });
    expect(r.rows.map((x) => [x.raw, x.line])).toEqual([[{ idno: 'DEMO-1', title: 'a' }, 3]]);
  });
});
