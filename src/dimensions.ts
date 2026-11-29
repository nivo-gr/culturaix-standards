// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// Measurement normalisation shared by the LIDO and CDWA Lite exporters.
//
// The stored dimensions come in several shapes; all of them are normalised here into
// { type, value, unit? } pairs:
//   Shape A (LIDO-style):  [{ type, unit, value }]   (value may be a number)
//   Shape B (CA import):   [{ dimensions_width: [{ lang, text: "100 cm" }], dimensions_length: [...] }]
//   Shape C (plain text):  "ύψος 30 εκ."  (not an array → no pairs; emitted as display text only)
// Empty / valueless entries are dropped, so callers never emit a required element empty.

import type { ObjectRecord } from './types';

/**
 * Values are stored without per-field validation, so type/unit/value may be anything —
 * including objects. Only a string or a finite number is rendered; everything else is treated
 * as empty and is NEVER coerced (an object's `toString` may be missing and `String(v)` throw).
 */
function asText(v: unknown): string {
  if (typeof v === 'string') return v.trim();
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  return '';
}

export type DimensionPair = { type: string; value: string; unit?: string };

/** Normalise one stored dimensions value (shape A or B) into pairs; any other shape → []. */
export function dimensionPairs(dims: unknown): DimensionPair[] {
  const pairs: DimensionPair[] = [];
  if (!Array.isArray(dims)) return pairs;
  for (const d of dims) {
    if (d == null || typeof d !== 'object') continue;
    if ('value' in d) {
      const value = asText(d.value);
      if (value) pairs.push({ type: asText(d.type), value, unit: asText(d.unit) || undefined });
      continue;
    }
    // Shape B: object whose keys are dimension names → array of {lang,text} (or string)
    for (const [k, v] of Object.entries(d as Record<string, unknown>)) {
      const type = k.replace(/^dimensions_/, '');
      let text = '';
      if (Array.isArray(v) && v.length) {
        const first: unknown = v[0];
        text = first && typeof first === 'object' ? asText((first as { text?: unknown }).text) : asText(first);
      } else if (typeof v === 'string') text = v.trim();
      if (text) pairs.push({ type, value: text });
    }
  }
  return pairs;
}

/**
 * A measurement can be emitted STRUCTURED only when type, unit AND value are all present:
 * LIDO 1.0 measurementsSet requires measurementType + measurementUnit + measurementValue.
 * Anything less (e.g. shape B, where "150 cm" is one text) is emitted as display text only —
 * a unit is NEVER guessed or split out of the text.
 */
export function isCompleteMeasurement(p: DimensionPair): boolean {
  return !!(p.type && p.unit && p.value);
}

/**
 * A plain decimal number — optional sign, digits, optional decimal part with '.' or ',' —
 * and nothing else. Used where a schema indexes a measurement for retrieval (CDWA Lite
 * indexingMeasurementsSet): text such as "100 cm" or "30 εκ." is NOT numeric and stays display text.
 */
export function isNumericValue(value: string): boolean {
  return /^[+-]?\d+(?:[.,]\d+)?$/.test(value);
}

/** Human-readable text of one measurement: "type: value unit", omitting whatever is absent. */
export function measurementDisplay(p: DimensionPair): string {
  return `${p.type ? p.type + ': ' : ''}${p.value}${p.unit ? ' ' + p.unit : ''}`.trim();
}

export type MeasurementItem = { text: string; pair?: DimensionPair; complete: boolean };

/** The record fields the measurement plan reads. */
export type MeasurementSource = Pick<ObjectRecord, 'dimensions' | 'measurements' | 'measurementsDisplay'>;

/**
 * The ordered list of measurements both exporters emit (LIDO, CDWA Lite). Sources, in order:
 * `dimensions` pairs, plain-text `dimensions` (verbatim), imported `measurements`, imported
 * `measurementsDisplay` texts.
 * Dedup:
 *  - a COMPLETE (type+unit+value) measurement is deduplicated only against other complete ones,
 *    by the (type, value, unit) tuple — it is never dropped because of an equal display text;
 *  - a display-only item (incomplete pair, plain text, measurementsDisplay) is dropped when its
 *    trimmed text equals the display form of an emitted complete measurement or an earlier text.
 * Non-string / blank display entries are ignored; nothing is parsed into type/unit.
 */
export function planMeasurements(src: MeasurementSource | null | undefined): MeasurementItem[] {
  const candidates: MeasurementItem[] = [];
  const addPairs = (dims: unknown) => {
    for (const p of dimensionPairs(dims)) {
      candidates.push({ text: measurementDisplay(p), pair: p, complete: isCompleteMeasurement(p) });
    }
  };
  const addText = (v: unknown) => {
    if (typeof v === 'string' && v.trim()) candidates.push({ text: v.trim(), complete: false });
  };
  addPairs(src?.dimensions);
  addText(src?.dimensions);
  addPairs(src?.measurements);
  const md: unknown = src?.measurementsDisplay;
  (Array.isArray(md) ? md : [md]).forEach(addText);

  const tuple = (p: DimensionPair) => JSON.stringify([p.type, p.value, p.unit]);
  const structuredTexts = new Set(candidates.filter((c) => c.complete).map((c) => c.text));
  const seenTuples = new Set<string>();
  const seenTexts = new Set<string>();
  const out: MeasurementItem[] = [];
  for (const c of candidates) {
    if (c.complete) {
      const k = tuple(c.pair as DimensionPair);
      if (seenTuples.has(k)) continue;
      seenTuples.add(k);
    } else {
      if (structuredTexts.has(c.text) || seenTexts.has(c.text)) continue;
      seenTexts.add(c.text);
    }
    out.push(c);
  }
  return out;
}
