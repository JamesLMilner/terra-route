/* eslint-disable no-console */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { cpus, platform, release } from "node:os";
import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { Feature, FeatureCollection, LineString, Point, Position } from "geojson";
import type PathFinderType from "geojson-path-finder";
import { TerraRoute } from "../src/terra-route";
import { createCityWorkload } from "./city-workload";

const requireModule = createRequire(import.meta.url);
const { default: PathFinder, pathToGeoJSON } = requireModule("geojson-path-finder") as typeof import("geojson-path-finder");
const fixtures = {
    london: "benchmark/data/network.json",
    paris: "benchmark/data/network-paris.json",
    berlin: "benchmark/data/network-berlin.json",
};
const options = { cities: Object.keys(fixtures), samples: 8, pairs: 100, seed: 2026, json: "" };
const args = process.argv.slice(2);
for (let index = 0; index < args.length; index++) {
    const flag = args[index];
    if (flag === "--help") {
        console.log("npm run benchmark:cities -- [--cities london,paris,berlin] [--samples 8] [--pairs 100] [--seed 2026] [--json output.json]");
        process.exit(0);
    }
    const value = args[++index];
    if (!value || value.startsWith("--")) {
        throw new Error(`Missing value for ${flag}`);
    }
    switch (flag) {
        case "--cities": options.cities = value.split(","); break;
        case "--samples": options.samples = Number(value); break;
        case "--pairs": options.pairs = Number(value); break;
        case "--seed": options.seed = Number(value); break;
        case "--json": options.json = value; break;
        default: throw new Error(`Unknown option: ${flag}`);
    }
}
assert(options.cities.length > 0 && new Set(options.cities).size === options.cities.length &&
    options.cities.every(city => Object.hasOwn(fixtures, city)), "Choose distinct cities from london,paris,berlin");
assert(Number.isInteger(options.samples) && options.samples >= 1, "--samples must be a positive integer");
assert(Number.isInteger(options.pairs) && options.pairs >= 1, "--pairs must be a positive integer");
assert(Number.isInteger(options.seed) && options.seed >= 0 && options.seed <= 0xffffffff, "--seed must be a uint32");

const point = (coordinates: Position): Feature<Point> => ({
    type: "Feature", properties: {}, geometry: { type: "Point", coordinates },
});
const summarize = (values: number[]) => {
    const sorted = [...values].sort((left, right) => left - right);
    const middle = Math.floor(sorted.length / 2);
    return {
        medianMs: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
        p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
        samplesMs: values,
    };
};

const results = [];
for (const city of options.cities) {
    const path = fixtures[city as keyof typeof fixtures];
    const source = readFileSync(resolve(path));
    const network: FeatureCollection<LineString> = JSON.parse(source.toString());
    const workload = createCityWorkload(network, options.pairs, options.seed);
    const pairs = workload.pairs.map(([start, end]) => [point(start), point(end)]);
    type Router = { route: (start: Feature<Point>, end: Feature<Point>) => Feature<LineString> | null | undefined };
    const adapters: { name: string; build: () => Router }[] = [
        { name: "Terra Route", build: () => {
            const router = new TerraRoute();
            router.buildRouteGraph(network);
            return { route: (start, end) => router.getRoute(start, end) };
        } },
        { name: "GeoJSON Path Finder", build: () => {
            const router: PathFinderType<unknown, unknown> = new PathFinder(network);
            return { route: (start, end) => pathToGeoJSON(router.findPath(start, end)) };
        } },
    ];
    // Validate outside measurement so failed/empty routes cannot look fast.
    for (const adapter of adapters) {
        const router = adapter.build();
        for (const [start, end] of pairs) {
            const route = router.route(start, end);
            assert(route && route.geometry.coordinates.length >= 2, `${city}: ${adapter.name} failed a reachable query`);
        }
    }
    const timings = adapters.map(() => ({ build: [] as number[], cold: [] as number[], warm: [] as number[] }));
    const batch = (router: Router) => {
        const started = performance.now();
        for (const [start, end] of pairs) {
            router.route(start, end);
        }
        return performance.now() - started;
    };
    // Discard two warmup samples and alternate library order to reduce order bias.
    for (let sample = -2; sample < options.samples; sample++) {
        for (const index of sample % 2 === 0 ? [0, 1] : [1, 0]) {
            const started = performance.now();
            const router = adapters[index].build();
            const build = performance.now() - started;
            const cold = batch(router);
            for (let repeat = 0; repeat < 3; repeat++) {
                batch(router);
            }
            const warm = batch(router);
            if (sample >= 0) {
                timings[index].build.push(build);
                timings[index].cold.push(cold);
                timings[index].warm.push(warm);
            }
        }
    }
    const libraries = adapters.map((adapter, index) => ({
        name: adapter.name,
        build: summarize(timings[index].build),
        cold: summarize(timings[index].cold),
        warm: summarize(timings[index].warm),
    }));
    const result = {
        city, fixture: path, fixtureSha256: createHash("sha256").update(source).digest("hex"),
        graph: workload.graph,
        pairsSha256: createHash("sha256").update(JSON.stringify(workload.pairs)).digest("hex"),
        libraries,
    };
    results.push(result);
    console.log(`\n${city}: ${workload.graph.nodes} nodes, ${workload.graph.segments} segments, ${workload.graph.components} components; ${options.pairs} reachable pairs`);
    console.table(libraries.map(library => ({
        Library: library.name,
        "Build median ms": library.build.medianMs.toFixed(2),
        "Cold batch median ms": library.cold.medianMs.toFixed(2),
        "Warm batch median ms": library.warm.medianMs.toFixed(2),
        "Warm batch p95 ms": library.warm.p95Ms.toFixed(2),
        "Warm ms/query": (library.warm.medianMs / options.pairs).toFixed(4),
    })));
    console.log(`GeoJSON Path Finder / Terra Route median time: build ${(libraries[1].build.medianMs / libraries[0].build.medianMs).toFixed(2)}x, cold ${(libraries[1].cold.medianMs / libraries[0].cold.medianMs).toFixed(2)}x, warm ${(libraries[1].warm.medianMs / libraries[0].warm.medianMs).toFixed(2)}x`);
}
if (options.json) {
    writeFileSync(resolve(options.json), JSON.stringify({
        schemaVersion: 1, timestamp: new Date().toISOString(),
        environment: { node: process.version, platform: platform(), release: release(), cpu: cpus()[0]?.model },
        options, warmupSamples: 2, warmupBatches: 3, results,
    }, null, 2) + "\n");
    console.log(`\nResults written to ${options.json}`);
}
