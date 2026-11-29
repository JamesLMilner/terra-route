import { FeatureCollection, LineString, Position } from "geojson";
import { analyzeNetwork } from "../network-stats";

// Use the same reachable-query sampling policy for every fixture. Traversal and
// sampling depend only on fixture order and seed, never wall-clock randomness.
export function createCityWorkload(network: FeatureCollection<LineString>, count: number, seed: number) {
    const { stats, largestComponentCoordinates: largest } = analyzeNetwork(network);
    // Stable coordinate ordering makes sampling independent of component traversal order.
    largest.sort((first, second) => first[0] - second[0] || first[1] - second[1]);
    if (largest.length < 2) {
        throw new Error("Benchmark requires a connected component with at least two nodes.");
    }
    let state = seed >>> 0;
    const randomIndex = (length: number) => {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        return Math.floor(state / 0x100000000 * length);
    };
    const pairs: [Position, Position][] = Array.from({ length: count }, () => {
        const start = randomIndex(largest.length);
        // Choose a different end without rejection sampling.
        const offset = 1 + randomIndex(largest.length - 1);
        return [largest[start], largest[(start + offset) % largest.length]];
    });
    return {
        pairs,
        graph: stats,
    };
}
