import { FeatureCollection, LineString, Position } from "geojson";

// Use the same reachable-query sampling policy for every fixture. Traversal and
// sampling depend only on fixture order and seed, never wall-clock randomness.
export function createCityWorkload(network: FeatureCollection<LineString>, count: number, seed: number) {
    const coordinates = new Map<string, Position>();
    const adjacency = new Map<string, Set<string>>();
    let segments = 0;
    for (const feature of network.features) {
        const positions = feature.geometry.coordinates;
        segments += positions.length - 1;
        for (let index = 0; index < positions.length; index++) {
            const key = positions[index].join(",");
            coordinates.set(key, positions[index]);
            if (!adjacency.has(key)) {
                adjacency.set(key, new Set());
            }
            if (index > 0) {
                const previous = positions[index - 1].join(",");
                adjacency.get(previous)!.add(key);
                adjacency.get(key)!.add(previous);
            }
        }
    }
    const seen = new Set<string>();
    let largest: string[] = [];
    let components = 0;
    for (const key of coordinates.keys()) {
        if (seen.has(key)) {
            continue;
        }
        components++;
        const pending = [key];
        seen.add(key);
        for (let index = 0; index < pending.length; index++) {
            for (const neighbor of adjacency.get(pending[index])!) {
                if (!seen.has(neighbor)) {
                    seen.add(neighbor);
                    pending.push(neighbor);
                }
            }
        }
        if (pending.length > largest.length) {
            largest = pending;
        }
    }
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
        return [coordinates.get(largest[start])!, coordinates.get(largest[(start + offset) % largest.length])!];
    });
    return {
        pairs,
        graph: { features: network.features.length, nodes: coordinates.size, segments,
            components, largestComponentNodes: largest.length },
    };
}
