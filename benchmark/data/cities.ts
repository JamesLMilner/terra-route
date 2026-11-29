export const cityNetworks = {
    london: "benchmark/data/network-london.json",
    paris: "benchmark/data/network-paris.json",
    berlin: "benchmark/data/network-berlin.json",
};

export type City = keyof typeof cityNetworks;

export function isCity(value: string): value is City {
    return Object.prototype.hasOwnProperty.call(cityNetworks, value);
}
