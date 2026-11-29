// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// CSV reader: first row = column names; cells trimmed; empty lines skipped; UTF-8 BOM removed.
// Never throws — a malformed document gives no rows and one error message. Each column must have a
// name of its own (after trimming): a repeated or blank name refuses the file (a repeated name
// used to keep only the last cell, silently).
import { parse } from 'csv-parse/sync';
import type { ParsedRow, ParseResult } from '../types';

const NEWLINE = /\r\n|\r|\n/g;
const countNewlines = (s: string) => (s.match(NEWLINE) || []).length;
/** Newlines of the blank / whitespace-only lines that csv-parse skipped before a record. */
const leadingBlankLines = (raw: string) => countNewlines((raw.match(/^(?:[ \t]*(?:\r\n|\r|\n))*/) || [''])[0]);

/** The header problems as one message ("" when every column has a name of its own). */
function csvHeaderProblem(names: string[]): string {
  const problems: string[] = [];
  const firstAt = new Map<string, number>();
  names.forEach((raw, i) => {
    const name = String(raw ?? '').trim();
    if (!name) {
      problems.push(`Blank column name (column ${i + 1})`);
      return;
    }
    const first = firstAt.get(name);
    if (first === undefined) firstAt.set(name, i + 1);
    else problems.push(`Duplicate column name ${JSON.stringify(name)} (columns ${first} and ${i + 1})`);
  });
  return problems.join('; ');
}

/** csv-parse `columns` option: the header row as column names, refused when csvHeaderProblem finds one. */
const checkedColumns = (names: string[]): string[] => {
  const problem = csvHeaderProblem(names);
  if (problem) throw new Error(problem);
  return names;
};

/** ParsedRow.line = the physical line where the record starts (blank lines and multi-line cells counted). */
export function parseCsv(text: string | Buffer, options?: { delimiter?: string }): ParseResult {
  const errors: string[] = [];
  const opts = {
    skip_empty_lines: true,
    trim: true,
    delimiter: options?.delimiter || ',',
    bom: true,
  };

  try {
    const records = parse(text, { ...opts, columns: checkedColumns, raw: true }) as unknown as Array<{
      record: Record<string, string>;
      raw: string;
    }>;

    if (!records.length) {
      return { format: 'csv', rows: [], headers: [], total: 0, errors: ['Empty file'] };
    }

    // Physical start line of each record. Each raw text holds the skipped blank lines before the
    // record, the record (with the extra lines of quoted multi-line cells) and its line break;
    // the header's raw text comes from parsing the first record alone.
    const header = parse(text, { ...opts, raw: true, to: 1 }) as unknown as Array<{ raw: string }>;
    let consumed = 1 + countNewlines(header[0]?.raw || '');

    const headers = Object.keys(records[0].record);
    const rows: ParsedRow[] = records.map(({ record, raw }) => {
      const line = consumed + leadingBlankLines(raw);
      consumed += countNewlines(raw);
      return { raw: record, errors: [], line };
    });

    return { format: 'csv', rows, headers, total: rows.length, errors };
  } catch (err: unknown) {
    return { format: 'csv', rows: [], headers: [], total: 0, errors: [(err as Error).message] };
  }
}
