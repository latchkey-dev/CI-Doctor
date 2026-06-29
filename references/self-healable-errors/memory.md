# Out-of-memory failures: self-healable errors

Errors whose failure class is **memory**: transient or mechanical, recoverable by a retry with the right remediation. Each entry has the durable fix and the canonical writeup.

> Generated from Latchkey Learn (https://latchkey.dev/learn). Do not edit by hand; run `node scripts/generate-skill.mjs` to regenerate.

## Out-of-memory failures

### Bitbucket "Container 'docker' exceeded memory limit"
<!-- slug: bitbucket-container-docker-memory-limit-in-ci -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-container-docker-memory-limit-in-ci

**Symptom.** A `docker build` fails partway with the docker container reported as exceeding its memory limit, or the daemon connection drops mid-build. The same build often works locally with more memory.

bitbucket-pipelines:
```
Container 'docker' exceeded memory limit.
Cannot connect to the Docker daemon at unix:///var/run/docker.sock.
```

**Likely causes**
- **Docker service budget too small**: The docker service's default memory is modest. A large build exceeds it and the daemon is OOM-killed.
- **Step total split between build and docker**: The build container and docker service share the step memory total. A small step size leaves little for the docker daemon.

**Durable fix**

*Raise docker service memory and step size*

Increase the docker service `memory` in `definitions` and use a larger step.

bitbucket-pipelines.yml:
```
definitions:
  services:
    docker:
      memory: 3072
pipelines:
  default:
    - step:
        size: 2x
        services: [ docker ]
        script: [ docker build -t app . ]
```

*Make the build lighter*

Use multi-stage builds and smaller bases to cut peak memory.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient memory failures and can provision bigger runners, so an OOM-killed build is rescheduled with more headroom.

**Prevent recurrence.** Allocate enough `memory` to the docker service for your largest build.

Use a larger step size so build and docker both have headroom.

Keep image builds lean with multi-stage and small bases.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-container-docker-memory-limit-in-ci

### Bitbucket Step Exceeded Memory Limit (increase size)
<!-- slug: bitbucket-step-exceeded-memory-limit-in-ci -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-step-exceeded-memory-limit-in-ci

**Symptom.** The step fails reporting it exceeded its memory limit, often after a memory-heavy command (a large build, a test suite, a data load). Raising the step `size` lets it complete.

bitbucket-pipelines:
```
Container "build" exceeded memory limit.
The step was stopped. Consider increasing the step size.
```

**Likely causes**
- **Step size too small for the workload**: The default `1x` memory is modest. A memory-hungry build or test suite exceeds it and the container is OOM-killed.
- **Process not capped to fit the budget**: A JVM, Node, or bundler with no heap limit can grow past the container budget even when a larger size is available.

**Durable fix**

*Increase the step size*

Bump `size` to give the step more memory.

bitbucket-pipelines.yml:
```
- step:
    name: Build
    size: 2x
    script: [ npm run build ]
```

*Cap process memory to fit*

Limit the heap/worker count so the process stays under the budget.

bitbucket-pipelines.yml:
```
script:
  - export NODE_OPTIONS=--max-old-space-size=3072
  - npm run build
```

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient memory failures and can provision bigger runners, so an OOM step is rescheduled with more headroom.

**Prevent recurrence.** Right-size the step `size` to the workload's real memory need.

Cap heap/worker memory so processes fit the budget.

Profile peak memory before tightening the size.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-step-exceeded-memory-limit-in-ci

### Bitbucket OOM: Process Killed (exit code 137)
<!-- slug: bitbucket-oom-process-killed-137-in-ci -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-oom-process-killed-137-in-ci

**Symptom.** A command exits with 137 with no clear error of its own, often mid-build or mid-test. It typically follows rising memory use and is resolved by more memory or a lighter process.

bitbucket-pipelines:
```
Killed
command terminated with exit code 137
```

**Likely causes**
- **Process exceeded the container memory**: The OOM killer terminates the largest offender when the container runs out of memory. Exit 137 is the SIGKILL signature.
- **Unbounded heap or parallelism**: A JVM/Node process with no memory cap, or too many parallel workers, grows past the budget and is killed.

**Durable fix**

*Give more memory and cap the process*

Raise the step size and bound the process memory.

bitbucket-pipelines.yml:
```
- step:
    size: 2x
    script:
      - export NODE_OPTIONS=--max-old-space-size=3072
      - npm run build
```

*Reduce peak memory*

1. Lower parallel worker counts (test runners, bundlers).
2. Stream or chunk large data instead of loading it all in memory.
3. Set explicit heap limits for JVM/Node processes.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient OOM kills and can provision bigger runners, so a 137 is rescheduled with more headroom.

**Prevent recurrence.** Cap heap and worker counts to fit the container budget.

Right-size the step for the workload's peak memory.

Stream large data rather than buffering it entirely.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-oom-process-killed-137-in-ci

### Bitbucket Service X Failed to Start (memory)
<!-- slug: bitbucket-service-failed-to-start-memory-in-ci -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-service-failed-to-start-memory-in-ci

**Symptom.** A service is reported as failing to start, or the script gets connection-refused from a service that never came up. Raising the service `memory` (and step size) lets it boot.

bitbucket-pipelines:
```
Service 'elasticsearch' failed to start: container exceeded its
memory limit during startup.
```

**Likely causes**
- **Service memory budget too low**: Memory-heavy services (Elasticsearch, large databases) need more than the default service allocation, or they OOM at boot.
- **Step total exhausted by build + services**: The step's memory is shared across the build container and all services. Too many services, or a small step, starves the service at startup.

**Durable fix**

*Increase service memory and step size*

Raise the service `memory` and use a larger step so it has headroom to boot.

bitbucket-pipelines.yml:
```
definitions:
  services:
    elasticsearch:
      image: elasticsearch:8.13.0
      memory: 2048
      variables:
        ES_JAVA_OPTS: '-Xms1g -Xmx1g'
pipelines:
  default:
    - step:
        size: 2x
        services: [ elasticsearch ]
        script: [ ./test.sh ]
```

*Trim concurrent services*

Run fewer services per step so each gets enough of the budget.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient memory failures and can provision bigger runners, so a service OOM at startup is rescheduled with more headroom.

**Prevent recurrence.** Allocate enough `memory` to memory-heavy services.

Keep the number of concurrent services small.

Tune service heap settings to fit the allocation.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-service-failed-to-start-memory-in-ci

### Bitbucket Step "size: 4x/8x" Not Supported on Plan or Runner
<!-- slug: bitbucket-step-size-not-supported -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-step-size-not-supported

**Symptom.** The pipeline fails configuration or the step refuses to schedule, noting the requested size is unavailable. Larger sizes depend on plan tier and (for self-hosted) the runner’s own capacity.

Bitbucket UI:
```
Configuration error: step size "8x" is not available on this
plan. Available sizes: 1x, 2x.
```

**Likely causes**
- **Plan does not include the larger size**: Bigger step sizes (memory multipliers) are gated by plan. A `4x`/`8x` request on a plan that tops out at `2x` cannot be honored.
- **Self-hosted runner lacks the capacity**: On self-hosted runners the size maps to the host’s real resources. A runner host without enough memory cannot serve a large size.

**Durable fix**

*Use a supported size*

Drop to a size your plan offers, and reduce memory use to fit.

bitbucket-pipelines.yml:
```
- step:
    name: Build
    size: 2x
    script: [ npm run build ]
```

*Provision capacity for large sizes*

1. Confirm which sizes your plan supports in Workspace settings.
2. Upgrade the plan if you genuinely need `4x`/`8x`.
3. For self-hosted runners, run on a host with enough memory for the size.

**Prevent recurrence.** Use only the step sizes your plan supports.

Right-size memory use instead of always reaching for the largest size.

Match self-hosted runner host capacity to the sizes you request.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-step-size-not-supported

### Bitbucket Docker Service Memory Too Low, Image Build OOM
<!-- slug: bitbucket-docker-service-memory-too-low -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-docker-service-memory-too-low

**Symptom.** A `docker build` fails partway with the daemon dying or the step OOMing, while the same build works locally. Raising the docker service memory (and/or the step size) lets it complete.

Bitbucket log:
```
failed to solve: process "/bin/sh -c npm run build" did not
complete successfully: exit code: 137
Cannot connect to the Docker daemon ... (daemon was killed)
```

**Likely causes**
- **Docker service has too little memory**: The docker service’s default memory is modest. A multi-stage build, a large base image, or a memory-heavy build command inside the image can exceed it and kill the daemon.
- **Step budget split between build and docker**: The build container and the docker service share the step total. A small step size leaves little for the docker daemon once the build container takes its share.

**Durable fix**

*Increase docker service memory*

Raise the docker service’s `memory` in `definitions`, sizing the step to fit.

bitbucket-pipelines.yml:
```
definitions:
  services:
    docker:
      memory: 3072
pipelines:
  default:
    - step:
        size: 2x
        services: [ docker ]
        script: [ docker build -t app . ]
```

*Make the image build lighter*

1. Use multi-stage builds to drop heavy build deps from the final image.
2. Cap memory in build commands run inside the image (heap limits).
3. Pull a smaller base image where possible.

**Prevent recurrence.** Allocate enough `memory` to the docker service for your largest build.

Use a `2x` step so build and docker both have headroom.

Keep image builds lean with multi-stage and small bases.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-docker-service-memory-too-low

### Bitbucket "Container 'Build' exceeded memory limit" (OOM)
<!-- slug: bitbucket-container-memory-limit-oom -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-container-memory-limit-oom

**Symptom.** The step stops with "Container 'Build' exceeded memory limit." It often coincides with a process being killed (exit 137). It can be intermittent, passing when memory use is just under the line and failing when it tips over.

Bitbucket log:
```
Container 'Build' exceeded memory limit.
```

**Likely causes**
- **The step needs more memory than its size provides**: A 1x step gets a fixed RAM budget shared across the build container and any services. A memory-hungry compiler, bundler, or test run exceeds it and triggers the OOM kill.
- **Service containers consume part of the budget**: Services (databases, etc.) draw from the same step memory pool. A heavy service plus a heavy build together can exceed the limit even when neither would alone.

**Durable fix**

*Use a larger step size*

Set `size: 2x` (or higher where available) to roughly double the memory budget for the step.

bitbucket-pipelines.yml:
```
pipelines:
  default:
    - step:
        name: Build
        size: 2x
        script:
          - npm run build
```

*Reduce the memory the build uses*

1. Cap tool heap usage (e.g. `NODE_OPTIONS=--max-old-space-size=...`, JVM `-Xmx`).
2. Lower test/build parallelism so fewer processes run at once.
3. Move heavy services to a smaller footprint or a separate step.

*Budget memory for services explicitly*

Declare a `memory` allocation for each service so the build container keeps enough headroom.

bitbucket-pipelines.yml:
```
definitions:
  services:
    postgres:
      image: postgres:16
      memory: 1024
```

**Prevent recurrence.** Right-size steps with `size: 2x` for known memory-heavy builds.

Pin tool heap limits so memory use is predictable.

Account for service memory when sizing a step.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-container-memory-limit-oom

### Bitbucket "Allocated memory" Exceeded for Services
<!-- slug: bitbucket-allocated-memory-services -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-allocated-memory-services

**Symptom.** The pipeline fails configuration or startup with a message that the total memory requested for services exceeds the available step memory, or that a service exceeded its allocation. It surfaces as soon as the step tries to start its services.

Bitbucket UI:
```
The total memory allocated for services (4096 MB) exceeds the
available memory for the step. Increase the step size or reduce
service memory.
```

**Likely causes**
- **Service memory sums above the step budget**: A 1x step has a fixed total. The build container reserves part of it; whatever is left is all the services can share. Requesting more across services overcommits the step.
- **A single service requests too much**: One service with a large `memory:` value can leave too little for the build container, or exceed the per-step ceiling outright.

**Durable fix**

*Increase the step size*

A `2x` step roughly doubles the total memory pool, giving services more room.

bitbucket-pipelines.yml:
```
- step:
    size: 2x
    services: [ postgres, redis ]
    script: [ ./test.sh ]
```

*Lower per-service memory requests*

Trim each service `memory:` so the total (plus the build container reserve) fits the step budget.

bitbucket-pipelines.yml:
```
definitions:
  services:
    postgres: { image: postgres:16, memory: 512 }
    redis:    { image: redis:7,     memory: 256 }
```

**Prevent recurrence.** Add up service memory and keep it within the step budget minus the build reserve.

Use `2x` steps when running several services.

Drop services you do not actually need in a given step.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-allocated-memory-services

### webpack "JavaScript heap out of memory", Fix Build OOM in CI
<!-- slug: webpack-javascript-heap-out-of-memory-build -->
Area: frontend-build · class: memory · Source: https://latchkey.dev/learn/frontend-build/webpack-javascript-heap-out-of-memory-build

**Symptom.** The build dies with `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`, usually after running a while. It often passes on a developer laptop and fails on a smaller runner.

webpack:
```
<--- Last few GCs --->
[1234:0x...] 60123 ms: Mark-sweep 2046.8 (2050.1) -> 2046.0 MB, ...
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
 1: 0xb09c10 node::Abort() ...
```

**Likely causes**
- **Heap default too low for the build**: V8's old-space cap can be lower than a big production build needs. Many modules, vendor chunks, and high-quality source maps all inflate peak memory.
- **Small runner or container memory limit**: A constrained CI runner (or a container `--memory` cap) gives Node less RAM than the build peak, so it OOMs where a bigger machine would not.

**Durable fix**

*Raise Node's heap limit*

Give V8 more old-space via `NODE_OPTIONS` so the build fits.

Terminal:
```
export NODE_OPTIONS=--max-old-space-size=4096
npm run build
# package.json: "build": "node --max-old-space-size=4096 ./node_modules/.bin/webpack"
```

> Set the limit below the runner's real RAM, overshooting just trades a clean OOM for the kernel killing the process (exit 137).

*Shrink the build's memory footprint*

1. Use cheaper source maps in CI, or disable them for the failing step.
2. Split vendor code and lazy-load routes so fewer modules are resident at once.
3. Run the build job on a bigger runner if the project is genuinely large.

**Prevent recurrence.** Set a sensible `--max-old-space-size` for the build job in CI.

Right-size the build runner to the project's real peak memory.

Faster managed runners such as Latchkey provide more RAM and dependency caching so heavy builds finish well under the heap ceiling and transient OOMs are auto-retried.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/frontend-build/webpack-javascript-heap-out-of-memory-build

### Vite "JavaScript heap out of memory" on Large App Builds in CI
<!-- slug: vite-out-of-memory-large-app-build -->
Area: frontend-build · class: memory · Source: https://latchkey.dev/learn/frontend-build/vite-out-of-memory-large-app-build

**Symptom.** `vite build` dies with `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`, usually late in the production Rollup pass, on a runner with less RAM than your laptop.

vite:
```
transforming...
✓ 3120 modules transformed.
rendering chunks...
<--- Last few GCs --->
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
```

**Likely causes**
- **Heap default too low for a big Rollup pass**: Many modules, large source maps, and heavy chunking inflate peak memory beyond V8's default old-space cap.
- **Constrained CI runner**: A small runner or container memory cap gives Node less RAM than the build peak, so it OOMs where a bigger machine would not.

**Durable fix**

*Raise Node's heap and trim source maps*

Give V8 more old-space and reduce source-map cost for the build.

Terminal:
```
export NODE_OPTIONS=--max-old-space-size=4096
vite build
# vite.config.ts: build: { sourcemap: false } // or 'hidden' in CI
```

> Keep the limit under the runner's real RAM, or the kernel OOM-kills the process (exit 137) instead.

*Split chunks and lazy-load routes*

1. Use `build.rollupOptions.output.manualChunks` to break up large vendor chunks.
2. Lazy-load routes/components so fewer modules render at once.
3. Run the build on a larger runner for genuinely large apps.

**Prevent recurrence.** Set a sensible `--max-old-space-size` for the build job.

Trim source maps and split chunks to lower peak memory.

Faster managed runners such as Latchkey offer more RAM plus dependency caching so large Vite builds complete under the heap ceiling and transient OOMs are auto-retried.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/frontend-build/vite-out-of-memory-large-app-build

### ESLint "JavaScript heap out of memory" on Large Repos in CI
<!-- slug: eslint-out-of-memory-large-repo -->
Area: frontend-build · class: memory · Source: https://latchkey.dev/learn/frontend-build/eslint-out-of-memory-large-repo

**Symptom.** ESLint dies with `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`, usually on big monorepos or with type-checked rules enabled, on a smaller runner.

eslint:
```
<--- Last few GCs --->
[1:0x...] Mark-sweep ... -> 2046.0 MB, ...
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
    at Object.lint (/app/node_modules/eslint/lib/...)
```

**Likely causes**
- **Type-aware rules build a large TS program**: typescript-eslint rules with `parserOptions.project` construct a full type program; on a big repo that program plus the AST can exceed the default heap.
- **Constrained runner linting everything at once**: Linting the whole repo in one process on a small runner leaves Node less RAM than the peak it needs.

**Durable fix**

*Raise the heap and cache results*

Give Node more old-space and reuse the ESLint cache between runs.

Terminal:
```
export NODE_OPTIONS=--max-old-space-size=4096
npx eslint . --cache --cache-location .eslintcache
```

> Keep the limit under the runner's real RAM, or the process is OOM-killed (exit 137) instead.

*Scope type-aware linting*

1. Limit `parserOptions.project` to the files being linted, or use the newer `projectService` for lazier program construction.
2. Lint changed files only in pre-commit; reserve the full run for CI.
3. Shard linting across packages in a monorepo instead of one giant process.

**Prevent recurrence.** Cache ESLint results and scope type-aware rules.

Set a sensible `--max-old-space-size` for the lint job.

Faster managed runners such as Latchkey provide more RAM and dependency caching so large-repo lint runs complete under the heap ceiling and transient OOMs are auto-retried.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/frontend-build/eslint-out-of-memory-large-repo

### CircleCI "Received \"killed\" signal", Fix OOM in Jobs
<!-- slug: circleci-received-killed-signal-oom -->
Area: circleci · class: memory · Source: https://latchkey.dev/learn/circleci/circleci-received-killed-signal-oom

**Symptom.** A build or test step dies abruptly with `Received "killed" signal`, often after a memory-heavy step (bundling, compiling, a big test suite). It frequently passes on a larger resource class with no code change.

job log:
```
Received "killed" signal
# or in a Node step
<--- Last few GCs --->
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
```

**Likely causes**
- **Resource class too small for the workload**: The default `medium` Docker class has limited RAM. A memory-hungry build (webpack, tsc, large test parallelism) exceeds it and the kernel OOM-kills the process.
- **Runtime heap not aligned to the container**: Node or the JVM may size its heap from host memory, not the container limit, then overcommit and get killed.
- **Memory leak or unbounded parallelism**: Running too many workers, or a leak in the build, grows resident memory past the limit even on a larger class.

**Durable fix**

*Raise the resource class*

Give the job more RAM by moving up a class, the fastest unblock.

.circleci/config.yml:
```
jobs:
  build:
    docker:
      - image: cimg/node:20.11
    resource_class: large   # was medium
    steps: [checkout, { run: npm run build }]
```

*Cap the runtime heap to the container*

.circleci/config.yml:
```
- run:
    name: Build
    command: NODE_OPTIONS=--max-old-space-size=3072 npm run build
```

> Set the heap below the class RAM (e.g. 3072 MB on a class with 4 GB) so the runtime fails gracefully instead of being OOM-killed.

*Reduce parallelism / memory pressure*

1. Lower test or build worker counts to fit the class.
2. Stream or chunk large data instead of loading it all in memory.
3. Profile peak memory and right-size the class to it.

**Prevent recurrence.** Right-size the resource class to the job’s real peak memory.

Pin runtime heap flags to the container, not host memory.

Watch for memory growth as suites and bundles get larger.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-received-killed-signal-oom

### g++ "internal compiler error: Killed (program cc1plus)", OOM
<!-- slug: gcc-internal-compiler-error-killed -->
Area: cpp-cmake · class: memory · Source: https://latchkey.dev/learn/cpp-cmake/gcc-internal-compiler-error-killed

**Symptom.** A compile dies with "internal compiler error: Killed (program cc1plus)". It is intermittent, it strikes the heaviest translation unit or a high `-j` level, and a `dmesg` shows an OOM kill.

g++ output:
```
g++: internal compiler error: Killed (program cc1plus)
Please submit a full bug report, with preprocessed source if appropriate.
make: *** [CMakeFiles/app.dir/big_tu.cpp.o] Error 4
```

**Likely causes**
- **Too many parallel compiles for the RAM**: Each `cc1plus` can use hundreds of MB to gigabytes on heavy templated code. A high `-j` (e.g. `-j$(nproc)`) multiplies that past the runner’s memory and the OOM killer steps in.
- **One very heavy translation unit**: Deep template instantiation or huge generated/aggregated files can exhaust memory on a single compile even at low parallelism.

**Durable fix**

*Reduce build parallelism*

Lower the job count so concurrent compilers fit in RAM. This is the quickest fix for an OOM-killed compile.

Terminal:
```
cmake --build build -- -j2
# or with make/ninja directly
make -j2
ninja -j2 -C build
```

*Give the build more memory*

Run on a larger runner, or cap memory pressure per job. Latchkey can retry an OOM-killed build on a higher-memory runner automatically.

1. Move the job to a higher-RAM runner class.
2. Split or refactor the heaviest translation units.
3. Reduce optimization level (`-O1`) on the heaviest files if needed.

**Prevent recurrence.** Cap `-j` to a value that fits the runner’s memory, not just its CPU count.

Run heavy C++ builds on memory-sized runners.

Split monolithic translation units that dominate memory use.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/cpp-cmake/gcc-internal-compiler-error-killed

### g++ "virtual memory exhausted: Cannot allocate memory"
<!-- slug: gcc-virtual-memory-exhausted -->
Area: cpp-cmake · class: memory · Source: https://latchkey.dev/learn/cpp-cmake/gcc-virtual-memory-exhausted

**Symptom.** A compile aborts with "virtual memory exhausted: Cannot allocate memory". It tends to hit the largest file or the highest `-j`, and re-running on a bigger machine succeeds unchanged.

g++ output:
```
virtual memory exhausted: Cannot allocate memory
make[2]: *** [CMakeFiles/app.dir/codegen_all.cpp.o] Error 1
```

**Likely causes**
- **Insufficient RAM / swap for the compile**: On a small runner with little or no swap, a memory-hungry compile exceeds available memory and the allocation fails outright.
- **High parallelism multiplying memory use**: Many concurrent `cc1plus` processes sum to more than the runner has, so one of them cannot allocate.

**Durable fix**

*Lower parallelism*

Fewer concurrent compilers means more memory each.

Terminal:
```
make -j2
# or
ninja -j2 -C build
```

*Add memory or swap*

Use a larger runner, or add swap as a stopgap. A self-healing CI platform can retry on a higher-memory runner automatically.

Terminal:
```
# stopgap: add swap on a Linux runner
fallocate -l 4G /swapfile && chmod 600 /swapfile
mkswap /swapfile && swapon /swapfile
```

> Swap is a stopgap that trades speed for headroom. The durable fix is a runner with enough RAM for the build.

**Prevent recurrence.** Size runners by the build’s peak memory, not just CPU count.

Cap `-j` to fit memory.

Split or simplify translation units that dominate memory.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/cpp-cmake/gcc-virtual-memory-exhausted

### Docker Build Exit Code 137 (OOM Killed), Fix Out-of-Memory Builds
<!-- slug: docker-exit-code-137-build -->
Area: docker · class: memory · Source: https://latchkey.dev/learn/docker/docker-exit-code-137-build

**Symptom.** A `RUN` step or a container exits with code 137 and often the single word `Killed`. There is rarely a stack trace, because SIGKILL cannot be caught.

docker build output:
```
#12 137.4 Killed
ERROR: process "/bin/sh -c npm run build" did not complete successfully: exit code: 137
```

**Likely causes**
- **The build exceeded the memory limit**: Webpack/bundler builds, large compiles, and test suites can spike past a runner’s memory ceiling. The cgroup OOM killer then terminates the heaviest process with SIGKILL.
- **A container memory limit is too low**: If you pass `--memory`/`-m` or set a compose memory limit, exceeding it triggers the same kill at exit 137.

**Durable fix**

*Give the build more memory*

1. Run the job on a larger runner with more RAM.
2. Raise or remove an explicit container `--memory` limit if one is set.
3. For Node, cap the heap below the container limit with `NODE_OPTIONS=--max-old-space-size=4096`.

*Reduce peak memory*

1. Lower build parallelism (e.g. `make -j2`, Jest `--maxWorkers=2`).
2. Split a monolithic build/test step into smaller steps.
3. Avoid loading large datasets or source maps into memory during the build.

**Prevent recurrence.** Right-size runners for memory-heavy builds.

Set language heap limits relative to the runner memory.

Watch peak memory in CI so you catch growth before it OOMs.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-exit-code-137-build

### MSBuild "The build stopped unexpectedly" in CI
<!-- slug: build-the-build-stopped-unexpectedly -->
Area: dotnet · class: memory · Source: https://latchkey.dev/learn/dotnet/build-the-build-stopped-unexpectedly

**Symptom.** The build aborts with "The build stopped unexpectedly" or "MSB4166: Child node ... exited prematurely", sometimes intermittently. It can correlate with heavy parallel builds or large analyzers on a memory-constrained runner.

MSBuild output:
```
error MSB4166: Child node "2" exited prematurely. Shutting down.
The build stopped unexpectedly because of an internal failure.
```

**Likely causes**
- **A build worker was OOM-killed**: Parallel MSBuild nodes each consume memory; on a small runner a large solution plus analyzers can exhaust RAM and the OS kills a node.
- **A faulting task, analyzer, or source generator**: A crashing analyzer or source generator can take down a node, producing an internal-failure message rather than a normal compiler error.

**Durable fix**

*Reduce build parallelism / give more memory*

Lower the node count or run on a larger runner so nodes don’t exhaust memory.

Terminal:
```
dotnet build -m:1 -c Release
# or cap MSBuild nodes
export MSBUILDNODECOUNT=2
```

*Isolate a crashing analyzer or generator*

1. Build with `-bl` and inspect the binlog for the last task before the node died.
2. Temporarily disable suspect analyzers/source generators to confirm the culprit.
3. Update or pin the offending analyzer package to a fixed version.

**Prevent recurrence.** Right-size runners for large solutions and analyzer-heavy builds.

Cap MSBuild node count on memory-constrained runners.

Keep analyzers and source generators updated to avoid known crashes.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/dotnet/build-the-build-stopped-unexpectedly

### Exit Code 137 (Out of Memory) on GitLab CI, Causes and Fixes
<!-- slug: gitlab-exit-code-137-oom -->
Area: gitlab-ci · class: memory · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-exit-code-137-oom

**Symptom.** A step or job ends with exit code 137 and often just the word `Killed`. The process received SIGKILL, on CI runners, almost always the out-of-memory killer.

GitLab CI log:
```
Killed
Process completed with exit code 137.
```

**Likely causes**
- **The job exceeded the available memory**: Bundlers, compilers, and test suites can spike past the runner memory ceiling; the kernel OOM killer terminates the heaviest process with SIGKILL.
- **A container/heap limit is too low**: An explicit memory limit (or a too-small language heap) makes the process hit the wall sooner.

**Durable fix**

*Give it more resources on GitLab CI*

Run the job on a runner with more resources, tag a larger runner, or for the Kubernetes executor set `KUBERNETES_MEMORY_REQUEST` / `KUBERNETES_MEMORY_LIMIT`.

*Reduce peak usage*

Lower build/test parallelism and cap language heaps (e.g. `NODE_OPTIONS=--max-old-space-size`) below the runner limit.

**Prevent recurrence.** Right-size GitLab CI runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-exit-code-137-oom

### Exit Code 137 (Out of Memory) on CircleCI, Causes and Fixes
<!-- slug: circleci-exit-code-137-oom -->
Area: circleci · class: memory · Source: https://latchkey.dev/learn/circleci/circleci-exit-code-137-oom

**Symptom.** A step or job ends with exit code 137 and often just the word `Killed`. The process received SIGKILL, on CI runners, almost always the out-of-memory killer.

CircleCI log:
```
Killed
Process completed with exit code 137.
```

**Likely causes**
- **The job exceeded the available memory**: Bundlers, compilers, and test suites can spike past the runner memory ceiling; the kernel OOM killer terminates the heaviest process with SIGKILL.
- **A container/heap limit is too low**: An explicit memory limit (or a too-small language heap) makes the process hit the wall sooner.

**Durable fix**

*Give it more resources on CircleCI*

Increase the `resource_class` (e.g. `resource_class: large` or `xlarge`).

*Reduce peak usage*

Lower build/test parallelism and cap language heaps (e.g. `NODE_OPTIONS=--max-old-space-size`) below the runner limit.

**Prevent recurrence.** Right-size CircleCI runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-exit-code-137-oom

### Exit Code 137 (Out of Memory) on Jenkins, Causes and Fixes
<!-- slug: jenkins-exit-code-137-oom -->
Area: jenkins · class: memory · Source: https://latchkey.dev/learn/jenkins/jenkins-exit-code-137-oom

**Symptom.** A step or job ends with exit code 137 and often just the word `Killed`. The process received SIGKILL, on CI runners, almost always the out-of-memory killer.

Jenkins log:
```
Killed
Process completed with exit code 137.
```

**Likely causes**
- **The job exceeded the available memory**: Bundlers, compilers, and test suites can spike past the runner memory ceiling; the kernel OOM killer terminates the heaviest process with SIGKILL.
- **A container/heap limit is too low**: An explicit memory limit (or a too-small language heap) makes the process hit the wall sooner.

**Durable fix**

*Give it more resources on Jenkins*

Run on an agent (node) with more memory and raise the build tool heap (`MAVEN_OPTS=-Xmx`, `GRADLE_OPTS`, `NODE_OPTIONS`).

*Reduce peak usage*

Lower build/test parallelism and cap language heaps (e.g. `NODE_OPTIONS=--max-old-space-size`) below the runner limit.

**Prevent recurrence.** Right-size Jenkins runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-exit-code-137-oom

### Exit Code 137 (Out of Memory) on Azure Pipelines, Causes and Fixes
<!-- slug: azure-exit-code-137-oom -->
Area: azure-pipelines · class: memory · Source: https://latchkey.dev/learn/azure-pipelines/azure-exit-code-137-oom

**Symptom.** A step or job ends with exit code 137 and often just the word `Killed`. The process received SIGKILL, on CI runners, almost always the out-of-memory killer.

Azure Pipelines log:
```
Killed
Process completed with exit code 137.
```

**Likely causes**
- **The job exceeded the available memory**: Bundlers, compilers, and test suites can spike past the runner memory ceiling; the kernel OOM killer terminates the heaviest process with SIGKILL.
- **A container/heap limit is too low**: An explicit memory limit (or a too-small language heap) makes the process hit the wall sooner.

**Durable fix**

*Give it more resources on Azure Pipelines*

Use a larger Microsoft-hosted agent or a self-hosted agent with more memory; standard hosted agents are modest.

*Reduce peak usage*

Lower build/test parallelism and cap language heaps (e.g. `NODE_OPTIONS=--max-old-space-size`) below the runner limit.

**Prevent recurrence.** Right-size Azure Pipelines runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-exit-code-137-oom

### Exit Code 137 (Out of Memory) on Bitbucket Pipelines, Causes and Fixes
<!-- slug: bitbucket-exit-code-137-oom -->
Area: bitbucket-pipelines · class: memory · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-exit-code-137-oom

**Symptom.** A step or job ends with exit code 137 and often just the word `Killed`. The process received SIGKILL, on CI runners, almost always the out-of-memory killer.

Bitbucket Pipelines log:
```
Killed
Process completed with exit code 137.
```

**Likely causes**
- **The job exceeded the available memory**: Bundlers, compilers, and test suites can spike past the runner memory ceiling; the kernel OOM killer terminates the heaviest process with SIGKILL.
- **A container/heap limit is too low**: An explicit memory limit (or a too-small language heap) makes the process hit the wall sooner.

**Durable fix**

*Give it more resources on Bitbucket Pipelines*

Add `size: 2x` (or `4x`/`8x`) to the step for more memory, and tune `definitions.services` memory.

*Reduce peak usage*

Lower build/test parallelism and cap language heaps (e.g. `NODE_OPTIONS=--max-old-space-size`) below the runner limit.

**Prevent recurrence.** Right-size Bitbucket Pipelines runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-exit-code-137-oom

### Webpack "JavaScript heap out of memory", Fix Build OOM in CI
<!-- slug: webpack-javascript-heap-out-of-memory -->
Area: frontend-build · class: memory · Source: https://latchkey.dev/learn/frontend-build/webpack-javascript-heap-out-of-memory

**Symptom.** The build dies with `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`, often after running a while. It may pass locally on a bigger machine and fail on a smaller runner.

build output:
```
<--- Last few GCs --->
[1234:0x...] 60123 ms: Mark-sweep 2046.8 (2050.1) -> 2046.0 MB, ...
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
 1: 0xb09c10 node::Abort() ...
```

**Likely causes**
- **Heap default too low for the build**: V8's old-space cap can be lower than a big production build needs. Many modules, vendor chunks, and high-quality source maps all inflate peak memory.
- **Small runner / container memory limit**: A constrained CI runner (or a container `--memory` cap) gives Node less RAM than the build peak, so it OOMs where a developer laptop would not.

**Durable fix**

*Raise Node's heap limit*

Give V8 more old-space via `NODE_OPTIONS` so the build fits.

Terminal:
```
export NODE_OPTIONS=--max-old-space-size=4096
npm run build
# package.json: "build": "node --max-old-space-size=4096 ./node_modules/.bin/webpack"
```

> Set the limit below the runner's real RAM, overshooting just trades a clean OOM for the kernel killing the process (exit 137).

*Shrink the build's memory footprint*

1. Use cheaper source maps in CI (e.g. `source-map` only where needed) or disable them for the failing step.
2. Split vendor code and lazy-load routes so fewer modules are in memory at once.
3. Use a bigger runner for the build job if the project is genuinely large.

**Prevent recurrence.** Set a sensible `--max-old-space-size` for the build job in CI.

Right-size the build runner to the project's real peak memory.

Keep bundles lean with code-splitting and modest source-map settings.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/frontend-build/webpack-javascript-heap-out-of-memory

### GitHub Actions Runner Out of Memory (Exit 137 / Killed)
<!-- slug: gha-runner-out-of-memory -->
Area: github-actions · class: memory · Source: https://latchkey.dev/learn/github-actions/gha-runner-out-of-memory

**Symptom.** A build or test step ends with the word Killed and exit code 137, usually with no stack trace because SIGKILL cannot be caught. Standard GitHub-hosted Linux runners cap out around 7 GB of RAM.

Actions log:
```
<--- Last few GCs --->
FATAL ERROR: Reached heap limit Allocation failed
Killed
Error: Process completed with exit code 137.
```

**Likely causes**
- **Work exceeds the runner RAM**: Bundlers, compilers, and large test runs can spike past the standard hosted runner memory ceiling, triggering an OOM kill.
- **Too much parallelism**: Running many workers or processes at once multiplies peak memory and pushes the job over the limit.

**Durable fix**

*Use a larger runner*

Move the memory-heavy job to a larger GitHub-hosted runner or a self-hosted host with more RAM.

.github/workflows/ci.yml:
```
jobs:
  build:
    runs-on: ubuntu-latest-4-cores   # larger runner label
    steps:
      - run: npm run build
```

*Reduce peak memory*

1. Cap heap usage, for example NODE_OPTIONS=--max-old-space-size=4096 for Node.
2. Lower parallelism (Jest --maxWorkers=2, make -j2).
3. Split a monolithic build or test step into smaller steps.

**Prevent recurrence.** Right-size runners for memory-heavy builds.

Set language heap limits below the runner memory ceiling.

Watch peak memory in CI so you catch growth before it OOMs.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-runner-out-of-memory

### CircleCI "Received \"killed\" signal" (OOM)
<!-- slug: circleci-received-killed-signal-oom-job -->
Area: circleci · class: memory · Source: https://latchkey.dev/learn/circleci/circleci-received-killed-signal-oom-job

**Symptom.** A build or test step dies abruptly with `Received "killed" signal`, often after a memory-heavy step. It frequently passes on a larger resource class with no code change.

circleci:
```
Received "killed" signal
# or in a Node step
<--- Last few GCs --->
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
```

**Likely causes**
- **Resource class too small**: The default `medium` Docker class has limited RAM. A memory-hungry build (webpack, tsc, large test parallelism) exceeds it and the kernel OOM-kills the process.
- **Runtime heap not aligned to the container**: Node or the JVM may size its heap from host memory, not the container limit, then overcommit and get killed.
- **Memory leak or unbounded parallelism**: Too many workers, or a leak in the build, grows resident memory past the limit even on a larger class.

**Durable fix**

*Raise the resource class*

Give the job more RAM by moving up a class - the fastest unblock.

.circleci/config.yml:
```
jobs:
  build:
    docker:
      - image: cimg/node:20.11
    resource_class: large   # was medium
    steps: [checkout, { run: npm run build }]
```

*Cap the runtime heap to the container*

.circleci/config.yml:
```
- run:
    name: Build
    command: NODE_OPTIONS=--max-old-space-size=3072 npm run build
```

> A transient OOM on an oversubscribed host clears on retry. If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry jobs killed by transient memory pressure.

**Prevent recurrence.** Right-size the resource class to the job's real peak memory.

Pin runtime heap flags to the container, not host memory.

Watch for memory growth as suites and bundles get larger.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-received-killed-signal-oom-job

### CircleCI "Job exceeded the memory limit" (OOM)
<!-- slug: circleci-job-exceeded-memory-limit -->
Area: circleci · class: memory · Source: https://latchkey.dev/learn/circleci/circleci-job-exceeded-memory-limit

**Symptom.** The job ends reporting it exceeded the memory limit, often after peak-memory steps (bundling, parallel tests). The same job passes on a larger resource class with no code change.

circleci:
```
Job exceeded the memory limit (4GB) for resource class medium.
The container was terminated.
```

**Likely causes**
- **Class RAM too small for peak usage**: Total resident memory across processes exceeds the class limit (for example 4 GB on `medium`), so CircleCI terminates the container.
- **Too much parallelism in one job**: Running many workers or test shards in a single job multiplies memory and crosses the ceiling.

**Durable fix**

*Raise the resource class*

.circleci/config.yml:
```
jobs:
  test:
    docker:
      - image: cimg/node:20.11
    resource_class: xlarge   # more RAM headroom
    steps: [checkout, { run: npm test }]
```

*Reduce in-job memory pressure*

1. Lower worker/shard counts to fit the class.
2. Split a memory-heavy job into separate workflow jobs.
3. Profile peak memory and right-size the class to it.

> A transient spike on a busy host can clear on retry. If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry jobs killed by transient memory pressure.

**Prevent recurrence.** Right-size the resource class to real peak memory.

Avoid packing excessive parallelism into one job.

Track memory growth as suites and bundles expand.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-job-exceeded-memory-limit

### Go Compiler OOM, Fix "out of memory" During Build in CI
<!-- slug: go-compile-out-of-memory -->
Area: go · class: memory · Source: https://latchkey.dev/learn/go/go-compile-out-of-memory

**Symptom.** A build dies with `fatal error: runtime: out of memory`, or a step ends abruptly with `signal: killed` and no compile error. It is often package- or parallelism-dependent and may pass on a larger runner.

go build output:
```
fatal error: runtime: out of memory
# or, OOM-killed by the OS:
go build github.com/org/app/internal/generated: signal: killed
```

**Likely causes**
- **Too much build parallelism for the runner**: Go compiles packages in parallel up to `GOMAXPROCS`/`-p`. On a small runner, many concurrent compilations can exceed available memory.
- **A very large or generated package**: A huge auto-generated file or a package with enormous functions can spike the compiler’s memory use for that single unit.

**Durable fix**

*Limit build parallelism*

Lower the number of packages compiled at once so peak memory stays within the runner’s limit.

Terminal:
```
go build -p 2 ./...
```

> `-p` caps concurrent compile/link actions. Reducing it trades a bit of speed for much lower peak memory.

*Use a larger runner*

When the build genuinely needs more RAM, run it on a higher-memory runner.

.github/workflows/ci.yml:
```
jobs:
  build:
    runs-on: ubuntu-latest-4-cores   # or a larger custom runner
```

*Split or shrink the offending package*

1. Identify which package OOMs (the build names it before the kill).
2. Break a massive generated file into smaller ones, or reduce generated bloat.
3. Re-run with `-p 1` to confirm it is parallelism vs a single huge unit.

**Prevent recurrence.** Size runners to your largest package’s compile footprint.

Cap `-p` on memory-constrained runners.

Keep generated code split into reasonably sized files.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-compile-out-of-memory

### Go Tests OOM-Killed, Fix "signal: killed" Test Runs in CI
<!-- slug: go-test-out-of-memory-killed -->
Area: go · class: memory · Source: https://latchkey.dev/learn/go/go-test-out-of-memory-killed

**Symptom.** A package test ends with `fatal error: runtime: out of memory`, or the step dies with `signal: killed` and no test failure. It often correlates with a specific package, parallelism level, or a fuzz/benchmark run.

go test output:
```
fatal error: runtime: out of memory
# or, OOM-killed by the OS with no Go stack:
go test github.com/org/app/ingest: signal: killed	FAIL
```

**Likely causes**
- **A leak or unbounded allocation across cases**: A test (or the code it exercises) accumulates memory that is never released, a growing global, an unclosed resource, or a fixture loaded per case, until the process is killed.
- **Too much test parallelism for the runner**: High `-p`/`-parallel` runs many memory-heavy packages or cases at once, and the combined footprint exceeds available RAM.

**Durable fix**

*Reduce parallelism*

Lower concurrent package and in-package parallelism so peak memory fits the runner.

Terminal:
```
go test -p 2 -parallel 2 ./...
```

*Bound memory-heavy tests*

1. Identify the package the kill names and profile it (`go test -memprofile mem.out`).
2. Free large fixtures between cases and avoid loading whole datasets into memory.
3. Cap fuzz/benchmark scope in CI (`-benchtime`, smaller corpora).

*Use a larger runner for the heavy suite*

.github/workflows/ci.yml:
```
jobs:
  test:
    runs-on: ubuntu-latest-4-cores
```

> A bigger runner is the right fix only when the usage is legitimate. If memory grows without bound, fix the leak first, more RAM just delays the kill.

**Prevent recurrence.** Free large fixtures and close resources between test cases.

Tune `-p`/`-parallel` to the runner’s memory.

Bound fuzz/benchmark scope in CI runs.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-test-out-of-memory-killed

### Go "runtime: out of memory" During Module Operations, Fix in CI
<!-- slug: go-runtime-out-of-memory-modcache -->
Area: go · class: memory · Source: https://latchkey.dev/learn/go/go-runtime-out-of-memory-modcache

**Symptom.** A `go mod download`, `go list ./...`, or `go mod graph` step dies with `fatal error: runtime: out of memory`, or the step ends abruptly with `signal: killed`. It is sensitive to runner size and graph complexity, and may pass on a larger runner.

go output:
```
go: downloading ...
fatal error: runtime: out of memory

# or, OOM-killed mid-resolve:
go list ./...: signal: killed
```

**Likely causes**
- **A very large module graph on a small runner**: Resolving or listing a deep, wide dependency graph holds a lot in memory at once. A memory-constrained runner can be pushed past its limit.
- **Cold cache forcing many concurrent downloads**: With no cached modules, Go fetches and processes many archives at once, spiking memory on a small runner.

**Durable fix**

*Cap the Go memory limit so it backs off*

Setting a soft memory limit makes the runtime work harder to stay under it instead of growing until the OS kills it.

Terminal:
```
export GOMEMLIMIT=1800MiB
go mod download
```

> GOMEMLIMIT is a soft cap that prompts more aggressive GC. Pair it with a runner that has real headroom, it cannot conjure memory that is not there.

*Warm the cache to shrink the working set*

A populated module cache means fewer concurrent downloads and far less peak memory.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/go/pkg/mod
    key: go-${{ hashFiles('go.sum') }}
```

*Use a larger runner for heavy graphs*

.github/workflows/ci.yml:
```
jobs:
  build:
    runs-on: ubuntu-latest-4-cores   # or a higher-memory custom runner
```

**Prevent recurrence.** Cache `~/go/pkg/mod` so module operations have a small working set.

Set `GOMEMLIMIT` on memory-constrained runners.

Size runners to your dependency graph’s resolution footprint.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-runtime-out-of-memory-modcache

### CI Step "Killed" Exit Code 137 (OOM)
<!-- slug: killed-exit-code-137-oom-in-ci -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/killed-exit-code-137-oom-in-ci

**Symptom.** A step ends abruptly with `Killed` and the runner reports `exit code 137`. There is rarely a stack trace because SIGKILL cannot be caught. Re-running on a larger runner usually passes unchanged.

github-actions:
```
Killed
##[error] Process completed with exit code 137.
```

**Likely causes**
- **The job exceeded the runner memory ceiling**: A compile, bundler, test suite, or data load spiked past available RAM, so the kernel OOM killer terminated the largest process with SIGKILL.
- **A container memory limit is too low**: When the job runs with `--memory`/`-m` set, exceeding that limit triggers the same kill at exit 137 even with free host RAM.

**Durable fix**

*Give the job more memory*

1. Run on a larger runner with more RAM.
2. Raise or remove an explicit container `--memory` limit if one is set.
3. Cap language heaps below the ceiling (`NODE_OPTIONS=--max-old-space-size=4096`, JVM `-Xmx`).

*Confirm it was memory, then reduce peak usage*

Check the kernel log for the OOM event, then lower the high-water mark.

shell:
```
dmesg -T | grep -i -E 'killed process|out of memory'
make -j2   # instead of -j$(nproc)
```

**Prevent recurrence.** Right-size runners for memory-heavy builds.

Set language heap limits relative to runner RAM.

Watch peak memory in CI to catch growth early.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/killed-exit-code-137-oom-in-ci

### CI "JavaScript heap out of memory" (Node / V8)
<!-- slug: javascript-heap-out-of-memory-ci -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/javascript-heap-out-of-memory-ci

**Symptom.** The process prints `FATAL ERROR: ... JavaScript heap out of memory` and exits. Raising `--max-old-space-size` or using a larger runner clears it with no source change.

shell:
```
<--- Last few GCs --->
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
 1: 0x... node::Abort()
```

**Likely causes**
- **The heap limit is below what the build needs**: V8 caps old-space memory; large webpack/tsc/test runs can exceed the default and abort.
- **A genuine memory blowup**: Unbounded in-memory accumulation (huge source maps, leaking watchers) can push usage past any reasonable limit.

**Durable fix**

*Raise the V8 heap*

Increase the old-space limit, keeping it below the runner RAM.

shell:
```
export NODE_OPTIONS="--max-old-space-size=4096"
npm run build
```

*Reduce memory pressure or use a larger runner*

1. Disable source maps in CI builds where not needed.
2. Lower test/build worker concurrency.
3. Move heavy builds to a runner with more RAM if raising the heap is not enough.

**Prevent recurrence.** Set `NODE_OPTIONS=--max-old-space-size` relative to runner RAM.

Keep CI source-map generation minimal.

Right-size runners for large front-end builds.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/javascript-heap-out-of-memory-ci

### java.lang.OutOfMemoryError in CI
<!-- slug: java-lang-outofmemoryerror-in-ci -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/java-lang-outofmemoryerror-in-ci

**Symptom.** A Java step throws `OutOfMemoryError: Java heap space` or `GC overhead limit exceeded`. Raising `-Xmx` or using a larger runner usually fixes a one-off spike; a steadily growing footprint points to a leak.

shell:
```
Exception in thread "main" java.lang.OutOfMemoryError: Java heap space
	at com.example.Build.run(Build.java:42)
```

**Likely causes**
- **Heap limit (-Xmx) too low for the workload**: A large compile, test, or batch job needs more heap than configured and the JVM aborts.
- **A memory leak in the application or test**: A genuine leak grows usage until any heap is exhausted; raising `-Xmx` only delays it.

**Durable fix**

*Tune the JVM heap below the runner RAM*

Set `-Xmx` with headroom under the runner ceiling.

shell:
```
export JAVA_TOOL_OPTIONS="-Xmx3g -XX:MaxMetaspaceSize=512m"
./gradlew build
```

*Distinguish a spike from a leak*

1. If usage is steady and just above the limit, raise `-Xmx` or use a larger runner.
2. If usage climbs continuously, capture a heap dump (`-XX:+HeapDumpOnOutOfMemoryError`) and fix the leak in your code.
3. Lower test parallelism to reduce concurrent heap pressure.

**Prevent recurrence.** Size `-Xmx` to the runner, not the laptop.

Add heap-dump-on-OOM in CI to diagnose leaks.

Right-size memory for JVM-heavy builds.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/java-lang-outofmemoryerror-in-ci

### Go "fatal error: runtime: out of memory" in CI
<!-- slug: go-runtime-out-of-memory-in-ci -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/go-runtime-out-of-memory-in-ci

**Symptom.** A Go step prints `fatal error: runtime: out of memory` with a runtime stack and exits. Lowering parallelism or using a larger runner clears a one-off spike with no code change.

shell:
```
fatal error: runtime: out of memory

runtime stack:
runtime.throw({0x...})
	/usr/local/go/src/runtime/panic.go:1047
```

**Likely causes**
- **The job exceeded available RAM**: A large `go test ./...`, race-detector run, or data load can spike past the runner memory.
- **A container or cgroup limit**: A `--memory` limit caps the runtime even when the host has free RAM.

**Durable fix**

*Lower memory pressure*

Reduce concurrency and disable the memory-heavy race detector where not needed.

shell:
```
go test -p 2 ./...        # fewer parallel packages
# avoid -race in memory-tight jobs
GOMEMLIMIT=3GiB go build ./...
```

*Right-size the runner*

1. Move memory-heavy Go jobs to a runner with more RAM.
2. Raise or remove a tight container `--memory` limit.
3. Split very large test runs into smaller jobs.

**Prevent recurrence.** Set `GOMEMLIMIT` to keep the runtime under the ceiling.

Bound `go test` parallelism in CI.

Right-size memory for race-detector runs.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/go-runtime-out-of-memory-in-ci

### CI "Cannot allocate memory" on fork()
<!-- slug: cannot-allocate-memory-fork-in-ci -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/cannot-allocate-memory-fork-in-ci

**Symptom.** A command fails with `fork: Cannot allocate memory` or `Resource temporarily unavailable`, often while a build spawns many subprocesses. Freeing memory or using a larger runner clears it.

shell:
```
bash: fork: Cannot allocate memory
make: *** [build] Error 1
```

**Likely causes**
- **Memory is nearly exhausted**: With little free RAM (and no swap headroom), the kernel cannot satisfy the fork allocation.
- **Too many concurrent processes**: High build parallelism spawns more processes than the runner can back with memory.

**Durable fix**

*Lower concurrency and free memory*

Reduce parallel processes and reclaim RAM before the heavy step.

shell:
```
free -h
make -j2          # instead of -j$(nproc)
# drop caches is host-only; prefer fewer workers in CI
```

*Add memory headroom*

1. Run on a runner with more RAM.
2. Raise a tight container `--memory` limit.
3. Cap parallel jobs/tests to the runner size.

**Prevent recurrence.** Match build parallelism to runner cores and RAM.

Right-size memory for fork-heavy build systems.

Watch `free -h` in CI before heavy steps.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/cannot-allocate-memory-fork-in-ci

### Python MemoryError in CI
<!-- slug: python-memoryerror-in-ci -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/python-memoryerror-in-ci

**Symptom.** A step ends with a traceback in `MemoryError`, often during a large read, concat, or array allocation. Using a larger runner or streaming the data clears a one-off spike with no logic change.

shell:
```
Traceback (most recent call last):
  File "etl.py", line 88, in <module>
    df = pd.concat(frames)
MemoryError
```

**Likely causes**
- **Loading more data than fits in RAM**: Reading a large dataset fully into memory, or copying it, can exceed the runner ceiling.
- **An unbounded accumulation in the code**: Building a list/array that grows without limit eventually exhausts memory; this is a code fix, not a runner fix.

**Durable fix**

*Reduce peak memory*

Process data in chunks instead of all at once.

shell:
```
for chunk in pd.read_csv("big.csv", chunksize=100_000):
    process(chunk)
```

*Right-size or rework*

1. Move data-heavy jobs to a runner with more RAM for a genuine one-off spike.
2. If memory grows unboundedly, fix the accumulation in your code.
3. Lower worker/process parallelism in the step.

**Prevent recurrence.** Stream or chunk large datasets in CI.

Right-size memory for data pipelines.

Profile peak memory for data-heavy tests.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/python-memoryerror-in-ci

### g++/clang "internal compiler error: Killed" (OOM)
<!-- slug: gpp-internal-compiler-error-killed-oom -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/gpp-internal-compiler-error-killed-oom

**Symptom.** A C/C++ build fails with `internal compiler error: Killed (program cc1plus)` or `cc1`. Lowering `-j` or using a larger runner clears it with no source change.

shell:
```
g++: internal compiler error: Killed (program cc1plus)
Please submit a full bug report...
make[1]: *** [foo.o] Error 4
```

**Likely causes**
- **Too many parallel compiler processes**: A high `-j` value runs many `cc1plus` instances at once; combined memory use exceeds the runner and the OOM killer fires.
- **One heavy translation unit**: Template-heavy or generated source can make a single compile spike past available RAM.

**Durable fix**

*Lower compile parallelism*

Fewer parallel jobs cuts peak memory dramatically.

shell:
```
make -j2          # instead of -j$(nproc)
# or for cmake/ninja
cmake --build . -j 2
```

*Add memory or reduce per-unit cost*

1. Run the build on a runner with more RAM.
2. Split or simplify the heaviest translation units.
3. Use precompiled headers to cut per-file memory.

**Prevent recurrence.** Tune `-j` to the runner RAM, not just cores.

Right-size memory for C++ builds.

Watch peak memory during compiles.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/gpp-internal-compiler-error-killed-oom

### node-gyp Build Killed (Signal 9) in CI
<!-- slug: node-gyp-killed-signal-9 -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/node-gyp-killed-signal-9

**Symptom.** Install fails with `gyp ERR! build error` and a `Killed signal 9 SIGKILL` underneath, usually compiling a native addon. A larger runner or lower parallelism clears it with no dependency change.

shell:
```
make: *** [Release/obj.target/addon.o] Killed: 9
gyp ERR! build error
gyp ERR! stack Error: `make` failed with exit code: 2
```

**Likely causes**
- **The native compile was OOM-killed**: Compiling a native addon spikes memory; on a tight runner the OOM killer sends SIGKILL to the compiler.
- **Parallel native builds compound the pressure**: Several native modules building at once multiply memory use past the runner ceiling.

**Durable fix**

*Reduce build parallelism*

Limit make jobs during the native build.

shell:
```
export JOBS=2
npm_config_jobs=2 npm ci
```

*Add memory or use prebuilt binaries*

1. Run install on a runner with more RAM.
2. Prefer prebuilt binaries where the package offers them.
3. Cache the built addon so it is not recompiled every job.

**Prevent recurrence.** Cap `npm_config_jobs` for native-heavy installs.

Right-size memory for projects with native addons.

Use prebuilt binaries when available.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/node-gyp-killed-signal-9

### Jest Worker Ran Out of Memory in CI
<!-- slug: jest-worker-out-of-memory -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/jest-worker-out-of-memory

**Symptom.** Tests fail with `Jest worker encountered 4 child process exceptions` or `ran out of memory`. Lowering `--maxWorkers` or using a larger runner clears a one-off spike; steadily climbing memory across files suggests a leak.

shell:
```
Jest worker encountered 4 child process exceptions, exceeding retry limit
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
```

**Likely causes**
- **Too many workers for the runner RAM**: Jest defaults to many workers; each holds its own heap, and the sum can exceed available memory.
- **A memory leak in the test setup**: Unclosed handles or accumulating module state grow each worker until it is killed; that is a code fix.

**Durable fix**

*Lower workers and cap the heap*

Reduce concurrency so total worker memory fits.

shell:
```
node --max-old-space-size=2048 node_modules/.bin/jest --maxWorkers=2
```

*Right-size or fix the leak*

1. Use a larger runner for genuinely heavy suites.
2. Run with `--detectLeaks` / `--logHeapUsage` to find growth.
3. Close DB/server handles in `afterAll` to stop accumulation.

**Prevent recurrence.** Set `--maxWorkers` to the runner size.

Monitor heap usage per worker in CI.

Right-size memory for large test suites.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/jest-worker-out-of-memory

### Webpack Build "heap out of memory" in CI
<!-- slug: webpack-heap-out-of-memory -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/webpack-heap-out-of-memory

**Symptom.** The build fails with `FATAL ERROR: ... JavaScript heap out of memory` during bundling. Raising `--max-old-space-size` or trimming the build clears it with no config rewrite.

shell:
```
<--- Last few GCs --->
FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory
    at webpack/lib/Compilation.js
```

**Likely causes**
- **Heap limit below the bundle size**: Large apps with full source maps can exceed the default V8 heap during a production build.
- **Too much parallelism in loaders/minifiers**: Parallel terser/babel work multiplies peak memory on a memory-tight runner.

**Durable fix**

*Raise the V8 heap*

Increase old-space memory below the runner RAM.

shell:
```
NODE_OPTIONS="--max-old-space-size=4096" npx webpack --mode production
```

*Slim the build or use a larger runner*

1. Disable or reduce source maps in CI where not needed.
2. Cap minifier parallelism (`terser-webpack-plugin` `parallel`).
3. Build on a runner with more RAM for large apps.

**Prevent recurrence.** Set `NODE_OPTIONS` heap relative to runner RAM.

Keep CI source maps minimal.

Right-size runners for large bundles.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/webpack-heap-out-of-memory

### Container Memory Limit Exceeded in CI
<!-- slug: container-memory-limit-exceeded -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/container-memory-limit-exceeded

**Symptom.** The container exits 137 / `OOMKilled` even though the host has free memory. Raising or removing the container `--memory` limit, or using a larger runner, clears it.

docker:
```
$ docker inspect --format '{{.State.OOMKilled}}' job
true
##[error] The container exited with code 137 (OOMKilled).
```

**Likely causes**
- **The container limit is below the job needs**: A `--memory`/`-m` cap (or cgroup limit) smaller than peak usage triggers the cgroup OOM killer.
- **Multiple service containers sharing the limit**: Service containers plus the job container together exceed the allotment.

**Durable fix**

*Raise or remove the memory limit*

Give the container enough headroom for peak usage.

docker:
```
docker run -m 4g my-job
# in compose
services:
  job:
    mem_limit: 4g
```

*Reduce usage or use a bigger runner*

1. Lower in-container parallelism and heap sizes.
2. Split service containers across the available RAM.
3. Move to a runner with more memory.

**Prevent recurrence.** Set container limits with real headroom over peak usage.

Right-size runners for containerized jobs.

Check `OOMKilled` when a container exits 137.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/container-memory-limit-exceeded

### Java "unable to create native thread" (OutOfMemoryError) in CI
<!-- slug: java-unable-to-create-native-thread-ci -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/java-unable-to-create-native-thread-ci

**Symptom.** A Java step fails with `OutOfMemoryError: unable to create new native thread`, usually when launching many threads or parallel tasks. Lowering parallelism or using a larger runner clears it.

shell:
```
java.lang.OutOfMemoryError: unable to create new native thread
	at java.base/java.lang.Thread.start0(Native Method)
```

**Likely causes**
- **A process/thread limit (ulimit / pids) was hit**: The runner caps the number of threads/processes; exceeding it blocks new native threads.
- **Memory exhausted by thread stacks**: Each thread reserves stack memory; thousands of threads can exhaust RAM on a tight runner.

**Durable fix**

*Lower thread/task parallelism*

Reduce the thread pool or build parallelism so fewer native threads are needed.

shell:
```
./gradlew test --max-workers=2
# inspect limits
ulimit -u
```

*Add headroom*

1. Run on a runner with more RAM and higher process limits.
2. Shrink per-thread stack size (`-Xss`) if appropriate.
3. Cap thread pools in the application.

**Prevent recurrence.** Bound thread pools and build parallelism.

Right-size memory/process limits for thread-heavy jobs.

Watch `ulimit -u` on constrained runners.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/java-unable-to-create-native-thread-ci

### Maven "OutOfMemoryError: Metaspace" During Build, Fix MAVEN_OPTS
<!-- slug: maven-out-of-memory-metaspace -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/maven-out-of-memory-metaspace

**Symptom.** The build fails with `java.lang.OutOfMemoryError: Metaspace`, often mid-reactor on a large multi-module project or while a code-generation plugin loads many classes. Heap may be plentiful; Metaspace is what is exhausted.

mvn output:
```
[ERROR] Java heap dumped
java.lang.OutOfMemoryError: Metaspace
  at java.base/java.lang.ClassLoader.defineClass1(Native Method)
[INFO] BUILD FAILURE
```

**Likely causes**
- **Metaspace ceiling too low for the class load**: A capped `-XX:MaxMetaspaceSize` (or a small default in a constrained container) is exhausted by the volume of classes loaded across many plugins and modules.
- **Class-heavy plugins and processors**: Annotation processors, bytecode tools, and large frameworks load thousands of classes. In a single long-lived Maven JVM, that metadata accumulates.

**Durable fix**

*Raise Metaspace via MAVEN_OPTS*

Give the Maven JVM more Metaspace (and a heap dump on OOM for diagnosis).

Terminal:
```
export MAVEN_OPTS="-Xmx2g -XX:MaxMetaspaceSize=1g -XX:+HeapDumpOnOutOfMemoryError"
mvn -B clean verify
```

*Fork heavy work into separate JVMs*

Run tests in a forked VM with its own bounded memory so the main Maven JVM is not the one accumulating class metadata.

pom.xml (surefire):
```
<configuration>
  <forkCount>1</forkCount>
  <reuseForks>false</reuseForks>
  <argLine>-XX:MaxMetaspaceSize=512m</argLine>
</configuration>
```

> A retry can pass if the pressure was momentary, but right-sizing Metaspace is the durable fix, the same class load OOMs again under the same ceiling.

**Prevent recurrence.** Set `-XX:MaxMetaspaceSize` in MAVEN_OPTS relative to the runner, fork test JVMs with bounded memory, and use a larger runner for class-heavy reactors.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-out-of-memory-metaspace

### Gradle "Java heap space" During Build, Fix Worker Heap in CI
<!-- slug: gradle-java-heap-space-build -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-java-heap-space-build

**Symptom.** A task like `:compileJava` or an annotation-processing step fails with `java.lang.OutOfMemoryError: Java heap space`. The daemon itself may survive; the worker JVM doing the heavy work is what dies.

gradle output:
```
> Task :app:compileJava FAILED
> java.lang.OutOfMemoryError: Java heap space
FAILURE: Build failed with an exception.
```

**Likely causes**
- **Worker/daemon heap too small for the work**: The default heap is too low for a large compile or a memory-hungry annotation processor, so the worker exhausts the heap mid-task.
- **Too many parallel workers**: High `org.gradle.workers.max` runs many JVMs at once; together they exceed the runner RAM and individual workers OOM under contention.

**Durable fix**

*Raise the daemon/worker heap*

Set a larger heap in gradle.properties so compile and codegen have room.

gradle.properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=1g -XX:+HeapDumpOnOutOfMemoryError
org.gradle.workers.max=2
```

*Bound the compiler fork heap*

Give the Java compile task its own bounded forked JVM heap.

build.gradle.kts:
```
tasks.withType<JavaCompile> {
    options.isFork = true
    options.forkOptions.memoryMaximumSize = "1500m"
}
```

> A retry may pass if memory pressure was momentary, but the durable fix is right-sizing the heap or the runner, the same task OOMs again under the same load.

**Prevent recurrence.** Size `org.gradle.jvmargs` and `org.gradle.workers.max` to the runner RAM, bound forked compile/test heaps, and use a larger runner for heavy builds.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-java-heap-space-build

### Gradle "Test framework quit unexpectedly", Fix in CI
<!-- slug: gradle-test-framework-quit-unexpectedly -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-test-framework-quit-unexpectedly

**Symptom.** The test task fails with `Process 'Gradle Test Executor N' finished with non-zero exit value` or `The forked test process quit unexpectedly`, with no individual test failure, the executor itself vanished.

gradle output:
```
> Task :app:test FAILED
> Process 'Gradle Test Executor 3' finished with non-zero exit value 137
  This problem might be caused by incorrect test process configuration.
  Please refer to the test execution section in the User Manual ...
```

**Likely causes**
- **Test JVM OOM-killed**: The forked test JVM, plus the daemon and other workers, exceeded the runner RAM and the kernel SIGKILLed the executor (exit 137). No catchable exception is produced.
- **JVM or native crash in a test**: A `System.exit()` in test code, a JNI/native library fault, or an incompatible agent can hard-crash the executor process mid-run.

**Durable fix**

*Bound the forked test JVM memory*

Cap the test JVM heap and limit forks so the executor fits in the runner.

build.gradle.kts:
```
tasks.test {
    maxHeapSize = "1g"
    maxParallelForks = 1
    forkEvery = 100
}
```

*Diagnose a non-memory crash*

1. Re-run with `--info` and inspect the executor exit code; 137 indicates an OOM kill.
2. Check for `System.exit()` in test code or a fatal-error log (`hs_err_pid*.log`) from a JVM crash.
3. Disable suspect Java agents or native libraries to isolate the fault.

> An OOM-killed executor can pass on retry if pressure was momentary; self-healing managed runners (Latchkey) auto-retry OOM-kills and offer larger-RAM runners, but bounding test heap is the durable fix.

**Prevent recurrence.** Cap `maxHeapSize` and `maxParallelForks` for the test task, avoid `System.exit()` in tests, and size the runner to the test JVM footprint.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-test-framework-quit-unexpectedly

### Build "Killed" (Exit 137) During Maven/Gradle, OOM-Kill in CI
<!-- slug: jvm-killed-137-maven-gradle-build -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-killed-137-maven-gradle-build

**Symptom.** A build that was progressing prints a bare `Killed` and the step exits with code 137. No `OutOfMemoryError` is logged because the kernel, not the JVM, ended the process.

shell:
```
> Task :app:test
Killed
##[error]Process completed with exit code 137.
```

**Likely causes**
- **Total memory exceeds the runner**: The daemon/Maven JVM heap plus forked compile/test JVMs and the OS overshoot the runner RAM. The kernel kills the largest process, usually the build JVM.
- **Unbounded heap on a constrained runner**: A large `-Xmx` (or default heap sized to host RAM) on a small container leaves no headroom, so the kernel OOM-kills the process under load.

**Durable fix**

*Cap heap and parallelism to fit the runner*

Bound the JVM heap and worker counts so total memory stays under the runner limit.

gradle.properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=512m
org.gradle.workers.max=2
# Maven: export MAVEN_OPTS="-Xmx2g"
```

*Reduce forked-JVM footprint*

Limit forked test JVM heap and forks so concurrent processes do not overshoot RAM.

build.gradle.kts:
```
// Gradle
tasks.test { maxHeapSize = "1g"; maxParallelForks = 1 }
```

> Exit 137 is an OOM-kill, a transient/infra failure that can pass on retry; self-healing managed runners (Latchkey) auto-retry OOM-kills and offer larger-RAM runners, while capping heap is the durable fix.

**Prevent recurrence.** Bound JVM heap and worker counts to the runner RAM, limit forked-JVM memory, and use a larger-RAM runner for heavy builds.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-killed-137-maven-gradle-build

### Java "GC overhead limit exceeded" During Build, Fix Heap in CI
<!-- slug: jvm-gc-overhead-limit-build -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-gc-overhead-limit-build

**Symptom.** A compile, test, or codegen step fails with `java.lang.OutOfMemoryError: GC overhead limit exceeded`. The build slows dramatically before failing as GC dominates wall-clock time.

java runtime:
```
> Task :app:test FAILED
java.lang.OutOfMemoryError: GC overhead limit exceeded
  at java.base/java.util.HashMap.resize(HashMap.java:702)
```

**Likely causes**
- **Heap too small for the live set**: The work needs more heap than `-Xmx` allows. As the heap fills with live objects, GC runs constantly but frees little, tripping the overhead limit.
- **Excessive allocation or retention**: A test or task that retains large structures (big fixtures, accumulating collections) keeps too much live, so GC cannot reclaim enough to make progress.

**Durable fix**

*Raise the heap for the work*

Give the JVM enough heap so GC is not thrashing.

Terminal:
```
export MAVEN_OPTS="-Xmx3g -XX:+HeapDumpOnOutOfMemoryError"
mvn -B clean verify
# Gradle: org.gradle.jvmargs=-Xmx3g in gradle.properties
```

*Reduce live-object pressure*

1. Split very large tests or process data in streams/batches instead of loading it all.
2. Bound forked test JVM heap so each fork has adequate room.
3. Capture a heap dump on OOM and inspect the dominating retained objects.

> A retry can pass if pressure was momentary, but right-sizing the heap or the workload is the durable fix, the same step thrashes GC again under the same load.

**Prevent recurrence.** Size `-Xmx` to the live set, bound forked-JVM heaps, and avoid retaining large structures across a build step.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-gc-overhead-limit-build

### Java "OutOfMemoryError: Metaspace" During Build, Fix in CI
<!-- slug: jvm-metaspace-oom-build -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-metaspace-oom-build

**Symptom.** The build fails with `java.lang.OutOfMemoryError: Metaspace`, often deep in a multi-module build or on a long-lived daemon that has accumulated class metadata. Heap may be fine; Metaspace is exhausted.

java runtime:
```
FAILURE: Build failed with an exception.
* What went wrong:
java.lang.OutOfMemoryError: Metaspace
  at java.base/java.lang.ClassLoader.defineClass1(Native Method)
```

**Likely causes**
- **Metaspace ceiling too low**: A capped `-XX:MaxMetaspaceSize` (or a constrained container default) cannot hold the metadata for all the classes the build loads.
- **Class metadata accumulates on a reused daemon**: A persistent Gradle daemon (or long Maven JVM) loads classes across builds without unloading, so Metaspace creeps up until it overflows.

**Durable fix**

*Raise Metaspace and dump on OOM*

Increase the Metaspace ceiling for the build JVM.

gradle.properties:
```
# Gradle: gradle.properties
org.gradle.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=1g -XX:+HeapDumpOnOutOfMemoryError
# Maven: export MAVEN_OPTS="-XX:MaxMetaspaceSize=1g"
```

*Avoid daemon Metaspace creep in CI*

Run without a reused daemon so class metadata does not accumulate across builds.

Terminal:
```
./gradlew --no-daemon build
```

> A retry can pass if pressure was momentary, but right-sizing Metaspace (or disabling the daemon in CI) is the durable fix.

**Prevent recurrence.** Set `-XX:MaxMetaspaceSize` relative to the runner, prefer `--no-daemon` in ephemeral CI, and reduce class-heavy plugin churn.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-metaspace-oom-build

### Java Heap Space During Gradle Build, Tune Daemon Heap in CI
<!-- slug: jvm-heap-space-during-gradle-build -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-heap-space-during-gradle-build

**Symptom.** A large multi-module build fails with `java.lang.OutOfMemoryError: Java heap space` attributed to the daemon, often during configuration before any task output appears.

gradle output:
```
FAILURE: Build failed with an exception.
* What went wrong:
java.lang.OutOfMemoryError: Java heap space
  (during configuration of a 40-module build)
```

**Likely causes**
- **Daemon heap too small for the graph**: Many subprojects and a large dependency graph need more heap than the default. The daemon exhausts `-Xmx` while building the model.
- **Heavy configuration-time work**: Eager configuration, large extensions, or plugins doing work at configuration time inflate the daemon heap before tasks even run.

**Durable fix**

*Raise the daemon heap*

Give the daemon enough heap for the project graph in gradle.properties.

gradle.properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=1g
org.gradle.workers.max=2
```

*Reduce configuration-time cost*

1. Enable the configuration cache and lazy task configuration to cut configuration-time memory.
2. Lower `org.gradle.workers.max` so fewer JVMs run concurrently.
3. Use `--no-daemon` in CI so heap does not accumulate across builds.

> A retry can pass if pressure was momentary, but right-sizing the daemon heap or the runner is the durable fix for a build that OOMs under the same load.

**Prevent recurrence.** Size `org.gradle.jvmargs` to the project graph, prefer lazy/configuration-cache builds, and use a larger runner for large multi-module projects.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-heap-space-during-gradle-build

### Java "Could not reserve enough space for object heap" in CI
<!-- slug: jvm-could-not-reserve-space-for-heap -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-could-not-reserve-space-for-heap

**Symptom.** A Java step fails at JVM startup with `Error occurred during initialization of VM: Could not reserve enough space for ... object heap`. No application output appears, the VM never initialized.

java runtime:
```
Error occurred during initialization of VM
Could not reserve enough space for 4194304KB object heap
##[error]Process completed with exit code 1.
```

**Likely causes**
- **-Xmx larger than available RAM**: A `-Xmx4g` on a runner or container with less than 4 GB free cannot reserve the heap, so the JVM refuses to start.
- **Container memory limit below the requested heap**: A cgroup memory limit smaller than `-Xmx` (e.g. a 2 GB container asked for a 3 GB heap) causes the reservation to fail at startup.

**Durable fix**

*Lower -Xmx to fit the runner*

Set a heap that fits within the available memory, leaving headroom for the OS.

Terminal:
```
export MAVEN_OPTS="-Xmx1500m"
# Gradle: org.gradle.jvmargs=-Xmx1500m in gradle.properties
```

*Let the JVM size heap to the container*

Use percentage-based sizing so the heap tracks the cgroup limit instead of a fixed value.

Terminal:
```
export JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70.0"
```

> A retry can pass if memory pressure was momentary, but fitting -Xmx to the runner (or using a larger-RAM runner) is the durable fix.

**Prevent recurrence.** Set `-Xmx` below the runner/container memory, prefer `-XX:MaxRAMPercentage` in containers, and size runners to the build heap.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-could-not-reserve-space-for-heap

### Java "unable to create new native thread" During Build in CI
<!-- slug: jvm-cannot-allocate-memory-native -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-cannot-allocate-memory-native

**Symptom.** A build with high parallelism fails with `java.lang.OutOfMemoryError: unable to create new native thread`. The heap may be far from full; the failure is in native thread creation.

java runtime:
```
java.lang.OutOfMemoryError: unable to create new native thread
  at java.base/java.lang.Thread.start0(Native Method)
  at java.base/java.lang.Thread.start(Thread.java:809)
```

**Likely causes**
- **Thread/pids limit reached**: The OS `ulimit -u` or a container pids limit caps how many threads the process can spawn. High build/test parallelism hits that cap.
- **Native memory exhausted by thread stacks**: Each thread reserves stack space outside the heap. A huge heap plus many threads leaves too little native memory/address space to create more.

**Durable fix**

*Reduce concurrency*

Lower worker and fork counts so fewer threads are created at once.

gradle.properties:
```
# Gradle: gradle.properties
org.gradle.workers.max=2
# test { maxParallelForks = 1 }
# Maven surefire: <forkCount>1</forkCount>
```

*Raise OS/container limits*

Increase the thread/pids limit for the build process where you control the runner.

Terminal:
```
ulimit -u 8192
# container: run with a higher pids limit (e.g. --pids-limit)
```

> A retry can pass if the spike was momentary, but lowering concurrency or raising limits is the durable fix; managed runners auto-retry these transient resource-exhaustion failures.

**Prevent recurrence.** Bound build/test parallelism, keep heap modest so native memory remains for thread stacks, and provision adequate thread/pids limits on runners.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-cannot-allocate-memory-native

### Surefire "forked VM terminated without saying goodbye" in CI, Fix Test OOM
<!-- slug: surefire-forked-vm-terminated-in-ci -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/surefire-forked-vm-terminated-in-ci

**Symptom.** Tests stop with `The forked VM terminated without properly saying goodbye. VM crash or System.exit called?` and a `Command was /bin/sh -c ... java ...`. The dmesg/log often shows the process was OOM-killed (exit 137).

maven:
```
[ERROR] Failed to execute goal ...maven-surefire-plugin:3.2.5:test on project app:
[ERROR] The forked VM terminated without properly saying goodbye. VM crash or System.exit called?
[ERROR] Command was /bin/sh -c cd /work && /opt/jdk/bin/java -jar surefire.jar ...
```

**Likely causes**
- **Test JVM OOM-killed on a constrained runner**: The forked JVM (heap + Metaspace + Testcontainers/process overhead) exceeds the runner's memory and the kernel OOM-kills it, so it never says goodbye. This is the transient, capacity-driven case.
- **A test called System.exit or crashed natively**: A test (or library) that calls `System.exit`, or a native/JNI crash, also makes the fork disappear without reporting, a deterministic cause unrelated to memory.

**Durable fix**

*Give the forked JVM more headroom*

Cap heap below the runner limit and reduce fork parallelism so concurrent JVMs fit in RAM.

pom.xml:
```
<configuration>
  <argLine>@{argLine} -Xmx1536m -XX:MaxMetaspaceSize=384m</argLine>
  <forkCount>1</forkCount>
  <reuseForks>true</reuseForks>
</configuration>
```

*Rule out System.exit / native crashes*

1. Search tests for stray `System.exit(...)` calls and remove them.
2. Check the runner log/dmesg for an OOM kill (exit 137) versus a JVM hs_err crash file.
3. If native, capture the `hs_err_pid*.log` to identify the failing library.

**Prevent recurrence.** Size the forked JVM and fork count to the runner's memory, forbid `System.exit` in tests, and run memory-heavy suites on larger runners.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/surefire-forked-vm-terminated-in-ci

### Gradle "Gradle Test Executor finished with non-zero exit" in CI
<!-- slug: gradle-test-executor-non-zero-exit-ci -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-test-executor-non-zero-exit-ci

**Symptom.** The `test` task fails with `Process 'Gradle Test Executor 2' finished with non-zero exit value 137`. Exit 137 = SIGKILL (OOM); other codes point to native crashes or `System.exit`.

gradle:
```
> Task :test FAILED
Process 'Gradle Test Executor 2' finished with non-zero exit value 137
> There were failing tests. See the report at: .../build/reports/tests/test/index.html
```

**Likely causes**
- **Test worker OOM-killed (exit 137)**: Worker heap/Metaspace plus container overhead exceeds runner memory; the kernel kills the worker with SIGKILL (137). This is the transient, capacity-driven case.
- **System.exit or native crash in a test**: A test calling `System.exit`, or a JNI/native crash, also terminates the worker with a non-zero code deterministically.

**Durable fix**

*Bound worker memory and parallelism*

Set per-worker heap and limit maxParallelForks so concurrent workers fit in RAM.

build.gradle:
```
test {
  maxParallelForks = 1
  forkEvery = 100
  maxHeapSize = '1536m'
  jvmArgs '-XX:MaxMetaspaceSize=384m'
}
```

*Distinguish OOM from a code crash*

1. Exit 137 = OOM kill; reduce parallel forks or use a larger runner.
2. Other codes: look for `System.exit` in tests or an `hs_err_pid*.log` native crash file.
3. Open the HTML test report to see which class was running when the worker died.

**Prevent recurrence.** Size worker heap and `maxParallelForks` to the runner, forbid `System.exit` in tests, and run heavy suites on larger runners.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-test-executor-non-zero-exit-ci

### Java "OutOfMemoryError: GC overhead limit exceeded" in CI
<!-- slug: java-oom-gc-overhead-limit-exceeded-ci -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/java-oom-gc-overhead-limit-exceeded-ci

**Symptom.** A build or test fails with `java.lang.OutOfMemoryError: GC overhead limit exceeded`. It often follows a long slowdown as GC churns, on memory-heavy compilation, annotation processing, or large test fixtures.

java:
```
java.lang.OutOfMemoryError: GC overhead limit exceeded
        at java.base/java.util.Arrays.copyOf(Arrays.java:3537)
        at com.example.Loader.readAll(Loader.java:44)
```

**Likely causes**
- **Heap too small for the workload**: The configured `-Xmx` is too low for the build/test's live data; the collector keeps running but cannot free enough, so it gives up.
- **Excessive allocation or a leak**: Loading huge files into memory, unbounded caches, or accumulating fixtures inflates live data until GC cannot keep pace.

**Durable fix**

*Raise heap for the build/test JVM*

Increase -Xmx within the runner's limits for the right tool.

.github/workflows/ci.yml:
```
# Maven build/test JVM:
env:
  MAVEN_OPTS: -Xmx2g
# Gradle test workers:
# test { maxHeapSize = '2g' }
```

*Reduce allocation pressure*

1. Stream large inputs instead of reading them fully into memory.
2. Bound caches and clear large test fixtures between cases.
3. If the heap is genuinely sufficient, capture a heap dump (`-XX:+HeapDumpOnOutOfMemoryError`) to find a leak.

**Prevent recurrence.** Set realistic `-Xmx` for build and test JVMs, stream large data, and bound caches so the collector is not perpetually thrashing.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/java-oom-gc-overhead-limit-exceeded-ci

### Java "OutOfMemoryError: unable to create native thread" in CI
<!-- slug: java-oom-unable-to-create-native-thread-ci -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/java-oom-unable-to-create-native-thread-ci

**Symptom.** A run or test fails with `java.lang.OutOfMemoryError: unable to create new native thread`, often during heavily parallel tests, thread-pool-creating code, or many forked workers. Heap usage may be low.

java:
```
java.lang.OutOfMemoryError: unable to create new native thread
        at java.base/java.lang.Thread.start0(Native Method)
        at java.base/java.lang.Thread.start(Thread.java:809)
        at com.example.Pool.spawn(Pool.java:27)
```

**Likely causes**
- **Thread/process limit reached**: The `ulimit -u` (max user processes) or a container thread cap is hit because too many threads exist at once, from leaks or over-parallel execution.
- **Native memory exhausted for stacks**: Each thread reserves stack space; with a huge thread count or large `-Xss`, the process runs out of native memory to back new stacks.

**Durable fix**

*Cap concurrency and bound thread pools*

Reduce parallel forks and use bounded pools so the process does not exceed the thread limit.

build.gradle:
```
// Gradle: fewer concurrent test workers
test { maxParallelForks = 2 }
// App code: bounded pool instead of unbounded thread creation
ExecutorService pool = Executors.newFixedThreadPool(16);
```

*Raise limits or fix the leak*

1. Increase `ulimit -u` / `--pids-limit` for the job if the cap is genuinely too low.
2. Take a thread dump (`jstack`) to find leaked or runaway threads.
3. Reuse executors instead of creating threads per task.

**Prevent recurrence.** Use bounded, reusable thread pools, cap test parallelism to the runner, and right-size process/thread ulimits so native-thread creation never starves.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/java-oom-unable-to-create-native-thread-ci

### Java "OutOfMemoryError: Metaspace" in Tests in CI, Fix Class Metadata OOM
<!-- slug: java-oom-metaspace-in-tests-ci -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/java-oom-metaspace-in-tests-ci

**Symptom.** A test run fails with `java.lang.OutOfMemoryError: Metaspace`, often after many test classes, repeated Spring context loads, or heavy proxy/mock generation. Heap may be fine; Metaspace is the limit hit.

java:
```
java.lang.OutOfMemoryError: Metaspace
        at java.base/java.lang.ClassLoader.defineClass1(Native Method)
        at org.springframework.cglib.core.ReflectUtils.defineClass(...)
```

**Likely causes**
- **Too many classes/contexts loaded**: Each distinct Spring test context, proxy, or mock loads classes into Metaspace. Many of them in one JVM exhaust it.
- **Classloader leak**: Contexts/classloaders not released keep their classes pinned in Metaspace, so it grows without bound across the suite.

**Durable fix**

*Raise MaxMetaspaceSize and reduce context churn*

Give Metaspace more room and reuse the test context where possible.

build.gradle:
```
test {
  jvmArgs '-XX:MaxMetaspaceSize=512m'
  forkEvery = 100   // recycle worker JVMs to reclaim Metaspace
}
```

*Cut distinct context configurations*

1. Reuse one Spring context across tests (avoid per-test `@DirtiesContext`/unique config) so fewer classes load.
2. Limit dynamic proxy/mock generation in tight loops.
3. Recycle worker JVMs (`forkEvery`) so Metaspace is reclaimed periodically.

**Prevent recurrence.** Share Spring test contexts, avoid needless `@DirtiesContext`, cap `MaxMetaspaceSize`, and recycle worker JVMs so class metadata cannot grow unbounded.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/java-oom-metaspace-in-tests-ci

### Gradle "Daemon disappeared unexpectedly" (Test OOM) in CI
<!-- slug: gradle-daemon-disappeared-test-oom-ci -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-daemon-disappeared-test-oom-ci

**Symptom.** The build aborts with `Gradle build daemon disappeared unexpectedly (it may have been killed or may have crashed)`, frequently right after a memory-heavy `test` or compilation task. The runner log may show an OOM kill.

gradle:
```
> Gradle build daemon disappeared unexpectedly (it may have been killed or may have crashed)
----- Last  20 lines from daemon log file - daemon-1234.out.log -----
... process was terminated (exit code 137)
```

**Likely causes**
- **Daemon JVM OOM-killed**: The daemon's heap/Metaspace plus the work it drives exceeds runner memory, and the kernel kills it (exit 137). This is the transient capacity case.
- **Native crash in the daemon**: A native library or JVM crash in the daemon process can also make it disappear; the daemon log's last lines identify which.

**Durable fix**

*Give the daemon more heap (and keep tests forked)*

Raise the daemon JVM heap and bound test worker memory so totals fit in RAM.

gradle.properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=512m
# build.gradle: workers separate from the daemon
# test { maxHeapSize = '1g'; maxParallelForks = 1 }
```

*Confirm OOM vs native crash*

1. Read the printed daemon log tail: exit 137 = OOM kill; a JVM crash references an `hs_err` file.
2. Reduce concurrent work (parallel forks, `--max-workers`) if memory is the limit.
3. Use a larger runner for memory-heavy builds.

**Prevent recurrence.** Size `org.gradle.jvmargs` and test worker memory to the runner, avoid over-parallelism, and run heavy Gradle builds on larger runners.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-daemon-disappeared-test-oom-ci

### Gradle "The Daemon will expire" / Low Disk Space, Fix in CI
<!-- slug: gradle-daemon-will-expire-disk -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-daemon-will-expire-disk

**Symptom.** The log shows `The Daemon will expire after the build after running out of JVM memory` or `available JVM memory is low`. The build may still pass but is degraded, and subsequent builds can fail outright.

gradle output:
```
The message received from the daemon indicates that the daemon has disappeared.
# or, as a warning:
Expiring Daemon because JVM heap space is exhausted
The Daemon will expire after the build after running out of JVM memory.
```

**Likely causes**
- **Daemon heap too small for the build**: When the daemon approaches its `-Xmx`, Gradle flags it for expiry to avoid a hard OOM. The configured heap is too small for the build graph.
- **Low free memory or disk on the runner**: A runner low on RAM or disk triggers the expiry/health warnings; the daemon cannot reliably persist, and the next build may fail.

**Durable fix**

*Give the daemon adequate heap*

Raise the daemon JVM args to fit the build, within the runner’s RAM.

gradle.properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=512m
```

*Disable the daemon in ephemeral CI*

A one-shot CI build gets no benefit from a persistent daemon; disabling it keeps memory bounded to a single build.

Terminal:
```
./gradlew --no-daemon build
# or gradle.properties: org.gradle.daemon=false
```

> If the warning is about disk, free space (clean ~/.gradle/caches, prune Docker) rather than tuning heap, the two warnings share the message but have different fixes.

**Prevent recurrence.** Run CI with `--no-daemon` so daemon health is never a factor.

Size `org.gradle.jvmargs` to the runner RAM.

Keep runner disk clear so low-disk warnings do not appear.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-daemon-will-expire-disk

### Gradle "Daemon compilation failed" (Kotlin), Fix Kotlin Daemon in CI
<!-- slug: gradle-kotlin-daemon-compilation-failed -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-kotlin-daemon-compilation-failed

**Symptom.** A Kotlin compile task fails with `Daemon compilation failed` or `Could not connect to Kotlin compile daemon`, sometimes with a fallback message. No source error is shown, the daemon process itself died.

gradle output:
```
> Task :app:compileKotlin FAILED
e: Daemon compilation failed: null
java.lang.Exception
# or
Could not connect to Kotlin compile daemon
```

**Likely causes**
- **Kotlin daemon ran out of memory**: The Kotlin daemon has its own JVM. On a memory-tight runner it can OOM and die, failing the compile with no source-level error.
- **Daemon could not start or connect**: Sandboxing, a stale daemon, or a too-restrictive environment can prevent Gradle from launching or connecting to the Kotlin daemon.

**Durable fix**

*Give the Kotlin daemon more memory*

Set Kotlin daemon JVM args so it has enough heap to compile.

gradle.properties:
```
# gradle.properties
kotlin.daemon.jvmargs=-Xmx1536m -XX:MaxMetaspaceSize=512m
```

*Run the Kotlin compiler in-process*

Disabling the daemon avoids connect/crash issues at some performance cost, useful in constrained CI.

Terminal:
```
./gradlew compileKotlin -Pkotlin.compiler.execution.strategy=in-process
# or gradle.properties: kotlin.compiler.execution.strategy=in-process
```

> A retry can pass if the crash was a momentary memory spike, but a daemon that OOMs repeatedly needs more `kotlin.daemon.jvmargs` heap or a larger runner.

**Prevent recurrence.** Set `kotlin.daemon.jvmargs` relative to the runner RAM.

Use in-process compilation in tight CI environments.

Right-size the runner for memory-heavy Kotlin modules.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-kotlin-daemon-compilation-failed

### Java "OutOfMemoryError: Direct buffer memory" in CI, Fix Off-Heap
<!-- slug: jvm-direct-buffer-memory-oom -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-direct-buffer-memory-oom

**Symptom.** A network/IO-heavy step (Netty, gRPC, NIO) fails with `java.lang.OutOfMemoryError: Direct buffer memory`. Heap looks fine; the exhaustion is in off-heap direct memory.

JVM output:
```
java.lang.OutOfMemoryError: Direct buffer memory
    at java.base/java.nio.Bits.reserveMemory(Bits.java:175)
    at java.base/java.nio.DirectByteBuffer.<init>(DirectByteBuffer.java:118)
```

**Likely causes**
- **MaxDirectMemorySize too low**: Direct memory defaults to roughly the max heap. IO-heavy code allocating many direct buffers can exceed that limit and fail off-heap.
- **Direct buffers not released (leak)**: Direct ByteBuffers are freed when their owning objects are GC’d. If they are retained or pooled unbounded, off-heap memory fills even though the heap is healthy.

**Durable fix**

*Raise MaxDirectMemorySize*

Set an explicit off-heap limit sized for the workload.

Terminal:
```
java -XX:MaxDirectMemorySize=512m -jar app.jar
# Gradle forked test JVM:
# test { jvmArgs("-XX:MaxDirectMemorySize=512m") }
```

*Bound or release direct buffers*

1. Bound pooled direct buffers (e.g. Netty `io.netty.maxDirectMemory`/arena sizing).
2. Ensure buffers are released/closed deterministically rather than waiting on GC.
3. Add `-XX:+HeapDumpOnOutOfMemoryError` plus native memory tracking to find the retention.

**Prevent recurrence.** Set `MaxDirectMemorySize` explicitly for IO-heavy services in CI.

Release direct buffers deterministically; bound any buffer pools.

Account for off-heap memory when sizing the container limit.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-direct-buffer-memory-oom

### Maven Surefire "The forked VM terminated without saying goodbye"
<!-- slug: jvm-surefire-forked-vm-crash -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-surefire-forked-vm-crash

**Symptom.** The test phase fails with `The forked VM terminated without properly saying goodbye. VM crash or System.exit called?` and the exact command line Surefire used to launch the fork. There is no normal test report.

mvn output:
```
[ERROR] Failed to execute goal ...:test ...
The forked VM terminated without properly saying goodbye. VM crash or System.exit called?
Command was /bin/sh -c cd ... && /opt/jdk/bin/java -jar surefire/surefirebooter.jar ...
```

**Likely causes**
- **Forked test JVM OOM-killed**: The forked JVM (plus the Maven JVM and any others) exceeded the runner memory and the kernel SIGKILLed it. Surefire sees the fork vanish.
- **A native crash or System.exit in a test**: A JNI/native library segfault, or a test that calls `System.exit`, terminates the fork abruptly so it never reports back.

**Durable fix**

*Cap forked heap and reduce parallelism*

Size the forked JVM heap to fit alongside the other JVMs, and lower fork count.

Terminal:
```
mvn -B test \
  -DargLine="-Xmx1g" \
  -DforkCount=1 -DreuseForks=true
```

*Find native crashes or stray System.exit*

1. Check for a `hs_err_pid*.log` next to the working dir, it pinpoints a native/JVM crash.
2. Grep tests for `System.exit(`, a test must never call it.
3. Lower `forkCount` so concurrent JVMs do not oversubscribe memory.

**Prevent recurrence.** Size `-DargLine="-Xmx..."` and `forkCount` to the runner RAM.

Forbid `System.exit` in test code.

Capture `hs_err_pid*.log` as a CI artifact for native crashes.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-surefire-forked-vm-crash

### Java "OutOfMemoryError: Compressed class space" in CI
<!-- slug: jvm-compressed-class-space-oom -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-compressed-class-space-oom

**Symptom.** A build or app with very many classes fails with `java.lang.OutOfMemoryError: Compressed class space`. Like Metaspace, raising `-Xmx` does not help, this is class-metadata memory.

JVM output:
```
java.lang.OutOfMemoryError: Compressed class space
    at java.base/java.lang.ClassLoader.defineClass1(Native Method)
```

**Likely causes**
- **CompressedClassSpaceSize too small for the class count**: When tens of thousands of classes load (big frameworks, many generated classes), the compressed class space can fill before Metaspace does.
- **Classloader leak in a reused JVM**: A long-lived daemon or app server that loads classes without unloading old classloaders leaks class metadata until the space is exhausted.

**Durable fix**

*Raise the compressed class space*

Increase the cap (and Metaspace alongside it).

Terminal:
```
java -XX:CompressedClassSpaceSize=1g -XX:MaxMetaspaceSize=1g -jar app.jar
```

*Reduce class-loading pressure*

1. Use a fresh JVM per build (`--no-daemon`) so class metadata does not accumulate.
2. Lower test fork parallelism so fewer JVMs load the full class set at once.
3. Investigate classloader leaks in any long-lived process.

**Prevent recurrence.** Set `CompressedClassSpaceSize`/`MaxMetaspaceSize` generously when many classes load.

Prefer fresh JVMs in ephemeral CI.

Watch for classloader leaks in reused processes.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-compressed-class-space-oom

### Maven Surefire "The forked VM terminated without saying goodbye"
<!-- slug: maven-forked-vm-terminated-goodbye -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/maven-forked-vm-terminated-goodbye

**Symptom.** The test phase fails with `The forked VM terminated without properly saying goodbye. VM crash or System.exit called?`, often quoting the exact command Surefire used to launch the forked JVM. There is no assertion failure, the process vanished.

mvn output:
```
[ERROR] Failed to execute goal
org.apache.maven.plugins:maven-surefire-plugin:3.2.5:test (default-test) on
project app: The forked VM terminated without properly saying goodbye.
VM crash or System.exit called?
[ERROR] Command was /bin/sh -c cd /workspace && /opt/jdk/bin/java -jar ...surefirebooter.jar
```

**Likely causes**
- **Forked test JVM OOM-killed**: The forked JVM’s heap plus the Maven process exceeded the runner’s RAM, so the kernel SIGKILLed the test JVM. It dies before it can report back, producing this exact message.
- **A test (or native code) crashed or called System.exit**: A test invoking `System.exit`, or a native library segfaulting (a hs_err_pid dump appears), terminates the forked JVM uncleanly.

**Durable fix**

*Cap the forked test heap to fit the runner*

Set Surefire’s forked JVM args so the test heap, plus Maven, fits in RAM.

pom.xml (surefire):
```
<configuration>
  <argLine>-Xmx1g -XX:MaxMetaspaceSize=256m</argLine>
  <forkCount>1</forkCount>
  <reuseForks>true</reuseForks>
</configuration>
```

*Reduce parallelism or find the crash*

1. Lower `forkCount` so fewer test JVMs run at once on a small runner.
2. Check for a `hs_err_pid*.log` (a JVM crash dump) or a native-library segfault.
3. Grep tests for a stray `System.exit` call that kills the forked VM.

> If the cause was momentary memory pressure, a retry can pass, but a forked VM that OOMs under the same load will OOM again. Right-size the heap or the runner.

**Prevent recurrence.** Set Surefire `<argLine>` heap relative to the runner RAM.

Bound `forkCount` so concurrent test JVMs do not exhaust memory.

Never call `System.exit` in tests; assert and return instead.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-forked-vm-terminated-goodbye

### Gradle Kotlin "Daemon compilation failed: insufficient memory" in CI
<!-- slug: gradle-daemon-insufficient-memory -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-daemon-insufficient-memory

**Symptom.** Kotlin compilation fails with `e: Daemon compilation failed: insufficient memory` (often with an underlying `OutOfMemoryError`), and Gradle may note it is retrying or falling back. The Gradle daemon itself is fine, it is the Kotlin compile daemon that OOMed.

gradle output:
```
e: Daemon compilation failed: insufficient memory for the Java Runtime Environment
java.lang.OutOfMemoryError: Java heap space
	at org.jetbrains.kotlin.daemon.KotlinCompileDaemon ...
> Task :app:compileKotlin FAILED
```

**Likely causes**
- **Kotlin daemon heap too small**: The Kotlin compile daemon runs in its own JVM with its own heap, separate from the Gradle daemon. A large module exceeds its default `-Xmx` and OOMs.
- **Runner memory exhausted by multiple JVMs**: The Gradle daemon, the Kotlin daemon, and forked test JVMs together can exceed the runner RAM, leaving the Kotlin daemon unable to reserve its heap.

**Durable fix**

*Raise the Kotlin daemon JVM heap*

Set the Kotlin daemon options explicitly so it gets enough heap.

gradle.properties:
```
# gradle.properties
kotlin.daemon.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=512m
org.gradle.jvmargs=-Xmx2g
```

*Reduce concurrent memory or run in-process*

1. Lower `org.gradle.workers.max` so fewer JVMs compete for RAM.
2. Use a larger runner for memory-heavy Kotlin modules.
3. As a fallback, disable the Kotlin daemon (`kotlin.compiler.execution.strategy=in-process`) so compilation shares the Gradle daemon heap.

> If the OOM was a momentary spike a retry can pass, but the durable fix is giving the Kotlin daemon adequate heap or a bigger runner.

**Prevent recurrence.** Set `kotlin.daemon.jvmargs` heap relative to the runner RAM.

Bound `org.gradle.workers.max` so concurrent JVMs do not exhaust memory.

Right-size the runner for large Kotlin modules.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-daemon-insufficient-memory

### Gradle Test Worker "OutOfMemoryError: Java heap space", Fix in CI
<!-- slug: gradle-test-worker-heap-space -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-test-worker-heap-space

**Symptom.** The test task fails with `java.lang.OutOfMemoryError: Java heap space` attributed to the `Gradle Test Executor` / a test worker thread, not the Gradle daemon. Raising `org.gradle.jvmargs` alone does not help, the worker has its own heap.

gradle output:
```
Gradle Test Executor 1 ...
com.example.BigDataTest > loadsLargeFixture FAILED
    java.lang.OutOfMemoryError: Java heap space
> Task :app:test FAILED
```

**Likely causes**
- **Test worker -Xmx too small**: The forked test JVM defaults to a modest heap. Tests that load large fixtures or datasets exhaust it. This heap is set on the `test` task, not via `org.gradle.jvmargs`.
- **Memory accumulating across tests**: Static caches or undisposed resources retained across many tests in one worker push the heap over its ceiling, even if any single test is small.

**Durable fix**

*Raise the test worker heap*

Set `maxHeapSize` (and metaspace) on the `test` task, this targets the forked worker, not the daemon.

build.gradle.kts:
```
tasks.test {
    maxHeapSize = "2g"
    jvmArgs("-XX:MaxMetaspaceSize=512m")
    // optional: bound parallel workers so they fit in RAM
    maxParallelForks = 2
}
```

*Reduce per-worker footprint*

1. Lower `maxParallelForks` so concurrent test JVMs fit the runner RAM.
2. Use `forkEvery` to recycle the worker periodically and release retained memory.
3. Profile a heap dump (`-XX:+HeapDumpOnOutOfMemoryError`) if a leak is suspected.

> A retry can pass if the spike was momentary, but a worker that OOMs under the same fixtures will OOM again, raise its heap or shrink the footprint.

**Prevent recurrence.** Set `test { maxHeapSize }` explicitly rather than relying on the default.

Bound `maxParallelForks` so forked test JVMs fit the runner RAM.

Free large resources between tests; use `forkEvery` for leak-prone suites.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-test-worker-heap-space

### JVM "Could not reserve enough space for object heap", Fix -Xmx in CI
<!-- slug: jvm-could-not-reserve-object-heap -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-could-not-reserve-object-heap

**Symptom.** The JVM aborts at startup, before any code runs, with `Error occurred during initialization of VM: Could not reserve enough space for <N>KB object heap`. It is a launch failure, not an in-run OutOfMemoryError.

JVM output:
```
Error occurred during initialization of VM
Could not reserve enough space for 4194304KB object heap
```

**Likely causes**
- **-Xmx exceeds available memory**: An `-Xmx4g` (often from `MAVEN_OPTS`/`org.gradle.jvmargs`/`JAVA_TOOL_OPTIONS`) on a 2 GB runner cannot be reserved, so the JVM refuses to start. Container memory limits count too.
- **32-bit JVM cannot address the heap**: A 32-bit JVM is capped near 2-4 GB of addressable space. Requesting a heap above that ceiling fails to reserve regardless of physical RAM.

**Durable fix**

*Set -Xmx within the runner’s memory*

Lower the requested heap so it fits the runner (and any container limit), leaving headroom for the OS.

Terminal:
```
# fits a small runner — leave room for OS + other JVMs
export MAVEN_OPTS="-Xmx1g"
# Gradle:
# gradle.properties -> org.gradle.jvmargs=-Xmx1g
```

*Use a 64-bit JDK and check container limits*

1. Confirm a 64-bit JDK (`java -version` shows "64-Bit Server VM").
2. Check the container/cgroup memory limit, not just host RAM, `-Xmx` must fit the limit.
3. Audit `JAVA_TOOL_OPTIONS`/`MAVEN_OPTS`/`org.gradle.jvmargs` for an oversized `-Xmx` you did not intend.

> Lowering `-Xmx` to fit available memory makes the JVM start; a 32-bit JVM or a too-tight container limit fails identically until addressed.

**Prevent recurrence.** Set `-Xmx` relative to the runner/container memory, with OS headroom.

Use a 64-bit JDK so large heaps are addressable.

Keep `JAVA_TOOL_OPTIONS`/`MAVEN_OPTS`/`org.gradle.jvmargs` consistent and right-sized.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-could-not-reserve-object-heap

### Maven GraalVM "native-image building failed", Fix Native Build in CI
<!-- slug: maven-graalvm-native-image-build-failed -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/maven-graalvm-native-image-build-failed

**Symptom.** The `native:compile` goal fails with `Native Image building failed`, often preceded by an analysis error like `ClassNotFoundException` during reflection, `Error: Image build request failed`, a missing `gcc`/`cl.exe`, or an OutOfMemoryError in the builder.

mvn output:
```
[ERROR] Failed to execute goal org.graalvm.buildtools:native-maven-plugin:0.10.2:compile
(build-native) on project app: 'native-image' building failed.
Error: Classes that should be initialized at run time got initialized during
image building ...  / Error: Image build request failed with exit status 137
```

**Likely causes**
- **Missing reachability metadata**: Reflection, resource loading, dynamic proxies, and JNI that native-image cannot see statically need explicit metadata (`reflect-config.json` etc.). Without it the build fails or the binary breaks at runtime.
- **Missing native toolchain or out-of-memory**: native-image shells out to a C compiler/linker; without `gcc`/`build-essential` (or MSVC on Windows) it cannot link. The analysis/compile phase is also memory-heavy and gets OOM-killed (exit 137) on small runners.

**Durable fix**

*Provide GraalVM, a C toolchain, and metadata*

Set up a GraalVM JDK with native-image and the C build tools, and add the reachability metadata repository.

.github/workflows/ci.yml:
```
- uses: graalvm/setup-graalvm@v1
  with:
    java-version: '21'
    distribution: 'graalvm'
    native-image-job-reports: 'true'
- run: sudo apt-get install -y build-essential   # gcc/linker for native-image
- run: mvn -B -Pnative native:compile
```

*Give the builder more memory (or a bigger runner)*

native-image needs a lot of RAM; cap or raise it and use a larger runner to avoid OOM (exit 137).

pom.xml (native-maven-plugin):
```
<configuration>
  <buildArgs>
    <buildArg>-J-Xmx6g</buildArg>
    <buildArg>--no-fallback</buildArg>
  </buildArgs>
</configuration>
```

> An OOM (exit 137) in the builder can pass on a larger runner, that part is memory-mechanical. Missing reflection metadata or a missing C toolchain fails identically until supplied.

**Prevent recurrence.** Generate/maintain reachability metadata (run the tracing agent against your tests).

Provision GraalVM + a C toolchain in CI and assert `native-image --version`.

Build native images on a runner with enough RAM, or cap `-J-Xmx` to fit.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-graalvm-native-image-build-failed

### Java "OutOfMemoryError: PermGen space" (Legacy JDK 7), Fix in CI
<!-- slug: jvm-permgen-space-oom-legacy -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-permgen-space-oom-legacy

**Symptom.** On a legacy JDK, a build or app fails with `java.lang.OutOfMemoryError: PermGen space`, often after loading many frameworks/generated classes or after several hot redeploys in a long-lived process.

stack trace:
```
Exception in thread "main" java.lang.OutOfMemoryError: PermGen space
    at java.lang.ClassLoader.defineClass1(Native Method)
    at java.lang.ClassLoader.defineClass(ClassLoader.java:800)
```

**Likely causes**
- **Too many loaded classes for the fixed PermGen**: Large frameworks, dynamic proxies, and code generation load enough classes to exceed the default `MaxPermSize` on JDK 7.
- **Classloader leak across redeploys**: A long-running JVM that reloads applications can leak classloaders, so PermGen grows until it is exhausted.

**Durable fix**

*Raise MaxPermSize on the legacy JDK*

As a stopgap on JDK 7, give PermGen more room.

Terminal:
```
export MAVEN_OPTS="-XX:MaxPermSize=512m -XX:PermSize=256m"
mvn -B verify
```

*Move to a modern JDK (the real fix)*

JDK 8+ removed PermGen entirely; class metadata lives in native Metaspace, which grows dynamically.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'   # no PermGen; uses Metaspace
```

> Raising MaxPermSize can let a momentary peak pass; a classloader leak will refill PermGen no matter the size. Upgrading off JDK 7 removes the limit class entirely.

**Prevent recurrence.** Run on a supported JDK (8+) where PermGen no longer exists.

On legacy JVMs, size `-XX:MaxPermSize` for the framework/class load.

Fix classloader leaks in long-lived processes rather than just enlarging PermGen.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-permgen-space-oom-legacy

### Gradle Kotlin "kapt"/"ksp" Failed, Fix Annotation Processing in CI
<!-- slug: gradle-kapt-ksp-failed -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-kapt-ksp-failed

**Symptom.** The build fails at `:kaptGenerateStubsKotlin`/`:kspKotlin` with an annotation-processor error, `error: [ksp] ...`, a version-incompatibility message, or an OutOfMemoryError during kapt stub generation.

gradle output:
```
> Task :app:kaptGenerateStubsKotlin FAILED
e: [ksp] com.example.MyProcessor: failed to process: ...
# or a version mismatch:
ksp-1.9.0-1.0.13 is too old for kotlin-1.9.24. Please upgrade ksp ...
```

**Likely causes**
- **Processor not on the kapt/ksp configuration**: Declaring the processor as a normal `implementation` instead of `kapt(...)`/`ksp(...)` means it never runs, and generated code is missing.
- **KSP/Kotlin version mismatch or kapt OOM**: The KSP plugin version is tied to a specific Kotlin version; a mismatch fails the task. kapt stub generation is also memory-heavy and can OOM on small runners.

**Durable fix**

*Declare the processor on the right configuration*

Use the `ksp(...)`/`kapt(...)` configuration and a KSP version matched to your Kotlin version.

build.gradle.kts:
```
plugins {
    kotlin("jvm") version "1.9.24"
    id("com.google.devtools.ksp") version "1.9.24-1.0.20"   // match Kotlin
}
dependencies {
    ksp("com.example:my-processor:1.4.0")
}
```

*Give kapt more memory or prefer KSP*

Raise the Kotlin/daemon heap, or migrate to KSP which is faster and lighter than kapt.

gradle.properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=1g
kapt.use.worker.api=true
```

> A kapt OOM can pass on a larger heap/runner, that part is memory-mechanical. A version mismatch or a real processing error fails identically until the versions align or the code is fixed.

**Prevent recurrence.** Keep the KSP plugin version locked to the Kotlin version (`<kotlin>-<ksp>`).

Declare processors on `ksp`/`kapt`, never plain `implementation`.

Prefer KSP over kapt for speed and lower memory; size the daemon heap accordingly.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-kapt-ksp-failed

### Gradle GraalVM nativeCompile Failure, Fix Native Build in CI
<!-- slug: gradle-graalvm-native-image-build-failed -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-graalvm-native-image-build-failed

**Symptom.** The `nativeCompile` task fails with `native-image building failed`, an analysis error (`Classes that should be initialized at run time got initialized during image building`), a missing `gcc`/linker, or exit status 137 (OOM) from the builder.

gradle output:
```
> Task :app:nativeCompile FAILED
Error: Image build request failed with exit status 1
com.oracle.svm.core.util.UserError$UserException: Classes that should be
initialized at run time got initialized during image building
```

**Likely causes**
- **Missing reachability metadata**: Reflection, resources, dynamic proxies, and JNI not visible to static analysis need explicit metadata, or the build fails / the binary breaks at runtime.
- **Missing C toolchain or out-of-memory**: native-image needs a C compiler/linker to produce the binary; without it linking fails. The build is also memory-heavy and gets OOM-killed (exit 137) on small runners.

**Durable fix**

*Provision GraalVM, a C toolchain, and run nativeCompile*

Set up a GraalVM JDK with native-image plus the C build tools.

.github/workflows/ci.yml:
```
- uses: graalvm/setup-graalvm@v1
  with:
    java-version: '21'
    distribution: 'graalvm'
- run: sudo apt-get install -y build-essential
- run: ./gradlew nativeCompile
```

*Configure build args and give the builder memory*

Add metadata/build args and raise the builder heap (or use a bigger runner) to avoid OOM.

build.gradle.kts:
```
graalvmNative {
    binaries {
        named("main") {
            buildArgs.add("--no-fallback")
            buildArgs.add("-J-Xmx6g")
        }
    }
}
```

> An OOM (exit 137) builder can pass on a larger runner, that is memory-mechanical. Missing metadata or a missing C toolchain fails identically until supplied.

**Prevent recurrence.** Maintain reachability metadata (run the tracing agent against tests).

Provision GraalVM + a C toolchain in CI and assert `native-image --version`.

Run nativeCompile on a runner with enough RAM, or cap `-J-Xmx`.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-graalvm-native-image-build-failed

### Java "CodeCache is full. Compiler has been disabled", Fix in CI
<!-- slug: jvm-codecache-full-compiler-disabled -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-codecache-full-compiler-disabled

**Symptom.** The log shows `CodeCache is full. Compiler has been disabled.` and `Try increasing the code cache size using -XX:ReservedCodeCacheSize=`. The build may still finish but is dramatically slower once the JIT is off.

build output:
```
Java HotSpot(TM) 64-Bit Server VM warning: CodeCache is full.
  Compiler has been disabled.
Java HotSpot(TM) 64-Bit Server VM warning: Try increasing the code cache size
  using -XX:ReservedCodeCacheSize=
```

**Likely causes**
- **JIT code cache exhausted**: A long-lived JVM (a reused daemon, a big test suite) compiles enough hot methods to fill the reserved code cache. Once full, HotSpot disables further compilation.
- **Default ReservedCodeCacheSize too small**: The default cache can be too small for large builds with heavy tiered compilation, so it fills before the workload completes.

**Durable fix**

*Raise ReservedCodeCacheSize for the build JVM*

Give the JIT more room so the compiler is not disabled mid-build.

Terminal / gradle.properties:
```
# Maven
export MAVEN_OPTS="-XX:ReservedCodeCacheSize=512m"
# Gradle (gradle.properties)
# org.gradle.jvmargs=-Xmx2g -XX:ReservedCodeCacheSize=512m
```

*Reduce JVM longevity in CI*

A fresh JVM per build avoids accumulating compiled code across runs.

Terminal:
```
./gradlew --no-daemon build   # do not reuse a long-lived daemon's code cache
```

> Raising the code cache (or using a fresh JVM) is mechanical; once the cache is filled the build degrades the same way every run until the size is increased. This is native memory, `-Xmx` does not affect it.

**Prevent recurrence.** Set `-XX:ReservedCodeCacheSize` on long-running build/test JVMs.

Use `--no-daemon`/fresh forks so compiled code does not accumulate across builds.

Watch for the warning in logs, a disabled JIT silently slows everything after it.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-codecache-full-compiler-disabled

### Gradle "Gradle build daemon disappeared unexpectedly" in CI
<!-- slug: gradle-daemon-disappeared -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-daemon-disappeared

**Symptom.** A build that was progressing suddenly fails with `Gradle build daemon disappeared unexpectedly`. There is no compile or test error, the daemon process was killed, often with no stack trace, mid-task.

gradle output:
```
> Gradle build daemon disappeared unexpectedly (it may have been killed
  or may have crashed)
FAILURE: Build failed with an exception.
```

**Likely causes**
- **OOM killer terminated the daemon**: The daemon’s heap plus forked test/compile JVMs exceeded the runner’s RAM. The kernel SIGKILLs the heaviest process, the daemon, leaving no catchable error.
- **Daemon heap set too high for the runner**: An `org.gradle.jvmargs=-Xmx4g` on a 4 GB runner leaves nothing for forked workers and the OS, so the build OOMs.

**Durable fix**

*Cap the daemon heap to fit the runner*

Set the daemon JVM args so the heap, plus forked workers, fits in the runner’s memory.

gradle.properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=512m
org.gradle.workers.max=2
```

*Disable the daemon in CI*

Ephemeral CI gets no benefit from a persistent daemon. Running with `--no-daemon` keeps memory bounded to a single build.

Terminal:
```
./gradlew --no-daemon build
# or persist it:
# gradle.properties: org.gradle.daemon=false
```

> A retry can succeed if memory pressure was momentary, but the durable fix is right-sizing the heap or the runner, a daemon that OOMs once will OOM again under the same load.

**Prevent recurrence.** Run CI with `--no-daemon` or `org.gradle.daemon=false`.

Size `org.gradle.jvmargs` and `org.gradle.workers.max` to the runner’s RAM.

Use a larger runner for memory-heavy multi-module builds.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-daemon-disappeared

### Gradle Daemon OutOfMemoryError, Fix org.gradle.jvmargs in CI
<!-- slug: gradle-out-of-memory-daemon -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/gradle-out-of-memory-daemon

**Symptom.** The build fails with `java.lang.OutOfMemoryError: Java heap space` (or `Metaspace`) attributed to the Gradle daemon, often during configuration of a large multi-module build or while running many annotation processors.

gradle output:
```
FAILURE: Build failed with an exception.
* What went wrong:
java.lang.OutOfMemoryError: Java heap space
# or
java.lang.OutOfMemoryError: Metaspace
```

**Likely causes**
- **Daemon heap too small for the build graph**: Large multi-module configurations, big dependency graphs, or heavy plugins need more heap than the default. The daemon exhausts `-Xmx` and throws.
- **Metaspace exhausted by class loading**: Many plugins, annotation processors, and configuration-cache class loading can fill Metaspace, especially across a reused daemon, producing `OutOfMemoryError: Metaspace`.

**Durable fix**

*Raise heap and Metaspace for the daemon*

Set both in gradle.properties so every invocation uses them.

gradle.properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx3g -XX:MaxMetaspaceSize=1g -XX:+HeapDumpOnOutOfMemoryError
```

*Reduce peak memory*

1. Lower parallelism with `org.gradle.workers.max` so fewer JVMs run at once.
2. Limit forked test JVM memory via the `test { maxHeapSize = "1g" }` block.
3. Use `--no-daemon` in CI so Metaspace does not accumulate across builds.

**Prevent recurrence.** Set `org.gradle.jvmargs` heap and Metaspace relative to the runner RAM.

Bound forked worker count and test-JVM heap.

Prefer `--no-daemon` in ephemeral CI to avoid Metaspace creep.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-out-of-memory-daemon

### Java "OutOfMemoryError: Java heap space" in CI, Fix Heap Sizing
<!-- slug: jvm-heap-space-oom -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-heap-space-oom

**Symptom.** A test run, compile, or application step fails with `java.lang.OutOfMemoryError: Java heap space` and a stack trace at the allocation site. It often appears under load, large fixtures, big datasets, or many parallel workers.

JVM output:
```
Exception in thread "main" java.lang.OutOfMemoryError: Java heap space
    at java.base/java.util.Arrays.copyOf(Arrays.java:3537)
    at com.example.ReportBuilder.accumulate(ReportBuilder.java:88)
```

**Likely causes**
- **Heap ceiling too low for the workload**: The default or configured `-Xmx` is smaller than the live data set needs. Loading large fixtures or building big in-memory structures hits the cap.
- **Excessive retained objects or a leak**: Code that holds references longer than necessary (caches, static collections) keeps the heap full so GC cannot reclaim, and the next allocation fails.

**Durable fix**

*Raise the heap for the failing process*

Give the JVM more heap, sized below the runner’s total RAM to leave room for the OS and other JVMs.

Terminal:
```
# generic
java -Xmx4g -jar app.jar
# Maven Surefire forked JVM
mvn -B test -DargLine="-Xmx2g"
# Gradle forked test JVM (build.gradle.kts)
# test { maxHeapSize = "2g" }
```

*Reduce the memory footprint*

1. Stream or page large data instead of loading it all into memory.
2. Lower test/compile parallelism so fewer JVMs share the runner RAM.
3. Capture a heap dump (`-XX:+HeapDumpOnOutOfMemoryError`) and find the dominant retained objects.

**Prevent recurrence.** Set `-Xmx` explicitly relative to the runner RAM rather than relying on defaults.

Bound parallelism so concurrent JVMs do not oversubscribe memory.

Profile heap usage so growth is caught before it OOMs in CI.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-heap-space-oom

### Java "OutOfMemoryError: Metaspace" in CI, Fix Class Metadata Limits
<!-- slug: jvm-metaspace-oom -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-metaspace-oom

**Symptom.** A build or test run fails with `java.lang.OutOfMemoryError: Metaspace`. Raising `-Xmx` does not help, because Metaspace is separate from the Java heap.

JVM output:
```
java.lang.OutOfMemoryError: Metaspace
    at java.base/java.lang.ClassLoader.defineClass1(Native Method)
    at java.base/java.lang.ClassLoader.defineClass(ClassLoader.java:1027)
```

**Likely causes**
- **MaxMetaspaceSize too low for the class count**: Large frameworks, many annotation processors, and big test suites load tens of thousands of classes. A capped `-XX:MaxMetaspaceSize` smaller than that fills up.
- **Classloader leak in a long-lived JVM**: A reused daemon or app server that repeatedly loads classes without unloading old classloaders leaks Metaspace until it is exhausted.

**Durable fix**

*Raise or unbound MaxMetaspaceSize*

Increase the Metaspace cap (it is separate from heap).

Terminal:
```
java -XX:MaxMetaspaceSize=512m -jar app.jar
# Gradle daemon (gradle.properties):
# org.gradle.jvmargs=-Xmx2g -XX:MaxMetaspaceSize=1g
```

*Reduce class-loading pressure*

1. Use a fresh JVM per build in CI (`--no-daemon`) so Metaspace does not accumulate.
2. Lower test fork parallelism so fewer JVMs load the full class set at once.
3. Investigate classloader leaks if a long-lived JVM is involved.

**Prevent recurrence.** Set `MaxMetaspaceSize` generously when many classes load, or leave it unbounded with enough native RAM.

Prefer fresh JVMs (`--no-daemon`) in ephemeral CI.

Watch for classloader leaks in reused processes.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-metaspace-oom

### Java "GC overhead limit exceeded" in CI, Fix Thrashing GC
<!-- slug: jvm-gc-overhead-limit-exceeded -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-gc-overhead-limit-exceeded

**Symptom.** A long-running test or build slows to a crawl and then fails with `java.lang.OutOfMemoryError: GC overhead limit exceeded`. CPU is pegged on GC threads just before the failure.

JVM output:
```
Exception in thread "main" java.lang.OutOfMemoryError: GC overhead limit exceeded
    at java.base/java.util.HashMap.resize(HashMap.java:704)
```

**Likely causes**
- **Heap too small for the live set**: When the live data nearly fills the heap, GC runs constantly but frees almost nothing. The overhead guard trips before a hard heap-space OOM.
- **Memory leak slowly filling the heap**: A growing retained set (caches, accumulating collections) pushes the heap toward full, and GC overhead climbs until the limit is exceeded.

**Durable fix**

*Increase the heap*

A larger `-Xmx` gives GC room to reclaim, ending the thrashing, assuming there is no leak.

Terminal:
```
java -Xmx4g -jar app.jar
mvn -B test -DargLine="-Xmx2g"
```

*Find and fix the retention*

If raising heap only delays the failure, capture a heap dump and locate what is being retained.

Terminal:
```
java -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=./oom.hprof -jar app.jar
# analyze oom.hprof with Eclipse MAT or VisualVM
```

> You can disable the guard with `-XX:-UseGCOverheadLimit`, but that just converts the failure into a slower hard OOM, fix the heap size or the leak instead.

**Prevent recurrence.** Size `-Xmx` so the live set leaves comfortable headroom for GC.

Profile for leaks when GC overhead climbs over time.

Avoid unbounded in-memory accumulation in long-running steps.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-gc-overhead-limit-exceeded

### Java Process Exit Code 137 (OOM-Killed) in CI, Heap vs Container Limit
<!-- slug: jvm-exit-code-137-oom-kill -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-exit-code-137-oom-kill

**Symptom.** A Java step dies with exit code 137 and often just `Killed`, with no Java stack trace, SIGKILL cannot be caught. It happens even when `-Xmx` seems modest, because non-heap memory also counts toward the container limit.

CI log:
```
Killed
Error: Process completed with exit code 137.
```

**Likely causes**
- **Total RSS exceeded the container/runner limit**: The JVM’s real memory is heap PLUS Metaspace, thread stacks, code cache, and direct/off-heap buffers. A heap that fits can still push total RSS over the container cap and get OOM-killed.
- **Heap not aware of the container limit**: On an old JVM, or with a fixed `-Xmx` larger than the container, the JVM grabs more than the cgroup allows and the kernel kills it.

**Durable fix**

*Cap heap below the container limit*

Leave headroom for non-heap memory. A common rule is heap <= ~75% of the container limit.

Terminal:
```
# explicit cap
java -Xmx1500m -jar app.jar   # in a 2 GB container
# or let the JVM read the cgroup limit
java -XX:MaxRAMPercentage=75 -jar app.jar
```

*Account for all memory regions*

1. Add headroom for Metaspace, thread stacks, and direct buffers beyond `-Xmx`.
2. Reduce concurrent JVMs (test forks, Gradle workers) so they do not sum past the limit.
3. Use a larger runner/container for genuinely memory-heavy builds.

**Prevent recurrence.** Size heap to a percentage of the container limit with `-XX:MaxRAMPercentage`.

Account for non-heap memory when sizing, not just `-Xmx`.

Right-size the runner for memory-heavy Java builds.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-exit-code-137-oom-kill

### Java "unable to create new native thread" / OOM Thread in CI
<!-- slug: jvm-unable-to-create-native-thread -->
Area: java-jvm · class: memory · Source: https://latchkey.dev/learn/java-jvm/jvm-unable-to-create-native-thread

**Symptom.** The application or test framework fails with `java.lang.OutOfMemoryError: unable to create new native thread`, typically after spawning many threads (thread pools, parallel tests, connection pools).

JVM output:
```
java.lang.OutOfMemoryError: unable to create new native thread
    at java.base/java.lang.Thread.start0(Native Method)
    at java.base/java.lang.Thread.start(Thread.java:809)
```

**Likely causes**
- **OS thread/process limit reached**: The container or user hit `ulimit -u` (max processes/threads) or a cgroup pids limit. The OS denies new threads regardless of free RAM.
- **Native memory exhausted by thread stacks**: Each thread reserves stack memory (default ~1 MB). Thousands of threads, or a large `-Xss`, exhaust native memory so no more can be created.

**Durable fix**

*Raise the OS thread/process limit*

Increase the ulimit (and cgroup pids limit if containerized) so the OS allows more threads.

Terminal:
```
ulimit -u            # current limit
ulimit -u 8192       # raise for this shell/job
# container: set pids limit appropriately (e.g. docker --pids-limit)
```

*Reduce thread usage and stack size*

1. Bound thread pools instead of unbounded `newCachedThreadPool` growth.
2. Lower test parallelism so fewer threads run concurrently.
3. Reduce per-thread stack with `-Xss512k` if many threads are genuinely needed.

**Prevent recurrence.** Use bounded thread pools sized to the workload.

Set adequate `ulimit -u`/cgroup pids limits on runners.

Cap test/build parallelism so thread counts stay reasonable.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-unable-to-create-native-thread

### Jenkins Agent OutOfMemoryError / "Java heap space", Fix OOM
<!-- slug: jenkins-agent-oom-killed -->
Area: jenkins · class: memory · Source: https://latchkey.dev/learn/jenkins/jenkins-agent-oom-killed

**Symptom.** A build fails with `java.lang.OutOfMemoryError: Java heap space`, or a step is killed with exit code 137 (128+9, SIGKILL). It often happens during a memory-heavy compile, test, or container step and can vary run to run with load.

Jenkins console:
```
java.lang.OutOfMemoryError: Java heap space
	at java.base/java.util.Arrays.copyOf(Arrays.java:3537)
# or, when the OOM-killer steps in:
script returned exit code 137
```

**Likely causes**
- **Build tool heap too small for the workload**: Maven, Gradle, or a Node/JVM step uses default heap settings that are too small for a large module, generating an OutOfMemoryError.
- **Agent container memory limit too low**: A Kubernetes/Docker agent with a tight memory limit gets OOM-killed (exit 137) the moment the build’s total RSS exceeds the cap.

**Durable fix**

*Give the build tool more heap*

Raise the JVM heap for the specific tool rather than the whole agent.

Jenkinsfile:
```
withEnv(['MAVEN_OPTS=-Xmx2g', 'GRADLE_OPTS=-Xmx2g']) {
  sh './gradlew build'
}
```

> Latchkey self-healing detects OOM/exit-137 failures and retries the build on an agent with more memory.

*Raise the agent’s memory limit*

For container agents, increase the memory request/limit so the OOM-killer does not fire.

Pod template:
```
# Kubernetes pod template (container)
resources:
  requests: { memory: "2Gi" }
  limits:   { memory: "4Gi" }
```

*Reduce peak memory*

1. Lower test/build parallelism so fewer JVMs run at once.
2. Split a monolithic step into smaller stages.
3. Cap the Gradle daemon or disable it in CI to avoid retained heap.

**Prevent recurrence.** Set explicit, sufficient heap for build tools in CI.

Size agent containers (requests/limits) for the heaviest build.

Watch for exit 137 as a signal to add memory rather than retry blindly.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-agent-oom-killed

### Jenkins Controller "OutOfMemoryError", Fix Master Heap Exhaustion
<!-- slug: jenkins-controller-oom-heap -->
Area: jenkins · class: memory · Source: https://latchkey.dev/learn/jenkins/jenkins-controller-oom-heap

**Symptom.** The controller becomes sluggish or unresponsive; `jenkins.log` shows `java.lang.OutOfMemoryError: Java heap space` or `GC overhead limit exceeded`. Multiple builds and the UI are affected at once, distinguishing it from a per-agent OOM.

jenkins.log (controller):
```
java.lang.OutOfMemoryError: GC overhead limit exceeded
# in jenkins.log on the controller
WARNING: Caught unhandled exception while processing ... OutOfMemoryError
```

**Likely causes**
- **Controller heap too small for the workload**: Many concurrent pipelines, huge build logs, and large in-memory pipeline state can exhaust a controller `-Xmx` that was sized for a smaller instance.
- **A plugin or build leaking memory**: A leaking plugin, retained build records, or enormous console outputs accumulate on the heap until GC can no longer keep up.

**Durable fix**

*Increase controller heap*

Raise `-Xmx` (and set a matching `-Xms`) for the controller JVM, with enough OS memory to back it.

Controller config:
```
# /etc/default/jenkins or systemd drop-in
JAVA_OPTS="-Xms2g -Xmx4g -XX:+UseG1GC"
```

> Latchkey self-healing targets the runner layer; controller heap is operator-tuned, but transient agent-side OOMs it can retry automatically.

*Cut memory pressure*

1. Cap console log size and build retention (discard old builds).
2. Identify a leaking plugin via a heap dump and update or remove it.
3. Offload work to agents so the controller is not doing build compute.

**Prevent recurrence.** Size controller heap for peak concurrent pipelines and back it with real RAM.

Enforce build log/retention limits to bound heap growth.

Monitor controller heap and GC, and keep plugins updated.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-controller-oom-heap

### Jest "JavaScript heap out of memory" in CI (--maxWorkers)
<!-- slug: jest-heap-out-of-memory-ci-maxworkers -->
Area: test-runners · class: memory · Source: https://latchkey.dev/learn/test-runners/jest-heap-out-of-memory-ci-maxworkers

**Symptom.** The run dies with "FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory." There is often no assertion failure, a worker was OOM-killed, not a test failing.

jest:
```
<--- Last few GCs --->
[1234:0x5e0] Mark-Compact ... allocation failure

FATAL ERROR: Reached heap limit Allocation failed -
JavaScript heap out of memory
```

**Likely causes**
- **Too many workers for the RAM**: Jest defaults to one worker per core. A 16-vCPU runner spawns ~15 workers; if each loads a heavy module graph, total memory exceeds the limit.
- **A memory leak across tests**: Tests that retain large objects, never tear down servers, or accumulate listeners grow a worker's heap until V8 gives up.

**Durable fix**

*Cap the worker count in CI*

Fewer workers means lower peak memory, the most reliable fix on big runners.

Terminal:
```
# an absolute count or a fraction of cores
jest --maxWorkers=2
# or
jest --maxWorkers=50%
```

> On very constrained CI, `--runInBand` (one process) trades speed for the lowest footprint.

*Raise the Node heap and find leaks*

Terminal:
```
NODE_OPTIONS=--max-old-space-size=4096 jest --maxWorkers=2
# investigate retained memory
jest --detectLeaks --logHeapUsage
```

> Self-healing managed runners (Latchkey) auto-retry transient OOM-class failures, but a real leak will recur until the retained memory is fixed.

**Prevent recurrence.** Pin `--maxWorkers` in CI rather than inheriting the core count.

Tear down servers, timers, and listeners in `afterEach`/`afterAll`.

Size the runner for the suite's real memory footprint.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/jest-heap-out-of-memory-ci-maxworkers

### Playwright "Target page, context or browser has been closed"
<!-- slug: playwright-target-closed-in-ci -->
Area: test-runners · class: memory · Source: https://latchkey.dev/learn/test-runners/playwright-target-closed-in-ci

**Symptom.** An action fails with "Target page, context or browser has been closed." It can be intermittent, a fixture closed the page slightly before an in-flight action, or a renderer crash took the page down.

playwright:
```
Error: page.click: Target page, context or browser has been closed
    at CartPage.checkout (tests/cart.spec.ts:42:16)
```

**Likely causes**
- **Using the page after teardown**: A pending action or dangling listener runs after the fixture already closed the page or context, so the target is gone.
- **Browser crash or forced navigation**: A renderer OOM/crash, or a full-page navigation that replaced the context, invalidates the handle still in use.

**Durable fix**

*Await all actions before teardown*

Ensure every action and assertion is awaited so nothing runs after the test body resolves.

cart.spec.ts:
```
test('checkout', async ({ page }) => {
  await page.goto('/cart');
  await page.getByRole('button', { name: 'Checkout' }).click();
  await expect(page).toHaveURL(/\/success/);
});
```

*Investigate crashes with a trace*

1. Run with `--trace on` and check whether the browser crashed (renderer OOM) before the action.
2. If it crashed for memory, lower parallel `workers` or raise container memory/`--shm-size`.
3. Use per-test page/context fixtures, never a shared page that gets closed.

> A renderer OOM crash is mechanical and may clear when a self-healing managed runner (Latchkey) auto-retries with more memory; an un-awaited action is a real bug.

**Prevent recurrence.** Await every Playwright action and assertion.

Use per-test fixtures, not shared globals.

Size workers and container memory so the browser does not crash.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-target-closed-in-ci

### Cypress "the browser ... crashed", Shared Memory (/dev/shm) in CI
<!-- slug: cypress-browser-crashed-dev-shm -->
Area: test-runners · class: memory · Source: https://latchkey.dev/learn/test-runners/cypress-browser-crashed-dev-shm

**Symptom.** The run dies with "We detected that the Chromium Renderer process just crashed" and "The Test Runner unexpectedly exited." Remaining specs are skipped, an infrastructure crash, not an assertion failure.

cypress:
```
The Test Runner unexpectedly exited via a exit event with signal SIGTRAP

We detected that the Chromium Renderer process just crashed.

This is the equivalent to seeing the 'sad face' when Chrome dies.
```

**Likely causes**
- **Tiny container /dev/shm**: Docker defaults `/dev/shm` to 64 MB. Chromium relies on shared memory and crashes when it runs out on a constrained CI container.
- **Memory growth over a long spec**: Cypress keeps command snapshots for time-travel debugging; across hundreds of commands the renderer's memory climbs until it is killed.

**Durable fix**

*Give Chromium more shared memory*

Terminal:
```
# raise /dev/shm
docker run --shm-size=2g ...
# or tell Chromium not to use it (cypress.config.js setupNodeEvents)
launchOptions.args.push('--disable-dev-shm-usage');
```

*Reduce per-spec memory pressure*

cypress.config.js:
```
// cypress.config.js
module.exports = {
  numTestsKeptInMemory: 0,
  e2e: { experimentalMemoryManagement: true },
};
```

> A browser OOM crash is mechanical and often clears when a self-healing managed runner (Latchkey) auto-retries with more memory; splitting long specs also bounds peak memory.

**Prevent recurrence.** Run with `--shm-size` raised (or `--disable-dev-shm-usage`).

Set `experimentalMemoryManagement` and a low `numTestsKeptInMemory` in CI.

Split very long specs to cap per-spec memory growth.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/cypress-browser-crashed-dev-shm

### Kubernetes Pod "OOMKilled" (Exit 137), Fix Memory-Killed Pods
<!-- slug: k8s-oomkilled-pod -->
Area: kubernetes · class: memory · Source: https://latchkey.dev/learn/kubernetes/k8s-oomkilled-pod

**Symptom.** A container restarts with `Last State: Terminated, Reason: OOMKilled, Exit Code: 137`. It often pairs with CrashLoopBackOff as the pod is repeatedly killed and restarted when it hits its limit.

kubectl describe pod:
```
State:          Waiting   Reason: CrashLoopBackOff
Last State:     Terminated
  Reason:       OOMKilled
  Exit Code:    137
```

**Likely causes**
- **Memory limit set too low**: The container’s `resources.limits.memory` is below its real working set, so the kernel kills it as soon as usage crosses the cap, even if the node has free memory.
- **A memory leak or spike**: The application grows past its limit over time, or a single large request/batch spikes usage above the cap and triggers the kill.

**Durable fix**

*Confirm OOMKilled and measure real usage*

Verify the kill reason, then look at actual consumption before changing limits.

Terminal:
```
kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}'; echo
kubectl top pod <pod> --containers
```

*Right-size requests and limits*

Set the limit above the observed peak with headroom, and the request near the steady-state usage.

deployment.yaml:
```
resources:
  requests:
    memory: "512Mi"
  limits:
    memory: "1Gi"
```

> Raising the limit only fixes an under-sized container. If the app leaks memory, a higher limit just delays the kill, fix the leak too.

*Reduce in-app memory pressure*

1. For the JVM/Node, set the runtime heap relative to the container limit (e.g. `-XX:MaxRAMPercentage`, `--max-old-space-size`).
2. Stream or paginate large workloads instead of loading them fully in memory.
3. Split heavy work across more replicas rather than a bigger single pod.

**Prevent recurrence.** Set memory requests/limits from measured usage with headroom for peaks.

Align runtime heap settings (JVM/Node) to the container memory limit.

Alert on containers approaching their memory limit before they are killed.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-oomkilled-pod

### Nx "Daemon process terminated", Fix Daemon Crashes in CI
<!-- slug: nx-daemon-process-terminated -->
Area: monorepo-tools · class: memory · Source: https://latchkey.dev/learn/monorepo-tools/nx-daemon-process-terminated

**Symptom.** A command fails with "NX Daemon process terminated and closed the connection". It is intermittent, re-running the job, or disabling the daemon, frequently succeeds with no code change, which points at a transient/resource issue rather than a config bug.

Nx output:
```
NX   Daemon process terminated and closed the connection

Please rerun the command, which will restart the daemon.
If you get this error again, check for memory limits and stale lock files.
```

**Likely causes**
- **Daemon killed under memory pressure**: On a small runner the daemon process can be OOM-killed while building a large project graph, dropping the connection mid-command.
- **Stale daemon socket or lock**: A leftover socket/lock from a previous run (or a cached `.nx/` directory restored between jobs) can leave the daemon in a bad state.

**Durable fix**

*Reset and retry*

Clearing the daemon state and rerunning resolves most transient crashes.

Terminal:
```
nx reset
nx run-many -t build
```

*Disable the daemon in CI*

CI runs are short-lived, so the daemon’s caching benefit is small. Disabling it removes a whole class of flake.

Terminal:
```
export NX_DAEMON=false
nx affected -t build
```

> The daemon mainly speeds up repeated local commands. In ephemeral CI, `NX_DAEMON=false` trades a little speed for far fewer daemon-related failures.

*Give the runner more memory*

1. If the daemon is being OOM-killed, move the job to a larger runner.
2. Avoid caching `.nx/` across jobs if a stale graph is implicated.
3. On a self-healing runner, daemon OOM/termination can be retried automatically on a larger instance.

**Prevent recurrence.** Set `NX_DAEMON=false` in CI to avoid daemon lifecycle flake.

Size runners to fit the project-graph memory footprint of large workspaces.

Do not persist `.nx/` daemon state across unrelated jobs.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/nx-daemon-process-terminated

### Bazel "java.lang.OutOfMemoryError", Fix JVM Heap in CI
<!-- slug: bazel-out-of-memory -->
Area: monorepo-tools · class: memory · Source: https://latchkey.dev/learn/monorepo-tools/bazel-out-of-memory

**Symptom.** A build aborts with `java.lang.OutOfMemoryError: Java heap space` (or GC overhead limit exceeded) from the Bazel server. It tends to appear on big graphs or small runners and can be intermittent depending on what else is resident.

Bazel output:
```
FATAL: bazel crashed due to an internal error.
java.lang.OutOfMemoryError: Java heap space
  at com.google.devtools.build.lib.skyframe...
```

**Likely causes**
- **Heap too small for the graph**: Loading and analyzing a large package graph needs significant JVM heap. The default may be too small on a CI runner with limited memory.
- **Runner memory too low**: Even with a reasonable heap, a small runner cannot hold the Bazel server plus action processes, so the JVM is starved and OOMs.

**Durable fix**

*Raise the JVM heap for the Bazel server*

Give the server more startup heap via `--host_jvm_args` (persist it in .bazelrc).

.bazelrc:
```
# .bazelrc
startup --host_jvm_args=-Xmx6g
# or per invocation
bazel --host_jvm_args=-Xmx6g build //...
```

*Shrink the working set or use a bigger runner*

1. Build narrower target patterns instead of `//...` where possible.
2. Limit local action parallelism with `--jobs` to leave room for the JVM.
3. Move the job to a runner with more memory if the graph genuinely needs it.

> A Bazel-server OOM is a mechanical resource failure, on a self-healing runner it can be retried automatically on a larger instance rather than failing the pipeline.

**Prevent recurrence.** Set a `--host_jvm_args=-Xmx` appropriate to your graph size in .bazelrc.

Size CI runners to the memory footprint of large Bazel builds.

Prefer targeted builds over `//...` in hot CI paths.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/bazel-out-of-memory

### sbt "Test / fork" Forked JVM OOM / Crash in CI
<!-- slug: sbt-test-fork-oom -->
Area: more-languages · class: memory · Source: https://latchkey.dev/learn/more-languages/sbt-test-fork-oom

**Symptom.** Forked tests fail with "OutOfMemoryError" or a non-zero forked-JVM exit, even after raising `SBT_OPTS`. The tell is that increasing sbt heap had no effect, the forked test JVM has its own, smaller heap.

sbt output:
```
[error] Test run ... failed: java.lang.OutOfMemoryError: Java heap space
[error] Forked test harness exited with code 134
# raising SBT_OPTS did not help — the forked JVM has its own heap
```

**Likely causes**
- **Forked test JVM ignores SBT_OPTS**: A forked JVM does not inherit sbt’s `-Xmx`. Its heap is whatever `Test / javaOptions` sets (or the JVM default), so tuning sbt alone changes nothing.
- **Too many forks for the runner**: Parallel forked test JVMs each take a full heap. On a small runner their combined memory exceeds RAM and the OS kills one.

**Durable fix**

*Set the forked JVM heap explicitly*

Configure `Test / javaOptions` so the forked test JVM gets enough heap.

build.sbt:
```
// build.sbt
Test / fork := true
Test / javaOptions ++= Seq("-Xmx2g", "-XX:MaxMetaspaceSize=512m")
```

*Limit concurrent forks*

Reduce parallel test JVMs so their combined heap fits the runner.

build.sbt:
```
// build.sbt
Test / parallelExecution := false
// or cap forks:
concurrentRestrictions in Global := Seq(Tags.limit(Tags.ForkedTestGroup, 2))
```

**Prevent recurrence.** Set `Test / javaOptions` for forked-test memory, not just `SBT_OPTS`.

Cap concurrent forks to fit the runner’s RAM.

Use a higher-memory runner for heavy forked test suites.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/sbt-test-fork-oom

### sbt "OutOfMemoryError" in CI
<!-- slug: sbt-outofmemoryerror -->
Area: more-languages · class: memory · Source: https://latchkey.dev/learn/more-languages/sbt-outofmemoryerror

**Symptom.** The build fails with "java.lang.OutOfMemoryError: Java heap space" or "Metaspace", sometimes after a long compile. It may pass on a larger runner or with more heap, confirming it is a resource limit, not a code error.

sbt output:
```
[error] java.lang.OutOfMemoryError: Java heap space
[error] Use 'last' for the full log.
# or
java.lang.OutOfMemoryError: Metaspace
```

**Likely causes**
- **sbt JVM heap/metaspace too small**: sbt launches a JVM with a default heap that is too small for a large Scala compile, so it exhausts heap or metaspace mid-build.
- **Runner has too little memory**: On a small runner, even a tuned heap can be starved by the OS and other processes, leading to OOM under load.

**Durable fix**

*Raise the sbt JVM memory*

Give sbt a larger heap and metaspace via JVM options.

Terminal:
```
export SBT_OPTS="-Xmx4g -XX:MaxMetaspaceSize=1g -XX:+UseG1GC"
sbt compile
# or per-invocation:
sbt -J-Xmx4g compile
```

*Pin memory in .jvmopts*

Commit a `.jvmopts` so every runner uses the same memory settings.

.jvmopts:
```
# .jvmopts
-Xmx4g
-XX:MaxMetaspaceSize=1g
```

*Use a larger runner if heap tuning is not enough*

1. Confirm the runner has more RAM than your configured `-Xmx`.
2. Move large compiles to a higher-memory runner.
3. Split very large modules so each compile needs less heap.

**Prevent recurrence.** Set `SBT_OPTS`/`.jvmopts` heap and metaspace for your build size.

Run memory-heavy Scala builds on adequately sized runners.

Cache compilation output to avoid recompiling the whole project.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/sbt-outofmemoryerror

### Vitest / Jest Out of Memory (SIGKILL / exit 137), Fix Test OOM in CI
<!-- slug: vitest-jest-oom-sigkill -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/vitest-jest-oom-sigkill

**Symptom.** A test job dies with `JavaScript heap out of memory` (V8 hitting its own ceiling) or is SIGKILLed with exit 137 (the OS OOM killer). The failing test is often not the cause, total memory across workers is.

Test output:
```
FATAL ERROR: Reached heap limit Allocation failed -
JavaScript heap out of memory
# or, from the OS:
Killed
##[error]Process completed with exit code 137.
```

**Likely causes**
- **Too many parallel workers for the runner**: By default the runner spawns workers per CPU. On a memory-constrained runner, the sum of all worker heaps exceeds available RAM and the OS kills the process (exit 137).
- **Leaked memory or open handles in tests**: Tests that never close servers, timers, or DB connections, or accumulate large fixtures, grow memory across the run until V8 or the OS aborts it.
- **A genuinely heap-heavy suite**: Large snapshots, big in-memory data, or heavy module graphs can cross V8’s default heap ceiling, producing the fatal heap error.

**Durable fix**

*Limit workers and raise the heap modestly*

Reduce parallelism so total memory fits, and lift the V8 limit if a single worker needs it.

Terminal:
```
# Vitest
vitest run --pool=threads --poolOptions.threads.maxThreads=2
# Jest
jest --maxWorkers=2 --workerIdleMemoryLimit=512MB
# raise per-process heap if needed
NODE_OPTIONS=--max-old-space-size=2048 npm test
```

> Keep the per-process heap limit well below total runner memory divided by the worker count, or you trade a heap error for an OOM kill (exit 137).

*Find and fix leaks*

1. Run Jest with `--detectOpenHandles` to surface unclosed resources.
2. Tear down servers, timers, and connections in afterEach/afterAll.
3. Shard large suites across jobs instead of one giant run.

**Prevent recurrence.** Set worker count relative to runner memory.

Close all handles in test teardown.

Shard heavy test suites in CI.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/vitest-jest-oom-sigkill

### npm "signal SIGKILL" / exit 137 in a Script, Fix Killed npm Step in CI
<!-- slug: npm-test-signal-sigkill -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/npm-test-signal-sigkill

**Symptom.** An `npm run <script>` step ends with npm reporting `signal SIGKILL` and the job exits 137. Nothing in your script logged an error; the process was terminated externally, typically by the OOM killer or a memory-limited container.

npm output:
```
> app@1.0.0 build
> next build

npm error path /app
npm error command failed
npm error signal SIGKILL
npm error command sh -c next build
##[error]Process completed with exit code 137.
```

**Likely causes**
- **Out-of-memory kill by the OS or container**: SIGKILL + exit 137 in CI is the classic OOM signature: the process exceeded the runner or container memory limit and the kernel killed it. npm just reports the signal.
- **A container memory limit lower than the build needs**: A `--memory` cap on the build container (or a small runner) is exceeded by a heavy build/test, triggering the cgroup OOM killer.

**Durable fix**

*Give the step more memory or use less*

Raise the runner/container memory, or reduce the build’s peak usage.

Terminal:
```
# raise container memory (example)
docker run --memory=4g ...
# or reduce build memory pressure
NODE_OPTIONS=--max-old-space-size=3072 npm run build
```

> Keep the V8 heap limit below the container/runner memory cap. A heap limit above the cap just guarantees the OOM kill you are trying to avoid.

*Confirm it is memory, then trim*

1. Treat SIGKILL/137 as OOM until proven otherwise; check runner memory graphs.
2. Lower bundler/test parallelism and disable CI source maps if not needed.
3. Split a monolithic build/test into smaller steps.

**Prevent recurrence.** Size runners/containers for peak build memory.

Cap the V8 heap below the memory limit.

Reduce parallelism and split heavy steps.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-test-signal-sigkill

### Node "Segmentation fault" During Build/Test, Fix Crashing Native Code in CI
<!-- slug: node-segfault-build -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/node-segfault-build

**Symptom.** A build or test step dies with just `Segmentation fault` (sometimes "Segmentation fault (core dumped)") and a non-zero exit, with little JS stack. It can be intermittent under memory pressure or consistent for a specific native module.

CI output:
```
> jest

Segmentation fault (core dumped)
# exit code 139 (128 + SIGSEGV 11)
```

**Likely causes**
- **A native addon built against a different Node ABI**: A prebuilt or cached native module compiled for a different Node version/arch can crash the process when loaded under the runner’s Node.
- **Memory pressure or a corrupt binary**: A low-memory runner, or a truncated/corrupt native binary from a flaky download or restored cache, can trigger a segfault during execution.

**Durable fix**

*Rebuild natives and clear caches*

Reinstall and rebuild native modules against the active Node, on a clean cache.

Terminal:
```
rm -rf node_modules
npm cache clean --force
npm ci
npm rebuild        # rebuild native addons for this Node/arch
```

> If it only segfaults under load, give the runner more memory or lower test parallelism, memory pressure can manifest as SIGSEGV.

*Match Node and reduce pressure*

1. Pin the runner Node to the version the native modules were built for.
2. Lower parallelism (e.g. Jest `--maxWorkers=2`) or raise runner memory.
3. Bust the node_modules/native cache if it predates a Node upgrade.

**Prevent recurrence.** Rebuild native modules when the Node version changes.

Cache native modules keyed on Node version + platform.

Give memory-heavy builds/tests enough RAM and modest parallelism.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-segfault-build

### Node "FATAL ERROR: … Allocation failed" in CI, Tune V8 Memory for the Runner
<!-- slug: node-ci-fatal-allocation-failed -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/node-ci-fatal-allocation-failed

**Symptom.** A CI build or test run aborts with `FATAL ERROR: ... Allocation failed - JavaScript heap out of memory` (or a process-out-of-memory abort). It passes on a beefier machine but fails on the smaller CI runner, a memory-fit problem specific to the runner.

CI output:
```
<--- Last few GCs --->
[1:0x...]  Mark-Compact ... allocation failure
FATAL ERROR: MarkCompactCollector: young object promotion failed
Allocation failed - JavaScript heap out of memory
```

**Likely causes**
- **The CI runner has less memory than the build needs**: A build/test that fits on a developer machine exceeds a small CI runner’s memory, and V8 cannot allocate, aborting fatally.
- **Defaults not tuned for a high-allocation workload**: Workloads that churn many short-lived objects thrash the young generation; the default semi-space and heap sizes are not tuned for the runner, so GC cannot keep up.

**Durable fix**

*Tune V8 for the runner’s memory*

Set the old-space heap below runner RAM and enlarge the semi-space for high-allocation builds.

Terminal / workflow:
```
# fit heap under runner memory; widen young-gen for churn-heavy builds
NODE_OPTIONS="--max-old-space-size=3072 --max-semi-space-size=64" npm run build
# in a workflow:
env:
  NODE_OPTIONS: --max-old-space-size=3072 --max-semi-space-size=64
```

> Keep `--max-old-space-size` comfortably below total runner RAM or you trade a V8 fatal error for an OS OOM kill (exit 137). Raising `--max-semi-space-size` helps allocation-churn workloads but uses more memory.

*Cut peak memory and/or size up the runner*

1. Lower test parallelism and disable CI source maps.
2. Split a giant build into smaller workspace builds.
3. Move to a runner with more RAM if the workload genuinely needs it.

**Prevent recurrence.** Set NODE_OPTIONS memory flags relative to the runner’s RAM.

Right-size the CI runner for the heaviest build/test.

Track build memory so growth is caught before it fails CI.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-ci-fatal-allocation-failed

### Node.js worker_threads Out of Memory, Fix Worker Heap Crash in CI
<!-- slug: worker-threads-oom -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/worker-threads-oom

**Symptom.** A job using worker_threads (or a tool that spawns workers, like some test runners and bundlers) crashes with a worker-side heap-out-of-memory or `ERR_WORKER_OUT_OF_MEMORY`. The parent process did not hit its own limit; the worker did.

Node output:
```
<--- Last few GCs --->
FATAL ERROR: Reached heap limit Allocation failed -
JavaScript heap out of memory
Error [ERR_WORKER_OUT_OF_MEMORY]: Worker terminated due to reaching
memory limit: JS heap out of memory
```

**Likely causes**
- **The worker has its own heap limit**: Setting `--max-old-space-size` on the parent does not raise the worker’s limit. A worker created with a low `resourceLimits.maxOldGenerationSizeMb` (or the default) hits its own ceiling.
- **Too many concurrent workers for the runner**: Spawning many workers in parallel multiplies heap usage; collectively they exceed the runner’s physical memory and one is OOM-terminated.

**Durable fix**

*Raise the worker’s own limit*

Set `resourceLimits` when creating the Worker, or pass execArgv to the worker.

JavaScript:
```
new Worker('./task.js', {
  resourceLimits: { maxOldGenerationSizeMb: 2048 },
})
```

> Keep the per-worker limit times the number of concurrent workers comfortably under the runner’s total RAM, or you trade a worker OOM for an OS OOM kill.

*Reduce concurrency and peak memory*

1. Lower the number of workers a pool spawns at once.
2. Stream or chunk large inputs instead of holding everything in the worker heap.
3. Use a runner with more RAM if the workload genuinely needs it.

**Prevent recurrence.** Size worker resourceLimits relative to runner memory.

Cap worker-pool concurrency in CI.

Process large data in chunks rather than all at once.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/worker-threads-oom

### Node.js ERR_WORKER_OUT_OF_MEMORY, Fix Worker Terminated by Memory Limit
<!-- slug: node-err-worker-out-of-memory -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/node-err-worker-out-of-memory

**Symptom.** The main thread catches an error event with code `ERR_WORKER_OUT_OF_MEMORY` and a message that the worker was terminated for reaching its memory limit. The parent process itself never crashed, a `resourceLimits.maxOldGenerationSizeMb` you set (or the default) was too small for the worker’s workload.

Node output:
```
Error [ERR_WORKER_OUT_OF_MEMORY]: Worker terminated due to reaching
memory limit: JS heap out of memory
    at [kOnExit] (node:internal/worker)
    at Worker.<computed>.onexit (node:internal/worker)
    code: 'ERR_WORKER_OUT_OF_MEMORY'
```

**Likely causes**
- **resourceLimits set too low for the worker**: A Worker created with a small `maxOldGenerationSizeMb` hits that ceiling and is terminated, surfacing this code to the parent, even though the parent had plenty of headroom.
- **The implicit per-worker default is too small**: Without explicit `resourceLimits`, a worker still has a finite heap. A memory-heavy task (parsing, image work, large buffers) can exceed it.

**Durable fix**

*Raise the worker’s resourceLimits*

Give the Worker an explicit, larger old-generation ceiling.

JavaScript:
```
const { Worker } = require('node:worker_threads')
new Worker('./task.js', {
  resourceLimits: { maxOldGenerationSizeMb: 2048 },
})
```

> Keep per-worker-limit × concurrent-workers comfortably under the runner’s RAM, or you swap an ERR_WORKER_OUT_OF_MEMORY for an OS OOM kill (exit 137).

*Shrink the worker’s footprint*

1. Stream or chunk large inputs instead of materializing them in the worker heap.
2. Lower the number of workers running at once.
3. Move the limit into the worker’s own `execArgv` (`--max-old-space-size`) if you spawn it that way.

**Prevent recurrence.** Set worker `resourceLimits` deliberately, sized to the runner.

Cap worker-pool concurrency in CI.

Process large data incrementally inside workers.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-err-worker-out-of-memory

### Node.js "EMFILE: too many open files", Fix the File-Descriptor Limit
<!-- slug: node-emfile-too-many-open-files -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/node-emfile-too-many-open-files

**Symptom.** A build, lint, or test run aborts with `EMFILE: too many open files`, often pointing at a file read or a watcher. It can be intermittent depending on how many handles are open at the peak, and is environment-specific to the runner’s ulimit.

Node output:
```
Error: EMFILE: too many open files, open '/app/node_modules/.../index.js'
    at Object.openSync (node:fs:603:3)
  errno: -24,
  code: 'EMFILE',
  syscall: 'open'
```

**Likely causes**
- **The descriptor limit is too low for the workload**: Containers and CI runners often ship a modest `ulimit -n` (e.g. 1024). A large monorepo build or a recursive watcher opens more handles than that at peak.
- **Too many files opened concurrently**: Code that fans out unbounded `fs` reads (e.g. `Promise.all` over thousands of files) holds many descriptors open simultaneously, crossing the limit even when it is reasonable.

**Durable fix**

*Raise the open-file limit*

Increase `nofile` for the job. On most runners you can raise the soft limit toward the hard limit in the step.

Terminal:
```
ulimit -n 65535
node build.mjs
```

> If the hard limit blocks you, raise it at the container/host level (e.g. Docker `--ulimit nofile=65535:65535`).

*Bound the concurrency of file operations*

1. Replace unbounded `Promise.all` over files with a concurrency-limited queue.
2. Increase the watcher’s polling/ignore config so it does not watch `node_modules`.
3. Use `graceful-fs` if a dependency floods descriptors and you cannot raise the limit.

**Prevent recurrence.** Set a generous `ulimit -n` in CI for build/test steps.

Cap concurrent file reads with a queue rather than fanning out unbounded.

Exclude `node_modules` from file watchers.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-emfile-too-many-open-files

### Node.js "ENOMEM: not enough memory" / "Cannot allocate memory" in CI
<!-- slug: node-enomem-cannot-allocate -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/node-enomem-cannot-allocate

**Symptom.** A step fails with `ENOMEM` or `spawn ENOMEM`, sometimes while forking a worker or child process rather than during your own allocation. It is environment-specific, the same code passes on a runner with more memory.

Node output:
```
Error: spawn ENOMEM
    at ChildProcess.spawn (node:internal/child_process:421:11)
  errno: -12,
  code: 'ENOMEM',
  syscall: 'spawn'
```

**Likely causes**
- **The runner is out of physical memory**: A memory-hungry build plus parallel test workers exhausts the runner’s RAM. The next allocation (or fork, which briefly needs to copy the address space) is refused with `ENOMEM`.
- **Forking many child processes**: Spawning a worker per CPU on a constrained runner can momentarily require more memory than is free, so `spawn` itself fails with `ENOMEM` even if steady-state usage would fit.

**Durable fix**

*Reduce peak memory and parallelism*

Lower worker counts so fewer processes are resident at once, and cap the V8 heap so a single process cannot balloon.

Terminal:
```
# fewer workers
jest --maxWorkers=2
# bound the heap
NODE_OPTIONS=--max-old-space-size=2048 npm run build
```

*Use a runner with more memory*

1. Move the job to a larger runner class when the workload genuinely needs it.
2. Add swap on self-hosted runners as a cushion against spikes.
3. Split a giant build into smaller steps that each fit in memory.

**Prevent recurrence.** Size the runner to the build’s real memory needs.

Limit test/worker parallelism on constrained runners.

Cap the V8 heap below available memory so one process can’t exhaust the box.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-enomem-cannot-allocate

### Node.js "JavaScript heap out of memory" in CI, Fix FATAL Heap Errors
<!-- slug: node-js-heap-out-of-memory -->
Area: node-js · class: memory · Source: https://latchkey.dev/learn/node-js/node-js-heap-out-of-memory

**Symptom.** The process aborts with a `FATAL ERROR` mentioning the heap limit, often after a long build. If the OS OOM killer gets there first you may instead see exit code 137 with just `Killed`.

Build output:
```
<--- Last few GCs --->
FATAL ERROR: Reached heap limit Allocation failed -
JavaScript heap out of memory
 1: 0xb... node::Abort()
```

**Likely causes**
- **Default V8 heap limit is too low for the build**: Bundlers and the TypeScript compiler can hold large graphs in memory. On a default heap, a big project crosses the limit and V8 aborts.
- **The runner itself is low on memory**: Raising the heap limit above the physical memory just moves the failure to the OS OOM killer (exit 137). The heap limit and the runner memory must both be sufficient.

**Durable fix**

*Raise the V8 heap limit*

Set `--max-old-space-size` (in MB) below the runner’s available memory.

Terminal / workflow:
```
# one-off
NODE_OPTIONS=--max-old-space-size=4096 npm run build

# in a workflow
env:
  NODE_OPTIONS: --max-old-space-size=4096
```

> Keep the heap limit a comfortable margin below total runner memory, or you will trade a heap error for an OOM kill (exit 137).

*Reduce peak memory*

1. Lower test parallelism (Jest `--maxWorkers=2`).
2. Disable or reduce source maps in CI builds.
3. Split a giant build into smaller package/workspace builds.

**Prevent recurrence.** Set `NODE_OPTIONS` heap limit relative to runner memory in CI.

Use a runner with enough RAM for the build.

Track build memory so growth is caught early.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-js-heap-out-of-memory

### PHP CLI "Allowed memory size exhausted", Raise memory_limit in CI
<!-- slug: php-cli-memory-limit-exhausted -->
Area: php · class: memory · Source: https://latchkey.dev/learn/php/php-cli-memory-limit-exhausted

**Symptom.** A `php bin/...` command dies partway with "Allowed memory size of N bytes exhausted (tried to allocate …)". The same command may pass locally where the CLI `memory_limit` is higher or `-1`.

PHP error:
```
PHP Fatal error:  Allowed memory size of 134217728 bytes exhausted (tried to
allocate 4096 bytes) in /app/src/Importer.php on line 88
```

**Likely causes**
- **CLI memory_limit too low for the workload**: The runner’s `php.ini` sets a finite CLI `memory_limit` (e.g. 128M). A bulk import, large dataset, or in-memory accumulation exceeds it.
- **Unbounded growth in the command**: Loading an entire result set, building a giant array, or not freeing objects in a loop makes memory climb until it hits the limit.

**Durable fix**

*Raise the limit for that command*

Pass a higher (or unlimited) limit to the specific CLI invocation.

Terminal:
```
php -d memory_limit=512M bin/console app:import
# or unlimited for a one-off batch job
php -d memory_limit=-1 bin/console app:import
```

*Set a CLI default in the runner config*

If many commands need headroom, raise the CLI `memory_limit` once.

php.ini:
```
# php.ini (CLI SAPI)
memory_limit = 512M
```

*Reduce memory use in the command*

1. Stream/batch large datasets instead of loading everything at once.
2. Free large objects and detach ORM entities inside loops.
3. Profile with `memory_get_peak_usage()` to find the spike.

> Raising the limit unblocks CI immediately, but unbounded growth is a code issue, batch the work so memory stays flat for large inputs.

**Prevent recurrence.** Set a sensible CLI `memory_limit` in the runner image.

Batch/stream large data instead of buffering it all in memory.

Add `-d memory_limit` to known heavy CLI steps in CI.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/php-cli-memory-limit-exhausted

### Composer "Allowed memory size exhausted", Fix OOM in CI
<!-- slug: composer-allowed-memory-exhausted -->
Area: php · class: memory · Source: https://latchkey.dev/learn/php/composer-allowed-memory-exhausted

**Symptom.** `composer update` (resolution is the heaviest step) dies with "Allowed memory size of N bytes exhausted". The same command may pass locally where PHP’s CLI `memory_limit` is higher or unlimited.

composer output:
```
PHP Fatal error:  Allowed memory size of 1610612736 bytes exhausted (tried to
allocate 20480 bytes) in phar:///usr/bin/composer/src/Composer/DependencyResolver/...
on line 215
```

**Likely causes**
- **PHP memory_limit too low for resolution**: The dependency solver builds a large in-memory graph. A CLI `memory_limit` of 128M, 1.5G can be exceeded on big projects.
- **Running update instead of install in CI**: `composer update` re-resolves everything (memory-heavy); `composer install` replays the lockfile and uses far less.

**Durable fix**

*Remove the limit for Composer*

Composer respects `COMPOSER_MEMORY_LIMIT`; setting it to `-1` disables PHP’s limit for that process only.

Terminal:
```
COMPOSER_MEMORY_LIMIT=-1 composer update --no-interaction
```

*Raise PHP’s CLI memory_limit*

Alternatively pass a higher limit to the PHP that runs Composer.

Terminal:
```
php -d memory_limit=-1 /usr/bin/composer update --no-interaction
```

*Install from the lockfile instead of updating*

CI should replay the lock, which needs much less memory than re-resolving.

Terminal:
```
composer install --no-interaction --prefer-dist
```

> Use `composer update` locally and commit the lock; CI then runs `composer install`, sidestepping the heavy resolution entirely.

**Prevent recurrence.** Set `COMPOSER_MEMORY_LIMIT=-1` in CI for any `composer update` step.

Run `composer install` (lockfile replay) in CI rather than `update`.

Give CI runners enough RAM for large dependency graphs.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/composer-allowed-memory-exhausted

### PHPUnit "Allowed memory size exhausted", Fix OOM in Tests
<!-- slug: phpunit-allowed-memory-exhausted -->
Area: php · class: memory · Source: https://latchkey.dev/learn/php/phpunit-allowed-memory-exhausted

**Symptom.** A PHPUnit run dies partway with "Allowed memory size of N bytes exhausted", often during a large data-provider test or with coverage enabled. The same suite may pass locally where `memory_limit` is higher.

PHPUnit output:
```
PHP Fatal error:  Allowed memory size of 134217728 bytes exhausted (tried to
allocate 20480 bytes) in /app/vendor/phpunit/phpunit/src/Framework/TestResult.php
on line 700
```

**Likely causes**
- **memory_limit too low for the suite**: Code coverage, large fixtures, or big data providers can push memory past a 128M default, especially in CI.
- **A memory leak across tests**: Static caches, unclosed resources, or growing global state accumulate across the run, so memory climbs until it exhausts the limit.

**Durable fix**

*Raise the memory limit for the run*

Terminal:
```
php -d memory_limit=-1 vendor/bin/phpunit
# or a finite ceiling
php -d memory_limit=1G vendor/bin/phpunit
```

*Reduce per-run overhead*

1. Run coverage in a separate job; coverage (Xdebug/PCOV) is memory-heavy.
2. Split a huge suite into shards/testsuites run in parallel.
3. Free large fixtures in `tearDown()` and avoid unbounded static caches.

*Hunt the leak if memory grows over time*

If memory climbs steadily rather than spiking once, a leak is more likely than a low limit.

> Raising the limit hides a real leak. If usage grows monotonically across tests, find and fix the accumulating state instead of only bumping `memory_limit`.

**Prevent recurrence.** Set a sufficient `memory_limit` for the test job (or `-1` in CI).

Run coverage separately from the plain test pass.

Clean up fixtures and static state in `tearDown()`.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/phpunit-allowed-memory-exhausted

### Python "numpy.core._exceptions._ArrayMemoryError" in CI
<!-- slug: py-numpy-array-memory-error-alloc -->
Area: python · class: memory · Source: https://latchkey.dev/learn/python/py-numpy-array-memory-error-alloc

**Symptom.** A NumPy operation aborts with `numpy.core._exceptions._ArrayMemoryError: Unable to allocate X GiB for an array with shape (...) and data type Y`. It is reproducible for the same input size and tied to the runner’s memory, not the network.

Python traceback:
```
numpy.core._exceptions._ArrayMemoryError: Unable to allocate 11.2 GiB for an
array with shape (40000, 40000) and data type float64
```

**Likely causes**
- **Allocation exceeds runner memory**: The requested array is larger than the runner’s RAM. A 40000×40000 float64 array is ~12 GiB, far beyond a standard CI box.
- **Oversized dtype or accidental broadcast**: Using float64 where float32 suffices, or an unintended broadcast/outer product, can multiply the needed memory several-fold.

**Durable fix**

*Reduce the allocation*

Use a smaller dtype, chunk the work, or operate in place to cut peak memory.

Python:
```
import numpy as np
a = np.zeros((40000, 40000), dtype=np.float32)  # half the memory of float64
# or process in chunks instead of one giant array
```

*Run on a larger runner for genuine workloads*

1. If the size is legitimate, use a higher-memory runner.
2. Otherwise cap test fixture sizes so CI does not allocate production-scale arrays.
3. Profile peak memory to find accidental broadcasts.

**Prevent recurrence.** Use the smallest sufficient dtype (float32/int32) for large arrays.

Keep CI fixtures small; do not allocate production-scale arrays in tests.

Chunk large computations instead of building one contiguous buffer.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-numpy-array-memory-error-alloc

### Python "MemoryError" During Tests in CI
<!-- slug: py-test-memoryerror-oom -->
Area: python · class: memory · Source: https://latchkey.dev/learn/python/py-test-memoryerror-oom

**Symptom.** Tests fail with `MemoryError`, or the run is killed abruptly with no traceback (the OOM killer). It often appears only in CI, where the runner has less RAM than a developer machine.

pytest output:
```
tests/test_pipeline.py::test_large_join
    result = pd.concat(frames)  # accumulates every frame
MemoryError
```

**Likely causes**
- **A single test allocates too much**: Loading a large dataset, building a huge structure, or concatenating many frames in one test exceeds the runner’s memory.
- **Memory accumulates across tests**: A module-scoped fixture or a global cache that grows per test leaks memory through the suite until it runs out.

**Durable fix**

*Shrink fixtures and free memory*

Use small representative fixtures and release large objects between tests.

Python:
```
@pytest.fixture
def frame():
    df = make_small_frame()   # not the full production dataset
    yield df
    del df                    # release before the next test
```

*Isolate or right-size the run*

1. Run heavy tests in a separate, higher-memory job if the size is genuine.
2. Use function-scoped fixtures so large objects are not retained.
3. Reduce `-n` (xdist workers), each worker holds its own memory.

**Prevent recurrence.** Keep test fixtures small and representative, not production-scale.

Free large objects between tests; prefer function-scoped fixtures.

Right-size the runner (or worker count) for genuinely heavy suites.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-test-memoryerror-oom

### Python "OSError: [Errno 24] Too many open files" in CI
<!-- slug: py-oserror-too-many-open-files-emfile -->
Area: python · class: memory · Source: https://latchkey.dev/learn/python/py-oserror-too-many-open-files-emfile

**Symptom.** A long run, a test suite, or a high-concurrency task fails with `OSError: [Errno 24] Too many open files`. It often appears only after many iterations or under load, and may surface from sockets, temp files, or subprocess pipes.

Python traceback:
```
OSError: [Errno 24] Too many open files: 'data/chunk_4821.bin'
# or from sockets
OSError: [Errno 24] Too many open files
  File ".../http/client.py", line 941, in send
```

**Likely causes**
- **Leaked file or socket handles**: Files, sockets, or subprocess pipes opened without a `with` block (or never closed) accumulate until the descriptor table is exhausted.
- **ulimit -n too low for the workload**: The runner’s soft limit on open files (often 1024) is too small for genuinely high concurrency, so even leak-free code can exhaust it.

**Durable fix**

*Close handles with context managers*

Use `with` so files and sockets are closed deterministically, even on error.

Python:
```
with open(path, "rb") as f:
    data = f.read()
# requests: use a session and close it, or 'with requests.Session() as s:'
```

*Raise the descriptor limit*

Terminal:
```
ulimit -n 65535
python run.py
# inside Python (soft up to hard limit):
# import resource; resource.setrlimit(resource.RLIMIT_NOFILE, (65535, 65535))
```

> Raising the limit is a stopgap. If FDs keep climbing without bound, you have a leak, fix the close path, don’t just raise the ceiling.

*Find the leak*

1. Print `len(os.listdir("/proc/self/fd"))` periodically to confirm growth.
2. Audit code paths that open files/sockets without a `with` or explicit `close()`.
3. Cap parallelism (pool size, concurrent connections) to a sane bound.

**Prevent recurrence.** Always open files/sockets with context managers.

Bound concurrency and connection-pool sizes.

Raise `ulimit -n` for genuinely high-fan-out workloads.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-oserror-too-many-open-files-emfile

### Python "BlockingIOError: [Errno 11] Resource temporarily unavailable"
<!-- slug: py-blockingioerror-resource-temporarily-unavailable -->
Area: python · class: memory · Source: https://latchkey.dev/learn/python/py-blockingioerror-resource-temporarily-unavailable

**Symptom.** A program raises `BlockingIOError: [Errno 11] Resource temporarily unavailable`, frequently while writing to stdout/stderr, draining a subprocess pipe, or spawning threads. It can be intermittent and load-dependent.

Python traceback:
```
BlockingIOError: [Errno 11] Resource temporarily unavailable
  File ".../subprocess.py", line ..., in _readerthread
# or on heavy logging to a non-blocking stdout pipe
```

**Likely causes**
- **Full non-blocking pipe**: A subprocess writes faster than the parent reads, and the pipe is non-blocking, so the write returns EAGAIN instead of blocking. Common when capturing a chatty child’s output by hand.
- **Thread or process resource limit**: Hitting the max threads/processes (`ulimit -u`) or memory pressure can surface as EAGAIN when creating new OS resources.

**Durable fix**

*Let subprocess drain output for you*

Use `communicate()` (or `run(..., capture_output=True)`) instead of hand-rolling non-blocking reads from `Popen` pipes.

Python:
```
out = subprocess.run(cmd, capture_output=True, text=True)
# or for streaming:
proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, text=True)
out, _ = proc.communicate()
```

*Raise the process/thread limit*

Terminal:
```
ulimit -u 4096   # max user processes/threads
python run.py
```

> If you set non-blocking mode yourself, you must handle EAGAIN (retry after select/poll), it is expected, not an error.

**Prevent recurrence.** Drain subprocess output with `communicate()`/`run(capture_output=True)`.

Bound thread/process pools rather than spawning unbounded workers.

When using non-blocking FDs, handle EAGAIN via select/poll instead of treating it as fatal.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-blockingioerror-resource-temporarily-unavailable

### Composer "Allowed memory size exhausted" during install in CI
<!-- slug: composer-memory-limit-exhausted-install-ci -->
Area: php · class: memory · Source: https://latchkey.dev/learn/php/composer-memory-limit-exhausted-install-ci

**Symptom.** composer install or composer update aborts with "PHP Fatal error: Allowed memory size of N bytes exhausted" inside Composer’s solver. It is most common on composer update with a complex dependency tree.

composer:
```
PHP Fatal error:  Allowed memory size of 536870912 bytes exhausted
(tried to allocate 20480 bytes) in
phar:///usr/bin/composer/src/Composer/DependencyResolver/...
```

**Likely causes**
- **PHP memory_limit too low for the resolve**: The CLI memory_limit caps Composer below what a large dependency graph needs to resolve, so PHP aborts.
- **A heavy composer update on a big tree**: Full updates explore far more of the version space than installs, spiking memory on complex projects.

**Durable fix**

*Raise memory for the Composer process*

Composer documents running it with an unlimited memory_limit for the command.

Terminal:
```
COMPOSER_MEMORY_LIMIT=-1 composer update --no-interaction
# or
php -d memory_limit=-1 /usr/bin/composer install --no-interaction
```

> On Latchkey’s self-healing managed runners, a job killed by a transient memory spike is automatically retried; for a consistent OOM, raise COMPOSER_MEMORY_LIMIT or use a larger runner.

*Prefer install over update in CI*

Resolve once locally and use the committed lock in CI so the heavy solve does not run on every build.

Terminal:
```
composer install --no-interaction --prefer-dist
```

**Prevent recurrence.** Set COMPOSER_MEMORY_LIMIT=-1 for update steps in CI.

Run composer install (using the committed lock) in CI, not composer update.

Use a runner with enough memory for your dependency graph.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/composer-memory-limit-exhausted-install-ci

### PHP "Allowed memory size exhausted" (PHP CLI) in CI
<!-- slug: php-runtime-allowed-memory-exhausted-cli-ci -->
Area: php · class: memory · Source: https://latchkey.dev/learn/php/php-runtime-allowed-memory-exhausted-cli-ci

**Symptom.** A PHP CLI step dies with "PHP Fatal error: Allowed memory size of N bytes exhausted (tried to allocate M bytes)". The same script may run fine locally where memory_limit is higher.

composer:
```
PHP Fatal error:  Allowed memory size of 134217728 bytes exhausted
(tried to allocate 67108864 bytes) in /app/src/Import/Loader.php on line 88
```

**Likely causes**
- **CLI memory_limit too low for the workload**: The CLI php.ini caps memory below what the script needs (large datasets, big arrays), so PHP aborts.
- **Unbounded data loaded into memory**: The script reads an entire result set or file into memory at once instead of streaming, spiking past the limit.

**Durable fix**

*Raise the CLI memory_limit for the step*

Pass a higher limit on the command line so the run has the memory it needs.

Terminal:
```
php -d memory_limit=512M bin/import.php
# or set it in the CI php.ini via setup-php ini-values
```

> Latchkey’s self-healing managed runners automatically retry a job killed by a transient memory spike; for a script that consistently needs more, raise memory_limit or use a larger runner.

*Reduce peak memory in the script*

1. Stream or paginate large datasets instead of loading them all at once.
2. Unset large variables and free results between iterations.
3. Use generators for big collections so memory stays flat.

**Prevent recurrence.** Set an appropriate CLI memory_limit in CI for memory-heavy scripts.

Stream and paginate large datasets rather than loading them whole.

Use a runner sized for your heaviest CLI task.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/php-runtime-allowed-memory-exhausted-cli-ci

### CI "bash: fork: Cannot allocate memory", Out of RAM to Fork
<!-- slug: runner-bash-fork-cannot-allocate-memory -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-bash-fork-cannot-allocate-memory

**Symptom.** Bash prints `fork: Cannot allocate memory` and commands stop launching. It often cascades, once the shell cannot fork, almost every subsequent command fails the same way. Re-running on a runner with more RAM passes unchanged.

CI log:
```
bash: fork: Cannot allocate memory
./build.sh: line 40: /usr/bin/node: Cannot allocate memory
```

**Likely causes**
- **The runner is out of usable RAM**: Forking a process needs memory for its page tables and stack. Under heavy memory pressure the kernel cannot satisfy that allocation and returns ENOMEM, so `fork()` fails outright.
- **A low overcommit setting refused the allocation**: With `vm.overcommit_memory=2` (strict) and little headroom, the kernel denies the fork even when some memory looks free, because it will not promise memory it cannot guarantee.

**Durable fix**

*Check available memory*

See real RAM and swap usage before changing the runner.

Terminal:
```
free -m
cat /proc/sys/vm/overcommit_memory
```

*Add memory or lower peak usage*

1. Move the job to a runner with more RAM.
2. Reduce parallelism and cap language heaps so the working set is smaller.
3. Fix any process/memory leak that drives the runner toward exhaustion.

**Prevent recurrence.** Right-size runners so peak RAM stays under the ceiling.

Cap thread pools and parallel workers to bound memory growth.

Watch memory high-water marks so you catch growth before forks fail.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-bash-fork-cannot-allocate-memory

### CI "Out of memory: Killed process" in dmesg, Reading the OOM Report
<!-- slug: runner-out-of-memory-killed-process-dmesg -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-out-of-memory-killed-process-dmesg

**Symptom.** A step ends abruptly (often exit 137) and `dmesg` shows an `oom-kill` summary plus `Out of memory: Killed process <pid> (<name>)`. The line reports the process’s RSS, which tells you how much memory it was using when the kernel stepped in.

Kernel log (dmesg):
```
[12345.678] oom-kill:constraint=CONSTRAINT_NONE,...,task=node,pid=4821
[12345.679] Out of memory: Killed process 4821 (node) total-vm:6291456kB,
anon-rss:4194304kB, file-rss:0kB, shmem-rss:0kB
```

**Likely causes**
- **A process exceeded available memory and was chosen as the OOM victim**: The kernel selects the task with the highest OOM score (largest memory footprint, usually) and kills it. The `anon-rss` field shows how much resident memory it held, the number to size the runner against.
- **The constraint field tells you the scope**: `constraint=CONSTRAINT_NONE` means the whole host ran out; `CONSTRAINT_MEMCG` means a cgroup/container limit was hit. Reading it tells you whether to raise the runner size or a container limit.

**Durable fix**

*Read the OOM report*

Pull the kill line and the victim’s resident memory to confirm the cause and the size needed.

Terminal:
```
dmesg -T | grep -i -E 'oom-kill|out of memory: killed'
# anon-rss in the killed-process line ≈ memory the victim needed
```

*Size the runner or limit to the victim’s footprint*

1. Move to a runner with more RAM than the victim’s peak `anon-rss`, with headroom.
2. If `constraint=CONSTRAINT_MEMCG`, raise the container/cgroup memory limit instead of the host size.
3. Lower the victim’s peak (smaller heap, fewer workers) if a bigger runner is not an option.

**Prevent recurrence.** Capture `dmesg` on failure so OOM kills are confirmable, not guessed.

Size runners against the observed peak RSS of the heaviest process.

Distinguish host-wide OOM from cgroup OOM via the constraint field.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-out-of-memory-killed-process-dmesg

### CI "Too many open files" (EMFILE), Raise the nofile Limit
<!-- slug: runner-too-many-open-files-emfile -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-too-many-open-files-emfile

**Symptom.** A tool fails with `Too many open files`, `EMFILE`, or `ENFILE`. Bundlers, test runners, and watchers that hold many descriptors at once are common offenders. Raising the descriptor limit, or closing leaked handles, resolves it.

CI log:
```
Error: EMFILE: too many open files, open '/app/node_modules/.../index.js'
# or
OSError: [Errno 24] Too many open files
```

**Likely causes**
- **The open-file (nofile) limit is too low for the workload**: Many runners default to a modest `ulimit -n` (e.g. 1024). A bundler or test runner opening thousands of files concurrently exceeds it and gets EMFILE.
- **Leaked file descriptors**: Code that opens files, sockets, or pipes without closing them accumulates descriptors until it hits the cap, a genuine leak rather than a too-low limit.

**Durable fix**

*Inspect and raise the descriptor limit*

See the current soft limit and raise it for the step that needs it.

Terminal:
```
ulimit -n               # current soft limit
ulimit -n 65535         # raise it for this shell/step
cat /proc/sys/fs/file-max   # system-wide ceiling
```

*Find leaks if raising the limit does not help*

1. Count open descriptors for the process (`ls /proc/<pid>/fd | wc -l`) to confirm a leak.
2. Close files/sockets/streams promptly; use context managers or `defer`/`finally`.
3. Lower concurrency so fewer descriptors are open at once.

**Prevent recurrence.** Set a generous `nofile` limit on runners for FD-heavy tooling.

Close descriptors deterministically rather than relying on GC.

Bound concurrency so peak open-file count stays under the limit.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-too-many-open-files-emfile

### CI "cannot fork: Resource temporarily unavailable", PID/ulimit Limit
<!-- slug: runner-cannot-fork-resource-temporarily-unavailable-pids -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-cannot-fork-resource-temporarily-unavailable-pids

**Symptom.** A command fails with `cannot fork: Resource temporarily unavailable` or `Resource temporarily unavailable` while plenty of memory is free. The cause is the number of processes/threads, not their size, something spawned more than the limit allows.

CI log:
```
sh: cannot fork: Resource temporarily unavailable
# or, from a runtime:
java.lang.OutOfMemoryError: unable to create new native thread
```

**Likely causes**
- **The per-user process limit (RLIMIT_NPROC) was reached**: A build that spawns many threads/processes, or leaks them, hits `ulimit -u`. The kernel then refuses new forks with EAGAIN even though RAM is available.
- **The cgroup pids.max ceiling was hit**: Inside a container, `pids.max` caps how many tasks the cgroup may hold. Exceeding it produces the same EAGAIN regardless of host process counts or free memory.

**Durable fix**

*Inspect process counts and limits*

Compare current task count against the user and cgroup limits.

Terminal:
```
ulimit -u                       # max user processes
cat /sys/fs/cgroup/pids.max     # container pid ceiling
ps -eLf | wc -l                 # threads currently running
```

*Lower concurrency or raise the limit*

1. Cap the offending tool’s parallelism (workers, `-j`, thread-pool size).
2. Raise `ulimit -u` for the step, or the container `pids` limit, if the work genuinely needs it.
3. Fix any thread/process leak that grows unboundedly.

**Prevent recurrence.** Bound parallel workers and thread pools to the runner’s capacity.

Set a sane `pids` limit and watch task counts in long jobs.

Reap leaked child processes and threads in long-running steps.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-cannot-fork-resource-temporarily-unavailable-pids

### Node.js "spawn ENOMEM" in CI, Out of Memory to Start a Child
<!-- slug: runner-node-enomem-spawn-child-process -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-node-enomem-spawn-child-process

**Symptom.** A Node tool fails with `Error: spawn ENOMEM` or `errno: -12, code: 'ENOMEM', syscall: 'spawn'`. It happens at the moment a child process is launched (a sub-command, a worker, a git call), not during the parent’s own work.

CI log:
```
Error: spawn ENOMEM
    at ChildProcess.spawn (node:internal/child_process)
  errno: -12, code: 'ENOMEM', syscall: 'spawn git'
```

**Likely causes**
- **The runner is under memory pressure**: Node forks (copy-on-write) to spawn a child. When free memory is low, the kernel cannot reserve the new process’s pages and returns ENOMEM, failing the spawn.
- **A large parent process makes every fork expensive**: A Node process holding a big heap makes each fork’s reservation larger. With strict overcommit or a tight cgroup, spawning a child from a heavy parent is what tips it over.

**Durable fix**

*Confirm memory and cap the heap*

Check free memory, then bound Node’s heap so the parent leaves room to fork.

Terminal:
```
free -m
export NODE_OPTIONS=--max-old-space-size=2048
```

*Reduce pressure or add RAM*

1. Move the job to a runner with more memory.
2. Lower concurrency (fewer workers/forks at once) so peak memory is lower.
3. Spawn children before the parent grows its heap, where you control the ordering.

**Prevent recurrence.** Cap `--max-old-space-size` below the runner ceiling so forks have headroom.

Size runners for the peak of parent plus spawned children.

Bound the number of concurrent child processes.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-node-enomem-spawn-child-process

### CI "OutOfMemoryError: unable to create new native thread" (JVM)
<!-- slug: runner-java-unable-to-create-native-thread -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-java-unable-to-create-native-thread

**Symptom.** A JVM build or test (Gradle, Maven, a Java app) fails with `java.lang.OutOfMemoryError: unable to create new native thread`. Raising `-Xmx` does not help, because the exhausted resource is OS threads or native memory, not the managed heap.

CI log:
```
java.lang.OutOfMemoryError: unable to create new native thread
    at java.base/java.lang.Thread.start0(Native Method)
```

**Likely causes**
- **The process/thread limit was reached**: The JVM (and its tooling) spawns many threads. Hitting `ulimit -u` or the cgroup `pids.max` means the OS refuses to create another thread, surfacing as this OutOfMemoryError.
- **No native memory left for thread stacks**: Each thread reserves a native stack outside the heap. A very large `-Xmx` plus many threads can leave too little address space/RAM for new stacks, so thread creation fails.

**Durable fix**

*Inspect thread limits and counts*

Terminal:
```
ulimit -u                       # max user processes/threads
cat /sys/fs/cgroup/pids.max     # container pid/thread ceiling
ps -eLf | wc -l                 # threads currently running
```

*Raise the limit or reduce thread/heap pressure*

1. Raise `ulimit -u` (or the container `pids` limit) for the step if the work needs many threads.
2. Lower build/test thread counts (Gradle `--max-workers`, test fork counts).
3. If `-Xmx` is very large, reduce it so more address space/RAM is left for native thread stacks.

**Prevent recurrence.** Set a generous process/thread limit on runners for JVM workloads.

Bound build and test parallelism to the runner’s capacity.

Balance `-Xmx` against the runner’s total memory so native stacks have room.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-java-unable-to-create-native-thread

### Runner Exit Code 137 (OOM Killed), Out-of-Memory in CI
<!-- slug: runner-exit-code-137-oom-killed -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-exit-code-137-oom-killed

**Symptom.** A step ends abruptly with `Killed` and the runner reports `exit code 137`. There is rarely a stack trace because SIGKILL cannot be caught or cleaned up after. Re-running on a larger runner usually passes unchanged.

CI log:
```
Killed
##[error] Process completed with exit code 137.
```

**Likely causes**
- **The job exceeded the runner memory ceiling**: A compile, bundler, test suite, or data load spiked past the available RAM. The kernel cgroup OOM killer then terminates the largest process with an uncatchable SIGKILL.
- **A cgroup or container memory limit is too low**: When the runner runs inside a container with `--memory`/`-m` set, exceeding that limit triggers the same kill at exit 137 even if the host has free RAM.

**Durable fix**

*Give the job more memory*

1. Run on a larger runner with more RAM.
2. Raise or remove an explicit container `--memory` limit if one is set.
3. Cap language heaps below the runner ceiling (e.g. `NODE_OPTIONS=--max-old-space-size=4096`, `-Xmx` for the JVM).

*Confirm it was memory, then reduce peak usage*

Check the kernel log for the OOM event, then lower the high-water mark.

Terminal:
```
dmesg -T | grep -i -E 'killed process|out of memory'
# then lower parallelism, e.g.
make -j2   # instead of -j$(nproc)
```

**Prevent recurrence.** Right-size runners for memory-heavy builds.

Set language heap limits relative to the runner memory.

Watch peak memory in CI so you catch growth before it OOMs.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-exit-code-137-oom-killed

### CI Job "Killed" with No Error, Silent OOM SIGKILL
<!-- slug: runner-killed-signal-9-no-exit-code -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-killed-signal-9-no-exit-code

**Symptom.** The log shows a single line `Killed` (sometimes `Killed (program ...)`) and the step fails. The application produced no error, no stack trace, and no exception, the process was simply stopped mid-execution.

CI log:
```
npm run test
Killed
##[error] The process '/usr/bin/bash' failed with exit code 137
```

**Likely causes**
- **The OOM killer sent SIGKILL**: When memory pressure crosses the limit, the kernel picks a victim by OOM score and kills it with signal 9. SIGKILL is uncatchable, so the process cannot log anything before it dies.
- **A wrapper or watchdog hard-killed the process**: A `timeout --signal=KILL`, a supervisor, or a parent script may SIGKILL a child. The symptom is identical to an OOM kill, bare `Killed` with no diagnostics.

**Durable fix**

*Confirm the OOM kill in the kernel log*

The kernel records every OOM kill. Find it to confirm memory was the cause and which process was chosen.

Terminal:
```
dmesg -T | grep -i -E 'killed process|oom-killer|out of memory'
# or
journalctl -k | grep -i oom
```

*Reduce memory pressure or add headroom*

1. Move the job to a runner with more RAM.
2. Lower concurrency in the killed step (fewer workers, smaller batch sizes).
3. If a watchdog killed it, raise the watchdog limit rather than treating it as OOM.

**Prevent recurrence.** Right-size runners and cap language heaps below the limit.

Log memory high-water marks so you see growth before it kills the job.

Distinguish OOM kills from watchdog kills before changing resources.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-killed-signal-9-no-exit-code

### CI "Cannot allocate memory", Fix ENOMEM on Runners
<!-- slug: runner-cannot-allocate-memory -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-cannot-allocate-memory

**Symptom.** A tool fails with `Cannot allocate memory`, `OSError: [Errno 12]`, or `mmap failed`. The process is still alive to print the error, but it could not grow its heap, map a file, or spawn a thread because the allocation was denied.

CI log:
```
fatal error: runtime: cannot allocate memory
# or
OSError: [Errno 12] Cannot allocate memory
# or
java.lang.OutOfMemoryError: unable to create new native thread
```

**Likely causes**
- **The runner is out of usable RAM and swap**: Other processes plus the failing one exhausted physical memory. With little or no swap on a CI runner, the next allocation is simply refused.
- **A cgroup memory limit blocks the allocation**: A container or systemd cgroup with a `memory.max`/`--memory` limit will deny allocations once the cgroup reaches its ceiling, even when the host has free RAM.
- **Overcommit or address-space limits**: A low `vm.overcommit_memory` setting, an `ulimit -v` (virtual memory) cap, or a 32-bit process can refuse a large `mmap`/`malloc` regardless of free RAM.

**Durable fix**

*Check what memory is available*

See real usage and any cgroup limit before changing resources.

Terminal:
```
free -m
cat /sys/fs/cgroup/memory.max 2>/dev/null
ulimit -v
```

*Add memory or raise the limit*

1. Run on a larger runner, or raise the container `--memory` ceiling.
2. Lower the process’s own memory use (smaller heap, fewer threads, less parallelism).
3. If `ulimit -v` is set too low, raise it for the step that needs it.

**Prevent recurrence.** Size runners so peak RAM stays comfortably under the limit.

Avoid hard `ulimit -v` caps unless you have a specific reason.

Cap thread pools and parallel workers to bound memory growth.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-cannot-allocate-memory

### CI "fork: retry: Resource temporarily unavailable", Fix in CI
<!-- slug: runner-fork-retry-resource-unavailable -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-fork-retry-resource-unavailable

**Symptom.** Bash repeatedly prints `fork: retry: Resource temporarily unavailable` and eventually `fork: Resource temporarily unavailable`. Commands fail to start because no new process can be created. It often cascades, once forking fails, almost everything fails.

CI log:
```
bash: fork: retry: Resource temporarily unavailable
bash: fork: retry: Resource temporarily unavailable
bash: fork: Resource temporarily unavailable
```

**Likely causes**
- **The process / thread limit (RLIMIT_NPROC) was hit**: A build that spawns thousands of threads or leaks processes reaches the per-user `ulimit -u` or the cgroup `pids.max`. The kernel then refuses new forks with EAGAIN.
- **Out of memory for a new process**: Forking needs memory for the new process’s page tables and stack. Under heavy memory pressure the allocation fails and `fork()` returns EAGAIN.

**Durable fix**

*Inspect process and pid limits*

See how many processes exist and what the limits are.

Terminal:
```
ulimit -u                       # max user processes
cat /sys/fs/cgroup/pids.max     # cgroup pid limit (container)
ps -eLf | wc -l                 # count threads currently running
```

*Reduce concurrency or raise the limit*

1. Cap the parallelism of the offending tool (worker count, `-j`, thread pools).
2. Raise `ulimit -u` for the step, or the container `pids` limit, if the work genuinely needs more.
3. Fix any process/thread leak that grows unboundedly during the job.

**Prevent recurrence.** Bound parallel workers and thread pools to the runner’s capacity.

Set a sane `pids` limit instead of unlimited, and watch process counts.

Reap zombie/leaked child processes in long-running steps.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-fork-retry-resource-unavailable

### CI Container "memory cgroup out of memory", cgroup Limit Hit
<!-- slug: runner-cgroup-memory-limit-exceeded -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-cgroup-memory-limit-exceeded

**Symptom.** The kernel log shows `Memory cgroup out of memory: Killed process ...`. A containerized step dies (often exit 137) while `free -m` on the host still shows available memory, the limit is the cgroup’s, not the machine’s.

Kernel log (dmesg):
```
Memory cgroup out of memory: Killed process 4821 (node)
total-vm:6291456kB, anon-rss:2097152kB ...
```

**Likely causes**
- **The container memory limit is too low**: A `--memory`/`-m` flag, a compose `mem_limit`, or a Kubernetes pod memory limit caps the cgroup. Exceeding it triggers a cgroup-scoped OOM kill regardless of host free memory.
- **The job legitimately needs more than the cap**: A build or test that grew over time now peaks above a previously-sufficient cgroup limit. Nothing is wrong with the code; the ceiling is simply too tight now.

**Durable fix**

*Find and raise the cgroup limit*

Read the effective limit, then raise it where the limit is set.

Terminal:
```
cat /sys/fs/cgroup/memory.max        # cgroup v2
cat /sys/fs/cgroup/memory/memory.limit_in_bytes  # cgroup v1
# raise it where set, e.g. docker run -m 6g ...
```

*Lower the cgroup’s peak usage*

1. Cap the in-container heap below the cgroup limit (e.g. `--max-old-space-size`, `-Xmx`).
2. Reduce build/test parallelism inside the container.
3. Split a heavy step so no single process needs the full ceiling at once.

**Prevent recurrence.** Set container memory limits with headroom above real peak usage.

Keep language heap limits strictly below the cgroup limit.

Alert on cgroup memory high-water marks so caps stay ahead of growth.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-cgroup-memory-limit-exceeded

### CI Runner Swap Exhausted / Thrashing, Slow Then OOM
<!-- slug: runner-swap-exhausted-thrashing -->
Area: runner-infra · class: memory · Source: https://latchkey.dev/learn/runner-infra/runner-swap-exhausted-thrashing

**Symptom.** A step that normally takes minutes hangs for far longer, the runner becomes unresponsive, and the job eventually dies with `Killed`/exit 137 or times out. CPU looks idle while disk I/O is pegged, the classic swap-thrash profile.

CI log:
```
# the job stalls, then:
Killed
##[error] Process completed with exit code 137.
# vmstat shows constant si/so (swap in/out) before the kill
```

**Likely causes**
- **Memory pressure pushed the job into swap**: Peak memory exceeded RAM, so the kernel paged to disk. Swap is orders of magnitude slower than RAM, so throughput collapses.
- **Swap is small, full, or disabled**: Many CI runners have little or no swap. Once it fills, the kernel can no longer offload pages and the OOM killer terminates the heaviest process.

**Durable fix**

*Confirm swap pressure*

Look at swap usage and paging activity to confirm thrashing.

Terminal:
```
free -m
vmstat 1 5     # watch the si/so columns for sustained paging
```

*Reduce memory use or add RAM*

1. Move to a runner with more physical RAM so the job stays in memory.
2. Lower peak usage (parallelism, heap size, batch sizes) so it never spills to swap.
3. Avoid relying on swap for CI throughput, treat swapping as a warning, not a buffer.

**Prevent recurrence.** Size runners so the working set fits in RAM with headroom.

Monitor `si`/`so` paging activity in long jobs.

Do not rely on swap to absorb build memory spikes.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-swap-exhausted-thrashing

### Rust Compile OOM / SIGKILL (Exit 137) in CI
<!-- slug: rust-compile-oom-sigkill-137 -->
Area: rust · class: memory · Source: https://latchkey.dev/learn/rust/rust-compile-oom-sigkill-137

**Symptom.** The build dies abruptly with `process didn't exit successfully ... signal: 9 (SIGKILL)` or the job ends with exit 137, often during a large crate or the final link. There is no compiler diagnostic, the process was killed from outside.

cargo output:
```
error: could not compile `heavy-crate` (lib)

Caused by:
  process didn't exit successfully: `rustc ...` (signal: 9, SIGKILL: kill)
# job exit code: 137
```

**Likely causes**
- **Build memory exceeded the runner**: Optimized builds, heavy generics/macros, LTO, and high parallelism all raise peak memory. On a small runner the total exceeds available RAM and the OOM-killer steps in.
- **Too many parallel codegen jobs**: Cargo compiles many crates and codegen units in parallel by default. Each rustc process holds memory, and the concurrent peak can blow the limit.

**Durable fix**

*Reduce parallelism and codegen units*

Fewer concurrent jobs and codegen units lower peak memory at some cost to wall time.

Terminal:
```
# fewer parallel rustc processes
cargo build -j 2
# and in profile:
[profile.release]
codegen-units = 1
```

*Trim memory-heavy settings or grow the runner*

1. Disable LTO (`lto = false`) or use thin LTO if a release build OOMs.
2. Lower the debug-info level (`debug = 1`) to shrink object sizes.
3. Move the job to a larger-memory runner when the build genuinely needs it.

**Prevent recurrence.** Cap `-j` and `codegen-units` on memory-constrained runners.

Avoid full LTO in CI unless a release artifact requires it.

Size the runner to the build’s real peak memory.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-compile-oom-sigkill-137

### Rust Linker OOM with High codegen-units in CI
<!-- slug: rust-too-many-codegen-units-oom -->
Area: rust · class: memory · Source: https://latchkey.dev/learn/rust/rust-too-many-codegen-units-oom

**Symptom.** The build compiles all crates, then the linker (`ld`/`lld`) is killed or the job dies with exit 137 specifically during linking, not in any one rustc invocation. Lowering debug info or codegen units makes it pass.

cargo output:
```
  = note: collect2: fatal error: ld terminated with signal 9 [Killed]
          compilation terminated.

error: linking with `cc` failed: signal: 9 (SIGKILL)
```

**Likely causes**
- **Large object files at link time**: High `codegen-units` plus full `debug = 2` info produce many large objects; the linker maps them all into memory at once, peaking well above per-crate compile memory.
- **Debug symbols inflating the link**: Full debuginfo in a workspace with many crates balloons the linker’s working set, which is what gets OOM-killed.

**Durable fix**

*Lower codegen-units and debug info*

Fewer, larger codegen units and reduced debuginfo cut the linker’s peak memory.

Cargo.toml:
```
[profile.dev]
codegen-units = 16
debug = 1            # line tables only, much smaller

[profile.release]
codegen-units = 1
lto = "thin"
```

*Split or strip debug info*

Splitting debuginfo into separate files keeps it out of the link’s peak working set.

.cargo/config.toml:
```
# .cargo/config.toml
[profile.dev]
split-debuginfo = "unpacked"
```

**Prevent recurrence.** Tune `codegen-units`, `debug`, and `lto` for CI’s memory budget.

Use `split-debuginfo` so debug data doesn’t inflate the link.

Right-size the runner for the linker’s peak, not the average.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-too-many-codegen-units-oom

### Jest "worker encountered 4 child process exceptions" (OOM in CI)
<!-- slug: jest-worker-child-process-exceptions-oom -->
Area: test-runners · class: memory · Source: https://latchkey.dev/learn/test-runners/jest-worker-child-process-exceptions-oom

**Symptom.** The run dies mid-way with "Jest worker encountered 4 child process exceptions, exceeding retry limit." There is often no assertion failure, a worker was killed (exit 137 / SIGKILL) by the OOM killer, not by a failing test.

Jest output:
```
Jest worker encountered 4 child process exceptions, exceeding retry limit

    at ChildProcessWorker.initialize (node_modules/jest-worker/build/workers/ChildProcessWorker.js)
```

**Likely causes**
- **Too many workers for the available RAM**: Jest defaults to one worker per core. A 16-vCPU runner spawns ~15 workers; if each loads a heavy module graph, total memory blows past the limit and the kernel kills workers.
- **A memory leak across tests in a worker**: Tests that retain large objects, never tear down servers, or accumulate listeners grow a worker’s heap until it is OOM-killed.

**Durable fix**

*Cap the worker count in CI*

Fewer workers means less peak memory. This is the most reliable fix on big runners.

Terminal:
```
# limit workers (an absolute count or a fraction of cores)
jest --maxWorkers=2
# or
jest --maxWorkers=50%
```

> On constrained CI, `--runInBand` (a single process) trades speed for the lowest memory footprint.

*Raise the Node heap and find leaks*

Terminal:
```
NODE_OPTIONS=--max-old-space-size=4096 jest --maxWorkers=2
# investigate retained memory
jest --detectLeaks --logHeapUsage
```

**Prevent recurrence.** Pin `--maxWorkers` in CI rather than inheriting the core count.

Tear down servers, timers, and listeners in `afterEach`/`afterAll`.

Use a runner sized for the suite’s real memory footprint.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/jest-worker-child-process-exceptions-oom

### Cypress "out of memory or has crashed", Browser Crash in CI
<!-- slug: cypress-out-of-memory-crash -->
Area: test-runners · class: memory · Source: https://latchkey.dev/learn/test-runners/cypress-out-of-memory-crash

**Symptom.** The run dies with "The Test Runner unexpectedly exited" and "We detected that the Chromium Renderer process just crashed... the browser ran out of memory." Remaining specs are skipped; it is an infrastructure crash, not an assertion failure.

Cypress output:
```
The Test Runner unexpectedly exited via a exit event with signal SIGTRAP

We detected that the Chromium Renderer process just crashed.
This is the equivalent to seeing the 'sad face' when Chrome dies.
... the browser ran out of memory.
```

**Likely causes**
- **Snapshot memory growth over a long spec**: Cypress keeps command snapshots for time-travel debugging. Across hundreds of commands in one spec, browser memory climbs until the renderer is OOM-killed.
- **Small container shared memory (/dev/shm)**: Docker defaults `/dev/shm` to 64 MB. Chromium uses shared memory heavily and crashes when it is exhausted on a constrained CI container.

**Durable fix**

*Reduce snapshot memory pressure*

Turn down numTestsKeptInMemory and disable in-memory snapshots in CI runs.

cypress.config.js:
```
// cypress.config.js
module.exports = {
  numTestsKeptInMemory: 0,
  e2e: { experimentalMemoryManagement: true },
};
```

*Give Chromium more shared memory*

Terminal:
```
# Docker: raise /dev/shm or disable Chromium's use of it
docker run --shm-size=2g ...
# or pass the flag to the browser
# launchOptions.args.push('--disable-dev-shm-usage')
```

> A browser OOM crash is mechanical and often clears with more memory on retry, a good self-heal candidate. Splitting very long specs also bounds peak memory.

**Prevent recurrence.** Set `experimentalMemoryManagement` and a low `numTestsKeptInMemory` in CI.

Run on containers with `--shm-size` raised (or `--disable-dev-shm-usage`).

Split very long specs to cap per-spec memory growth.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/cypress-out-of-memory-crash
