# OpenStreetMap routing fixtures

`network-paris.json` and `network-berlin.json` cover approximately **3 km² each**:
1.732 km × 1.732 km squares centered on `[2.3522, 48.8566]` and
`[13.405, 52.52]`, respectively. Coordinates are `[longitude, latitude]`.
The existing London `network.json` is unchanged; its bounding box covers about
33.4 km², so these new extracts follow the requested smaller area.

| Network | LineStrings | Unique coordinates | Coordinates snapped | Components before → after | Nodes in largest component |
| --- | ---: | ---: | ---: | ---: | ---: |
| Paris | 6,708 | 15,311 | 184 | 284 → 274 | 94.45% |
| Berlin | 4,389 | 9,759 | 160 | 49 → 48 | 96.66% |

The files are GeoJSON FeatureCollections of LineStrings, ready for
`TerraRoute.buildRouteGraph`. Each feature retains its OSM way ID and tags.
The accompanying `.metadata.json` files record exact bounds, Overpass queries,
download and OSM snapshot timestamps, source hashes, and normalization statistics.

## Download and validate

Run from the repository root with existing development dependencies:

```sh
node --import tsx scripts/osm/download-networks.ts
node --import tsx scripts/osm/validate-networks.ts
npm test -- --runInBand --coverage=false scripts/osm/network-utils.spec.ts
```

Pass `paris` or `berlin` to process one city. Downloads are cached in ignored
`scratch/osm/`. Use `--offline` to regenerate from the cache without network
access, or `--refresh` to obtain a new OSM snapshot. `OVERPASS_URL` can override
the endpoint. Refreshing replaces the generated network and metadata files;
live OSM data can change between downloads. No additional dependencies are needed.

## Geometry and normalization

The query selects highway ways, including roads, footways, cycleways, and steps.
It excludes `area=yes` and proposed, construction, abandoned, razed, platform,
rest-area, and services highway values. Access restrictions and one-way tags are
retained but not enforced by these fixtures: TerraRoute currently treats edges
as undirected. The London fixture has no highway tags, so its original selection
cannot be reconstructed from that file alone.

Ways are clipped to the square, splitting any way that exits and re-enters.
No artificial edge is drawn across an outside section. Original in-bounds
vertices retain their coordinates before normalization.

Normalization processes unique coordinates in deterministic longitude/latitude
order and snaps each to its nearest existing representative **strictly less than
0.5 m away**, using spherical distance. A 3D spatial grid includes neighboring
cells so bin boundaries do not miss nearby candidates. Only representatives are
indexed: transitive chains cannot move a point several metres. Consequently,
original nearby pairs can choose different representatives in a chain, but no
two distinct output representatives remain less than 0.5 m apart. Running the
normalizer again leaves the output unchanged.

Maximum movements are 0.499812 m (Paris) and 0.496708 m (Berlin). Consecutive
duplicate vertices and collapsed LineStrings are removed. All remaining
components are retained; snapping cannot repair missing paths, and clipping may
separate paths that connect outside the square. This is a two-dimensional
proximity cleanup: it does not infer connections at geometric crossings or
honor bridge/tunnel levels when snapping, so proximity alone does not establish
real-world access.

Validation checks finite coordinates, clipping bounds, nondegenerate segments,
metadata consistency, idempotent snapping, 30 reachable routes per city, and
an unreachable route between different components.

## Attribution and sources

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright),
available under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
This attribution and data license apply to the Paris and Berlin OSM-derived
fixtures, independently of the library's software license.

Downloads use the [Overpass API](https://overpass-api.de/api/interpreter).
See the [Overpass bounding-box documentation](https://dev.overpass-api.de/overpass-doc/en/full_data/bbox.html)
for query and geometry semantics; the script performs exact clipping locally.
