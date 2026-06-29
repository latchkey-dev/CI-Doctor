# Other transient & mechanical failures: self-healable errors

Errors whose failure class is **other**: transient or mechanical, recoverable by a retry with the right remediation. Each entry has the durable fix and the canonical writeup.

> Generated from Latchkey Learn (https://latchkey.dev/learn). Do not edit by hand; run `node scripts/generate-skill.mjs` to regenerate.

## Other transient & mechanical failures

### Bitbucket Deployment Environment Locked (deployment in progress)
<!-- slug: bitbucket-deployment-environment-locked-in-ci -->
Area: bitbucket-pipelines · class: concurrency · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-deployment-environment-locked-in-ci

**Symptom.** A deployment step waits or is blocked noting the environment is locked because a deployment is in progress. It proceeds once the in-flight deploy completes, or you can cancel/queue it.

bitbucket-pipelines:
```
Deployment to "staging" is locked: another deployment to this
environment is currently in progress.
```

**Likely causes**
- **Concurrent deploy to the same environment**: Two pipelines tried to deploy to the same environment at once. Bitbucket locks the environment so deployments do not overlap.
- **A previous deploy still running or stuck**: An in-flight (or hung) deployment keeps the lock until it finishes or is stopped, blocking the next one.

**Durable fix**

*Let the in-flight deploy finish, then retry*

1. Wait for the current deployment to complete; the lock releases automatically.
2. If a deploy is stuck, stop it from the Pipelines UI to free the environment.
3. Re-run the blocked deployment once the lock clears.

*Serialize deploys deliberately*

Avoid launching concurrent deploys to the same environment.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient lock contention, so a deploy briefly blocked by concurrency is retried rather than failed.

**Prevent recurrence.** Avoid triggering concurrent deploys to the same environment.

Watch for stuck deployments holding the lock.

Use deployment ordering so deploys queue instead of collide.

> **Self-healable (concurrency).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-deployment-environment-locked-in-ci

### Azure Pipelines Run Queued While Parallelism Grant Is Pending
<!-- slug: azure-parallelism-grant-pending -->
Area: azure-pipelines · class: parallelism · Source: https://latchkey.dev/learn/azure-pipelines/azure-parallelism-grant-pending

**Symptom.** Hosted runs stay queued with a note that hosted parallelism is pending, not a hard rejection. Once the grant is approved or the purchased job is provisioned, queued runs start without any YAML change.

Azure DevOps:
```
The run is queued. Hosted parallelism for this organization is pending
and will be available shortly. The job will start automatically.
```

**Likely causes**
- **Grant approved but not yet propagated**: A just-approved free grant or a freshly purchased parallel job can take a short time to propagate to the scheduler. Runs wait in the queue meanwhile.
- **Temporary capacity contention during rollout**: During the transition the org briefly has zero usable hosted slots, so runs queue until capacity is live.

**Durable fix**

*Wait for the grant to propagate, then it auto-starts*

This is a transient capacity gate, not a code error, queued runs pick up on their own once parallelism is live.

> No YAML change is needed. If the wait is unusually long, re-queue the run or fall back to a self-hosted pool while the grant settles.

*Fall back to a self-hosted pool meanwhile*

A self-hosted pool runs without hosted parallelism, unblocking urgent work during the window.

azure-pipelines.yml:
```
pool:
  name: Default   # self-hosted — no hosted parallelism needed
```

**Prevent recurrence.** Request the parallelism grant ahead of needing hosted capacity.

Keep a self-hosted pool as a fallback during grant transitions.

Monitor parallel-job availability after a purchase or grant change.

> **Self-healable (parallelism).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-parallelism-grant-pending

### Docker buildx "failed to dial gRPC: buildkitd" in CI
<!-- slug: docker-buildx-failed-to-dial-grpc-buildkitd-in-ci -->
Area: docker · class: infra · Source: https://latchkey.dev/learn/docker/docker-buildx-failed-to-dial-grpc-buildkitd-in-ci

**Symptom.** A `docker buildx build` fails before any step with `error: failed to dial gRPC: ... buildkitd: connection refused` (or a context-deadline dial error). `docker buildx inspect` shows the builder is not running.

docker:
```
ERROR: failed to dial gRPC: rpc error: code = Unavailable desc =
connection error: desc = "transport: Error while dialing: dial unix ...buildkitd.sock: connect: connection refused"
```

**Likely causes**
- **The BuildKit container is not running**: The `docker-container` driver runs BuildKit in a container. If it was never bootstrapped, was removed, or crashed, buildx has nothing to dial.
- **The builder was not bootstrapped**: Creating a builder does not start it; without `--bootstrap` (or a first build that starts it), the gRPC endpoint is not up.
- **buildkitd crashed (OOM or disk pressure)**: A buildkitd that died mid-job, often from memory or disk pressure on the runner, drops the gRPC connection.

**Durable fix**

*Bootstrap (or recreate) the builder*

Start the builder explicitly and confirm it is running before building.

Terminal:
```
docker buildx create --name ci --driver docker-container --use
docker buildx inspect --bootstrap
docker buildx build -t myorg/api:1.4.2 .
```

*Reset a crashed builder and retry*

Remove and recreate the builder if buildkitd died, then rebuild.

Terminal:
```
docker buildx rm ci || true
docker buildx create --name ci --driver docker-container --use --bootstrap
```

> Latchkey managed runners auto-retry transient infrastructure failures, so a buildkitd that dropped its gRPC connection mid-job is typically retried on a healthy builder. A builder that never bootstrapped is a setup issue, bootstrap it rather than relying on retry.

**Prevent recurrence.** Bootstrap the builder (or let setup-buildx-action do it) before building.

Give buildkitd enough memory/disk so it does not crash under load.

Recreate a dead `docker-container` builder instead of reusing it.

> **Self-healable (infra).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-buildx-failed-to-dial-grpc-buildkitd-in-ci

### Docker "failed to solve: rpc error: code = Canceled" in CI
<!-- slug: docker-failed-to-solve-rpc-error-canceled-in-ci -->
Area: docker · class: infra · Source: https://latchkey.dev/learn/docker/docker-failed-to-solve-rpc-error-canceled-in-ci

**Symptom.** A long-running build stops partway with `failed to solve: rpc error: code = Canceled desc = context canceled`. It is not a Dockerfile error, the build context was cancelled before it finished.

docker:
```
#14 [build 5/7] RUN go build ./...
#14 CANCELED
ERROR: failed to solve: rpc error: code = Canceled desc = context canceled
```

**Likely causes**
- **The CI job hit its time limit**: When the surrounding job is cancelled (timeout or manual cancel), buildx receives a cancellation and the in-flight solve is reported as Canceled.
- **The builder or runner was torn down mid-build**: If the `docker-container` builder or the runner itself goes away during the build, the gRPC stream is cancelled.
- **buildkitd connection dropped**: A dropped connection to buildkitd (crash, network blip) cancels the active solve.

**Durable fix**

*Raise the job timeout and reduce build time*

Give the build enough time and cut its duration with caching and parallelism.

.github/workflows/build.yml:
```
jobs:
  build:
    timeout-minutes: 45
    steps:
      - uses: docker/build-push-action@v6
        with:
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

*Retry a build cancelled by infra, then stabilize the builder*

A cancellation from a torn-down builder is retryable; a job-timeout cancellation needs a faster or longer-budgeted build.

> Latchkey managed runners auto-retry transient infrastructure failures, so a build cancelled by a builder/runner teardown is typically retried cleanly. A Canceled that is really a job timeout will recur until you shorten the build or raise the timeout.

**Prevent recurrence.** Set a job timeout that comfortably fits the build.

Cache layers so builds finish well inside the time budget.

Keep buildkitd healthy so connections do not drop mid-solve.

> **Self-healable (infra).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-failed-to-solve-rpc-error-canceled-in-ci

### Docker "failed to solve: DeadlineExceeded" (Build Timeout) in CI
<!-- slug: docker-failed-to-solve-deadline-exceeded-in-ci -->
Area: docker · class: infra · Source: https://latchkey.dev/learn/docker/docker-failed-to-solve-deadline-exceeded-in-ci

**Symptom.** A build fails with `failed to solve: ... context deadline exceeded` / `DeadlineExceeded`, often while pulling a base image, importing cache, or in a long download step.

docker:
```
#5 [internal] load metadata for docker.io/library/node:20
#5 ERROR: failed to solve: failed to fetch ...: context deadline exceeded (Client.Timeout exceeded while awaiting headers)
```

**Likely causes**
- **A slow or unresponsive registry/remote**: Pulling base-image metadata or cache from a slow registry can exceed the client deadline, surfacing as DeadlineExceeded.
- **The build step itself is too slow**: A heavy compile or a large download that runs past the operation deadline triggers the timeout.
- **Transient network slowness**: A temporarily congested network makes an otherwise-fine fetch exceed its deadline; it often passes on retry.

**Durable fix**

*Cache and speed up the slow operations*

Cache base-image metadata and layers so the deadline-prone fetches do less work.

.github/workflows/build.yml:
```
- uses: docker/build-push-action@v6
  with:
    cache-from: type=gha
    cache-to: type=gha,mode=max
    pull: true
```

*Retry transient deadline failures*

A DeadlineExceeded from a momentarily slow remote clears on retry; a consistently slow step needs optimization.

> Latchkey managed runners auto-retry transient infrastructure failures, so a DeadlineExceeded caused by a slow registry or congested network usually succeeds on retry. If every build times out at the same step, the operation is genuinely too slow, cache it or speed it up.

**Prevent recurrence.** Cache base images and layers to shrink deadline-prone fetches.

Pull from a fast/mirrored registry for base images.

Split very long build steps so none runs near a deadline.

> **Self-healable (infra).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-failed-to-solve-deadline-exceeded-in-ci

### Docker "failed to create endpoint on network" in CI
<!-- slug: docker-failed-to-create-endpoint-network-in-ci -->
Area: docker · class: infra · Source: https://latchkey.dev/learn/docker/docker-failed-to-create-endpoint-network-in-ci

**Symptom.** A `docker run` / `docker network connect` fails with `Error response from daemon: failed to create endpoint <name> on network <net>: ...`. The network exists but the new endpoint cannot be created.

docker:
```
docker: Error response from daemon: failed to create endpoint quizzical_api on network bridge:
endpoint with name quizzical_api already exists in network bridge.
```

**Likely causes**
- **A leftover endpoint from a crashed container**: A container that died uncleanly can leave its endpoint/veth registered, so re-creating one with the same name collides.
- **The network address pool is exhausted**: A bridge/network with too many attached endpoints (or a small subnet) can run out of addresses for a new endpoint.
- **Stale network state on the runner**: Accumulated networks/endpoints from prior jobs leave the daemon network state inconsistent.

**Durable fix**

*Disconnect the stale endpoint and prune networks*

Force-remove the leftover container/endpoint and clean unused networks.

Terminal:
```
docker network disconnect -f bridge quizzical_api || true
docker rm -f quizzical_api || true
docker network prune -f
```

*Recreate the network or use a fresh one*

Remove and recreate a wedged network, or run on a clean per-job network.

Terminal:
```
docker network rm myapp_net || true
docker network create myapp_net
```

> Latchkey managed runners auto-retry transient infrastructure failures and start jobs with clean network state, so an endpoint collision from a previous crash is typically retried cleanly. On a persistent runner, prune stale networks between jobs.

**Prevent recurrence.** Clean up containers and networks between jobs on persistent runners.

Use unique, per-job network/container names.

Size custom network subnets for the number of endpoints you attach.

> **Self-healable (infra).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-failed-to-create-endpoint-network-in-ci

### GitHub Actions Buildx type=gha Cache Export Fails
<!-- slug: gha-setup-buildx-gha-cache-export-failed -->
Area: github-actions · class: cache · Source: https://latchkey.dev/learn/github-actions/gha-setup-buildx-gha-cache-export-failed

**Symptom.** The build-push step warns or errors while exporting the gha cache, often with a 4xx/5xx from the cache service. The image still builds, but cache export is unreliable across runs.

Actions log:
```
ERROR: failed to solve: failed to compute cache key: failed to copy:
httpReadSeeker: failed open: unexpected status code ... 400 (transient)
```

**Likely causes**
- **Transient Actions cache service error**: The type=gha backend uploads layers to the same cache service that backs actions/cache. A brief 4xx/5xx during export fails the cache-to step through no fault of the build.
- **Missing or colliding cache scope**: Without a scope, multiple workflows can contend for the same gha cache entries, causing evictions and inconsistent exports.

**Durable fix**

*Scope the gha cache and use mode=max*

.github/workflows/ci.yml:
```
- uses: docker/build-push-action@v6
  with:
    cache-from: type=gha,scope=${{ github.workflow }}
    cache-to: type=gha,mode=max,scope=${{ github.workflow }}
```

*Retry transient export failures*

1. Add a scope keyed on the workflow so jobs do not evict each other.
2. Re-run when the export fails with a transient cache-service status code.
3. Use mode=max to cache intermediate layers for better hit rates.

**Prevent recurrence.** Scope type=gha cache per workflow to avoid cross-job eviction.

Use mode=max for fuller layer caching.

Treat cache-service 4xx/5xx during export as retryable.

> **Self-healable (cache).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-setup-buildx-gha-cache-export-failed

### GitLab CI "DOCKER_AUTH_CONFIG" Errors, Private Image Pull Auth Fails
<!-- slug: gitlab-docker-auth-config-pull -->
Area: gitlab-ci · class: registry · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-docker-auth-config-pull

**Symptom.** The job fails during preparation pulling the `image:`, "no basic auth credentials" or "unauthorized", even though `DOCKER_AUTH_CONFIG` is configured. An in-script `docker login` would not help because the failure is the runner pulling the job image, not your script.

Job log:
```
ERROR: Job failed: failed to pull image "registry.example.com/app:1.2.3":
Error response from daemon: Get "https://registry.example.com/v2/app/manifests/1.2.3":
no basic auth credentials
```

**Likely causes**
- **Malformed DOCKER_AUTH_CONFIG JSON**: The value must be valid JSON of the form `{ "auths": { "registry": { "auth": "<base64>" } } }`. A trailing comma, wrong quoting, or extra whitespace from a multi-line CI variable breaks parsing.
- **Registry key does not match the image host**: The key under `auths` must exactly match the registry hostname (and port) in the `image:` reference. A mismatch (`registry.example.com` vs `registry.example.com:443`) is treated as no credentials.
- **Wrong base64 auth token**: The `auth` field is base64 of `username:password`. An incorrectly encoded or wrapped value fails authentication.

**Durable fix**

*Set a valid DOCKER_AUTH_CONFIG variable*

Store the JSON as a CI/CD variable (masked) with the registry host as the exact key.

CI/CD variable:
```
# value of the DOCKER_AUTH_CONFIG CI/CD variable:
{
  "auths": {
    "registry.example.com": {
      "auth": "$(printf '%s' 'user:token' | base64 -w0)"
    }
  }
}
```

> Set this as a project/group CI/CD variable, not in `.gitlab-ci.yml`, so the runner uses it when pulling the job `image:` before your script runs.

*Match the registry host exactly*

1. Make the `auths` key identical to the registry portion of the `image:` value.
2. Verify the base64 encodes `username:password` with no newline (`base64 -w0`).
3. A transient registry 5xx/timeout during the pull clears on retry, re-run the job once credentials are confirmed correct.

**Prevent recurrence.** Store `DOCKER_AUTH_CONFIG` as a masked CI/CD variable, not in the YAML.

Keep the `auths` key matching the exact registry host used in images.

Encode the auth token with `base64 -w0` to avoid stray newlines.

> **Self-healable (registry).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-docker-auth-config-pull

### GitLab Runner Kubernetes Executor, Pod Pending / ImagePullBackOff / OOMKilled
<!-- slug: gitlab-kubernetes-executor-pod-errors -->
Area: gitlab-ci · class: runner · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-kubernetes-executor-pod-errors

**Symptom.** The job fails in preparation or mid-run with a Kubernetes pod error surfaced in the log: the pod stays Pending (unschedulable), hits ImagePullBackOff, or is OOMKilled. Your script may never start.

Job log:
```
ERROR: Job failed (system failure): prepare environment:
waiting for pod running: pod status is Pending
(0/3 nodes are available: 3 Insufficient memory)
```

**Likely causes**
- **Pod cannot be scheduled**: Insufficient CPU/memory on nodes, taints without tolerations, or a missing node selector leave the build pod Pending until capacity appears.
- **Image pull fails in the cluster**: The build or helper image cannot be pulled, wrong registry, missing imagePullSecrets, or a transient registry outage, yielding ImagePullBackOff.
- **Container OOMKilled**: Memory limits set too low in the runner’s Kubernetes config cause the build container to be OOMKilled when the job exceeds them.

**Durable fix**

*Set sensible pod resources and scheduling*

Configure requests/limits and any node selectors/tolerations in the runner’s Kubernetes executor config.

config.toml:
```
[runners.kubernetes]
  image = "alpine:3.20"
  cpu_request = "500m"
  memory_request = "512Mi"
  memory_limit = "2Gi"
  [runners.kubernetes.node_selector]
    "kubernetes.io/arch" = "amd64"
```

> Raise `memory_limit` to stop OOMKilled jobs; ensure requests fit available node capacity to avoid Pending pods.

*Diagnose with kubectl*

1. Find the build pod and run `kubectl describe pod <pod>` to see scheduling or pull events.
2. For ImagePullBackOff, fix the image reference or add `imagePullSecrets` for the registry.
3. A transient unschedulable/pull blip on an autoscaling cluster clears once a node or the registry recovers, retry the job.

**Prevent recurrence.** Right-size pod requests/limits to node capacity and real job usage.

Configure `imagePullSecrets` for private images used by jobs.

Use cluster autoscaling and `retry: runner_system_failure` for transient capacity blips.

> **Self-healable (runner).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-kubernetes-executor-pod-errors

### GitLab CI "services" Health Check Failed, Service Container Not Ready
<!-- slug: gitlab-services-health-check-failed -->
Area: gitlab-ci · class: runner · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-services-health-check-failed

**Symptom.** The job log warns the service is not ready, or your script fails with "connection refused" to the service host. The service container started but its port was not accepting connections when the job ran.

Job log:
```
*** WARNING: Service runner-xyz-project-1-concurrent-0-postgres-0 probably didn't start properly.
Health check error:
service "postgres" timeout. The service might not be ready.
```

**Likely causes**
- **Service slow to become healthy**: The runner polls the service’s exposed port. A heavy service (database initializing) that does not open its port within the health-check window is reported as not ready.
- **Wrong host alias or port**: Services are reachable by their image name or a configured alias. Connecting to `localhost` instead of the service alias, or the wrong port, fails even when the service is healthy.
- **Required env not set on the service**: Some services need variables to start (e.g. `POSTGRES_PASSWORD`). Without them the container exits or never becomes ready.

**Durable fix**

*Configure the service and connect by alias*

Set required service variables and connect using the service alias/hostname, not localhost.

.gitlab-ci.yml:
```
test:
  image: python:3.12
  services:
    - name: postgres:16
      alias: db
  variables:
    POSTGRES_PASSWORD: secret
    DATABASE_URL: postgres://postgres:secret@db:5432/postgres
  script:
    - python -m pytest
```

*Wait for readiness before using it*

1. Add a short wait/retry loop (e.g. `pg_isready`) before the first connection.
2. Confirm you connect to the service alias (`db`) and correct port.
3. A momentary slow-start of the service container often passes on a job retry, flaky readiness is transient.

> For dind-based services and TLS, set `DOCKER_TLS_CERTDIR`/`DOCKER_HOST` consistently so the health check probes the right endpoint.

**Prevent recurrence.** Set all required environment variables for service images.

Connect by service alias, not localhost, in shared-network executors.

Add an explicit readiness wait before the first service connection.

> **Self-healable (runner).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-services-health-check-failed

### Java "BindException: Address already in use" (Test Port) in CI
<!-- slug: java-bindexception-address-already-in-use-ci -->
Area: java-jvm · class: flaky · Source: https://latchkey.dev/learn/java-jvm/java-bindexception-address-already-in-use-ci

**Symptom.** A test that starts an embedded server fails with `java.net.BindException: Address already in use` (or `Web server failed to start. Port 8080 was already in use`). Parallel tests or a leftover process clash on the fixed port.

junit:
```
Caused by: java.net.BindException: Address already in use
        at java.base/sun.nio.ch.Net.bind0(Native Method)
***
Web server failed to start. Port 8080 was already in use.
```

**Likely causes**
- **Hardcoded port reused concurrently**: Two tests (or two runs on the same runner) bind the same fixed port at once, so the second fails.
- **Previous server did not release the port**: An earlier test's server was not shut down (or lingers in TIME_WAIT), keeping the socket bound for the next attempt, often transient.

**Durable fix**

*Bind an ephemeral port instead of a fixed one*

Let the OS pick a free port so concurrent tests never collide.

java:
```
# Spring Boot test: random port
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiIT {
  @LocalServerPort int port;   // injected actual port
}
```

*Ensure servers are stopped between tests*

1. Close embedded servers/sockets in teardown so the port is released.
2. Avoid `server.port=8080` in test config; use `server.port=0` (random).
3. If a leftover process holds the port, that is transient, a clean retry on a fresh runner clears it.

**Prevent recurrence.** Always bind random/ephemeral ports in tests, close servers in teardown, and never hardcode a fixed port for concurrent test execution.

> **Self-healable (flaky).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/java-bindexception-address-already-in-use-ci

### Spring Boot "Web server failed to start. Port already in use", Fix in CI
<!-- slug: spring-port-already-in-use-in-ci -->
Area: java-jvm · Source: https://latchkey.dev/learn/java-jvm/spring-port-already-in-use-in-ci

**Symptom.** Startup fails with `Web server failed to start. Port 8080 was already in use.` and an action suggesting you identify and stop the process or change the port. Tests that boot a real server fail intermittently.

java:
```
***************************
APPLICATION FAILED TO START
***************************

Description:

Web server failed to start. Port 8080 was already in use.

Action:

Identify and stop the process that's listening on port 8080 or configure
this application to listen on another port.
```

**Likely causes**
- **A fixed port across parallel tests**: Multiple `@SpringBootTest(webEnvironment = DEFINED_PORT)` tests, or parallel jobs, all bind the same hardcoded port and the second collides.
- **A leftover server from a prior step**: A previous test or a background app start in the same CI job kept the port held when the next start ran.
- **A genuinely flaky port handoff**: Even with a random port, a slow OS-level release of a just-closed socket can briefly cause a bind clash on a busy runner.

**Durable fix**

*Use a random port for server tests*

Let Spring pick a free port per test and inject it, eliminating fixed-port collisions.

java:
```
@SpringBootTest(webEnvironment = WebEnvironment.RANDOM_PORT)
class ApiTest {
  @LocalServerPort int port; // unique per context
}
```

*Stop running full-server tests in parallel on one port*

If a fixed port is required, serialize those tests or give each a distinct port.

yaml:
```
# application-test.yml — distinct fixed port for the integration profile
server:
  port: 0   # 0 = ephemeral, OS assigns a free port
```

*Free a stuck port between steps*

As a guard, ensure prior server processes are stopped before the next start.

Terminal:
```
# CI step: ensure nothing holds 8080 before the next boot
fuser -k 8080/tcp || true
```

> On Latchkey self-healing managed runners a transient port-in-use bind clash (a slow socket release on a busy runner) is auto-retried on a clean runner, so a one-off collision does not fail the build.

**Prevent recurrence.** Prefer `RANDOM_PORT` / `server.port=0` for every test that boots a real server.

Never share one fixed port across tests that run in parallel.

Ensure each test context is closed so its port is released promptly.

> **Self-healable (transient).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/spring-port-already-in-use-in-ci

### Maven "BUILD FAILURE, Could not find artifact (SNAPSHOT)", Fix in CI
<!-- slug: maven-snapshot-artifact-not-found-in-ci -->
Area: java-jvm · Source: https://latchkey.dev/learn/java-jvm/maven-snapshot-artifact-not-found-in-ci

**Symptom.** The build fails with `BUILD FAILURE` and `Could not find artifact com.example:lib:jar:1.2.0-SNAPSHOT in snapshots`, or `Could not transfer metadata ... maven-metadata.xml` when the snapshot repo is unreachable.

maven:
```
[ERROR] Failed to execute goal on project app: Could not resolve dependencies
for project com.example:app:jar:1.0.0: Could not find artifact
com.example:lib:jar:1.2.0-SNAPSHOT in snapshots
(https://nexus.example.com/repository/maven-snapshots/)
```

**Likely causes**
- **The SNAPSHOT was never deployed**: The upstream module that produces the snapshot has not run `mvn deploy`, so no build of it exists in the snapshot repo.
- **Snapshot repository not declared or snapshots disabled**: The repo entry has `<snapshots><enabled>false</enabled></snapshots>`, or the snapshot repo is simply not configured, so Maven never looks there.
- **Transient network drop fetching snapshot metadata**: Snapshots are re-resolved every build via `maven-metadata.xml`; a momentary network blip during that fetch fails resolution even though the artifact exists.

**Durable fix**

*Enable and declare the snapshot repository*

Make sure Maven is told where snapshots live and that snapshots are enabled.

pom.xml:
```
<repository>
  <id>company-snapshots</id>
  <url>https://nexus.example.com/repository/maven-snapshots/</url>
  <snapshots><enabled>true</enabled></snapshots>
</repository>
```

*Force a fresh snapshot re-resolve*

Rule out stale or partial snapshot metadata in the local cache.

Terminal:
```
mvn -U clean verify
# -U forces an update check for SNAPSHOT metadata
```

> A transient drop while fetching SNAPSHOT metadata is an infra flake: on Latchkey self-healing managed runners the job is auto-retried on a clean runner so a one-off network blip does not fail the build.

*Deploy the upstream snapshot first*

If the artifact truly is absent, publish it from the producing module.

Terminal:
```
mvn -q deploy   # in the lib module, so the SNAPSHOT exists for consumers
```

**Prevent recurrence.** Prefer released versions over SNAPSHOTs for shared CI dependencies.

Declare snapshot repositories explicitly with snapshots enabled.

Use a proxy repo so snapshot metadata is cached and resolution is resilient.

> **Self-healable (transient).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-snapshot-artifact-not-found-in-ci

### Gradle "Cannot fingerprint input ... broken symlink", Fix in CI
<!-- slug: gradle-cannot-fingerprint-broken-symlink-in-ci -->
Area: java-jvm · Source: https://latchkey.dev/learn/java-jvm/gradle-cannot-fingerprint-broken-symlink-in-ci

**Symptom.** A task fails with `Cannot fingerprint input file property 'source': ... Could not list contents of '...'. Couldn't follow symbolic link.` The link points at a path that was removed or never restored from cache.

gradle:
```
* What went wrong:
Execution failed for task ':app:compileJava'.
> Cannot fingerprint input file property 'stableSources':
  > Could not list contents of '/work/app/src/gen'. Couldn't follow symbolic
    link '/work/app/src/gen/proto' (broken symbolic link).
```

**Likely causes**
- **A symlink target missing in CI**: A link created locally points at a path that does not exist on the runner (e.g. an absolute home path or a generated dir not produced yet).
- **A cache restore dropped the target**: A cached workspace kept the symlink but not the file it pointed to, leaving a dangling link.
- **A generated directory not created before the consuming task**: The link points at output of an earlier task that did not run, so its target is absent.

**Durable fix**

*Remove or repoint the broken symlink*

Delete the dangling link or recreate it against an existing target before the task runs.

Terminal:
```
find . -xtype l -print -delete   # remove broken symlinks
# then regenerate the real source/dir
```

> When the broken link came from a partial cache restore rather than the source tree, it is a workspace flake: on Latchkey self-healing managed runners the job is auto-retried on a clean runner so a one-off bad restore does not fail the build.

*Use relative symlinks committed to the repo*

Avoid absolute links that only resolve on one machine.

Terminal:
```
ln -sfn ../generated/proto src/gen/proto   # relative, portable
```

*Order the generating task first*

Ensure the link target is produced before the consuming task fingerprints it.

gradle:
```
tasks.named('compileJava') { dependsOn 'generateProto' }
```

**Prevent recurrence.** Commit only relative, in-repo symlinks; avoid absolute or home-relative links.

Verify cache restores include symlink targets, not just the links.

Wire explicit task dependencies so generated inputs exist before use.

> **Self-healable (transient).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-cannot-fingerprint-broken-symlink-in-ci

### Gradle "The Daemon will be stopped ... after the build due to low heap space", Fix in CI
<!-- slug: gradle-daemon-low-heap-will-be-stopped-in-ci -->
Area: java-jvm · Source: https://latchkey.dev/learn/java-jvm/gradle-daemon-low-heap-will-be-stopped-in-ci

**Symptom.** The log shows `The Daemon will be stopped at the end of the build after running out of JVM heap space` or `expiring Daemon because JVM heap space is exhausted`. Builds are slow because the daemon never stays warm; a slightly bigger build OOMs.

gradle:
```
> Task :test
The message received from the daemon indicates that the daemon has disappeared.
...
The Daemon will be stopped at the end of the build after running out of JVM
heap space (low heap space detected; consider increasing org.gradle.jvmargs)
```

**Likely causes**
- **Daemon heap too small for the build**: The default `-Xmx` is below what compilation, kapt, or large test runs need, so the daemon repeatedly nears exhaustion.
- **Memory-heavy plugins or codegen**: Annotation processing, shadow/jib packaging, or large dependency graphs push heap use past the limit.
- **Undersized runner**: A small runner cannot give the daemon enough RAM, so even a modest build trips the low-heap guard.

**Durable fix**

*Raise the daemon heap*

Give the Gradle daemon more heap and metaspace via gradle.properties.

properties:
```
# gradle.properties
org.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1g -XX:+HeapDumpOnOutOfMemoryError
```

*Cap test/worker forks*

Bound forked memory so parallel test workers do not starve the daemon.

gradle:
```
test {
  maxHeapSize = '1g'
  maxParallelForks = Runtime.runtime.availableProcessors().intdiv(2) ?: 1
}
```

*Run on a larger runner*

Match runner RAM to the build so the daemon stays warm.

yaml:
```
# choose a higher-memory runner for heavy Gradle builds
```

> A one-off low-heap recycle on an undersized runner is a transient capacity issue: Latchkey self-healing managed runners auto-retry the job on a runner with more RAM so a momentary heap spike does not fail the build.

**Prevent recurrence.** Set an explicit `org.gradle.jvmargs` heap sized to your build.

Bound test fork count and per-fork heap.

Right-size runners for memory-heavy Gradle builds.

> **Self-healable (transient).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-daemon-low-heap-will-be-stopped-in-ci

### Testcontainers "Could not connect to Ryuk", Fix in CI
<!-- slug: testcontainers-ryuk-could-not-connect-in-ci -->
Area: java-jvm · Source: https://latchkey.dev/learn/java-jvm/testcontainers-ryuk-could-not-connect-in-ci

**Symptom.** Tests fail at startup with `Could not connect to Ryuk at ...` or `Timed out waiting for container port to open (... ryuk ...)`. The failure is in Testcontainers init, not your test logic, and often clears on a retry.

junit:
```
org.testcontainers.containers.ContainerLaunchException: Could not connect to
Ryuk at localhost:32769
	at org.testcontainers.utility.RyukResourceReaper.start...
Caused by: java.net.SocketTimeoutException: connect timed out
```

**Likely causes**
- **Ryuk cannot bind the Docker socket/port**: On a restricted runner, the mapped Ryuk port is unreachable, so the resource reaper handshake times out.
- **Docker daemon slow or starting**: A cold daemon on a fresh runner is not ready when Testcontainers tries to start Ryuk, causing a connect timeout.
- **Network policy blocks the Ryuk handshake**: Locked-down networking blocks the loopback/port Ryuk uses for its connection.

**Durable fix**

*Ensure a working Docker environment*

Confirm the daemon is up and the socket is reachable before tests run.

Terminal:
```
docker info        # daemon reachable?
docker run --rm hello-world   # sanity check
```

> A Ryuk connect timeout from a cold or slow Docker daemon is a transient infra flake: on Latchkey self-healing managed runners the job is auto-retried on a clean runner with Docker ready so a one-off handshake timeout does not fail the build.

*Disable Ryuk only when cleanup is otherwise handled*

If the runner is ephemeral and torn down per job, you can skip Ryuk to avoid the handshake.

Terminal:
```
# env for ephemeral, single-use runners
TESTCONTAINERS_RYUK_DISABLED=true
```

> Only safe when the runner is destroyed after the job so leaked containers cannot accumulate.

*Point Testcontainers at the right Docker host*

Set the host/socket explicitly when the default probe fails.

Terminal:
```
# ~/.testcontainers.properties or env
DOCKER_HOST=unix:///var/run/docker.sock
```

**Prevent recurrence.** Ensure the Docker daemon is healthy before Testcontainers-based tests start.

On ephemeral single-use runners, consider disabling Ryuk safely.

Pin the Docker host/socket so the probe does not race a cold daemon.

> **Self-healable (transient).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/testcontainers-ryuk-could-not-connect-in-ci

### Playwright Flaky Test, Passes on Retry in CI
<!-- slug: playwright-flaky-passes-on-retry -->
Area: test-runners · class: flaky · Source: https://latchkey.dev/learn/test-runners/playwright-flaky-passes-on-retry

**Symptom.** The HTML report shows the test as "flaky", failed then passed, and CI is green overall. The failure moves around between runs, the signature of a timing race rather than a real bug.

playwright:
```
Running 120 tests using 4 workers

  ✓  tests/cart.spec.ts:12:1 › adds to cart (retry #1)
  1 flaky
    tests/cart.spec.ts:12:1 › adds to cart
```

**Likely causes**
- **Asserting before the app settles**: A non-retrying check runs right after an action that triggers async work (XHR, animation), so it sometimes reads a pre-update state.
- **Fixed sleeps and shared state**: A `waitForTimeout(500)` is sometimes too short, or tests share storage/server state, making outcomes order- and timing-dependent.

**Durable fix**

*Use web-first, auto-retrying assertions*

Assert on the readiness signal so the test waits exactly as long as needed instead of a fixed sleep.

cart.spec.ts:
```
await page.getByRole('button', { name: 'Add' }).click();
await expect(page.getByTestId('cart-count')).toHaveText('1');
```

*Isolate state and capture a trace on retry*

playwright.config.ts:
```
// playwright.config.ts
export default defineConfig({
  retries: process.env.CI ? 2 : 0,
  use: { trace: 'on-first-retry' },
});
```

> Self-healing managed runners (Latchkey) auto-retry transient failures, and genuinely flaky E2E tests often pass on the auto-retry, but a real race should still be fixed so it does not waste retries.

**Prevent recurrence.** Replace fixed sleeps with web-first `expect` assertions.

Give each test its own storage/server state.

Capture traces on first retry to debug intermittency fast.

> **Self-healable (flaky).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-flaky-passes-on-retry

### Node.js "EMFILE: too many open files" in CI
<!-- slug: node-emfile-too-many-open-files-in-ci -->
Area: node-js · class: resource · Source: https://latchkey.dev/learn/node-js/node-emfile-too-many-open-files-in-ci

**Symptom.** A build or test run fails with `EMFILE: too many open files`. It can be intermittent depending on concurrency, and often points at a glob or a parallel file-reading step.

node:
```
Error: EMFILE: too many open files, open
'/work/repo/src/components/Button.tsx'
  errno: -24,
  code: 'EMFILE',
  syscall: 'open'
```

**Likely causes**
- **The file-descriptor ulimit is too low**: A runner with a small `ulimit -n` is exhausted by tools that open many files concurrently.
- **Too much parallel file access**: A wide glob, a watcher over a huge tree, or high test concurrency opens more descriptors than allowed at once.

**Durable fix**

*Raise the open-file limit*

Increase the ulimit in the job before the build runs.

workflow:
```
- run: ulimit -n 65536
- run: npm run build
```

> Latchkey managed runners provide higher default file-descriptor limits and auto-retry transient resource-exhaustion failures, reducing intermittent EMFILE flakes.

*Reduce concurrent file access*

Lower test/build parallelism and narrow watchers so fewer descriptors are open at once.

1. Cap test workers (for example jest --maxWorkers=50%).
2. Restrict watch globs to the directories you actually need.
3. Use graceful-fs-style FD queuing where the tool supports it.

**Prevent recurrence.** Set a generous `ulimit -n` in CI for file-heavy builds.

Bound parallelism in test and build steps.

Avoid watching enormous trees in CI.

> **Self-healable (resource).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-emfile-too-many-open-files-in-ci

### Jest "Worker terminated" - Worker Crashed in CI
<!-- slug: jest-worker-terminated-in-ci -->
Area: node-js · class: resource · Source: https://latchkey.dev/learn/node-js/jest-worker-terminated-in-ci

**Symptom.** A test run fails with "Jest worker encountered N child process exceptions" or a terminated worker. It can be intermittent and worsens as worker count or memory pressure rises.

node:
```
Jest worker encountered 4 child process exceptions, exceeding retry
limit
    at ChildProcessWorker._onExit (.../jest-worker/build/workers/ChildProcessWorker.js:521:23)
```

**Likely causes**
- **Workers ran out of memory**: Too many parallel workers, each holding heavy modules or leaking, exhaust runner RAM and the OS kills a worker.
- **A native crash or unhandled error in a worker**: A segfaulting native addon or an uncaught exception inside a worker terminates the process abnormally.

**Durable fix**

*Reduce worker concurrency and raise heap*

Lower maxWorkers and increase the per-process heap so workers do not exhaust memory.

workflow:
```
jest --maxWorkers=50% --workerIdleMemoryLimit=512MB
# raise heap if needed
NODE_OPTIONS=--max-old-space-size=4096 jest
```

> Latchkey managed runners offer larger-RAM tiers and auto-retry transient OOM-driven worker terminations, smoothing intermittent worker crashes.

*Isolate the crashing test*

Run with --runInBand to find the test that crashes the worker, then fix the leak or native issue.

1. Run `jest --runInBand` to surface the real stack.
2. Identify the test or native module that crashes.
3. Fix the leak / native incompatibility or quarantine the test.

**Prevent recurrence.** Cap test worker concurrency relative to runner RAM.

Use a per-worker idle memory limit to recycle leaky workers.

Quarantine known native-crashing tests until fixed.

> **Self-healable (resource).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/jest-worker-terminated-in-ci

### TypeScript "Reached heap limit Allocation failed" (tsc) in CI
<!-- slug: tsc-heap-limit-allocation-failed-in-ci -->
Area: node-js · class: resource · Source: https://latchkey.dev/learn/node-js/tsc-heap-limit-allocation-failed-in-ci

**Symptom.** A `tsc` build fails with `FATAL ERROR: Reached heap limit Allocation failed - JavaScript heap out of memory`. It often appears only in CI, where the runner has less RAM than a dev machine.

node:
```
<--- Last few GCs --->
[1:0x...] FATAL ERROR: Reached heap limit Allocation failed -
JavaScript heap out of memory
 1: 0x... node::Abort()
```

**Likely causes**
- **The project is too large for the default heap**: A big type graph, deep generics, or broad `.d.ts` checking consumes more than the default ~2 GB heap on a small runner.
- **Unnecessary lib checking**: Leaving `skipLibCheck` off forces tsc to type-check every dependency declaration, multiplying memory use.

**Durable fix**

*Raise the heap and trim lib checking*

Give Node more heap and skip checking library declarations.

workflow:
```
NODE_OPTIONS=--max-old-space-size=8192 tsc -p tsconfig.json
# and in tsconfig.json: "skipLibCheck": true
```

> Latchkey managed runners offer larger-RAM tiers and auto-retry transient OOM crashes, so a borderline tsc run is rerun with headroom.

*Split the build with project references*

Break a monolithic compile into smaller referenced projects so each compiles within budget.

1. Introduce TypeScript project references for large workspaces.
2. Build with `tsc -b` so projects compile incrementally.
3. Enable `skipLibCheck` to drop redundant lib type-checking.

**Prevent recurrence.** Enable `skipLibCheck` for large projects.

Use project references / incremental builds to bound memory per compile.

Match CI runner RAM to the project type-checking cost.

> **Self-healable (resource).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/tsc-heap-limit-allocation-failed-in-ci

### Node.js ERR_INTERNAL_ASSERTION, Fix "This is caused by a bug in Node.js"
<!-- slug: node-err-internal-assertion -->
Area: node-js · class: native · Source: https://latchkey.dev/learn/node-js/node-err-internal-assertion

**Symptom.** A process aborts with `Error [ERR_INTERNAL_ASSERTION]` and a note that it is caused by a bug in Node.js, asking you to open an issue. It can be intermittent, a flaky native module or a partially restored cache reproduces it on some runs and not others.

Node output:
```
Error [ERR_INTERNAL_ASSERTION]: This is caused by either a bug in Node.js
or incorrect usage of Node.js internals.
Please open an issue with this stack trace at https://github.com/nodejs/node/issues
    at assert (node:internal/assert)
    code: 'ERR_INTERNAL_ASSERTION'
```

**Likely causes**
- **A corrupted or mismatched native addon**: A `.node` binary built against a different Node ABI, or a half-downloaded native dependency, can drive Node into an internal state it asserts against.
- **A partially-written install or restored cache**: An interrupted `npm ci` or a restored stale `node_modules`/cache can leave Node loading inconsistent module state, tripping the assertion.
- **A known Node-version bug**: Some Node patch releases shipped internal-assertion regressions in specific subsystems; moving to a current LTS patch sidesteps them.

**Durable fix**

*Reinstall cleanly and rebuild natives*

Rebuild from a clean tree so a corrupted addon or partial install is replaced.

Terminal:
```
rm -rf node_modules
npm cache verify
npm ci
npm rebuild
```

> A flaky ERR_INTERNAL_ASSERTION that clears after a clean reinstall points at corrupted module state, not your code. Bust any restored node_modules/cache in CI.

*Move to a current Node LTS patch*

1. Note the Node version in the failing job (`node --version`).
2. Upgrade to the latest patch of your LTS line in case the assertion is a fixed Node bug.
3. If it persists with a reproducible stack, capture it and report upstream.

**Prevent recurrence.** Run a clean `npm ci` so module state is never half-written.

Keep Node on a current LTS patch in CI.

Rebuild native addons against the runner’s Node ABI.

> **Self-healable (native).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-err-internal-assertion

### Node.js ERR_DLOPEN_FAILED, Fix Native Addon (.node) Load Failure in CI
<!-- slug: node-err-dlopen-failed-native-addon -->
Area: node-js · class: native · Source: https://latchkey.dev/learn/node-js/node-err-dlopen-failed-native-addon

**Symptom.** Requiring a package with a native addon throws `ERR_DLOPEN_FAILED` with a detail like "invalid ELF header", "wrong ELF class", or a `NODE_MODULE_VERSION` mismatch. It commonly appears after copying `node_modules` from a host into a Linux container, or running a build on a different arch (arm64 vs x64) than it installed on.

Node output:
```
Error [ERR_DLOPEN_FAILED]: /app/node_modules/some-native/build/Release/addon.node:
invalid ELF header
# or:
The module was compiled against a different Node.js version using
NODE_MODULE_VERSION 108. This version requires NODE_MODULE_VERSION 115.
    code: 'ERR_DLOPEN_FAILED'
```

**Likely causes**
- **The addon was built for a different OS/arch**: A `.node` compiled on macOS or x64 fails to load on a Linux/arm64 runner. "invalid ELF header" / "wrong ELF class" is the loader rejecting an incompatible binary.
- **A Node ABI (NODE_MODULE_VERSION) mismatch**: The addon was compiled against a different Node major. Each Node major has its own `NODE_MODULE_VERSION`; a prebuilt or cached addon from another major will not load.
- **Copied node_modules across environments**: Copying `node_modules` from a host/dev machine into the CI/Docker environment carries platform-specific binaries that do not match the target.

**Durable fix**

*Rebuild native modules in the target environment*

Install or rebuild on the same OS/arch/Node that will run the code.

Terminal:
```
rm -rf node_modules
npm ci          # installs/builds for THIS platform
# or rebuild against the current Node ABI:
npm rebuild
```

> Never copy node_modules across OS/arch boundaries. Install (or `npm rebuild`) inside the same image/runner that executes the code so the .node ABI matches.

*Match the platform to available prebuilds*

1. Use a base image whose OS/libc (glibc vs musl) and arch the package publishes prebuilds for.
2. Pin a Node major the addon supports so its `NODE_MODULE_VERSION` matches.
3. Cache native node_modules per platform key, not shared across architectures.

**Prevent recurrence.** Build native addons in the same environment that runs them.

Key caches on OS + arch + Node major.

Avoid copying node_modules between platforms.

> **Self-healable (native).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-err-dlopen-failed-native-addon

### prebuild-install Network Failure Falls Back to Source, Fix Native Fetch in CI
<!-- slug: node-prebuild-install-network-fallback -->
Area: node-js · class: native · Source: https://latchkey.dev/learn/node-js/node-prebuild-install-network-fallback

**Symptom.** Install logs show prebuild-install could not fetch the prebuilt binary (a timeout, 404, or reset), then attempts a source compile that fails because the toolchain is missing. A retry on a healthy network often downloads the prebuild and avoids compiling entirely.

npm output:
```
prebuild-install warn install GET https://.../some-native-v3.0.0-napi.tar.gz
failed: connect ETIMEDOUT
prebuild-install warn install No prebuilt binaries found (falling back to source)
gyp ERR! build error
npm error code 1
```

**Likely causes**
- **A transient download failure for the prebuilt binary**: prebuild-install fetches the binary from a CDN/release host. A timeout, reset, or 5xx there aborts the download and triggers the source fallback.
- **The source fallback lacks a toolchain**: Once it falls back, node-gyp needs a C/C++ compiler, make, and Python. A slim image without them fails the compile.

**Durable fix**

*Retry the download, or supply build tools*

Re-run so the prebuild fetch succeeds, or install a toolchain so the fallback can compile.

Terminal:
```
# transient: retry the job (the prebuild usually downloads)
# or make the fallback buildable:
apt-get update && apt-get install -y python3 make g++
npm ci
```

> The prebuild path avoids compiling; a flaky fetch usually succeeds on retry. Keep a toolchain available so a fallback compile is not a hard failure.

*Make native installs resilient*

1. Use a base image with a C/C++ toolchain + Python for native deps.
2. Match the image OS/libc/arch to the package’s published prebuilds.
3. Cache built native modules per platform to avoid repeat fetches.

**Prevent recurrence.** Keep a toolchain available for prebuild source fallbacks.

Match image platform to available prebuilds.

Retry transient native-binary downloads.

> **Self-healable (native).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-prebuild-install-network-fallback

### Composer "Could not authenticate against github.com" (401) in CI
<!-- slug: composer-could-not-authenticate-github-401-ci -->
Area: php · class: registry · Source: https://latchkey.dev/learn/php/composer-could-not-authenticate-github-401-ci

**Symptom.** composer install fails with "Could not authenticate against github.com" or "The 'https://api.github.com/...' URL returned: 401". It commonly appears mid-build once the unauthenticated rate limit is hit.

composer:
```
Could not authenticate against github.com

  Failed to download acme/widget from dist: The
  "https://api.github.com/repos/acme/widget/zipball/abc123" file could
  not be downloaded (HTTP/2 401 )
```

**Likely causes**
- **No GitHub token in non-interactive CI**: Composer cannot prompt for credentials in CI, so private repos and rate-limited API calls fail with 401.
- **Unauthenticated GitHub API rate limit exhausted**: Anonymous requests share a low hourly limit; busy CI bursts past it and GitHub starts returning 401/403 until it resets.

**Durable fix**

*Provide a GitHub token to Composer*

Configure an OAuth token from a secret so authenticated requests have a much higher rate limit and reach private repos.

Terminal:
```
composer config --global --auth github-oauth.github.com \
  "${{ secrets.COMPOSER_GITHUB_TOKEN }}"
composer install --no-interaction
```

*Use the auth.json env variable*

Pass credentials via COMPOSER_AUTH so nothing is committed.

.github/workflows/ci.yml:
```
env:
  COMPOSER_AUTH: '{"github-oauth":{"github.com":"${{ secrets.COMPOSER_GITHUB_TOKEN }}"}}'
```

> When a 401 is a transient GitHub rate-limit blip rather than a missing token, Latchkey’s self-healing managed runners automatically retry the affected job so a short-lived limit does not fail the build.

**Prevent recurrence.** Always provide a GitHub token to Composer in CI via COMPOSER_AUTH or github-oauth config.

Use a least-privilege token and store it as a secret, never in the repo.

Cache Composer downloads so fewer authenticated requests are needed per build.

> **Self-healable (registry).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/composer-could-not-authenticate-github-401-ci

### Cargo "Blocking waiting for file lock" Hang in CI
<!-- slug: cargo-blocking-waiting-for-file-lock -->
Area: rust · class: flaky · Source: https://latchkey.dev/learn/rust/cargo-blocking-waiting-for-file-lock

**Symptom.** The job appears to hang on `Blocking waiting for file lock on package cache` (or `on build directory`), making no progress until it times out. It surfaces when two cargo steps run concurrently against the same `CARGO_HOME` or target dir.

cargo:
```
    Blocking waiting for file lock on package cache
    Blocking waiting for file lock on build directory
# ... job hangs until the step timeout
```

**Likely causes**
- **Two cargo processes sharing a cache**: Parallel matrix legs or background steps that share one ${CARGO_HOME} or one target directory contend for the same lock, so one blocks until the other finishes (or never, if it is stuck).
- **Stale lock from a killed job**: If a prior cargo run was SIGKILLed (OOM, cancelled job) it can leave a lock file behind. A restored cache that contains that stale lock makes the next run wait forever.

**Durable fix**

*Give each parallel job its own cargo home*

Isolate concurrent builds so they do not contend for one lock.

.github/workflows/ci.yml:
```
export CARGO_HOME="${RUNNER_TEMP}/cargo-${{ matrix.target }}"
export CARGO_TARGET_DIR="${RUNNER_TEMP}/target-${{ matrix.target }}"
cargo build --locked
```

*Clear a stale lock before building*

If a restored cache carries a leftover lock, remove it before cargo runs.

Terminal:
```
rm -f "${CARGO_HOME:-$HOME/.cargo}/.package-cache"
cargo build --locked
```

**Prevent recurrence.** Do not share one `CARGO_HOME`/target dir across concurrent cargo invocations.

Avoid caching transient lock files in your CI cache key paths.

On self-healing managed runners (Latchkey), transient lock-contention stalls are auto-retried and the cargo registry is cached, so a stale lock from a killed run does not strand the next build.

> **Self-healable (flaky).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-blocking-waiting-for-file-lock

### Rust "rustc interrupted by SIGKILL" (OOM) in CI
<!-- slug: rust-rustc-sigkill-oom-codegen-in-ci -->
Area: rust · class: flaky · Source: https://latchkey.dev/learn/rust/rust-rustc-sigkill-oom-codegen-in-ci

**Symptom.** The build dies with `error: rustc interrupted by signal 9 (SIGKILL)` or simply vanishes with exit 137, often on a large crate or with high codegen parallelism. It can be intermittent depending on concurrent load.

cargo:
```
error: rustc interrupted by signal 9 (SIGKILL)
note: the compiler unexpectedly panicked. this is a bug.
# (often paired with an exit code of 137)
```

**Likely causes**
- **Peak memory exceeds runner RAM**: A heavy crate, many parallel codegen units, or debug info inflates rustc's memory above the runner's limit and the OOM killer steps in.
- **Too much build parallelism**: Several rustc processes compiling in parallel multiply peak memory beyond what the box can hold.

**Durable fix**

*Lower memory pressure*

Reduce parallelism and codegen units, and trim debug info, to cut peak memory.

.github/workflows/ci.yml:
```
export CARGO_BUILD_JOBS=2
export RUSTFLAGS="-C codegen-units=1"
# in Cargo.toml profile: debug = "line-tables-only"
cargo build --locked
```

*Build on a larger runner*

More RAM removes the ceiling rustc is hitting.

.github/workflows/ci.yml:
```
runs-on: latchkey-large # more memory per job
```

**Prevent recurrence.** Cap `CARGO_BUILD_JOBS` and codegen units on memory-tight runners.

Reduce debug info in CI profiles.

On self-healing managed runners (Latchkey), an OOM-killed build is auto-retried with larger RAM and the cargo registry stays cached, so a transient memory spike does not fail the pipeline.

> **Self-healable (flaky).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-rustc-sigkill-oom-codegen-in-ci

### Rust "ran out of memory" during LTO codegen in CI
<!-- slug: rust-out-of-memory-codegen-lto-in-ci -->
Area: rust · class: flaky · Source: https://latchkey.dev/learn/rust/rust-out-of-memory-codegen-lto-in-ci

**Symptom.** The build fails late, during the final codegen/link, with `LLVM ERROR: out of memory` or an OOM kill of the codegen process. It appears with `lto = "fat"` or `lto = true` release profiles.

cargo:
```
LLVM ERROR: out of memory
Allocation failed
error: could not compile `app` (bin "app")
# during the LTO codegen phase of a --release build
```

**Likely causes**
- **Fat LTO holds the whole program in memory**: `lto = "fat"` (or `true`) merges all crates into one LLVM module, so peak memory scales with total program size and overruns the runner.
- **High codegen parallelism during LTO**: Multiple parallel codegen threads each consume memory, compounding the LTO peak.

**Durable fix**

*Use thin LTO or disable it for CI*

Thin LTO keeps modules separate, drastically lowering peak memory.

Cargo.toml:
```
# Cargo.toml
[profile.release]
lto = "thin"   # or lto = false for CI builds
codegen-units = 16
```

*Build on a larger-memory runner*

.github/workflows/ci.yml:
```
runs-on: latchkey-large
```

**Prevent recurrence.** Prefer `lto = "thin"` over fat LTO in CI.

Reserve fat LTO for release artifacts built on high-memory hosts.

On self-healing managed runners (Latchkey), an OOM during LTO codegen is auto-retried with larger RAM and the registry is cached, so a memory spike does not break the build.

> **Self-healable (flaky).** This failure is transient or mechanical, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-out-of-memory-codegen-lto-in-ci
