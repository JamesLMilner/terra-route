import assert from "node:assert/strict";
import { City, cityNetworks, isCity } from "../data/cities";

export type BenchmarkOptions = {
    cities: City[];
    samples: number;
    pairs: number;
    seed: number;
    json: string;
    includeNgraph: boolean;
};

const cityNames = Object.keys(cityNetworks).join(",");

export const benchmarkUsage =
    `npm run benchmark -- [--cities ${cityNames}] [--samples 8] [--pairs 100] [--seed 2026] [--json output.json] [--ngraph]`;

export function parseBenchmarkOptions(args: string[]): BenchmarkOptions | undefined {
    let cities = Object.keys(cityNetworks);
    let samples = 8;
    let pairs = 100;
    let seed = 2026;
    let json = "";
    let includeNgraph = false;

    for (let index = 0; index < args.length; index++) {
        const flag = args[index];
        if (flag === "--help") {
            return;
        }
        if (flag === "--ngraph") {
            includeNgraph = true;
            continue;
        }
        const value = args[++index];
        if (!value || value.startsWith("--")) {
            throw new Error(`Missing value for ${flag}`);
        }
        switch (flag) {
            case "--cities": cities = value.split(","); break;
            case "--samples": samples = Number(value); break;
            case "--pairs": pairs = Number(value); break;
            case "--seed": seed = Number(value); break;
            case "--json": json = value; break;
            default: throw new Error(`Unknown option: ${flag}`);
        }
    }

    assert(new Set(cities).size === cities.length && cities.every(isCity),
        `Choose distinct cities from ${cityNames}`);
    assert(Number.isInteger(samples) && samples >= 1, "--samples must be a positive integer");
    assert(Number.isInteger(pairs) && pairs >= 1, "--pairs must be a positive integer");
    assert(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, "--seed must be a uint32");
    return { cities, samples, pairs, seed, json, includeNgraph };
}
