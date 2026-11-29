import { FeatureCollection, LineString, Position } from "geojson";
import { TerraRouteGraph } from "terra-route-graph";

export function analyzeNetwork(network: FeatureCollection<LineString>) {
    const graph = new TerraRouteGraph(network);
    const { nodeCount, edgeCount } = graph.getNodeAndEdgeCount();
    const components = graph.getConnectedComponents();
    let largestComponentCoordinates: Position[] = [];
    for (const component of components) {
        const nodes = new TerraRouteGraph(component).getNodes().features;
        if (nodes.length > largestComponentCoordinates.length) {
            largestComponentCoordinates = nodes.map(node => node.geometry.coordinates);
        }
    }
    return {
        largestComponentCoordinates,
        stats: {
            features: network.features.length,
            nodes: nodeCount,
            edges: edgeCount,
            // Segment occurrences include duplicates; edges are unique undirected pairs.
            segments: network.features.reduce((total, feature) => total + feature.geometry.coordinates.length - 1, 0),
            components: components.length,
            largestComponentNodes: largestComponentCoordinates.length,
            largestComponentPercent: nodeCount === 0 ? 0 : largestComponentCoordinates.length / nodeCount * 100,
            nodeDegree: graph.getNodeDegreeStats(),
        },
    };
}
