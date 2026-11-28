import { FeatureCollection, LineString, Position } from "geojson";

export type Network = FeatureCollection<LineString>;
export type Bounds = [number, number, number, number]; // west, south, east, north
const radius = 6371000;
const radians = Math.PI / 180;
const key = (point: Position) => `${point[0]},${point[1]}`;

export function distanceMeters(first: Position, second: Position): number {
    const latitude = Math.sin((second[1] - first[1]) * radians / 2);
    const longitude = Math.sin((second[0] - first[0]) * radians / 2);
    const squared = latitude * latitude + Math.cos(first[1] * radians) *
        Math.cos(second[1] * radians) * longitude * longitude;
    return 2 * radius * Math.asin(Math.min(1, Math.sqrt(squared)));
}

export function boundsOf(network: Network): Bounds {
    const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (const feature of network.features) {
        for (const point of feature.geometry.coordinates) {
            bounds[0] = Math.min(bounds[0], point[0]);
            bounds[1] = Math.min(bounds[1], point[1]);
            bounds[2] = Math.max(bounds[2], point[0]);
            bounds[3] = Math.max(bounds[3], point[1]);
        }
    }
    if (!bounds.every(Number.isFinite)) {
        throw new Error("Network must contain coordinates");
    }
    return bounds;
}

export function squareBounds(center: Position, areaSquareKilometers: number): Bounds {
    if (!Number.isFinite(areaSquareKilometers) || areaSquareKilometers <= 0) {
        throw new Error("Area must be positive and finite");
    }
    const halfSideMeters = Math.sqrt(areaSquareKilometers) * 1000 / 2;
    const halfLatitude = halfSideMeters / radius / radians;
    const halfLongitude = halfLatitude / Math.cos(center[1] * radians);
    return [center[0] - halfLongitude, center[1] - halfLatitude,
        center[0] + halfLongitude, center[1] + halfLatitude];
}

// Clip individual segments and split ways that leave and re-enter the box.
// Never join two separated in-box sections with a fabricated edge.
export function clipLine(coordinates: Position[], bounds: Bounds): Position[][] {
    const lines: Position[][] = [];
    let line: Position[] = [];
    for (let index = 1; index < coordinates.length; index++) {
        const start = coordinates[index - 1];
        const end = coordinates[index];
        const deltaLongitude = end[0] - start[0];
        const deltaLatitude = end[1] - start[1];
        let minimum = 0;
        let maximum = 1;
        const constraints = [
            [-deltaLongitude, start[0] - bounds[0]], [deltaLongitude, bounds[2] - start[0]],
            [-deltaLatitude, start[1] - bounds[1]], [deltaLatitude, bounds[3] - start[1]],
        ];
        for (const [direction, remaining] of constraints) {
            if (direction === 0) {
                if (remaining < 0) {
                    maximum = -1;
                    break;
                }
                continue;
            }
            const fraction = remaining / direction;
            if (direction < 0) {
                minimum = Math.max(minimum, fraction);
            } else {
                maximum = Math.min(maximum, fraction);
            }
        }
        if (minimum >= maximum) {
            line = [];
            continue;
        }
        const interpolate = (fraction: number): Position => {
            if (fraction === 0) {
                return start;
            }
            if (fraction === 1) {
                return end;
            }
            return [Math.max(bounds[0], Math.min(bounds[2], start[0] + fraction * deltaLongitude)),
                Math.max(bounds[1], Math.min(bounds[3], start[1] + fraction * deltaLatitude))];
        };
        const clippedStart = interpolate(minimum);
        const clippedEnd = interpolate(maximum);
        if (!line.length || key(line[line.length - 1]) !== key(clippedStart)) {
            line = [clippedStart];
            lines.push(line);
        }
        line.push(clippedEnd);
        if (maximum < 1) {
            line = [];
        }
    }
    return lines.filter(line => line.length >= 2);
}

function disjointSet(count: number) {
    const parents = Int32Array.from({ length: count }, (_, index) => index);
    const find = (index: number): number => {
        while (parents[index] !== index) {
            parents[index] = parents[parents[index]];
            index = parents[index];
        }
        return index;
    };
    const join = (first: number, second: number) => {
        const firstRoot = find(first);
        const secondRoot = find(second);
        parents[Math.max(firstRoot, secondRoot)] = Math.min(firstRoot, secondRoot);
    };
    return { find, join };
}

