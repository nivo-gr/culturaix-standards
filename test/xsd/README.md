<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- SPDX-FileCopyrightText: 2026 NIVO IKE -->

# XML schemas for `npm run test:xsd`

`npm run test:xsd` validates the output of `toLido`, `toDublinCore` and `toCdwaLite` against the
official XML schemas with `xmllint --noout --nonet --catalogs` (libxml2; on Debian/Ubuntu
`apt-get install libxml2-utils`, on macOS it ships with the system). The tests never use the
network: every schema is read from this folder through an XML catalog (`XML_CATALOG_FILES`).
`SHA256SUMS` pins every file in this folder (`shasum -a 256 -c SHA256SUMS`).

The schemas below are **third-party files, distributed unmodified** with their own copyright and
licence headers. They are **not** covered by this package's Apache-2.0 licence.

| Files | Source | Licence |
|---|---|---|
| `lido-1.0/www.lido-schema.org/schema/v1.0/lido-v1.0.xsd` | http://www.lido-schema.org/schema/v1.0/lido-v1.0.xsd | © 2009-2010 ICOM-CIDOC, [CC BY-SA 3.0](http://creativecommons.org/licenses/by-sa/3.0/) (notice in `../../NOTICE`) |
| `lido-1.0/www.w3.org/2001/xml.xsd`, `lido-1.0/www.w3.org/2001/03/xml.xsd`, `lido-1.0/www.w3.org/1999/xlink.xsd` | https://www.w3.org/ | © W3C, [W3C Software and Document licence](https://www.w3.org/copyright/software-license/) |

Our own files (Apache-2.0): `lido-1.0/catalog.xml`, `lido-1.0/lido-offline.xsd`,
`oai_dc/catalog.xml`, `SHA256SUMS`, `SHA256SUMS.ogc`, `SHA256SUMS.oai-dc`, `fetch-ogc-gml.sh`,
`fetch-oai-dc.sh`.

## Not included

- **GML 3.1.1 + SMIL 2.0 subset** (Open Geospatial Consortium), imported by the LIDO 1.0 XSD.
  The files carry "Copyright (c) 2001,2005,2010 Open Geospatial Consortium. To obtain additional
  rights of use, visit http://www.opengeospatial.org/legal/" and no explicit redistribution
  licence, so they are not shipped. Fetch them once (pinned by `SHA256SUMS.ogc`):

  ```sh
  test/xsd/fetch-ogc-gml.sh
  ```

  Without them the LIDO validation is **skipped** with a message.
- **OAI-PMH `oai_dc.xsd`** (Open Archives Initiative) and the **Dublin Core
  `simpledc20021212.xsd`** it imports (DCMI) are not shipped (owner decision, 2026-11-28).
  Fetch them once into `oai_dc/` (git-ignored, pinned by `SHA256SUMS.oai-dc`):

  ```sh
  test/xsd/fetch-oai-dc.sh
  ```

  Without them the Dublin Core validation is **skipped** with a message.
- **CDWA Lite 1.1 XSD** (© ARTstor / J. Paul Getty Trust) has no redistribution licence. The CDWA
  Lite validation runs only when `CDWA_LITE_XSD` points to a local copy of
  https://www.getty.edu/CDWA/CDWALite/CDWALite-xsd-public-v1-1.xsd; otherwise it is skipped.

## Manual run

```sh
cd test/xsd/lido-1.0
XML_CATALOG_FILES=$PWD/catalog.xml xmllint --noout --nonet --catalogs --schema lido-offline.xsd record.xml
```
