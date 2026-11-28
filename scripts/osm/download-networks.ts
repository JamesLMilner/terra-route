/* eslint-disable no-console */
import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { Network, squareBounds, clipLine, snapNetwork, networkStats } from "./network-utils";

interface OsmWay {
    type: string;
    id: number;
    tags?: Record<string, string>;
    geometry?: { lon: number; lat: number }[];
}
interface ResponseData {
    elements: OsmWay[];
    osm3s?: { timestamp_osm_base?: string };
    remark?: string;
}
const cities = { paris: [2.3522, 48.8566], berlin: [13.405, 52.52] };
const endpoint = process.env.OVERPASS_URL ?? "https://overpass-api.de/api/interpreter";
const highwayFilter = '["highway"]["area"!="yes"]["highway"!~"^(proposed|construction|abandoned|razed|platform|rest_area|services)$"]';
const outputDirectory = resolve("benchmark/data");
const cacheDirectory = resolve("scratch/osm");

async function atomicWrite(path: string, contents: string) {
    await writeFile(`${path}.tmp`, contents);
    await rename(`${path}.tmp`, path);
}

async function main() {
    const argumentsList = process.argv.slice(2);
    const names = argumentsList.filter(argument => !argument.startsWith("--"));
    const offline = argumentsList.includes("--offline");
    const refresh = argumentsList.includes("--refresh");
    if (offline && refresh || argumentsList.some(argument => argument.startsWith("--") && !["--offline", "--refresh"].includes(argument))) {
        throw new Error("Usage: download-networks.ts [paris] [berlin] [--offline | --refresh]");
    }
    const selected = names.length ? names : Object.keys(cities);
    for (const name of selected) {
        if (!Object.prototype.hasOwnProperty.call(cities, name)) {
            throw new Error(`Unknown city: ${name}`);
        }
    }
    await mkdir(cacheDirectory, { recursive: true });
    await mkdir(outputDirectory, { recursive: true });
    const referenceText = await readFile(resolve("benchmark/data/network.json"), "utf8");
    const reference = JSON.parse(referenceText) as Network;
    console.log("Reference London network:", networkStats(reference));
    for (const name of selected as (keyof typeof cities)[]) {
        const bounds = squareBounds(cities[name], 3);
        const [west, south, east, north] = bounds;
        const query = `[out:json][timeout:180][maxsize:134217728];\nway${highwayFilter}(${south},${west},${north},${east});\nout body geom;\n`;
        const queryPath = resolve(cacheDirectory, `${name}.overpass`);
        const rawPath = resolve(cacheDirectory, `${name}.json`);
        const cacheMetadataPath = resolve(cacheDirectory, `${name}.source.json`);
        let rawText: string;
        let source: { query: string; endpoint: string; downloadedAt: string };
        try {
            if (refresh) {
                throw new Error("Refresh requested");
            }
            source = JSON.parse(await readFile(cacheMetadataPath, "utf8"));
            if (source.query !== query) {
                throw new Error("Cached query does not match requested bounds/filter");
            }
            rawText = await readFile(rawPath, "utf8");
            console.log(`${name}: using cached download`);
        } catch (error) {
            if (offline) {
                throw error;
            }
            await writeFile(queryPath, query);
            console.log(`${name}: downloading ${endpoint}; bounds ${bounds.join(", ")}`);
            const response = await fetch(endpoint, {
                method: "POST",
                headers: { "Content-Type": "application/x-www-form-urlencoded", "User-Agent": "terra-route-benchmark-data/1.0" },
                body: new URLSearchParams({ data: query }),
                signal: AbortSignal.timeout(240000),
            });
            if (!response.ok) {
                throw new Error(`Overpass HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`);
            }
            rawText = await response.text();
            source = { query, endpoint, downloadedAt: new Date().toISOString() };
        }
        const data = JSON.parse(rawText) as ResponseData;
        if (data.remark || !Array.isArray(data.elements) || !data.elements.length) {
            throw new Error(`Incomplete/empty Overpass response: ${data.remark ?? "no elements"}`);
        }
        const features: Network["features"] = [];
        for (const way of data.elements.sort((first, second) => first.id - second.id)) {
            if (way.type !== "way" || !way.geometry || way.geometry.length < 2 ||
                !way.geometry.every(point => point && Number.isFinite(point.lon) && Number.isFinite(point.lat))) {
                throw new Error(`Invalid or incomplete geometry for OSM way ${way.id}`);
            }
            const lines = clipLine(way.geometry.map(point => [point.lon, point.lat]), bounds);
            for (let part = 0; part < lines.length; part++) {
                features.push({ type: "Feature", id: `way/${way.id}/${part}`,
                    properties: { ...way.tags, osm_way_id: way.id },
                    geometry: { type: "LineString", coordinates: lines[part] } });
            }
        }
        const clipped: Network = { type: "FeatureCollection", features };
        const normalized = snapNetwork(clipped, 0.5);
        const metadata = {
            city: name, center: cities[name], areaSquareKilometers: 3, bounds, ...source,
            osmTimestamp: data.osm3s?.timestamp_osm_base,
            attribution: "© OpenStreetMap contributors", license: "ODbL-1.0",
            licenseUrl: "https://www.openstreetmap.org/copyright",
            reference: "benchmark/data/network.json",
            referenceSha256: createHash("sha256").update(referenceText).digest("hex"),
            rawSha256: createHash("sha256").update(rawText).digest("hex"),
            downloadedWays: data.elements.length,
            beforeSnapping: networkStats(clipped), snapping: normalized.stats,
            afterSnapping: networkStats(normalized.network),
        };
        await atomicWrite(rawPath, rawText);
        await atomicWrite(cacheMetadataPath, JSON.stringify(source, null, 2) + "\n");
        // One feature per line keeps large fixtures reasonably diffable.
        const output = '{"type":"FeatureCollection","features":[\n' +
            normalized.network.features.map(feature => JSON.stringify(feature)).join(",\n") + '\n]}\n';
        await atomicWrite(resolve(outputDirectory, `network-${name}.json`), output);
        await atomicWrite(resolve(outputDirectory, `network-${name}.metadata.json`), JSON.stringify(metadata, null, 2) + "\n");
        console.log(`${name}:`, { ...metadata.afterSnapping, ...normalized.stats });
    }
}
main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
