# Disk exhaustion: self-healable errors

Errors whose failure class is **disk**: transient or mechanical, recoverable by a retry with the right remediation. Each entry has the durable fix and the canonical writeup.

> Generated from Latchkey Learn (https://latchkey.dev/learn). Do not edit by hand; run `node scripts/generate-skill.mjs` to regenerate.

## Disk exhaustion

### Docker "failed to register layer: no space left on device" in CI
<!-- slug: docker-failed-to-register-layer-no-space-in-ci -->
Area: docker · class: disk · Source: https://latchkey.dev/learn/docker/docker-failed-to-register-layer-no-space-in-ci

**Symptom.** A `docker pull` / `docker run` / `FROM` fails with `failed to register layer: write /var/lib/docker/...: no space left on device`. Freeing disk or pruning images lets the pull complete.

docker:
```
failed to register layer: write /var/lib/docker/overlay2/abc123/diff/usr/lib/.../libX.so:
no space left on device
```

**Likely causes**
- **The Docker data partition is full**: Accumulated images, containers, and build cache fill `/var/lib/docker`, so extracting a new layer has nowhere to write.
- **Large base images on a small runner disk**: A big image pulled onto a runner with limited disk exhausts space during extraction.
- **Leftover build cache and dangling images**: Stale build cache and dangling layers occupy space that the new pull needs.

**Durable fix**

*Prune images and build cache before pulling*

Reclaim space so the layer can be extracted.

Terminal:
```
docker system df
docker system prune -af --volumes
docker builder prune -af
docker pull node:20-slim
```

*Give the daemon more disk or a bigger data root*

Point `data-root` at a larger volume or use a larger runner.

daemon.json / Terminal:
```
# /etc/docker/daemon.json
{ "data-root": "/mnt/docker" }

sudo systemctl restart docker
```

> Latchkey managed runners auto-retry transient infrastructure failures and start jobs on clean disk, so a one-off no-space from accumulated cruft is typically retried on fresh capacity. A consistently full disk needs pruning or a larger data root.

**Prevent recurrence.** Prune images and build cache between jobs on shared runners.

Size the runner disk for your largest base images.

Point `data-root` at a generous volume on busy builders.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-failed-to-register-layer-no-space-in-ci

### Docker "no space left on device", Causes and Fixes
<!-- slug: docker-no-space-left-on-device -->
Area: docker · class: disk · Source: https://latchkey.dev/learn/docker/docker-no-space-left-on-device

**Symptom.** The build fails mid-step, often while extracting a layer, writing a build artifact, or pushing an image. The error comes from the kernel, not Docker itself, so it can surface from `docker build`, `docker pull`, `docker save`, or a `RUN` step that writes a large file.

Build output:
```
failed to register layer: Error processing tar file(exit status 1):
write /usr/lib/.../libLLVM.so.17: no space left on device

# or, during a RUN step:
ERROR: failed to solve: failed to copy: write /var/lib/docker/...: no space left on device
```

**Likely causes**
- **Accumulated build cache and dangling layers**: Each build leaves behind intermediate layers and a growing BuildKit cache. On a long-lived runner these are never garbage-collected automatically and eventually fill the disk.
- **Large base images and multi-stage leftovers**: Pulling several large base images (CUDA, full JDKs, language toolchains) in one job can exhaust a small runner disk before the build even starts.
- **The runner disk is genuinely small**: Default CI runners often ship with 14-30 GB of usable disk. A build that needs more transient space will fail regardless of cleanup.

**Durable fix**

*Reclaim space immediately*

Prune everything Docker is no longer using. This is safe in CI because each job starts fresh.

Terminal:
```
docker system prune --all --force --volumes
docker builder prune --all --force
```

*Free space before the build (GitHub Actions)*

On GitHub-hosted runners, several gigabytes are taken by preinstalled toolchains you may not need. Remove them at the start of the job.

.github/workflows/build.yml:
```
- name: Free up disk space
  run: |
    sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/lib/android
    sudo docker image prune --all --force
    df -h
```

*Shrink what the build writes*

1. Use multi-stage builds and copy only the final artifacts into the last stage.
2. Add a `.dockerignore` so large local directories (node_modules, .git, datasets) are not sent to the build context.
3. Combine `RUN` steps and clean package caches in the same layer (`apt-get clean && rm -rf /var/lib/apt/lists/*`).

**Prevent recurrence.** Add a prune step at the start of every Docker job on self-hosted/long-lived runners.

Keep a `.dockerignore` checked in and current.

Monitor `df -h` in CI so you catch creeping disk usage before it fails a build.

Use runners with more disk for image-heavy pipelines.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-no-space-left-on-device

### "No Space Left on Device" on GitLab CI, Causes and Fixes
<!-- slug: gitlab-no-space-left -->
Area: gitlab-ci · class: disk · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-no-space-left

**Symptom.** A job fails mid-run with `no space left on device`, usually while writing a file, extracting a layer, or caching. The runner disk filled up.

GitLab CI log:
```
write /var/lib/...: no space left on device
```

**Likely causes**
- **Accumulated Docker layers and caches**: Image layers, build cache, and temp files build up and exhaust the disk, especially on reused runners.
- **A small runner disk**: Default runners ship with limited free disk; a build that needs more transient space fails.

**Durable fix**

*Reclaim space on GitLab CI*

Use a runner with a larger disk and prune Docker between jobs; the Docker executor accumulates layers.

*Write less*

Use multi-stage Docker builds, a `.dockerignore`, and clean package caches in the same step.

**Prevent recurrence.** Right-size GitLab CI runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-no-space-left

### "No Space Left on Device" on CircleCI, Causes and Fixes
<!-- slug: circleci-no-space-left -->
Area: circleci · class: disk · Source: https://latchkey.dev/learn/circleci/circleci-no-space-left

**Symptom.** A job fails mid-run with `no space left on device`, usually while writing a file, extracting a layer, or caching. The runner disk filled up.

CircleCI log:
```
write /var/lib/...: no space left on device
```

**Likely causes**
- **Accumulated Docker layers and caches**: Image layers, build cache, and temp files build up and exhaust the disk, especially on reused runners.
- **A small runner disk**: Default runners ship with limited free disk; a build that needs more transient space fails.

**Durable fix**

*Reclaim space on CircleCI*

Use a larger `resource_class` (more disk) and clean Docker layers between steps.

*Write less*

Use multi-stage Docker builds, a `.dockerignore`, and clean package caches in the same step.

**Prevent recurrence.** Right-size CircleCI runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-no-space-left

### "No Space Left on Device" on Jenkins, Causes and Fixes
<!-- slug: jenkins-no-space-left -->
Area: jenkins · class: disk · Source: https://latchkey.dev/learn/jenkins/jenkins-no-space-left

**Symptom.** A job fails mid-run with `no space left on device`, usually while writing a file, extracting a layer, or caching. The runner disk filled up.

Jenkins log:
```
write /var/lib/...: no space left on device
```

**Likely causes**
- **Accumulated Docker layers and caches**: Image layers, build cache, and temp files build up and exhaust the disk, especially on reused runners.
- **A small runner disk**: Default runners ship with limited free disk; a build that needs more transient space fails.

**Durable fix**

*Reclaim space on Jenkins*

Use an agent with more disk and add a workspace cleanup (`cleanWs()`) step; long-lived agents fill up.

*Write less*

Use multi-stage Docker builds, a `.dockerignore`, and clean package caches in the same step.

**Prevent recurrence.** Right-size Jenkins runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-no-space-left

### "No Space Left on Device" on Azure Pipelines, Causes and Fixes
<!-- slug: azure-no-space-left -->
Area: azure-pipelines · class: disk · Source: https://latchkey.dev/learn/azure-pipelines/azure-no-space-left

**Symptom.** A job fails mid-run with `no space left on device`, usually while writing a file, extracting a layer, or caching. The runner disk filled up.

Azure Pipelines log:
```
write /var/lib/...: no space left on device
```

**Likely causes**
- **Accumulated Docker layers and caches**: Image layers, build cache, and temp files build up and exhaust the disk, especially on reused runners.
- **A small runner disk**: Default runners ship with limited free disk; a build that needs more transient space fails.

**Durable fix**

*Reclaim space on Azure Pipelines*

Use a self-hosted agent with more disk or free space at the start; hosted agents have limited free space.

*Write less*

Use multi-stage Docker builds, a `.dockerignore`, and clean package caches in the same step.

**Prevent recurrence.** Right-size Azure Pipelines runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-no-space-left

### "No Space Left on Device" on Bitbucket Pipelines, Causes and Fixes
<!-- slug: bitbucket-no-space-left -->
Area: bitbucket-pipelines · class: disk · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-no-space-left

**Symptom.** A job fails mid-run with `no space left on device`, usually while writing a file, extracting a layer, or caching. The runner disk filled up.

Bitbucket Pipelines log:
```
write /var/lib/...: no space left on device
```

**Likely causes**
- **Accumulated Docker layers and caches**: Image layers, build cache, and temp files build up and exhaust the disk, especially on reused runners.
- **A small runner disk**: Default runners ship with limited free disk; a build that needs more transient space fails.

**Durable fix**

*Reclaim space on Bitbucket Pipelines*

Add `size: 2x` for more disk, or use self-hosted runners; build containers have a fixed size.

*Write less*

Use multi-stage Docker builds, a `.dockerignore`, and clean package caches in the same step.

**Prevent recurrence.** Right-size Bitbucket Pipelines runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-no-space-left

### GitHub Actions "No space left on device" on the Runner
<!-- slug: gha-runner-out-of-disk -->
Area: github-actions · class: disk · Source: https://latchkey.dev/learn/github-actions/gha-runner-out-of-disk

**Symptom.** A build, Docker pull, or file-writing step fails with "no space left on device". The error comes from the kernel, so it can surface from many different commands.

Actions log:
```
failed to register layer: write /usr/lib/.../libLLVM.so: no space left on device
# or
ENOSPC: no space left on device, write
```

**Likely causes**
- **Large images and build output**: Pulling big base images, generating large artifacts, or downloading datasets can fill the runner disk mid-job.
- **Preinstalled tooling consuming space**: Hosted runners come with many preinstalled SDKs and toolchains that occupy several gigabytes you may not need.

**Durable fix**

*Free space at the start of the job*

Remove preinstalled tooling you do not use, and prune Docker before the heavy step.

.github/workflows/ci.yml:
```
- name: Free disk space
  run: |
    sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/lib/android
    docker image prune --all --force
    df -h
```

*Reduce what the job writes*

1. Use multi-stage Docker builds and a .dockerignore to shrink context.
2. Clean package caches in the same step that creates them.
3. Stream large downloads instead of materializing them all on disk.

**Prevent recurrence.** Add a free-disk-space step to image-heavy jobs.

Use a larger runner or a self-hosted host with more disk for big builds.

Monitor df -h in CI to catch creeping disk usage.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-runner-out-of-disk

### GitLab CI "no space left on device", Runner Disk Exhausted
<!-- slug: gitlab-runner-no-space-left-on-device -->
Area: gitlab-ci · class: disk · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-runner-no-space-left-on-device

**Symptom.** A step fails with "no space left on device", often during checkout, dependency install, or `docker build`. It commonly affects one busy runner while others are fine, and clears after cleanup.

Job log:
```
fatal: cannot create directory at 'node_modules': No space left on device
# or
write /var/lib/docker/tmp/...: no space left on device
```

**Likely causes**
- **Build/cache buildup on a long-lived runner**: Each job leaves caches and build directories. Without cleanup, a persistent runner’s disk slowly fills until writes fail.
- **Dangling Docker images and volumes**: On a dind or socket runner, old layers, stopped containers, and anonymous volumes consume the bulk of the disk over time.

**Durable fix**

*Reclaim disk on the runner*

Runner host:
```
docker system prune -af --volumes
sudo gitlab-runner cache-clear   # if using local cache
df -h
```

> A full disk is transient infrastructure pressure, once pruned, the same job succeeds on retry without any pipeline change.

*Prevent buildup automatically*

1. Schedule periodic `docker system prune` and cache cleanup on persistent runners.
2. Prefer ephemeral runners (autoscaling/Kubernetes) that start with a clean disk.
3. Set `expire_in` on artifacts and bound cache size so storage stays in check.

**Prevent recurrence.** Use ephemeral runners or schedule disk cleanup on persistent ones.

Prune Docker images/volumes regularly on dind hosts.

Cap cache size and set artifact `expire_in`.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-runner-no-space-left-on-device

### GitLab CI "no space left on device" (Runner Disk Full)
<!-- slug: gitlab-ci-no-space-left-on-device -->
Area: gitlab-ci · class: disk · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-no-space-left-on-device

**Symptom.** A build, checkout, or artifact step dies with "no space left on device" / "write error: No space left on device". It often starts intermittently on a busy runner and worsens over time.

gitlab-ci:
```
tar: write error: No space left on device
ERROR: Job failed: exit code 2
# or
failed to register layer: write /usr/lib/...: no space left on device
```

**Likely causes**
- **Runner host disk filled**: Long-lived runners accumulate dangling Docker images, build caches, and old artifacts until the volume is full. The next job fails on the first large write.
- **A single job writes too much**: A job that unpacks huge images, generates large build outputs, or downloads big datasets can exhaust even a freshly cleaned disk.

**Durable fix**

*Reclaim disk on the runner host*

Prune unused Docker data and stale build directories.

Runner host:
```
docker system prune -af --volumes
df -h
# remove old build dirs under the runner's builds_dir if safe
```

*Reduce per-job footprint*

1. Use smaller base images and multi-stage builds to shrink layers.
2. Limit cache and artifact sizes; expire old artifacts sooner.
3. Schedule periodic cleanup, or use ephemeral runners that start with a clean disk.

> If you run on GitHub Actions, self-healing managed runners such as Latchkey provision fresh, ephemeral disk per job, so this transient disk-exhaustion class clears without manual host cleanup.

**Prevent recurrence.** Run `docker system prune` on a schedule for long-lived runners.

Prefer ephemeral runners that reset disk between jobs.

Keep cache and artifact sizes bounded with short expiry.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-no-space-left-on-device

### CI "No space left on device" (ENOSPC) on the Runner
<!-- slug: no-space-left-on-device-in-ci -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/no-space-left-on-device-in-ci

**Symptom.** A step fails mid-write with `No space left on device`. It often appears while extracting an archive, writing a build output, or uploading an artifact. Re-running on a fresh runner usually passes with no code change.

shell:
```
cp: error writing '/home/runner/work/app/dist/bundle.js': No space left on device
##[error] Process completed with exit code 1.
```

**Likely causes**
- **Accumulated caches, layers, and artifacts**: On a reused or long-lived runner, dependency caches, container layers, and old artifacts pile up across jobs until the disk fills.
- **A single job writes more than the disk holds**: Large checkouts, generated assets, or build outputs can exhaust a small runner disk within one job, even on a clean runner.

**Durable fix**

*See where the space went, then reclaim it*

Check free space and the biggest consumers, then prune. On a CI runner this is safe because the next job starts fresh.

shell:
```
df -h
du -xh / 2>/dev/null | sort -rh | head -20
docker system prune --all --force --volumes
```

*Write less per job, or use a bigger disk*

1. Use a shallow clone (`fetch-depth: 1`) so the checkout is smaller.
2. Stream or clean up large downloads instead of keeping them on disk.
3. Move image- or dataset-heavy jobs to runners with bigger disks.

**Prevent recurrence.** Add a prune step at the start of jobs on long-lived runners.

Monitor `df -h` in CI to catch creeping disk usage early.

Use larger-disk runners for image- or data-heavy pipelines.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/no-space-left-on-device-in-ci

### docker build: "write error: no space left on device"
<!-- slug: write-error-no-space-docker-build -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/write-error-no-space-docker-build

**Symptom.** The build fails part-way through with `write error: no space left on device`, usually during a `RUN`, `COPY`, or layer export. A fresh runner or a prune clears it without any Dockerfile change.

docker:
```
=> ERROR [build 6/9] RUN npm ci
write /var/lib/docker/tmp/buildkit-...: no space left on device
##[error] buildx failed with: ERROR: failed to solve: no space left on device
```

**Likely causes**
- **The build cache and image layers filled /var/lib/docker**: BuildKit keeps a layer cache and intermediate state. Across jobs on a reused runner this grows until the docker data root is full.
- **Large base images or build context**: A multi-GB base image or an unfiltered build context (missing `.dockerignore`) can exhaust the disk in a single build.

**Durable fix**

*Prune docker data and shrink the context*

Reclaim layer cache and dangling state, then trim what gets sent to the daemon.

shell:
```
docker system df
docker builder prune --all --force
docker system prune --all --force --volumes
```

*Reduce what each build writes*

1. Add a `.dockerignore` to keep `node_modules`, `.git`, and artifacts out of the build context.
2. Use multi-stage builds so only the final stage ships.
3. Run image-heavy builds on a runner with a larger disk.

**Prevent recurrence.** Prune the builder cache between heavy builds.

Keep base images lean and pin them.

Right-size disk for runners that build large images.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/write-error-no-space-docker-build

### /dev/shm Full During Browser Tests in CI
<!-- slug: dev-shm-full-browser-tests -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/dev-shm-full-browser-tests

**Symptom.** Browser tests fail with tab crashes, `Target closed`, or `No space left on device` referencing `/dev/shm`. Reducing parallelism or enlarging shm makes it pass with no test change.

shell:
```
[ERROR] Failed to write to /dev/shm: No space left on device
Page crashed! ProtocolError: Target.activateTarget: Target closed.
```

**Likely causes**
- **The shared-memory mount is too small**: Containers default `/dev/shm` to 64MB. Chromium can exceed that quickly with multiple tabs or large pages, exhausting the mount.
- **Too many parallel browser instances**: Each headless browser consumes shm; running many in parallel multiplies the pressure on a small mount.

**Durable fix**

*Enlarge /dev/shm or bypass it*

Give the container more shared memory, or tell Chromium not to use it.

docker:
```
# docker: enlarge shm
docker run --shm-size=2g my-tests
# or launch flag
chrome --disable-dev-shm-usage --no-sandbox
```

*Lower browser parallelism*

1. Reduce the number of concurrent browser workers.
2. Close pages/contexts promptly between tests.
3. Run browser-heavy suites on a runner with more RAM.

**Prevent recurrence.** Set `--shm-size` for browser containers in CI.

Use `--disable-dev-shm-usage` for headless Chromium.

Cap browser worker concurrency to the runner size.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/dev-shm-full-browser-tests

### Runner Out of Disk During npm install (ENOSPC)
<!-- slug: runner-out-of-disk-npm-install -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-out-of-disk-npm-install

**Symptom.** Install aborts with `ENOSPC: no space left on device, write`, often while extracting tarballs into `node_modules`. A fresh runner or a cache prune fixes it with no `package.json` change.

shell:
```
npm error code ENOSPC
npm error syscall write
npm error errno -28
npm error nospc ENOSPC: no space left on device, write
```

**Likely causes**
- **node_modules plus the npm cache fill the disk**: Large dependency trees and a growing `~/.npm` cache consume space fast, especially on reused runners.
- **Leftover state from earlier jobs**: Old `node_modules`, build outputs, and caches from prior steps leave little room for a clean install.

**Durable fix**

*Reclaim space and prune the npm cache*

Free room before installing.

shell:
```
df -h
rm -rf node_modules
npm cache clean --force
npm ci
```

*Install leaner or on a bigger disk*

1. Use `npm ci` (clean, reproducible) over repeated `npm install`.
2. Cache dependencies instead of keeping every install on the runner disk.
3. Move heavy installs to a runner with a larger disk.

**Prevent recurrence.** Prune `~/.npm` periodically on long-lived runners.

Right-size disk for projects with large dependency trees.

Watch `df -h` before and after install in CI.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-out-of-disk-npm-install

### tar: "write error: No space left on device" Restoring Cache
<!-- slug: tar-write-error-no-space-cache -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/tar-write-error-no-space-cache

**Symptom.** The cache step prints `tar: write error: No space left on device` while unpacking or packing. Clearing other disk usage or using a larger disk resolves it with no workflow change.

shell:
```
Received 0 of 0 (0.0 MB), 0.0 MBs/sec
tar: write error: No space left on device
##[warning] Failed to restore: tar exited with error code 2
```

**Likely causes**
- **The cache is larger than the free disk**: Big dependency or build caches can outgrow what is left on a small runner once the checkout and tooling are present.
- **Disk already consumed by prior steps**: Earlier build artifacts and downloads leave too little room to extract the cache archive.

**Durable fix**

*Free space before the cache step*

Remove unneeded preinstalled SDKs and prune caches early in the job.

shell:
```
df -h
sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/lib/android
docker system prune --all --force
df -h
```

*Shrink or split the cache*

1. Scope the cache key to only what is needed (avoid caching huge build trees).
2. Exclude generated artifacts from the cached paths.
3. Move the job to a runner with a larger disk.

**Prevent recurrence.** Keep cache payloads tight and scoped.

Free preinstalled bloat before restoring large caches.

Right-size disk for cache-heavy pipelines.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/tar-write-error-no-space-cache

### apt-get: "No space left on device" Installing Packages
<!-- slug: no-space-during-apt-get-in-ci -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/no-space-during-apt-get-in-ci

**Symptom.** Install fails with `No space left on device` during download or `dpkg` unpack. Clearing the apt cache or freeing other space lets it complete with no change to the package list.

shell:
```
E: Failed to fetch ... No space left on device
dpkg: error processing archive (--unpack):
 cannot copy extracted data: No space left on device
```

**Likely causes**
- **Apt cache plus unpacked files exhaust the disk**: Downloaded `.deb` archives and their unpacked contents can be large; on a near-full runner they push the disk over the edge.
- **Disk already heavily used by the build**: Checkout, tooling, and prior steps may leave little headroom for an apt install.

**Durable fix**

*Free space and clean the apt cache*

Reclaim room, then install with cache cleanup.

shell:
```
df -h
sudo apt-get clean
sudo rm -rf /var/lib/apt/lists/*
sudo apt-get update && sudo apt-get install -y --no-install-recommends <pkg>
```

*Install fewer or smaller packages*

1. Use `--no-install-recommends` to skip optional dependencies.
2. Remove large preinstalled SDKs you do not need.
3. Move the job to a larger-disk runner if installs are big.

**Prevent recurrence.** Run `apt-get clean` after installs in long jobs.

Prefer `--no-install-recommends`.

Right-size disk for package-heavy setup steps.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/no-space-during-apt-get-in-ci

### CI "Disk quota exceeded" (EDQUOT) Writing Files
<!-- slug: disk-quota-exceeded-in-ci -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/disk-quota-exceeded-in-ci

**Symptom.** A write fails with `Disk quota exceeded` while the device still reports free space. Reducing output or running where the quota is higher resolves it with no code change.

shell:
```
tar: bundle.tar: Cannot write: Disk quota exceeded
##[error] Process completed with exit code 2.
```

**Likely causes**
- **A per-user or per-project quota is set**: Some runner hosts enforce quotas on the home or work volume. Hitting the quota returns EDQUOT regardless of raw free space.
- **A small overlay or tmpfs volume**: Work directories backed by a sized overlay or tmpfs cap usage below the host disk.

**Durable fix**

*Confirm the quota and current usage*

Check whether a quota is in force and how much you are using.

shell:
```
quota -s 2>/dev/null || repquota -a 2>/dev/null
df -h .
du -sh ./* 2>/dev/null | sort -rh | head
```

*Write less or use a higher-limit runner*

1. Trim large intermediate outputs and clean up between steps.
2. Write big artifacts to a path/volume without a tight quota.
3. Move the job to a runner with more headroom.

**Prevent recurrence.** Know the quota on runner work volumes.

Avoid writing huge artifacts into quota-limited paths.

Right-size runners for output-heavy jobs.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/disk-quota-exceeded-in-ci

### CI /tmp Directory Full (ENOSPC on tmpfs)
<!-- slug: tmp-directory-full-in-ci -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/tmp-directory-full-in-ci

**Symptom.** A step fails writing to `/tmp` with `No space left on device`, often during compression, test fixtures, or a downloaded installer. Clearing `/tmp` or redirecting `TMPDIR` fixes it with no code change.

shell:
```
gzip: stdout: No space left on device
mktemp: failed to create file via template '/tmp/build.XXXXXX': No space left on device
```

**Likely causes**
- **Temp files accumulated across steps**: Tools leave behind temp files; on a reused runner `/tmp` can fill before a job cleans up.
- **/tmp is a small tmpfs**: When `/tmp` is RAM-backed and sized small, a large temp write exhausts it even with disk free.

**Durable fix**

*Clear /tmp or point TMPDIR at a bigger path*

Reclaim temp space, or redirect temporary writes to the work disk.

shell:
```
df -h /tmp
rm -rf /tmp/* 2>/dev/null
export TMPDIR="$RUNNER_TEMP"
```

*Reduce temp usage per step*

1. Stream large data instead of staging it in `/tmp`.
2. Clean up temp files within the step that creates them.
3. Use a runner with a larger disk for temp-heavy work.

**Prevent recurrence.** Set `TMPDIR` to the work volume for temp-heavy jobs.

Clean temp files within each step.

Right-size disk and tmpfs for the workload.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/tmp-directory-full-in-ci

### Docker Layer Cache Filled the Runner Disk
<!-- slug: docker-layer-cache-filled-disk -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/docker-layer-cache-filled-disk

**Symptom.** Docker operations fail with `no space left on device`, and `docker system df` shows a large reclaimable build cache. Pruning or a fresh runner clears it with no Dockerfile change.

docker:
```
$ docker system df
TYPE          TOTAL   ACTIVE   SIZE     RECLAIMABLE
Build Cache   142     0        31.7GB   31.7GB (100%)
Error: failed to register layer: no space left on device
```

**Likely causes**
- **BuildKit cache grows unbounded on reused runners**: The build cache persists between jobs on a long-lived runner and is never reclaimed until it fills the disk.
- **Many image layers and dangling images**: Repeated builds leave dangling images and intermediate layers that pile up in the docker data root.

**Durable fix**

*Prune the builder and dangling layers*

Reclaim the build cache and unused images.

shell:
```
docker system df
docker builder prune --all --force
docker image prune --all --force
```

*Cap or scope the cache*

1. Set a cache size limit on the BuildKit builder.
2. Prune the builder cache at the start of heavy build jobs.
3. Use a runner with a larger disk for image-heavy pipelines.

**Prevent recurrence.** Bound the BuildKit cache size.

Prune dangling images between builds.

Right-size disk for build-heavy runners.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/docker-layer-cache-filled-disk

### Gradle "Could not open ... cache", Fix Corrupt Gradle Cache in CI
<!-- slug: gradle-could-not-open-cache -->
Area: java-jvm · class: disk · Source: https://latchkey.dev/learn/java-jvm/gradle-could-not-open-cache

**Symptom.** The build fails early with `Could not open <cp_proj|cp_settings|cache> generic class cache for ...`, often citing a `.bin` file. Deleting `~/.gradle/caches` and rebuilding fixes it, which points squarely at a corrupt cache.

gradle output:
```
* What went wrong:
Could not open cp_proj generic class cache for build file
'/workspace/build.gradle' (/root/.gradle/caches/8.8/scripts/.../classes).
> Could not read workspace metadata ... (corrupt)
```

**Likely causes**
- **Corrupt cache from an interrupted build**: An OOM-kill, a runner timeout, or a SIGKILL mid-write leaves a partially-written cache file. Gradle cannot deserialize it on the next run.
- **Stale cache restored across incompatible builds**: A CI cache restored from a different Gradle version or a different machine layout can leave entries Gradle refuses to open.

**Durable fix**

*Clear the corrupt cache and rebuild*

Remove the cache directory and let Gradle rebuild it from scratch.

Terminal:
```
rm -rf ~/.gradle/caches
./gradlew clean build
```

*Key the CI cache so corruption cannot persist*

Version the cache key by Gradle version and build scripts, and avoid saving the cache from a failed run.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.gradle/caches
    key: gradle-${{ runner.os }}-${{ hashFiles('**/*.gradle*', 'gradle/wrapper/gradle-wrapper.properties') }}
```

> Clearing the cache and re-running typically clears a one-off corruption; if it recurs, the prior build is being killed (OOM/timeout) and persisting a half-written cache, fix that root cause.

**Prevent recurrence.** Do not persist `~/.gradle/caches` from interrupted/OOM-killed runs.

Version the cache key by Gradle version and build scripts.

Right-size memory so builds are not OOM-killed mid-write.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-could-not-open-cache

### Gradle "Could not create service of type ...", Fix Daemon Startup in CI
<!-- slug: gradle-could-not-create-service -->
Area: java-jvm · class: disk · Source: https://latchkey.dev/learn/java-jvm/gradle-could-not-create-service

**Symptom.** The build fails before any task with `Gradle could not start your build.` and `Could not create service of type <X> using <Services>`. It happens during bootstrap, not in your build logic.

gradle output:
```
FAILURE: Build failed with an exception.
* What went wrong:
Gradle could not start your build.
> Could not create service of type FileHasher using
  GradleUserHomeScopeServices.createCachingFileHasher().
   > Could not open ... cache (corrupt).
```

**Likely causes**
- **Corrupt or unwritable Gradle user home**: A corrupt `~/.gradle/caches`, or a Gradle user home the job user cannot write (wrong ownership in a container, HOME unset), stops service initialization.
- **Incompatible JDK running Gradle**: Running Gradle on a JDK outside its supported range can break service creation during bootstrap, before your build is configured.

**Durable fix**

*Reset the Gradle user home*

Clear caches and ensure the Gradle user home is writable by the job user.

Terminal:
```
rm -rf ~/.gradle/caches
export GRADLE_USER_HOME="$PWD/.gradle"
mkdir -p "$GRADLE_USER_HOME"
./gradlew --no-daemon help
```

*Run Gradle on a supported JDK*

Provision a JDK within the Gradle version’s supported range for the Gradle-runtime process.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '17'
- run: ./gradlew --version
```

> Clearing a corrupt user home and retrying often clears a one-off; a wrong-owner HOME or an unsupported JDK fails identically until fixed.

**Prevent recurrence.** Set `GRADLE_USER_HOME` to a writable, cacheable path in CI.

Ensure HOME and ownership are correct for the job user in containers.

Keep the Gradle wrapper aligned with a supported JDK.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-could-not-create-service

### Gradle "Timeout waiting to lock", Fix Cache Lock Contention in CI
<!-- slug: gradle-timeout-waiting-to-lock -->
Area: java-jvm · class: disk · Source: https://latchkey.dev/learn/java-jvm/gradle-timeout-waiting-to-lock

**Symptom.** The build hangs, then fails with `Timeout waiting to lock <cache>. It is currently in use by another Gradle instance.` and often an owner PID. Re-running after the stale process is gone, or isolating the home, fixes it.

gradle output:
```
* What went wrong:
Timeout waiting to lock artifact cache
(/root/.gradle/caches/modules-2). It is currently in use by another Gradle
instance.
Owner PID: 1234
Our PID: 5678
```

**Likely causes**
- **Stale lock from a crashed/killed build**: A build that was SIGKILLed or OOM-killed never released its cache lock. The next build waits, then times out trying to acquire it.
- **Concurrent Gradle processes sharing one home**: Two jobs (or matrix legs) on the same runner sharing `~/.gradle` contend for the same lock, and one times out.

**Durable fix**

*Give each job its own Gradle user home*

Isolate the Gradle user home so concurrent builds do not contend for one lock.

.github/workflows/ci.yml:
```
export GRADLE_USER_HOME="$RUNNER_TEMP/gradle-${{ github.run_id }}-${{ strategy.job-index }}"
./gradlew --no-daemon build
```

*Clear a stale lock from a dead process*

If no Gradle is actually running, remove the leftover lock and rebuild.

Terminal:
```
pkill -f gradle || true
rm -f ~/.gradle/caches/**/*.lock
./gradlew --no-daemon build
```

> A stale lock from a crashed build clears once removed; persistent contention means two live processes share one home, isolate them.

**Prevent recurrence.** Use a per-job `GRADLE_USER_HOME` for parallel/matrix builds on shared runners.

Run `--no-daemon` in CI so no long-lived daemon holds locks.

Avoid persisting cache locks across runs.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-timeout-waiting-to-lock

### Jenkins Agent "No space left on device", Fix Disk Exhaustion
<!-- slug: jenkins-agent-disk-no-space -->
Area: jenkins · class: disk · Source: https://latchkey.dev/learn/jenkins/jenkins-agent-disk-no-space

**Symptom.** A build fails with `No space left on device` (or `write error: No space left on device`) during checkout, build, or a Docker step. `df -h` on the agent shows the workspace or Docker volume at or near 100%.

Jenkins console:
```
fatal: write error: No space left on device
# or from a Docker build
failed to copy files: write /var/lib/docker/...: no space left on device
```

**Likely causes**
- **Workspaces and old builds not cleaned**: Many jobs leave large workspaces, and undiscarded build history/artifacts accumulate on the agent and controller until the disk fills.
- **Docker images and layers piling up**: Repeated `docker build`/`pull` on a long-lived agent fills `/var/lib/docker` with dangling images, layers, and build cache that nothing prunes.

**Durable fix**

*Clean the workspace and prune Docker*

Free space as part of the pipeline or on the agent host.

Jenkinsfile:
```
cleanWs()                 // Workspace Cleanup plugin, in post {}
sh 'docker system prune -af --volumes'   // reclaim image/layer/cache space
```

> Latchkey self-healing detects disk-exhaustion (ENOSPC) failures and retries the build on an agent with free disk.

*Bound retention and use ephemeral agents*

1. Add "Discard old builds" so artifacts/logs do not accumulate indefinitely.
2. Run builds on ephemeral (container/cloud) agents that start with a clean disk.
3. Schedule `docker system prune` and stale-workspace cleanup on persistent agents.

**Prevent recurrence.** Add `cleanWs()` and "Discard old builds" to every heavy job.

Prefer ephemeral agents so disk never accumulates across builds.

Monitor agent disk and prune Docker on a schedule.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-agent-disk-no-space

### pip "OSError: [Errno 28] No space left on device" in CI
<!-- slug: pip-could-not-install-no-space -->
Area: python · class: disk · Source: https://latchkey.dev/learn/python/pip-could-not-install-no-space

**Symptom.** pip fails mid-install with `[Errno 28] No space left on device`, often while unpacking a big wheel or writing to `/tmp`. Freeing disk or pointing the cache elsewhere makes the same command succeed.

pip output:
```
ERROR: Could not install packages due to an OSError: [Errno 28]
No space left on device

  Errno 28] No space left on device: '/tmp/pip-unpack-abcd1234/torch-...whl'
```

**Likely causes**
- **Small runner disk and large wheels**: GPU/scientific wheels are hundreds of MB each. Downloading, caching, and unpacking several at once overflows a constrained runner volume.
- **A full /tmp or pip cache**: pip unpacks into `/tmp` and caches under `~/.cache/pip`. If `/tmp` is a small tmpfs or the cache grew unbounded, the device fills.

**Durable fix**

*Free space and avoid caching big artifacts*

Reclaim disk and skip caching for one-shot large installs.

Terminal:
```
df -h
pip cache purge
pip install --no-cache-dir -r requirements.txt
```

*Point TMPDIR and the cache at a larger volume*

Move pip’s scratch and cache to a roomier mount when the default device is small.

Terminal:
```
export TMPDIR=/mnt/scratch/tmp
export PIP_CACHE_DIR=/mnt/scratch/pip-cache
mkdir -p "$TMPDIR" "$PIP_CACHE_DIR"
pip install -r requirements.txt
```

**Prevent recurrence.** Use a runner with enough disk for your largest wheel set.

Use `--no-cache-dir` for one-off jobs that pull huge wheels.

Prune unused Docker layers/artifacts earlier in the job to reclaim space.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-could-not-install-no-space

### Bundler "Gem::FilePermissionError ... write permissions" in CI
<!-- slug: bundler-gem-file-permission-error -->
Area: ruby · class: disk · Source: https://latchkey.dev/learn/ruby/bundler-gem-file-permission-error

**Symptom.** bundle install or gem install fails with Gem::FilePermissionError "You don’t have write permissions for the /usr/local/... directory". The install targets a system gem dir the job user cannot write.

gem output:
```
Gem::FilePermissionError: You don't have write permissions for the
/usr/local/lib/ruby/gems/3.3.0 directory.
```

**Likely causes**
- **Installing into a root-owned system gem dir**: The default GEM_HOME is a system path owned by root. A job running as a non-root user cannot write there, so the install is denied.
- **Mismatched ownership on a cached gem dir**: A restored cache or a volume mounted with different ownership leaves the gem directory unwritable by the current user.

**Durable fix**

*Install gems into a vendored path*

Direct Bundler to a project-local directory the job owns, no system write needed.

Terminal:
```
bundle config set --local path vendor/bundle
bundle install
```

*Use a user gem dir or fix ownership*

Terminal:
```
# install into the user's gem home
export GEM_HOME="$HOME/.gem"
export PATH="$GEM_HOME/bin:$PATH"
# or correct ownership of a cached dir
chown -R "$(id -u):$(id -g)" vendor/bundle
```

> Prefer a vendored or user path over sudo gem install, root-owned gems make the next non-root run fail the same way.

**Prevent recurrence.** Set bundle path to vendor/bundle so installs stay project-local.

Run the job and any cache restore as a consistent user.

Avoid sudo gem install in CI; it creates root-owned gems.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-gem-file-permission-error

### CI "tar: write error: No space left on device", Disk Full on Extract
<!-- slug: runner-tar-write-error-no-space -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-tar-write-error-no-space

**Symptom.** tar aborts mid-operation with `tar: write error: No space left on device`, often leaving a partially-extracted tree. `df -h` shows the filesystem at 100%. Re-running after cleanup, or on a larger-disk runner, succeeds unchanged.

CI log:
```
tar: app/dist/bundle.js: Wrote only 4096 of 10240 bytes
tar: Exiting with failure status due to previous errors
tar: write error: No space left on device
```

**Likely causes**
- **The extracted/created archive exceeds free space**: Large archives expand to more than the disk holds, especially when both the archive and its expanded contents sit on the same filesystem during extraction.
- **Accumulated caches and artifacts left little room**: On a reused runner, prior caches, layers, and artifacts already consumed most of the disk, so a normal extract tips it over.

**Durable fix**

*See what filled the disk*

Check free space and the biggest consumers before deleting.

Terminal:
```
df -h
du -xh / 2>/dev/null | sort -rh | head -20
```

*Reclaim space or extract elsewhere*

1. Prune caches, container data, and old artifacts to free room.
2. Extract to a path on a larger volume, or delete the archive after extracting if both share a disk.
3. Move archive-heavy jobs to a runner with a bigger disk.

**Prevent recurrence.** Add a cleanup step before large extracts on reused runners.

Keep archives and their expanded output on a disk sized for both.

Monitor `df -h` so disk pressure is caught before the extract fails.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-tar-write-error-no-space

### CI "gzip: stdout: No space left on device", Disk Full While Compressing
<!-- slug: runner-gzip-stdout-no-space -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-gzip-stdout-no-space

**Symptom.** A compression step fails with `gzip: stdout: No space left on device`, frequently while producing a `.tar.gz` artifact or log bundle. The output file is left truncated. `df -h` confirms the target filesystem is at 100%.

CI log:
```
tar -czf artifact.tar.gz ./build
gzip: stdout: No space left on device
tar: artifact.tar.gz: Cannot write: Broken pipe
```

**Likely causes**
- **The compressed output has nowhere to land**: Even though compression shrinks data, the output still needs disk. If the source already nearly fills the volume, writing the archive alongside it exhausts the remaining space.
- **The disk was already near full from caches/artifacts**: Prior build output, caches, and artifacts left little headroom, so the compression write is what crosses the line.

**Durable fix**

*Check and reclaim disk*

Confirm the full filesystem, then free space.

Terminal:
```
df -h
du -sh ./* 2>/dev/null | sort -rh | head
docker system prune -af --volumes
```

*Write the archive to a roomier volume*

1. Direct the output to a path on a larger disk (e.g. the runner temp/scratch volume).
2. Compress in chunks or exclude large unneeded paths so the output is smaller.
3. Delete the source tree after archiving if both share a near-full disk.

**Prevent recurrence.** Write artifacts to a volume sized for source plus compressed output.

Trim what you archive so outputs stay small.

Watch disk usage before artifact/compression steps on reused runners.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-gzip-stdout-no-space

### Node.js "ENOSPC: no space left on device, write" in CI
<!-- slug: runner-node-enospc-write -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-node-enospc-write

**Symptom.** A Node tool (bundler, test runner, build script) fails with `ENOSPC: no space left on device, write`. The process is alive to report it, but the underlying disk is full. `df -h` shows the filesystem at 100%; re-running after cleanup succeeds.

CI log:
```
Error: ENOSPC: no space left on device, write
    at writeBuffer (node:internal/fs/utils)
  errno: -28, code: 'ENOSPC', syscall: 'write'
```

**Likely causes**
- **The runner disk is genuinely full**: Build output, caches, container layers, and artifacts filled the filesystem. The next write, wherever it happens, fails with ENOSPC.
- **A single job wrote more than the disk holds**: Large generated assets, source maps, or bundles can exhaust a small runner disk within one job, even on a clean runner.

**Durable fix**

*Confirm the full disk and the big consumers*

Terminal:
```
df -h
du -xh / 2>/dev/null | sort -rh | head -20
```

*Reclaim space or write less*

1. Prune caches, container data, and old artifacts to free room.
2. Disable or trim large outputs you do not need (e.g. source maps) for the build.
3. Move output-heavy jobs to a runner with a larger disk.

**Prevent recurrence.** Add a cleanup/prune step on long-lived runners before heavy writes.

Bound generated output size and skip artifacts you do not consume.

Monitor `df -h` in CI to catch creeping disk usage.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-node-enospc-write

### Python "IOError: [Errno 28] No space left on device" in CI
<!-- slug: runner-ioerror-errno-28-no-space -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-ioerror-errno-28-no-space

**Symptom.** A Python step fails with `OSError: [Errno 28] No space left on device` while writing a file, a cache, a model checkpoint, or a temp file. The disk is full; `df -h` confirms 100%. Cleanup or a bigger disk fixes it with no code change.

Python traceback:
```
OSError: [Errno 28] No space left on device
# during e.g. open(path, 'w').write(...), shutil.copy, or torch.save(...)
```

**Likely causes**
- **The runner disk is full**: Caches (`~/.cache/pip`), datasets, checkpoints, and build output filled the filesystem. The next write, wherever it lands, fails with errno 28.
- **A large dataset or model artifact exceeded the disk**: Data-heavy Python jobs (ML training, large downloads) can write more than a small runner disk holds within a single step.

**Durable fix**

*Check space and the largest paths*

Terminal:
```
df -h
du -xh ~ /tmp 2>/dev/null | sort -rh | head
```

*Reclaim space or relocate large writes*

1. Clear caches (`pip cache purge`, `rm -rf ~/.cache/*`) and old artifacts.
2. Write large outputs (checkpoints, datasets) to a larger scratch volume.
3. Stream/process data instead of materializing it all on disk.

**Prevent recurrence.** Clean caches between jobs on reused runners.

Point large-output paths at a roomy scratch volume.

Use larger-disk runners for data- or model-heavy pipelines.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-ioerror-errno-28-no-space

### CI "inotify watch limit reached" (ENOSPC), Raise max_user_watches
<!-- slug: runner-inotify-watch-limit-reached -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-inotify-watch-limit-reached

**Symptom.** A dev server, bundler, or test watcher fails with `ENOSPC: System limit for number of file watchers reached` or `inotify watch limit reached`, even though `df -h` shows free disk. It happens when watching a large tree (e.g. `node_modules`).

CI log:
```
Error: ENOSPC: System limit for number of file watchers reached,
watch '/app/node_modules/.../src'
```

**Likely causes**
- **Too many files watched at once**: File watchers register one inotify watch per directory/file. Watching a huge tree (node_modules, a monorepo) can exceed `fs.inotify.max_user_watches`, which the kernel reports as ENOSPC.
- **A low default watch limit**: Some images set a small `max_user_watches` (e.g. 8192). File-heavy projects blow past it the moment a watcher starts.

**Durable fix**

*Raise the inotify watch limit*

Increase the kernel limit for the job; this is the standard fix.

Terminal:
```
sysctl fs.inotify.max_user_watches          # current limit
sudo sysctl -w fs.inotify.max_user_watches=524288
```

*Watch fewer files (or do not watch at all)*

1. Exclude large directories (`node_modules`, build output) from the watcher.
2. In CI, run tools in non-watch/CI mode (`--watch=false`, `CI=true`) since watching is rarely needed in a one-shot job.
3. Use polling only as a last resort, it is slower but avoids inotify entirely.

**Prevent recurrence.** Set a generous `fs.inotify.max_user_watches` on runners that build file-heavy projects.

Disable file watching in CI runs that do not need it.

Exclude dependency and build directories from watchers.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-inotify-watch-limit-reached

### CI "Read-only file system" (EROFS), Why Writes Fail on Runners
<!-- slug: runner-read-only-file-system -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-read-only-file-system

**Symptom.** A step fails with `Read-only file system` when creating or modifying a file. Sometimes the path was always read-only (a read-only volume or container layer); sometimes a previously-writable disk flipped to read-only mid-job after an I/O error.

CI log:
```
cp: cannot create regular file '/opt/app/config': Read-only file system
# or, after a disk error, dmesg shows:
EXT4-fs error ... Remounting filesystem read-only
```

**Likely causes**
- **Writing to a read-only mount or layer**: A container’s image layer, a read-only volume, or a path like `/usr` mounted read-only rejects writes by design. The fix is to write to a writable path (a mounted volume, `$RUNNER_TEMP`, the workspace).
- **The kernel remounted the filesystem read-only after an I/O error**: On detecting filesystem corruption or a failing disk, the kernel remounts read-only to prevent further damage. This is a transient infrastructure fault, a fresh runner with a healthy disk recovers.

**Durable fix**

*Determine why it is read-only*

Check the mount flags and the kernel log to tell a by-design read-only mount from a fault remount.

Terminal:
```
mount | grep -E ' ro,| ro '
dmesg -T | grep -i -E 'remounting filesystem read-only|ext4-fs error|i/o error'
```

*Act on the cause*

1. By-design read-only path: write to a writable location (workspace, `$RUNNER_TEMP`, a mounted volume).
2. Fault remount (dmesg shows I/O errors): retry on a fresh runner, the disk is unhealthy, not your code.
3. For containers, mount a writable volume for paths the job must write.

**Prevent recurrence.** Write only to known-writable paths (workspace, temp, mounted volumes).

Treat a mid-job read-only remount as a hardware/infra fault and move runners.

Mount writable volumes for any container path the job updates.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-read-only-file-system

### CI Runner "DiskPressure" / Evicted, Node Disk Exhaustion
<!-- slug: runner-disk-pressure-evicted -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-disk-pressure-evicted

**Symptom.** A self-hosted (Kubernetes-backed) runner job dies abruptly and the pod shows `Evicted` with reason `The node was low on resource: ephemeral-storage` or a `DiskPressure` node condition. Re-running, often on a different node, completes.

Pod status:
```
Status: Failed
Reason: Evicted
Message: The node was low on resource: ephemeral-storage. Threshold quantity: ...
# node condition: DiskPressure=True
```

**Likely causes**
- **Node ephemeral storage / image disk ran low**: Accumulated container images, layers, logs, and pod scratch on the node crossed the kubelet’s disk eviction threshold, triggering `DiskPressure` and pod eviction.
- **The job wrote more ephemeral storage than allowed**: A pod exceeding its `ephemeral-storage` request/limit, or filling the node’s scratch, is evicted to protect the node.

**Durable fix**

*Inspect node disk and eviction state*

Confirm the eviction reason and the node’s disk condition.

Terminal:
```
kubectl describe node <node> | grep -A3 -i diskpressure
kubectl get events --field-selector reason=Evicted
```

*Reclaim node disk or schedule elsewhere*

1. Prune unused images on the node (image garbage collection / `crictl rmi --prune`).
2. Set realistic `ephemeral-storage` requests/limits so the scheduler places jobs on nodes with room.
3. Retry the job, eviction is transient and a healthier node usually completes it.

**Prevent recurrence.** Enable aggressive image garbage collection on runner nodes.

Set ephemeral-storage requests/limits for runner pods.

Right-size node disk for the image and scratch footprint of CI jobs.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-disk-pressure-evicted

### CI "docker pull" / "write blob: no space left on device", Layer Disk Full
<!-- slug: runner-docker-pull-no-space-image-layers -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-docker-pull-no-space-image-layers

**Symptom.** A pull or build fails with `failed to register layer: ... no space left on device` or `write /var/lib/docker/...: no space left on device`. `df -h` shows the docker data filesystem at 100%. Pruning images, or using a bigger disk, resolves it.

CI log:
```
failed to register layer: write /var/lib/docker/overlay2/.../diff/...:
no space left on device
```

**Likely causes**
- **Accumulated image layers and build cache**: On a reused runner, pulled images, dangling layers, and BuildKit cache pile up in the docker data root until a new pull cannot write its layers.
- **A single large image exceeds remaining space**: Pulling a multi-gigabyte image on a runner with a small or already-used disk can exhaust it within one pull.

**Durable fix**

*Check docker disk usage*

See how much the docker data root is consuming and what is reclaimable.

Terminal:
```
df -h
docker system df
```

*Prune images and reclaim space*

Remove unused images, layers, and build cache. Safe on a CI runner since the next job re-pulls what it needs.

Terminal:
```
docker system prune --all --force --volumes
docker builder prune --all --force
df -h
```

**Prevent recurrence.** Prune docker data at the start of jobs on long-lived runners.

Use runners with a docker data disk sized for your images and cache.

Pull only the image tags you need; avoid stacking many large images.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-docker-pull-no-space-image-layers

### CI "No space left on device", Free Runner Disk
<!-- slug: runner-no-space-left-on-device -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-no-space-left-on-device

**Symptom.** A step fails mid-write with `No space left on device`. It can appear while extracting an archive, writing a build output, caching dependencies, or saving an artifact. Re-running on a fresh runner, or after cleanup, succeeds with no code change.

CI log:
```
tar: write error: No space left on device
# or
write /home/runner/work/.../bundle.js: no space left on device
##[error] Process completed with exit code 1.
```

**Likely causes**
- **Accumulated caches, layers, and artifacts**: On a reused or long-lived runner, dependency caches, container layers, and old artifacts pile up across jobs until the disk fills.
- **A single job writes more than the disk holds**: Large checkouts, generated assets, datasets, or build outputs can exhaust a small runner disk within one job, even on a clean runner.

**Durable fix**

*See where the space went*

Check free space and the biggest consumers before deleting anything.

Terminal:
```
df -h
du -xh / 2>/dev/null | sort -rh | head -20
```

*Reclaim space*

Prune the usual offenders. On a CI runner this is safe because the next job starts fresh.

Terminal:
```
docker system prune --all --force --volumes
sudo rm -rf /usr/share/dotnet /opt/ghc /usr/local/lib/android
df -h
```

*Write less per job*

1. Use a shallow clone (`fetch-depth: 1`) so the checkout is smaller.
2. Stream or clean up large downloads instead of keeping them on disk.
3. Move image-heavy or dataset-heavy jobs to runners with bigger disks.

**Prevent recurrence.** Add a cleanup/prune step at the start of jobs on long-lived runners.

Monitor `df -h` in CI to catch creeping disk usage early.

Use larger-disk runners for image- or data-heavy pipelines.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-no-space-left-on-device

### CI "No space left on device" with Free Bytes, Inode Exhaustion
<!-- slug: runner-inode-exhaustion-no-space -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-inode-exhaustion-no-space

**Symptom.** Creating a file fails with `No space left on device`, but `df -h` reports free space. `df -i` tells the real story: `IUse%` is 100% and `IFree` is 0. Usually caused by millions of tiny files (node_modules, caches, package metadata).

Terminal:
```
$ df -h /
Filesystem  Size  Used Avail Use% Mounted on
/dev/root    40G   18G   22G  46% /
$ touch x
touch: cannot touch 'x': No space left on device
$ df -i /
Filesystem  Inodes  IUsed IFree IUse% Mounted on
/dev/root  2560000 2560000     0  100% /
```

**Likely causes**
- **Too many small files exhausted the inode table**: Each file consumes one inode regardless of size. Huge dependency trees, package caches, or generated files can use up every inode while leaving most bytes free.
- **A fixed inode count set at filesystem creation**: ext4 inode counts are fixed at `mkfs` time. A runner image provisioned with a low inode ratio runs out of inodes long before it runs out of bytes.

**Durable fix**

*Confirm it is inodes, not bytes*

Check inode usage and find the directories holding the most files.

Terminal:
```
df -i
for d in /*; do echo "$(find "$d" -xdev 2>/dev/null | wc -l) $d"; done | sort -rn | head
```

*Delete the file-heavy directories*

Remove the caches or dependency trees holding millions of inodes.

Terminal:
```
rm -rf node_modules ~/.cache/pip ~/.npm /tmp/*
df -i
```

> On a CI runner this is safe, the next job reinstalls what it needs. On a shared host, identify the offending directory before deleting.

**Prevent recurrence.** Clean dependency caches between jobs on reused runners.

Provision runner filesystems with an adequate inode ratio for file-heavy stacks.

Prefer package managers/caches that store fewer, larger files where possible.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-inode-exhaustion-no-space

### CI "/tmp" Full, No Space Left on the Temp Filesystem
<!-- slug: runner-tmp-directory-full -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-tmp-directory-full

**Symptom.** A compiler, archiver, or test run fails with `No space left on device` while writing under `/tmp`, even though `df -h /` shows the root filesystem has room. `df -h /tmp` shows the temp filesystem at 100%.

CI log:
```
cc1plus: error: /tmp/ccXXXXXX.s: No space left on device
# or
gzip: /tmp/build-12345.tar.gz: No space left on device
```

**Likely causes**
- **/tmp is a small or RAM-backed filesystem**: When `/tmp` is mounted as `tmpfs`, it is sized to a fraction of RAM and counts against memory. A build writing large intermediate files there fills it quickly.
- **Temp files are not cleaned up**: Tools that write to `/tmp` (compilers, packagers, test fixtures) may leave large files behind, accumulating across steps on a reused runner.

**Durable fix**

*Inspect and clear /tmp*

See what is filling the temp filesystem and remove stale files.

Terminal:
```
df -h /tmp
du -sh /tmp/* 2>/dev/null | sort -rh | head
rm -rf /tmp/*
```

*Point TMPDIR at a larger disk*

Redirect temporary files to a directory on the roomier main disk.

Terminal:
```
export TMPDIR="$RUNNER_TEMP"   # or any path on the large disk
mkdir -p "$TMPDIR"
```

> Many tools honor `TMPDIR` (also `TMP`/`TEMP`). Set it before the step that writes large temp files.

**Prevent recurrence.** Set `TMPDIR` to a path on the large disk for temp-heavy jobs.

Clean `/tmp` between steps on reused runners.

Avoid RAM-backed `/tmp` when builds need large intermediate files.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-tmp-directory-full

### CI Cache Directory Bloat Filling Runner Disk
<!-- slug: runner-cache-directory-bloat -->
Area: runner-infra · class: disk · Source: https://latchkey.dev/learn/runner-infra/runner-cache-directory-bloat

**Symptom.** Builds run fine for a while, then start failing with `No space left on device`. The culprit is a steadily growing cache directory (`~/.cache`, `~/.gradle`, `~/.m2`, BuildKit cache, `~/.cargo`) that keeps every version it has ever seen.

CI log:
```
No space left on device
# investigation:
$ du -sh ~/.cache ~/.gradle ~/.m2 /var/lib/docker 2>/dev/null
18G   /var/lib/docker
7.2G  ~/.gradle
3.1G  ~/.cache
```

**Likely causes**
- **Caches accumulate every version forever**: Dependency and build caches add new entries on each run but rarely evict old ones. Over many jobs, obsolete versions and layers dominate the cache size.
- **Reused runners never start clean**: On a self-hosted or long-lived runner the cache persists across jobs by design. Without a size cap or prune, it grows until it fills the disk.

**Durable fix**

*Find and measure the big caches*

Terminal:
```
du -sh ~/.cache ~/.gradle ~/.m2 ~/.cargo /var/lib/docker 2>/dev/null | sort -rh
```

*Prune and bound the caches*

1. Prune build-tool caches (`docker builder prune`, `go clean -cache`, `npm cache clean --force`).
2. Add a size limit or retention policy where the cache tool supports it.
3. Key hosted caches (`actions/cache`) on a lockfile hash so stale entries roll off instead of stacking.

**Prevent recurrence.** Bound or periodically prune caches on long-lived runners.

Key caches on lockfile hashes so they self-rotate.

Track cache directory sizes alongside `df -h` in CI.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-cache-directory-bloat
