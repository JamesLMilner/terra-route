# Routing performance comparison

The initial 100-query workload exceeds the requested 10% reduction in `getRoute`
time. The result applies to the checked-in network and query pairs, using the
default distance function and heap. It is not a guarantee for every network or
individual query.

Baseline: commit `5f2eaf827d9cc0659eae22abc1f1c3431af6af08`.

## Changes

- Lazily label connected components in `getRoute`, allowing unreachable
  destinations to return `null` without an exhaustive shortest-path search.
  Replacing CSR offsets after rebuilding, expanding, or adding a coordinate
  invalidates the cache by identity.
- Store each node's landmark distances consecutively to improve locality during
  heuristic evaluation.

`buildRouteGraph` and its helpers are unchanged. The API, distance calculation,
heap implementations, and route reconstruction are unchanged.

Connectivity preprocessing costs O(nodes + edges) on the first nontrivial CSR
query after invalidation, so individual first queries can take longer. The cache
adds four bytes per node and its traversal temporarily uses another four bytes
per node. Gains depend on the workload: three of the 100 checked-in pairs have
unreachable destinations. Workloads containing only reachable destinations may
not improve and still pay the initial preprocessing cost.

## Measurement

See [raw measurements](results/get-route-performance.json) for timings, host
information, and 95% confidence intervals.

| Workload | Baseline (ms) | Candidate (ms) | Time reduction | 95% CI for reduction |
| --- | ---: | ---: | ---: | ---: |
| Initial 100 queries | 84.77 | 70.76 | 16.56% | 15.91% to 17.05% |
| Warmed 100 queries | 86.19 | 76.94 | 10.67% | 9.44% to 12.15% |
| Graph build | 13.04 | 13.20 | -1.12% | -3.23% to 0.60% |

Times are milliseconds. Routing rows measure 100 calls. Percentages and intervals
use paired geometric mean candidate/baseline ratios; displayed times are
arithmetic means. The initial-batch confidence interval must lie entirely below
a ratio of 0.90 to substantiate at least a 10% time reduction. The warmed result
is reported separately rather than implying the threshold holds in every phase.
No finite timing experiment establishes exactly zero graph-build regression;
its confidence interval bounds the observed uncertainty.

The harness compares baseline and candidate in one Node process, alternating
execution order across 40 sample pairs after six discarded warmup pairs. Each
sample uses a fresh router. The initial batch includes connectivity-cache and
search-buffer allocation. Three additional batches run before the warmed batch,
activating landmarks in both versions. Landmark construction itself is outside
the warmed measurement. Each build sample is the median of seven builds, with
explicit GC before each version's measurements. Confidence intervals use 20,000
deterministic paired bootstrap resamples. This is a local benchmark, not a
cross-machine performance guarantee.

The existing eight-process `npm run benchmark:loop` produced baseline times
`101, 93, 92, 92, 93, 101, 103, 95` ms and candidate times
`79, 76, 79, 77, 78, 81, 81, 81` ms. These are corroborating measurements;
the paired harness supplies the statistical comparison.

## Reproduce

Run from the repository root with existing development dependencies installed:

```sh
mkdir -p scratch/performance/reference
git archive 5f2eaf827d9cc0659eae22abc1f1c3431af6af08 src | tar -x -C scratch/performance/reference
npm run benchmark:compare -- scratch/performance/reference/src/terra-route.ts 40
```

The harness also compares exact route output for 600 queries, spanning landmark
activation and query-stamp rollover, then checks disconnected queries, unknown
coordinates, expansion that joins components, and rebuilding that separates them.

Validation: all 91 tests passed; `npm run build`, focused TypeScript checking of
the changed source and benchmark, ESLint on both files, and `git diff --check`
passed. Repository-wide `tsc --noEmit` is blocked by existing unresolved imports
in `scratch/` and dependency declaration/module-resolution errors. No dependency
or unrelated scratch-file changes were made to suppress those errors.
