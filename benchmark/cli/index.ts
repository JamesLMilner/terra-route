/* eslint-disable no-console */
import { benchmarkUsage, parseBenchmarkOptions } from "./options";
import { printCityResult, writeBenchmarkResults } from "./report";
import { runCityBenchmark } from "./run-city";

function main(args: string[]) {
    const options = parseBenchmarkOptions(args);
    if (!options) {
        console.log(benchmarkUsage);
        return;
    }

    const results = options.cities.map(city => {
        const result = runCityBenchmark(city, options);
        printCityResult(result, options.pairs);
        return result;
    });

    if (options.json) {
        writeBenchmarkResults(options, results);
    }
}

main(process.argv.slice(2));
