/* eslint-disable no-console */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { cpus, platform, release } from "node:os";
import assert from "node:assert/strict";
import { TerraRoute } from "../src/terra-route";
import { pointNetworkPairs } from "./data/points";
import { Feature, Point, FeatureCollection, LineString, Position } from "geojson";

// Usage: node --import tsx benchmark/route-performance.ts <baseline source.ts> [samples]
const baselinePath = process.argv[2];
if (!baselinePath) {
    throw new Error("Provide an unchanged baseline terra-route.ts (with its sibling modules).");
}
const requireModule = createRequire(resolve("package.json"));
const Baseline: typeof TerraRoute = requireModule(resolve(baselinePath)).TerraRoute;
const samples = Number(process.argv[3] ?? 40);
assert(Number.isInteger(samples) && samples >= 10);
const network = JSON.parse(readFileSync(resolve("benchmark/data/network.json"), "utf8"));
const pairs = pointNetworkPairs.map(pair => pair.map(coordinates => ({
    type: "Feature", properties: {}, geometry: { type: "Point", coordinates },
})) as [Feature<Point>, Feature<Point>]);
const constructors = [Baseline, TerraRoute];
const timings: Record<string, number[][]> = { build: [[], []], cold: [[], []], warm: [[], []] };
function routeBatch(router: TerraRoute) {
    for (const [start, end] of pairs) {
        router.getRoute(start, end);
    }
}
// Check actual output separately from timing, including landmark activation and stamp rollover.
const validationRouters = constructors.map(Constructor => {
    const router = new Constructor();
    router.buildRouteGraph(network);
    return router;
});
for (let repeat = 0; repeat < 6; repeat++) {
    for (const [start, end] of pairs) {
        assert.deepEqual(validationRouters[1].getRoute(start, end), validationRouters[0].getRoute(start, end));
    }
}
// Exercise cache invalidation independently of the production network.
const makeNetwork = (lines: Position[][]): FeatureCollection<LineString> => ({
    type: "FeatureCollection",
    features: lines.map(coordinates => ({
        type: "Feature", properties: {}, geometry: { type: "LineString", coordinates },
    })),
});
const makePoint = (coordinates: Position): Feature<Point> => ({
    type: "Feature", properties: {}, geometry: { type: "Point", coordinates },
});
const disconnected = makeNetwork([[[0, 0], [1, 0]], [[2, 0], [3, 0]]]);
const checkMutation = () => {
    for (const [start, end] of [[[0, 0], [3, 0]], [[0, 0], [4, 0]]] as Position[][]) {
        assert.deepEqual(validationRouters[1].getRoute(makePoint(start), makePoint(end)),
            validationRouters[0].getRoute(makePoint(start), makePoint(end)));
    }
};
validationRouters.forEach(router => router.buildRouteGraph(disconnected));
checkMutation();
validationRouters.forEach(router => router.expandRouteGraph(makeNetwork([[[1, 0], [2, 0], [4, 0]]])));
checkMutation();
validationRouters.forEach(router => router.buildRouteGraph(disconnected));
checkMutation();

// Alternate order to balance drift; discard warmup pairs. Cold includes scratch allocation;
// warm includes landmark preprocessing before measurement, but never caches route results.
for (let sample = -6; sample < samples; sample++) {
    for (const version of sample % 2 === 0 ? [0, 1] : [1, 0]) {
        const router = new constructors[version]();
        global.gc?.();
        const buildMeasurements: number[] = [];
        for (let repeat = 0; repeat < 7; repeat++) {
            const buildStarted = performance.now();
            router.buildRouteGraph(network);
            buildMeasurements.push(performance.now() - buildStarted);
        }
        // Median of seven builds reduces sensitivity to individual GC pauses.
        const build = buildMeasurements.sort((left, right) => left - right)[3];
        let started: number;
        started = performance.now();
        routeBatch(router);
        const cold = performance.now() - started;
        for (let repeat = 0; repeat < 3; repeat++) {
            routeBatch(router);
        }
        started = performance.now();
        routeBatch(router);
        const warm = performance.now() - started;
        if (sample >= 0) {
            timings.build[version].push(build);
            timings.cold[version].push(cold);
            timings.warm[version].push(warm);
        }
    }
}
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
// Deterministic paired bootstrap of geometric mean ratios (20,000 resamples).
let state = 123456789;
function randomIndex() {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    return (state >>> 0) % samples;
}
const summary = Object.fromEntries(Object.entries(timings).map(([name, [baseline, candidate]]) => {
    const logRatios = candidate.map((value, index) => Math.log(value / baseline[index]));
    const bootstrap = Array.from({ length: 20000 }, () => {
        let total = 0;
        for (let draw = 0; draw < samples; draw++) {
            total += logRatios[randomIndex()];
        }
        return Math.exp(total / samples);
    }).sort((left, right) => left - right);
    return [name, {
        baselineMeanMs: mean(baseline), candidateMeanMs: mean(candidate),
        ratio: Math.exp(mean(logRatios)), ratio95CI: [bootstrap[500], bootstrap[19500]],
    }];
}));
console.log(JSON.stringify({
    node: process.version, platform: platform(), release: release(), cpu: cpus()[0].model,
    samples, pairs: pairs.length, summary, timings,
}, null, 2));
