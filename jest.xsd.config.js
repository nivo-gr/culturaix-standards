// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 NIVO IKE

// `npm run test:xsd` — validates the exporters' output against the official XML schemas with
// xmllint (offline: --nonet + XML catalog). Not part of `npm test`.
const base = require('./jest.config.js');

/** @type {import('jest').Config} */
module.exports = {
  ...base,
  testMatch: ['<rootDir>/test/xsd/**/*.xsd.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
};
