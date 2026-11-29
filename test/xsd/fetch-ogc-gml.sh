#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 NIVO IKE
#
# Downloads the GML 3.1.1 (+ SMIL 2.0 subset) schemas that the LIDO 1.0 XSD imports, into the
# local mirror test/xsd/lido-1.0/schemas.opengis.net/ (git-ignored), and checks every file against
# the pinned SHA256SUMS.ogc. These OGC files are NOT redistributed with this package (see README.md).
# Run once, by hand, before `npm run test:xsd`; the tests themselves never use the network.
set -euo pipefail
cd "$(dirname "$0")"
sums=SHA256SUMS.ogc
while read -r _ path; do
  url="http://${path#lido-1.0/}"
  mkdir -p "$(dirname "$path")"
  curl -fsSL --retry 2 -o "$path" "$url"
done < "$sums"
shasum -a 256 -c "$sums"
echo "GML 3.1.1 schemas fetched and verified."