export function snapNetwork(network: Network, thresholdMeters = 0.5) {
    if (!Number.isFinite(thresholdMeters) || thresholdMeters <= 0) {
        throw new Error("Snap threshold must be positive and finite");
    }
    const unique = new Map<string, Position>();
    for (const feature of network.features) {
        for (const point of feature.geometry.coordinates) {
            if (point.length !== 2 || !point.every(Number.isFinite)) {
                throw new Error("Expected finite two-dimensional coordinates");
            }
            unique.set(key(point), point);
        }
    }
    // Canonical representatives are independent of feature ordering.
    const points = [...unique.values()].sort((first, second) => first[0] - second[0] || first[1] - second[1]);
    const indices = new Map(points.map((point, index) => [key(point), index]));
    const representatives = new Int32Array(points.length);
    const cells = new Map<string, number[]>();
    for (let index = 0; index < points.length; index++) {
        const point = points[index];
        const longitude = point[0] * radians;
        const latitude = point[1] * radians;
        // Earth-centered 3D grid: chord distance never exceeds surface distance,
        // so every sub-threshold pair is in one of the 27 neighboring cells.
        const cartesian = [radius * Math.cos(latitude) * Math.cos(longitude),
            radius * Math.cos(latitude) * Math.sin(longitude), radius * Math.sin(latitude)];
        const cell = cartesian.map(value => Math.floor(value / thresholdMeters));
        let closest = index;
        let closestDistance = thresholdMeters;
        for (let firstOffset = -1; firstOffset <= 1; firstOffset++) {
            for (let secondOffset = -1; secondOffset <= 1; secondOffset++) {
                for (let thirdOffset = -1; thirdOffset <= 1; thirdOffset++) {
                    const neighbors = cells.get(`${cell[0] + firstOffset},${cell[1] + secondOffset},${cell[2] + thirdOffset}`);
                    for (const neighbor of neighbors ?? []) {
                        const distance = distanceMeters(point, points[neighbor]);
                        if (distance < closestDistance || (distance === closestDistance && neighbor < closest && distance < thresholdMeters)) {
                            closest = neighbor;
                            closestDistance = distance;
                        }
                    }
                }
            }
        }
        representatives[index] = closest;
        // Index only unchanged representatives. This prevents transitive chains
        // from moving points more than the threshold or collapsing whole paths.
        if (closest !== index) {
            continue;
        }
        const cellKey = cell.join(",");
        const bucket = cells.get(cellKey) ?? [];
        bucket.push(index);
        cells.set(cellKey, bucket);
    }
    let mergedCoordinates = 0;
    let maximumDisplacementMeters = 0;
    for (let index = 0; index < points.length; index++) {
        const representative = representatives[index];
        if (representative !== index) {
            mergedCoordinates++;
            maximumDisplacementMeters = Math.max(maximumDisplacementMeters,
                distanceMeters(points[index], points[representative]));
        }
    }
    let removedConsecutiveCoordinates = 0;
    let removedFeatures = 0;
    const features: Network["features"] = [];
    for (const feature of network.features) {
        const coordinates: Position[] = [];
        for (const point of feature.geometry.coordinates) {
            const canonical = points[representatives[indices.get(key(point))!]];
            if (coordinates.length && key(coordinates[coordinates.length - 1]) === key(canonical)) {
                removedConsecutiveCoordinates++;
                continue;
            }
            coordinates.push([...canonical]);
        }
        if (coordinates.length < 2) {
            removedFeatures++;
            continue;
        }
        features.push({ ...feature, geometry: { type: "LineString", coordinates } });
    }
    return {
        network: { type: "FeatureCollection", features } as Network,
        stats: { thresholdMeters, mergedCoordinates, maximumDisplacementMeters,
            removedConsecutiveCoordinates, removedFeatures },
    };
}

export function networkStats(network: Network) {
    const indices = new Map<string, number>();
    let segments = 0;
    for (const feature of network.features) {
        segments += feature.geometry.coordinates.length - 1;
        for (const point of feature.geometry.coordinates) {
            if (!indices.has(key(point))) {
                indices.set(key(point), indices.size);
            }
        }
    }
    const sets = disjointSet(indices.size);
    for (const feature of network.features) {
        const coordinates = feature.geometry.coordinates;
        for (let index = 1; index < coordinates.length; index++) {
            sets.join(indices.get(key(coordinates[index - 1]))!, indices.get(key(coordinates[index]))!);
        }
    }
    const sizes = new Map<number, number>();
    for (const index of indices.values()) {
        const root = sets.find(index);
        sizes.set(root, (sizes.get(root) ?? 0) + 1);
    }
    const components = [...sizes.values()].sort((first, second) => second - first);
    return { features: network.features.length, nodes: indices.size, segments,
        components: components.length, largestComponentNodes: components[0] ?? 0,
        largestComponentPercent: (components[0] ?? 0) / indices.size * 100,
        bounds: boundsOf(network) };
}
