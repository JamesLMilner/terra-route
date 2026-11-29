import { Network, squareBounds, distanceMeters, clipLine, snapNetwork, networkStats } from "./network-utils";
import { Position } from "geojson";

const makeNetwork = (lines: Position[][]): Network => ({
    type: "FeatureCollection", features: lines.map(coordinates => ({
        type: "Feature", properties: { highway: "residential" },
        geometry: { type: "LineString", coordinates },
    })),
});

describe("OSM network utilities", () => {
    it("3 km² bounds have approximately 1732 m sides in both cities", () => {
        for (const center of [[2.3522, 48.8566], [13.405, 52.52]]) {
            const [west, south, east, north] = squareBounds(center, 3);
            expect(Math.abs(distanceMeters([west, center[1]], [east, center[1]]) - Math.sqrt(3) * 1000)).toBeLessThan(0.01);
            expect(Math.abs(distanceMeters([center[0], south], [center[0], north]) - Math.sqrt(3) * 1000)).toBeLessThan(0.01);
        }
    });

    it("snaps nearby coordinates even with identical longitude, preserves more distant points", () => {
        const original = makeNetwork([[[2, 48], [2, 48.0001]], [[2, 48.000003], [2, 48.000009]]]);
        const before = JSON.stringify(original);
        const result = snapNetwork(original);
        expect(result.stats.mergedCoordinates).toBe(1);
        expect(result.network.features[0].geometry.coordinates[0]).toStrictEqual(result.network.features[1].geometry.coordinates[0]);
        expect(result.network.features[1].geometry.coordinates[0]).not.toStrictEqual(result.network.features[1].geometry.coordinates[1]);
        expect(networkStats(original).components).toBe(2);
        expect(networkStats(result.network).components).toBe(1);
        expect(JSON.stringify(original)).toBe(before);
        expect(result.network.features[0].properties).toStrictEqual({ highway: "residential" });
    });

    it("bounded clusters are deterministic and idempotent without transitive drift", () => {
        const lines = [[[2, 48], [2, 48.001]], [[2, 48.000003], [2.001, 48]], [[2, 48.000006], [2.002, 48]]];
        const result = snapNetwork(makeNetwork(lines));
        expect(result.stats.mergedCoordinates).toBe(1);
        expect(result.stats.maximumDisplacementMeters).toBeLessThan(0.5);
        expect(snapNetwork(result.network).network).toStrictEqual(result.network);
        const reversed = snapNetwork(makeNetwork([...lines].reverse())).network;
        expect([...reversed.features].reverse()).toStrictEqual(result.network.features);
    });

    it("removes collapsed lines and consecutive duplicate vertices", () => {
        const result = snapNetwork(makeNetwork([[[2, 48], [2, 48.000001]], [[2, 48], [2, 48], [2, 48.001]]]));
        expect(result.stats.removedFeatures).toBe(1);
        expect(result.network.features.length).toBe(1);
        expect(result.network.features[0].geometry.coordinates.length).toBe(2);
    });

    it("clips boundary-crossing edges even when both endpoints are outside", () => {
        expect(clipLine([[-1, 0.5], [2, 0.5]], [0, 0, 1, 1])).toStrictEqual([[[0, 0.5], [1, 0.5]]]);
        expect(clipLine([[-1, -1], [-2, -2]], [0, 0, 1, 1])).toStrictEqual([]);
    });

    it("does not invent an edge across an out-of-bounds excursion", () => {
        const lines = clipLine([[0.5, 0.2], [2, 0.2], [2, 0.8], [0.5, 0.8]], [0, 0, 1, 1]);
        expect(lines.length).toBe(2);
        expect(lines[0]).toStrictEqual([[0.5, 0.2], [1, 0.2]]);
        expect(lines[1]).toStrictEqual([[1, 0.8], [0.5, 0.8]]);
    });

    it("spatial grid leaves no nearby distinct representatives and bounds every movement", () => {
        const points = Array.from({ length: 60 }, (_, index) => [
            13.405 + (index % 10) * 0.000003,
            52.52 + Math.floor(index / 10) * 0.000003,
        ]);
        const original = makeNetwork(points.map((point, index) => [point, [13.5 + index * 0.001, 52.6]]));
        const snapped = snapNetwork(original).network;
        for (let first = 0; first < points.length; first++) {
            const canonical = snapped.features[first].geometry.coordinates[0];
            expect(distanceMeters(points[first], canonical)).toBeLessThan(0.5);
            for (let second = 0; second < points.length; second++) {
                const other = snapped.features[second].geometry.coordinates[0];
                if (distanceMeters(canonical, other) < 0.5) {
                    expect(canonical).toStrictEqual(other);
                }
            }
        }
    });

    it("rejects invalid thresholds and coordinates", () => {
        expect(() => snapNetwork(makeNetwork([[[0, 0], [1, 1]]]), 0)).toThrow();
        expect(() => snapNetwork(makeNetwork([[[0, NaN], [1, 1]]]))).toThrow();
        expect(() => squareBounds([0, 0], -1)).toThrow();
    });
});
