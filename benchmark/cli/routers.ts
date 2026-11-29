import type { Feature, FeatureCollection, LineString, Point } from "geojson";
import { createGeoJSONPathFinderAdapter } from "./adapters/geojson-path-finder";
import { createNgraphAdapter } from "./adapters/ngraph";
import { createTerraRouteAdapter } from "./adapters/terra-route";

export type Router = {
    route: (start: Feature<Point>, end: Feature<Point>) => Feature<LineString> | null | undefined;
};

export type RouterAdapter = { name: string; build: () => Router };

export function createRouterAdapters(network: FeatureCollection<LineString>, includeNgraph: boolean): RouterAdapter[] {
    const adapters = [
        createTerraRouteAdapter(network),
        createGeoJSONPathFinderAdapter(network),
    ];
    if (includeNgraph) {
        adapters.push(createNgraphAdapter(network));
    }
    return adapters;
}
