import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Feature, FeatureCollection, LineString, Point, Position } from "geojson";
import { createCityWorkload } from "./city-workload";
import { City, cityNetworks } from "../data/cities";
import type { BenchmarkOptions } from "./options";
import { createRouterAdapters } from "./routers";
import { measureRouters, Query, validateRoutes } from "./timings";

function point(coordinates: Position): Feature<Point> {
    return { type: "Feature", properties: {}, geometry: { type: "Point", coordinates } };
}

export function runCityBenchmark(city: City, { pairs, seed, samples, includeNgraph }: BenchmarkOptions) {
    const fixture = cityNetworks[city];
    const source = readFileSync(fixture);
    const network: FeatureCollection<LineString> = JSON.parse(source.toString());
    const workload = createCityWorkload(network, pairs, seed);
    const queries = workload.pairs.map(([start, end]): Query => [point(start), point(end)]);
    const adapters = createRouterAdapters(network, includeNgraph);

    // Validate separately so failed or empty routes cannot look fast.
    validateRoutes(city, adapters, queries);
    const libraries = measureRouters(adapters, queries, samples);

    return {
        city,
        fixture,
        fixtureSha256: createHash("sha256").update(source).digest("hex"),
        graph: workload.graph,
        pairsSha256: createHash("sha256").update(JSON.stringify(workload.pairs)).digest("hex"),
        libraries,
    };
}

export type CityResult = ReturnType<typeof runCityBenchmark>;
