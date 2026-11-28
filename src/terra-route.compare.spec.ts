import PathFinder, { pathToGeoJSON } from "geojson-path-finder";
import { Feature, FeatureCollection, LineString, Position } from "geojson";
import { haversineDistance, TerraRoute } from "./terra-route";
import { routeLength } from "./test-utils/utils";
import { createPointFeature } from "./test-utils/create";

import { readFileSync } from 'fs';


/** Test on a "real" network to ensure that the path is as short or shorter than GeoJSON Path Finder */
describe("TerraRoute", () => {
    describe('getRoute', () => {
        it('matches route create from GeoJSON Path Finder', () => {

            const network = JSON.parse(readFileSync('src/data/network.geojson', 'utf-8')) as FeatureCollection<LineString>;

            const pairs: [Position, Position][] = [];

            // Connect midpoints of lines across the network
            for (let i = 0, j = network.features.length - 1; i < j; i++, j--) {
                const coordsA = network.features[i].geometry.coordinates;
                const coordsB = network.features[j].geometry.coordinates;

                const midA = Math.floor(coordsA.length / 2);
                const midB = Math.floor(coordsB.length / 2);

                pairs.push([
                    coordsA[midA] as Position,
                    coordsB[midB] as Position
                ]);
            }

            // Connect starting and ending points of lines across the network
            for (let i = 0, j = network.features.length - 1; i < j; i++, j--) {
                const coordsA = network.features[i].geometry.coordinates;
                const coordsB = network.features[j].geometry.coordinates;

                pairs.push([
                    coordsA[0] as Position,
                    coordsB[coordsB.length - 1] as Position
                ]);
            }

            const terraRoute = new TerraRoute();

            terraRoute.buildRouteGraph(network as FeatureCollection<LineString>);

            const pathFinder = new PathFinder(network as FeatureCollection<LineString>, {
                // Mimic points having to be identical
                tolerance: 0.000000000000000000001,
                weight: (a, b) => haversineDistance(a, b)
            });

            for (let i = 0; i < pairs.length; i++) {
                // Start and end points are the same
                const startIsEnd = pairs[i][0][0] === pairs[i][1][0] && pairs[i][0][1] === pairs[i][1][1]
                if (startIsEnd) {
                    continue;
                }

                const start = createPointFeature(pairs[i][0]);
                const end = createPointFeature(pairs[i][1]);

                const route = pathFinder.findPath(start, end);
                expect(route).not.toBeNull();

                // Route not found
                if (!route || route.path.length <= 1) {
                    const routeFromTerraRoute = terraRoute.getRoute(start, end);

                    // We want to check terra-route also returns null in this scenario
                    expect(routeFromTerraRoute).toBeNull();
                    continue
                }

                const routeFromPathFinder = pathToGeoJSON(route);
                expect(routeFromPathFinder).toBeDefined();

                const routeFromTerraRoute = terraRoute.getRoute(start, end);
                expect(routeFromTerraRoute).not.toBeNull();

                const pathFinderLength = routeLength(routeFromPathFinder!)
                const terraRouteLength = routeLength(routeFromTerraRoute!);

                expect(terraRouteLength).toBeLessThanOrEqual(pathFinderLength);
            }
        });

        it('matches route created from GeoJSON Path Finder when network is expanded in two halves', () => {
            const network = JSON.parse(readFileSync('src/data/network.geojson', 'utf-8')) as FeatureCollection<LineString>;

            const mid = Math.floor(network.features.length / 2);
            const firstHalf: FeatureCollection<LineString> = {
                type: 'FeatureCollection',
                features: network.features.slice(0, mid)
            };
            const secondHalf: FeatureCollection<LineString> = {
                type: 'FeatureCollection',
                features: network.features.slice(mid)
            };

            const pairs: [Position, Position][] = [];

            // Use the full network to create representative pairs across the whole graph
            for (let i = 0, j = network.features.length - 1; i < j; i++, j--) {
                const coordsA = network.features[i].geometry.coordinates;
                const coordsB = network.features[j].geometry.coordinates;

                const midA = Math.floor(coordsA.length / 2);
                const midB = Math.floor(coordsB.length / 2);

                pairs.push([
                    coordsA[midA] as Position,
                    coordsB[midB] as Position
                ]);
            }

            for (let i = 0, j = network.features.length - 1; i < j; i++, j--) {
                const coordsA = network.features[i].geometry.coordinates;
                const coordsB = network.features[j].geometry.coordinates;

                pairs.push([
                    coordsA[0] as Position,
                    coordsB[coordsB.length - 1] as Position
                ]);
            }

            const terraRoute = new TerraRoute();
            terraRoute.buildRouteGraph(firstHalf);
            terraRoute.expandRouteGraph(secondHalf);

            const pathFinder = new PathFinder(network as FeatureCollection<LineString>, {
                // Mimic points having to be identical
                tolerance: 0.000000000000000000001,
                weight: (a, b) => haversineDistance(a, b)
            });

            for (let i = 0; i < pairs.length; i++) {
                const startIsEnd = pairs[i][0][0] === pairs[i][1][0] && pairs[i][0][1] === pairs[i][1][1]
                if (startIsEnd) {
                    continue;
                }

                const start = createPointFeature(pairs[i][0]);
                const end = createPointFeature(pairs[i][1]);

                const route = pathFinder.findPath(start, end);
                expect(route).not.toBeNull();

                // Route not found
                if (!route || route.path.length <= 1) {
                    const routeFromTerraRoute = terraRoute.getRoute(start, end);
                    expect(routeFromTerraRoute).toBeNull();
                    continue
                }

                const routeFromPathFinder = pathToGeoJSON(route);
                expect(routeFromPathFinder).toBeDefined();

                const routeFromTerraRoute = terraRoute.getRoute(start, end);
                expect(routeFromTerraRoute).not.toBeNull();

                const pathFinderLength = routeLength(routeFromPathFinder!);
                const terraRouteLength = routeLength(routeFromTerraRoute!);

                expect(terraRouteLength).toBeLessThanOrEqual(pathFinderLength);
            }
        });

    })
});

/** Sample the full extent of each city without making every test route thousands of pairs. */
describe.each(["paris", "berlin"])("TerraRoute comparison on the %s network", (city) => {
    let network: FeatureCollection<LineString>;
    let comparisons: {
        start: Position;
        end: Position;
        expected: Feature<LineString> | null;
    }[];

    beforeAll(() => {
        network = JSON.parse(readFileSync(`benchmark/data/network-${city}.json`, "utf-8")) as FeatureCollection<LineString>;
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
