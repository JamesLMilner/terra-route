import { createRequire } from "node:module";
import { resolve } from "node:path";
import type { FeatureCollection, LineString } from "geojson";
import type { RouterAdapter } from "../routers";

export function createGeoJSONPathFinderAdapter(network: FeatureCollection<LineString>): RouterAdapter {
    const requireModule = createRequire(resolve(process.argv[1]));
    const { default: PathFinder, pathToGeoJSON } =
        requireModule("geojson-path-finder") as typeof import("geojson-path-finder");

    return {
        name: "GeoJSON Path Finder",
        build() {
            const router = new PathFinder(network);
            return { route: (start, end) => pathToGeoJSON(router.findPath(start, end)) };
        },
    };
}
