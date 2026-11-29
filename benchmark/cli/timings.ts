import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { Feature, Point } from "geojson";
import type { Router, RouterAdapter } from "./routers";

export const warmupSamples = 2;
export const warmupBatches = 3;

export type Query = [Feature<Point>, Feature<Point>];

export function validateRoutes(city: string, adapters: RouterAdapter[], queries: Query[]) {
    for (const adapter of adapters) {
        const router = adapter.build();
        for (const [start, end] of queries) {
            const route = router.route(start, end);
            assert(route && route.geometry.coordinates.length >= 2, `${city}: ${adapter.name} failed a reachable query`);
        }
    }
}

function timeBatch(router: Router, queries: Query[]) {
    const started = performance.now();
    for (const [start, end] of queries) {
        router.route(start, end);
    }
    return performance.now() - started;
}

function measureSample(adapter: RouterAdapter, queries: Query[]) {
    const started = performance.now();
    const router = adapter.build();
    const build = performance.now() - started;
    const cold = timeBatch(router, queries);
    for (let repeat = 0; repeat < warmupBatches; repeat++) {
        timeBatch(router, queries);
    }
    return { build, cold, warm: timeBatch(router, queries) };
}

function summarize(values: number[]) {
    const sorted = [...values].sort((left, right) => left - right);
    const middle = Math.floor(sorted.length / 2);
    return {
        medianMs: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
        p95Ms: sorted[Math.ceil(sorted.length * 0.95) - 1],
        samplesMs: values,
    };
}

export function measureRouters(adapters: RouterAdapter[], queries: Query[], sampleCount: number) {
    const timings = adapters.map(() => ({ build: [] as number[], cold: [] as number[], warm: [] as number[] }));
    // Rotate library order to reduce order bias and discard initial warmup samples.
    for (let sample = -warmupSamples; sample < sampleCount; sample++) {
        const firstIndex = (sample % adapters.length + adapters.length) % adapters.length;
        for (let offset = 0; offset < adapters.length; offset++) {
            const index = (firstIndex + offset) % adapters.length;
            const { build, cold, warm } = measureSample(adapters[index], queries);
            if (sample >= 0) {
                timings[index].build.push(build);
                timings[index].cold.push(cold);
                timings[index].warm.push(warm);
            }
        }
    }
    return adapters.map((adapter, index) => ({
        name: adapter.name,
        build: summarize(timings[index].build),
        cold: summarize(timings[index].cold),
        warm: summarize(timings[index].warm),
    }));
}
