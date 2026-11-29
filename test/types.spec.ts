// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import type { LocalizedText, ObjectRecord } from '../src';

// Type-level contract: `subjects` is a list of plain label strings (what CulturaIX passes),
// NOT LocalizedText objects. Checked by `npm run typecheck` (tsconfig.test.json) and ts-jest.
describe('ObjectRecord types', () => {
  it('subjects accepts string[] and rejects LocalizedText objects', () => {
    const ok: ObjectRecord = { id: 'DEMO-T1', title: { el: 'Δείγμα' }, subjects: ['κεραμική', 'ceramics'] };
    const localized: LocalizedText = { el: 'κεραμική', en: 'ceramics' };
    // @ts-expect-error — a LocalizedText is not a subject label
    const bad: ObjectRecord = { id: 'DEMO-T2', title: { el: 'Δείγμα' }, subjects: [localized] };
    // @ts-expect-error — nor is a single string instead of a list
    const bad2: ObjectRecord = { id: 'DEMO-T3', title: { el: 'Δείγμα' }, subjects: 'κεραμική' };
    expect(ok.subjects).toEqual(['κεραμική', 'ceramics']);
    expect([bad, bad2]).toHaveLength(2);
  });
});
