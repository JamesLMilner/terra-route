import type { FeatureCollection, LineString } from "geojson";
import { TerraRoute } from "../../../src/terra-route";
import type { RouterAdapter } from "../routers";

export function createTerraRouteAdapter(network: FeatureCollection<LineString>): RouterAdapter {
    return {
        name: "Terra Route",
        build() {
            const router = new TerraRoute();
            router.buildRouteGraph(network);
            return { route: (start, end) => router.getRoute(start, end) };
        },
    };
}
