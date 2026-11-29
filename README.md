<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/logo-dark-mode.png">
  <source media="(prefers-color-scheme: light)" srcset="./assets/logo.png">
  <img alt="Terra Draw logo" src="./assets/logo.png" width="400px">
</picture>

<p></p>

Terra Route aims to be a fast library for routing on GeoJSON LineStrings networks, where LineStrings share identical coordinates. 

## Install

```
npm install terra-route
```

## Docs 

[API Docs can be found here](https://jameslmilner.github.io/terra-route/)

## Example

Here is a short example of how to use the TerraRoute class:

```typescript
import { FeatureCollection, LineString, Point, Feature } from "geojson";
import { TerraRoute } from "terra-route"; 

// We omit the literal values here in the README for brevity
import { network, startPoint, endPoint } from './network'

// Initialize TerraRoute instance
const router = new TerraRoute();

// network here is a FeatureCollection<LineString> where the all
// identical coordinates are considered connected. 
// We must build the route graph first before calling getRoute.
router.buildRouteGraph(network);

// Get shortest route where startPoint and endpoint are Feature<Point> of 
// a coordinate node which is present on the network (i.e. the coordinate 
// exists in one of the linestrings)
const route = router.getRoute(startPoint, endPoint);

console.log("Shortest route:", JSON.stringify(route, null, 2));
```

## Terra Route Graph

Understanding and debugging routing graphs can be complicated. There is an additional helper library called [Terra Route Graph](https://www.github.com/JamesLMilner/terra-route-graph) (`terra-route-graph`) which can be used to help understand the graphs you are working with.

Print statistics for a checked-in city graph without running benchmarks:

```sh
npm run statistics -- london
npm run statistics -- paris
npm run statistics -- berlin
```

The command reports features, unique nodes and undirected edges, segment
occurrences, connected components, largest-component size, and node degrees
using the same analysis as the city benchmarks. Use `--help` for usage or
`npm run --silent statistics -- paris --json` for machine-readable JSON.

## Benchmarks

By default, the benchmarks compare Terra Route and GeoJSON Path Finder on square
OpenStreetMap networks in central London, Paris, and Berlin using reproducible
reachable queries. Add `--ngraph` to include ngraph.

```sh
npm run benchmark
npm run benchmark -- --ngraph
npm run benchmark -- --cities paris,berlin --samples 8 --pairs 100 --seed 2026 --json scratch/city-benchmarks.json
```

Network statistics come from `terra-route-graph`: unique nodes and undirected
edges, connected components, largest-component size, and node degrees. Segment
counts also include duplicate occurrences in the source features. Analysis and
query validation run outside the timed sections. Queries sample distinct nodes
from each graph's largest component, ordered by coordinates and selected with a
seeded generator.

Each sample builds a fresh router and measures its initial query batch, then a
warmed batch after three additional batches. Two warmup samples are discarded;
library order rotates. Output includes median build/cold/warm times and the
warm batch p95, plus performance bar charts for each city's median build,
initial routing, and warmed routing times. Chart scales are independent for
each city and phase. JSON retains raw samples, graph stats, fixture/query hashes, and
host details. The ngraph benchmark uses undirected Haversine-weighted edges
and its default zero heuristic, as in the original benchmark. Timed routing
includes conversion to GeoJSON for both ngraph and GeoJSON Path Finder.
GeoJSON Path Finder's default coordinate rounding can produce different
topology from Terra Route's exact coordinates.
Each city fixture covers about 3 km²; absolute city timings still reflect different
graph structures and query distances. See [fixture details](benchmark/data/README.md).

Use `--samples` to control repeated measurements and `--json` to save results for
later comparisons. Run `npm run benchmark -- --help` for all options. Performance
ratios depend on the graph, query workload, runtime, and host; the output reports
the ratios measured in each run.

Terra Route uses an [A* algorithm](https://en.wikipedia.org/wiki/A*_search_algorithm) landmark-assisted heuristics. By default it uses a [four-ary heap](https://en.wikipedia.org/wiki/D-ary_heap) for the underlying priority queue, although this is configurable. 

## Limitations

- Terra Route does not currently support weighting functions.
- Coordinates must be identical to be considered connected

## Acknowledgements

Terra Route is inspired by the the prior art of [geojson-path-finder](https://github.com/perliedman/geojson-path-finder/) and we use this library to help benchmark Terra Routes performance. 

## License

MIT
