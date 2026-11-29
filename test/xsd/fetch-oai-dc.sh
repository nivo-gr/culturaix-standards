#!/usr/bin/env bash
# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 NIVO IKE
#
# Downloads the OAI-PMH oai_dc schema and the DCMI simpledc20021212.xsd it imports, into the local
# mirror test/xsd/oai_dc/ (git-ignored), and checks every file against the pinned SHA256SUMS.oai-dc.
# These files are NOT redistributed with this package (see README.md).
# Run once, by hand, before `npm run test:xsd`; the tests themselves never use the network.
set -euo pipefail
cd "$(dirname "$0")"
sums=SHA256SUMS.oai-dc
while read -r _ path; do
  url="http://${path#oai_dc/}"
  mkdir -p "$(dirname "$path")"
  curl -fsSL --retry 2 -o "$path" "$url"
done < "$sums"
shasum -a 256 -c "$sums"
echo "oai_dc schemas fetched and verified."
