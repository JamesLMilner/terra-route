/* eslint-disable no-console */
import { writeFileSync } from "node:fs";
import { cpus, platform, release } from "node:os";
import { resolve } from "node:path";
import { renderBarChart } from "../ascii-chart";
import type { BenchmarkOptions } from "./options";
import type { CityResult } from "./run-city";
import { warmupSamples, warmupBatches } from "./timings";

export function printCityResult({ city, graph, libraries }: CityResult, queryCount: number) {
    console.log(`\n${city}: ${graph.nodes} nodes, ${graph.edges} unique edges, ${graph.segments} segments, ${graph.components} components; ${queryCount} reachable pairs`);
    console.log(`Largest component: ${graph.largestComponentNodes} nodes (${graph.largestComponentPercent.toFixed(2)}%); node degree min/avg/max: ${graph.nodeDegree.min}/${graph.nodeDegree.avg.toFixed(2)}/${graph.nodeDegree.max}`);
    console.table(libraries.map(library => ({
        Library: library.name,
        "Build median ms": library.build.medianMs.toFixed(2),
        "Cold batch median ms": library.cold.medianMs.toFixed(2),
        "Warm batch median ms": library.warm.medianMs.toFixed(2),
        "Warm batch p95 ms": library.warm.p95Ms.toFixed(2),
        "Warm ms/query": (library.warm.medianMs / queryCount).toFixed(4),
    })));
    const [baseline, ...comparisons] = libraries;
    for (const library of comparisons) {
        const build = (library.build.medianMs / baseline.build.medianMs).toFixed(2);
        const cold = (library.cold.medianMs / baseline.cold.medianMs).toFixed(2);
        const warm = (library.warm.medianMs / baseline.warm.medianMs).toFixed(2);
        console.log(`${library.name} / ${baseline.name} median time: build ${build}x, cold ${cold}x, warm ${warm}x`);
    }
    const labels = {
        build: "Graph build",
        cold: `Initial routing (${queryCount} queries)`,
        warm: `Warmed routing (${queryCount} queries)`,
    };
    for (const phase of ["build", "cold", "warm"] as const) {
        console.log();
        console.log(`${city} — ${labels[phase]}: median milliseconds (lower is better)`);
        renderBarChart(libraries.map(library => ({
            label: library.name,
            value: Number(library[phase].medianMs.toFixed(2)),
        })).sort((first, second) => first.value - second.value));
    }
}

export function writeBenchmarkResults(options: BenchmarkOptions, results: CityResult[]) {
    writeFileSync(resolve(options.json), JSON.stringify({
        schemaVersion: 1, timestamp: new Date().toISOString(),
        environment: { node: process.version, platform: platform(), release: release(), cpu: cpus()[0]?.model },
        options, warmupSamples, warmupBatches, results,
    }, null, 2) + "\n");
    console.log(`\nResults written to ${options.json}`);
}
