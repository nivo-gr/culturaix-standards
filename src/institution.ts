// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

import type { Institution } from './types';

/** Institution name: Greek, then English, then a plain-string name, else ''. */
export function institutionName(inst: Institution | null | undefined): string {
  const name = inst?.name as Institution['name'] | undefined;
  return (
    (typeof name === 'object' && name ? name.el || name.en : undefined) ||
    (typeof name === 'string' ? name : '') ||
    ''
  );
}
