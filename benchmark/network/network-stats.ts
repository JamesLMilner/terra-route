/* eslint-disable no-console */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { FeatureCollection, LineString } from "geojson";
import { cityNetworks, isCity } from "../../benchmark/data/cities";
import { analyzeNetwork } from "../../benchmark/network-stats";

const usage = `Usage: npm run statistics -- <city> [--json]
Cities: ${Object.keys(cityNetworks).join(", ")}`;

function main() {
    const args = process.argv.slice(2);
    if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
        console.log(usage);
        return;
    }
    const [city, format] = args;
    if (!city || !isCity(city) || args.length > 2 || (format !== undefined && format !== "--json")) {
        console.error(usage);
        process.exitCode = 1;
        return;
    }
    const fixture = cityNetworks[city];
    const path = resolve(dirname(process.argv[1]), "../..", fixture);
    const network: FeatureCollection<LineString> = JSON.parse(readFileSync(path, "utf8"));
    const { stats } = analyzeNetwork(network);
    if (format === "--json") {
        console.log(JSON.stringify({ city, fixture, ...stats }, null, 2));
        return;
    }
    console.log(`${city} — ${fixture}`);
    console.table({
        "LineString features": stats.features,
        "Unique nodes": stats.nodes,
        "Unique undirected edges": stats.edges,
        "Segment occurrences (including duplicates)": stats.segments,
        "Connected components": stats.components,
        "Nodes in largest component": stats.largestComponentNodes,
        "Nodes in largest component (%)": Number(stats.largestComponentPercent.toFixed(2)),
        "Minimum node degree": stats.nodeDegree.min,
        "Average node degree": Number(stats.nodeDegree.avg.toFixed(2)),
        "Maximum node degree": stats.nodeDegree.max,
    });
}

try {
    main();
} catch (error) {
    console.error(`Unable to analyze network: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
}
