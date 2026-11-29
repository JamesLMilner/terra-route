import PathFinder, { pathToGeoJSON } from "geojson-path-finder";
import { Feature, FeatureCollection, LineString, Position } from "geojson";
import { haversineDistance, TerraRoute } from "./terra-route";
import { routeLength } from "./test-utils/utils";
import { createPointFeature } from "./test-utils/create";

import { readFileSync } from 'fs';


 describe("TerraRoute", () => {

    describe.each(["london", "paris", "berlin"])("TerraRoute comparison on the %s network", (city) => {
        let network: FeatureCollection<LineString>;
        let comparisons: {
            start: Position;
            end: Position;
            expected: Feature<LineString> | null;
        }[];

        beforeAll(() => {
            const path = `benchmark/data/network-${city}.json`
            network = JSON.parse(readFileSync(path, "utf-8")) as FeatureCollection<LineString>;

            const pathFinder = new PathFinder(network, {
                tolerance: 0.000000000000000000001,
                weight: (start, end) => haversineDistance(start, end),
            });
            
            const pairs: [Position, Position][] = [];
            const sampleCount = 50;
            for (let sample = 0; sample < sampleCount; sample++) {
                const featureIndex = Math.floor(sample * network.features.length / sampleCount);
                const first = network.features[featureIndex].geometry.coordinates;
                const second = network.features[network.features.length - 1 - featureIndex].geometry.coordinates;
                pairs.push([first[Math.floor(first.length / 2)], second[Math.floor(second.length / 2)]]);
                pairs.push([first[0], second[second.length - 1]]);
            }
            comparisons = pairs.filter(([start, end]) => start[0] !== end[0] || start[1] !== end[1])
                .map(([start, end]) => {
                    const route = pathFinder.findPath(createPointFeature(start), createPointFeature(end));
                    return { start, end, expected: route ? pathToGeoJSON(route)! : null };
                });
            // Ensure the fixture exercises both successful searches and disconnected routes.
            expect(comparisons.some(comparison => comparison.expected !== null)).toBe(true);
            expect(comparisons.some(comparison => comparison.expected === null)).toBe(true);
        });

        function compareRoutes(terraRoute: TerraRoute): void {
            for (const { start, end, expected } of comparisons) {
                const route = terraRoute.getRoute(createPointFeature(start), createPointFeature(end));
                if (expected === null) {
                    expect(route).toBeNull();
                    continue;
                }
                expect(route).not.toBeNull();
                expect(route!.geometry.coordinates[0]).toEqual(start);
                expect(route!.geometry.coordinates[route!.geometry.coordinates.length - 1]).toEqual(end);
                const pathFinderLength = routeLength(expected);
                const terraRouteLength = routeLength(route!);
                expect(terraRouteLength).toBeLessThanOrEqual(pathFinderLength);
            }
        }

        it("matches GeoJSON Path Finder for reachable and disconnected point pairs", () => {
            const terraRoute = new TerraRoute();
            terraRoute.buildRouteGraph(network);
            compareRoutes(terraRoute);
        });

        it("matches GeoJSON Path Finder after landmark activation and query-stamp rollover", () => {
            const terraRoute = new TerraRoute();
            terraRoute.buildRouteGraph(network);
            const reachable = comparisons.find(comparison => comparison.expected !== null)!;
            const start = createPointFeature(reachable.start);
            const end = createPointFeature(reachable.end);
            // Use a known reachable pair so disconnected early returns cannot prevent activation.
            for (let query = 0; query < 300; query++) {
                expect(terraRoute.getRoute(start, end)).not.toBeNull();
            }
            compareRoutes(terraRoute);
        });

        it("matches GeoJSON Path Finder after expanding a queried graph in two halves", () => {
            const midpoint = Math.floor(network.features.length / 2);
            const terraRoute = new TerraRoute();
            terraRoute.buildRouteGraph({ type: "FeatureCollection", features: network.features.slice(0, midpoint) });
            // Populate query caches before expansion to exercise their invalidation.
            const coordinates = network.features[0].geometry.coordinates;
            terraRoute.getRoute(createPointFeature(coordinates[0]), createPointFeature(coordinates[1]));
            terraRoute.expandRouteGraph({ type: "FeatureCollection", features: network.features.slice(midpoint) });
            compareRoutes(terraRoute);
        });
    });
 
});
