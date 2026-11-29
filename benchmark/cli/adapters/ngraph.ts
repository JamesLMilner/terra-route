import { FeatureCollection, LineString } from "geojson";
import createGraph from "ngraph.graph";
import { aStar } from "ngraph.path";
import { haversineDistance } from "../../../src/terra-route";
import type { RouterAdapter } from "../routers";

export function createNgraphAdapter(network: FeatureCollection<LineString>): RouterAdapter {
    return {
        name: "ngraph.graph",
        build() {
            const graph = createGraph<unknown, { weight: number }>();
            for (const feature of network.features) {
                const coordinates = feature.geometry.coordinates;
                for (let index = 1; index < coordinates.length; index++) {
                    const from = coordinates[index - 1];
                    const to = coordinates[index];
                    graph.addLink(from.join(","), to.join(","), {
                        weight: haversineDistance(from, to),
                    });
                }
            }

            const pathFinder = aStar(graph, {
                oriented: false,
                distance: (_from, _to, link) => link.data.weight,
            });
            return {
                route(start, end) {
                    const path = pathFinder.find(start.geometry.coordinates.join(","), end.geometry.coordinates.join(","));
                    if (path.length === 0) {
                        return null;
                    }
                    // ngraph returns nodes from destination to origin.
                    const coordinates = path.map(node => String(node.id).split(",").map(Number)).reverse();
                    return {
                        type: "Feature",
                        geometry: { type: "LineString", coordinates },
                        properties: {},
                    };
                },
            };
        },
    };
}
