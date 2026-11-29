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

The command reports features, unique nodes and undirected edges, segment occurrences, connected components, largest-component size, and node degrees using the same analysis as the city benchmarks. Use `--help` for usage or `npm run --silent statistics -- paris --json` for machine-readable JSON.

## Benchmarks

By default, the benchmarks compare Terra Route and GeoJSON Path Finder on square OpenStreetMap networks in central London, Paris, and Berlin using reproducible reachable queries. Each city fixture covers around 3 km². GeoJSON Pathfinder is included by default, you can add `--ngraph` to include ngraph. Using default Haversine distance, Terra Route is approximately 7x faster than GeoJSON Path Finder with Haversine distance for A -> B path finding. Please see the caveats under 'Limitations' below as it is not a like-for-like comparison in terms of behaviour.

Example command runs:

```sh
npm run benchmark
npm run benchmark -- --ngraph
npm run benchmark -- --cities paris,berlin --samples 8 --pairs 100 --seed 2026 --json scratch/city-benchmarks.json
```

Terra Route uses an [A* algorithm](https://en.wikipedia.org/wiki/A*_search_algorithm) landmark-assisted heuristics. By default it uses a [four-ary heap](https://en.wikipedia.org/wiki/D-ary_heap) for the underlying priority queue, although this is configurable. 

## Limitations

- Terra Route does not currently support weighting functions.
- Coordinates must be identical to be considered connected, which differentiates it from GeoJSON Pathfinder which has a `tolerance` option.

## Acknowledgements

Terra Route is inspired by the the prior art of [geojson-path-finder](https://github.com/perliedman/geojson-path-finder/) and we use this library to help benchmark Terra Routes performance. 

## License

MIT
