/* eslint-disable no-console */
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Feature, Point, Position } from "geojson";
import { TerraRoute } from "../../src/terra-route";
import { Network, networkStats, snapNetwork } from "./network-utils";

const cities = process.argv.slice(2);
const selected = cities.length ? cities : ["london", "paris", "berlin"];
assert(selected.every(city => ["london", "paris", "berlin"].includes(city)),
    "Usage: validate-networks.ts [london] [paris] [berlin]");
for (const city of selected) {
    const network: Network = JSON.parse(readFileSync(`benchmark/data/network-${city}.json`, "utf8"));
    const metadata = JSON.parse(readFileSync(`benchmark/data/network-${city}.metadata.json`, "utf8"));
    assert.equal(metadata.areaSquareKilometers, 3);
    assert.deepEqual(networkStats(network), metadata.afterSnapping);
    assert(metadata.snapping.maximumDisplacementMeters < 0.5);
    const repeated = snapNetwork(network);
    assert.equal(repeated.stats.mergedCoordinates, 0);
    assert.deepEqual(repeated.network, network);
    const adjacency = new Map<string, Set<string>>();
    const positions = new Map<string, Position>();
    for (const feature of network.features) {
        const coordinates = feature.geometry.coordinates;
        assert(coordinates.length >= 2);
        for (let index = 0; index < coordinates.length; index++) {
            const coordinate = coordinates[index];
            assert(coordinate.length === 2 && coordinate.every(Number.isFinite));
            assert(coordinate[0] >= metadata.bounds[0] && coordinate[0] <= metadata.bounds[2]);
            assert(coordinate[1] >= metadata.bounds[1] && coordinate[1] <= metadata.bounds[3]);
            const key = coordinate.join(",");
            positions.set(key, coordinate);
            if (!adjacency.has(key)) {
                adjacency.set(key, new Set());
            }
            if (index > 0) {
                const previous = coordinates[index - 1].join(",");
                assert.notEqual(key, previous);
                adjacency.get(previous)!.add(key);
                adjacency.get(key)!.add(previous);
            }
        }
    }
    const seen = new Set<string>();
    let largest: string[] = [];
    let outside: string | undefined;
    for (const key of positions.keys()) {
        if (seen.has(key)) {
            continue;
        }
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
            outside = largest[0];
            largest = pending;
        } else {
            outside = pending[0];
        }
    }
    const router = new TerraRoute();
    router.buildRouteGraph(network);
    const point = (key: string): Feature<Point> => ({
        type: "Feature", properties: {}, geometry: { type: "Point", coordinates: positions.get(key)! },
    });
    for (let index = 0; index < 30; index++) {
        const start = point(largest[Math.floor(index * largest.length / 31)]);
        const end = point(largest[Math.floor((index + 1) * largest.length / 31)]);
        const route = router.getRoute(start, end);
        assert(route);
        assert.deepEqual(route.geometry.coordinates[0], start.geometry.coordinates);
        assert.deepEqual(route.geometry.coordinates[route.geometry.coordinates.length - 1], end.geometry.coordinates);
    }
    if (outside) {
        assert.equal(router.getRoute(point(largest[0]), point(outside)), null);
    }
    console.log(`${city}: valid 3 km² GeoJSON, idempotent snapping, 30 reachable routes and disconnected-route check passed`);
}
