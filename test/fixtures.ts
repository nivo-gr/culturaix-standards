// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// Synthetic test records ("Demo Museum", invented objects). Never real collection data.
import * as fs from 'fs';
import * as path from 'path';
import type { Institution, ObjectRecord } from '../src';

const DIR = path.join(__dirname, 'fixtures');

export const FIXTURE_NAMES = [
  'a-full',
  'b-english-only',
  'c-nearly-empty',
  'd-special-chars',
  'e-dimension-text',
  'f-bc-bounds',
  'g-nameless-actor-forbidden-chars',
  'h-zero-year',
  'i-place-languages',
  'j-place-sources',
] as const;
export type FixtureName = (typeof FIXTURE_NAMES)[number];

export function loadRecord(name: FixtureName): ObjectRecord {
  return JSON.parse(fs.readFileSync(path.join(DIR, `${name}.json`), 'utf8')) as ObjectRecord;
}

export const INSTITUTION: Institution = JSON.parse(
  fs.readFileSync(path.join(DIR, 'institution.json'), 'utf8'),
) as Institution;
