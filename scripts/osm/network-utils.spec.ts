import { strict as assert } from "node:assert";
import { Network, squareBounds, distanceMeters, clipLine, snapNetwork, networkStats } from "./network-utils";
import { Position } from "geojson";

const makeNetwork = (lines: Position[][]): Network => ({
    type: "FeatureCollection", features: lines.map(coordinates => ({
        type: "Feature", properties: { highway: "residential" },
        geometry: { type: "LineString", coordinates },
    })),
});

test("3 km² bounds have approximately 1732 m sides in both cities", () => {
    for (const center of [[2.3522, 48.8566], [13.405, 52.52]]) {
        const [west, south, east, north] = squareBounds(center, 3);
        assert(Math.abs(distanceMeters([west, center[1]], [east, center[1]]) - Math.sqrt(3) * 1000) < 0.01);
        assert(Math.abs(distanceMeters([center[0], south], [center[0], north]) - Math.sqrt(3) * 1000) < 0.01);
    }
});

test("snaps nearby coordinates even with identical longitude, preserves more distant points", () => {
    const original = makeNetwork([[[2, 48], [2, 48.0001]], [[2, 48.000003], [2, 48.000009]]]);
    const before = JSON.stringify(original);
    const result = snapNetwork(original);
    assert.equal(result.stats.mergedCoordinates, 1);
    assert.deepEqual(result.network.features[0].geometry.coordinates[0], result.network.features[1].geometry.coordinates[0]);
    assert.notDeepEqual(result.network.features[1].geometry.coordinates[0], result.network.features[1].geometry.coordinates[1]);
    assert.equal(networkStats(original).components, 2);
    assert.equal(networkStats(result.network).components, 1);
    assert.equal(JSON.stringify(original), before);
    assert.deepEqual(result.network.features[0].properties, { highway: "residential" });
});

test("bounded clusters are deterministic and idempotent without transitive drift", () => {
    const lines = [[[2, 48], [2, 48.001]], [[2, 48.000003], [2.001, 48]], [[2, 48.000006], [2.002, 48]]];
    const result = snapNetwork(makeNetwork(lines));
    assert.equal(result.stats.mergedCoordinates, 1);
    assert(result.stats.maximumDisplacementMeters < 0.5);
    assert.deepEqual(snapNetwork(result.network).network, result.network);
    const reversed = snapNetwork(makeNetwork([...lines].reverse())).network;
    assert.deepEqual([...reversed.features].reverse(), result.network.features);
});

test("removes collapsed lines and consecutive duplicate vertices", () => {
    const result = snapNetwork(makeNetwork([[[2, 48], [2, 48.000001]], [[2, 48], [2, 48], [2, 48.001]]]));
    assert.equal(result.stats.removedFeatures, 1);
    assert.equal(result.network.features.length, 1);
    assert.equal(result.network.features[0].geometry.coordinates.length, 2);
});

test("clips boundary-crossing edges even when both endpoints are outside", () => {
    assert.deepEqual(clipLine([[-1, 0.5], [2, 0.5]], [0, 0, 1, 1]), [[[0, 0.5], [1, 0.5]]]);
    assert.deepEqual(clipLine([[-1, -1], [-2, -2]], [0, 0, 1, 1]), []);
});

test("does not invent an edge across an out-of-bounds excursion", () => {
    const lines = clipLine([[0.5, 0.2], [2, 0.2], [2, 0.8], [0.5, 0.8]], [0, 0, 1, 1]);
    assert.equal(lines.length, 2);
    assert.deepEqual(lines[0], [[0.5, 0.2], [1, 0.2]]);
    assert.deepEqual(lines[1], [[1, 0.8], [0.5, 0.8]]);
});

test("spatial grid leaves no nearby distinct representatives and bounds every movement", () => {
    const points = Array.from({ length: 60 }, (_, index) => [
        13.405 + (index % 10) * 0.000003,
        52.52 + Math.floor(index / 10) * 0.000003,
    ]);
    const original = makeNetwork(points.map((point, index) => [point, [13.5 + index * 0.001, 52.6]]));
    const snapped = snapNetwork(original).network;
    for (let first = 0; first < points.length; first++) {
        const canonical = snapped.features[first].geometry.coordinates[0];
        assert(distanceMeters(points[first], canonical) < 0.5);
        for (let second = 0; second < points.length; second++) {
            const other = snapped.features[second].geometry.coordinates[0];
            if (distanceMeters(canonical, other) < 0.5) {
                assert.deepEqual(canonical, other);
            }
        }
    }
});

test("rejects invalid thresholds and coordinates", () => {
    assert.throws(() => snapNetwork(makeNetwork([[[0, 0], [1, 1]]]), 0));
    assert.throws(() => snapNetwork(makeNetwork([[[0, NaN], [1, 1]]])));
    assert.throws(() => squareBounds([0, 0], -1));
});
