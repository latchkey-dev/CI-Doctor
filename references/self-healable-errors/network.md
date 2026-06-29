# Network & registry flakes: self-healable errors

Errors whose failure class is **network**: transient or mechanical, recoverable by a retry with the right remediation. Each entry has the durable fix and the canonical writeup.

> Generated from Latchkey Learn (https://latchkey.dev/learn). Do not edit by hand; run `node scripts/generate-skill.mjs` to regenerate.

## Network & registry flakes

### Azure Pipelines Container Job, Image Pull Failed
<!-- slug: azure-container-job-image-pull-failed-in-ci -->
Area: azure-pipelines · class: network · Source: https://latchkey.dev/learn/azure-pipelines/azure-container-job-image-pull-failed-in-ci

**Symptom.** The job fails before steps run, while pulling the image, a network/registry timeout, a Docker Hub rate-limit message, or an unauthorized/not-found for the tag.

azure-pipelines:
```
##[error]docker pull node:20 failed:
toomanyrequests: You have reached your pull rate limit.
##[error]Error response from daemon: manifest for myreg/app:latest not found.
```

**Likely causes**
- **Transient registry timeout or rate limit**: A slow registry or an anonymous Docker Hub pull hitting the rate limit fails the pull. Both are transient and usually succeed on retry or with an authenticated pull.
- **Missing endpoint, wrong tag, or private auth**: A private image needs a `containerRegistry` service connection (`endpoint:`). A wrong tag or missing auth returns not-found/unauthorized rather than a timeout.

**Durable fix**

*Authenticate the pull and pin a valid tag*

Use a registry service connection (which also raises Docker Hub limits) and reference an existing tag.

azure-pipelines.yml:
```
resources:
  containers:
    - container: app
      image: myreg.azurecr.io/app:1.4.2
      endpoint: acr-connection
jobs:
  - job: test
    container: app
    steps: [ { script: node --version } ]
```

*Retry transient pulls*

A registry timeout or rate limit usually clears on re-run.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient image-pull failures and can use bigger runners, so a registry blip does not fail the job.

**Prevent recurrence.** Authenticate registry pulls to avoid anonymous rate limits.

Pin images to immutable tags that exist in the registry.

Use a `containerRegistry` service connection for private images.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-container-job-image-pull-failed-in-ci

### Azure Pipelines Cache@2, tar Failed / Cache Restore Failed
<!-- slug: azure-cache-tar-failed-in-ci -->
Area: azure-pipelines · class: network · Source: https://latchkey.dev/learn/azure-pipelines/azure-cache-tar-failed-in-ci

**Symptom.** The cache step errors with a `tar` failure or a restore/save failure to the cache service. The job may continue (restore) or fail (save), and re-running often succeeds.

azure-pipelines:
```
##[error]tar: ./node_modules: file changed as we read it
##[error]Cache restore failed: error transferring from the cache service.
```

**Likely causes**
- **Transient cache-service backend failure**: A brief slowdown or error in the cache backend fails the transfer. Nothing is wrong with your key or path; it usually succeeds on retry.
- **tar archive error on the cached path**: A `file changed as we read it` happens when the cached path is being written while tar archives it; permission errors come from caching a path the agent cannot fully read.

**Durable fix**

*Cache a stable path with robust keys*

Cache a directory that is not being mutated during the save, with `restoreKeys` for partial hits.

azure-pipelines.yml:
```
steps:
  - task: Cache@2
    inputs:
      key: 'npm | "\$(Agent.OS)" | package-lock.json'
      restoreKeys: |
        npm | "\$(Agent.OS)"
      path: \$(npm_config_cache)
```

*Retry transient cache failures*

A backend transfer error clears on re-run; a restore miss is harmless and the cache repopulates on save.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient cache failures and offer bigger runners, so a one-off cache blip does not fail the job.

**Prevent recurrence.** Cache directories that are stable at save time, not mid-write.

Key caches on the lockfile and add `restoreKeys` for partial hits.

Treat occasional cache-service errors as transient and rely on retry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-cache-tar-failed-in-ci

### Bitbucket "The Docker Hub pull rate limit"
<!-- slug: bitbucket-docker-hub-pull-rate-limit-in-ci -->
Area: bitbucket-pipelines · class: network · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-docker-hub-pull-rate-limit-in-ci

**Symptom.** A pull fails with a Docker Hub rate-limit message (`toomanyrequests`). The image and tag are valid; the request was throttled rather than denied for auth.

bitbucket-pipelines:
```
toomanyrequests: You have reached your pull rate limit. You may
increase the limit by authenticating and upgrading.
```

**Likely causes**
- **Anonymous pulls hitting the shared limit**: Unauthenticated pulls share a low rate limit across the runner's egress IP. Busy periods exhaust it quickly.
- **High pull volume on one account**: Even authenticated, a heavy pipeline pulling many images can approach the account's limit during a spike.

**Durable fix**

*Authenticate the pull or use a mirror*

Log in to Docker Hub (higher limit) or pull from a private registry/mirror.

bitbucket-pipelines.yml:
```
- step:
    script:
      - echo "\$DOCKERHUB_TOKEN" | docker login -u "\$DOCKERHUB_USER" --password-stdin
      - docker pull node:20
```

*Retry transient throttling*

A short-lived rate-limit spike clears on re-run.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient rate-limit failures and offer bigger runners, so a throttled pull is retried rather than failed.

**Prevent recurrence.** Authenticate Docker Hub pulls to get a higher limit.

Mirror frequently used images into a private registry.

Cache or pin base images to reduce pull volume.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-docker-hub-pull-rate-limit-in-ci

### Azure Pipelines Cache@2 Service Transient Timeout (restoreKeys)
<!-- slug: azure-cache-service-transient-timeout -->
Area: azure-pipelines · class: network · Source: https://latchkey.dev/learn/azure-pipelines/azure-cache-service-transient-timeout

**Symptom.** The cache step errors with a request/upload timeout to the cache service (not a key miss). Re-running the job typically succeeds with no change, which marks it as transient infrastructure rather than a configuration issue.

Azure DevOps:
```
##[warning]Cache restore failed: Request timeout contacting the cache service.
##[error]Failed to save cache: upload timed out. Please retry.
```

**Likely causes**
- **Transient cache backend timeout**: A brief slowdown in the Azure Artifacts cache backend times out the restore or save. Nothing is wrong with your key or path, it is a service blip.
- **Oversized cache amplifying a slow link**: A very large cached path increases upload time, making it more likely to exceed the service timeout during a congested window.

**Durable fix**

*Set robust keys with restoreKeys fallback*

A stable key plus `restoreKeys` turns a partial situation into a hit instead of a hard miss, reducing pressure on the backend.

azure-pipelines.yml:
```
steps:
  - task: Cache@2
    inputs:
      key: 'yarn | "$(Agent.OS)" | yarn.lock'
      restoreKeys: |
        yarn | "$(Agent.OS)"
        yarn
      path: $(YARN_CACHE_FOLDER)
```

*Retry on transient timeouts; trim the cache*

A service timeout clears on re-run. Keep the cached path lean so saves stay well under the timeout.

> A restore miss is normal and harmless, the step continues and populates the cache on save. Only repeated service timeouts warrant investigation.

**Prevent recurrence.** Key caches on the lockfile and add `restoreKeys` for partial hits.

Cache only expensive-to-rebuild paths to keep size down.

Treat occasional cache-service timeouts as transient and rely on retry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-cache-service-transient-timeout

### Azure Pipelines "Cache restore failed" / Cache Task Errors
<!-- slug: azure-cache-restore-failed -->
Area: azure-pipelines · class: network · Source: https://latchkey.dev/learn/azure-pipelines/azure-cache-restore-failed

**Symptom.** The cache step warns it could not restore (a miss, which is harmless) or errors out saving with a network/timeout message. Restore misses are expected on first run; storage-backend errors are transient and clear on a re-run.

Azure DevOps:
```
##[warning]Cache restore failed.
##[error]Failed to save cache: Request timeout while uploading cache to
the service. Please retry.
```

**Likely causes**
- **Key or path mismatch (a plain miss)**: A cache `key` that includes a changing hash, or a `path` that does not exist yet, produces a restore miss. This is normal on the first run and after a lockfile change.
- **Transient backend timeout or oversized cache**: Uploading a very large cache, or a brief Azure Artifacts cache backend blip, can time out the save. These are transient and clear on retry.

**Durable fix**

*Use a stable key with sensible fallbacks*

Key on the lockfile so restores hit, with a restore-key fallback for partial hits.

azure-pipelines.yml:
```
steps:
  - task: Cache@2
    inputs:
      key: 'npm | "$(Agent.OS)" | package-lock.json'
      restoreKeys: 'npm | "$(Agent.OS)"'
      path: $(npm_config_cache)
```

*Retry on transient save failures*

Backend timeouts are transient; a re-run of the job usually succeeds. Trim the cached path if it is excessively large.

> A restore miss is not an error, the step continues and the cache is populated on save. Only investigate if saves repeatedly time out.

**Prevent recurrence.** Key caches on the lockfile, not a volatile value.

Cache only what is expensive to rebuild to keep the cache small.

Treat occasional backend timeouts as transient and rely on retry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-cache-restore-failed

### Azure Pipelines "Container failed to initialize"
<!-- slug: azure-container-failed-to-initialize -->
Area: azure-pipelines · class: network · Source: https://latchkey.dev/learn/azure-pipelines/azure-container-failed-to-initialize

**Symptom.** A job using a `container:` resource fails during initialization with `Container <name> failed to initialize`, often preceded by a docker pull or docker create error. The job never reaches your steps.

Azure DevOps:
```
##[error]Container 'node:18' failed to initialize.
Error response from daemon: pull access denied for myregistry/app,
repository does not exist or may require 'docker login'.
```

**Likely causes**
- **Image not found or private registry not authenticated**: A misspelled tag or a private image without a configured container registry service connection makes the pull fail, so the container never starts.
- **Unsupported container/agent combination**: Windows container images on a Linux agent (or vice versa), or container jobs on an agent without Docker, cannot initialize.

**Durable fix**

*Authenticate the registry via an endpoint*

For private images, reference a Docker registry service connection so the agent can pull.

azure-pipelines.yml:
```
resources:
  containers:
    - container: app
      image: myregistry.azurecr.io/app:1.0
      endpoint: my-acr-connection
jobs:
  - job: build
    container: app
```

*Match the container OS to the agent*

1. Use a Linux image on a Linux (`ubuntu-latest`) agent and a Windows image on a Windows agent.
2. Confirm the agent has Docker installed (Microsoft-hosted Linux images do).
3. Re-run if the failure was a transient registry/network blip, pulls often succeed on retry.

**Prevent recurrence.** Reference private images through a registry service connection.

Match container image OS to the agent pool image.

Pin image tags you know exist and are pullable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-container-failed-to-initialize

### Bitbucket Self-Hosted Runner Setup Incomplete, Never Registers
<!-- slug: bitbucket-self-hosted-runner-setup-incomplete -->
Area: bitbucket-pipelines · class: network · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-self-hosted-runner-setup-incomplete

**Symptom.** After running the runner setup command, the Runners page never shows the runner, or shows it briefly then drops it. Jobs targeting it stay queued because registration did not complete.

Runner host log:
```
Runner failed to register: unable to reach
https://api.bitbucket.org — check network and OAuth credentials.
```

**Likely causes**
- **Incomplete or mis-copied setup command**: The runner setup command embeds an account UUID, repository/workspace UUID, and a one-time OAuth token. A truncated or stale command fails to register.
- **Host missing Docker, permissions, or network**: Linux Docker runners need Docker installed and the runner able to use the socket. A missing Docker, a permissions problem, or blocked egress to Bitbucket stops registration.

**Durable fix**

*Re-run a fresh setup command with prerequisites*

Generate a new runner in settings (the OAuth token is one-time) and run it on a host with Docker available.

Terminal:
```
# on the runner host
docker run -d \
  -e ACCOUNT_UUID='{...}' \
  -e REPOSITORY_UUID='{...}' \
  -e RUNNER_UUID='{...}' \
  -e OAUTH_CLIENT_ID='...' \
  -e OAUTH_CLIENT_SECRET='...' \
  -v /var/run/docker.sock:/var/run/docker.sock \
  --name bb-runner docker-public.packages.atlassian.com/sox/atlassian/bitbucket-pipelines-runner
```

*Verify prerequisites and connectivity*

1. Confirm Docker is installed and the runner can access `/var/run/docker.sock`.
2. Check the host can reach Bitbucket over HTTPS (and through any proxy).
3. Generate a new runner if the one-time OAuth token was already consumed.

**Prevent recurrence.** Copy the full setup command in one piece for each new runner.

Bake Docker and required permissions into the runner host image.

Verify egress to Bitbucket before relying on the runner for builds.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-self-hosted-runner-setup-incomplete

### Bitbucket "Failed to pull image" / Image Not Found
<!-- slug: bitbucket-image-not-found-pull-failed -->
Area: bitbucket-pipelines · class: network · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-image-not-found-pull-failed

**Symptom.** The step never reaches your script, it fails at setup with a "failed to pull image" or "manifest unknown" error. A bad tag fails every time; a registry blip fails intermittently and passes on retry.

Bitbucket log:
```
Failed to pull image "myorg/builder:lateset":
manifest for myorg/builder:lateset not found.
```

**Likely causes**
- **Wrong image name or tag**: A typo in the repository or tag (`lateset` vs `latest`), or a tag that no longer exists, makes the registry return "manifest unknown".
- **Private image without credentials**: A private registry image needs `username`/`password` (or AWS/GCR auth) declared on the image. Without it, the pull is unauthorized.

**Durable fix**

*Use a correct, existing tag*

bitbucket-pipelines.yml:
```
image: myorg/builder:latest
# or pin a digest for reproducibility
# image: myorg/builder@sha256:...
```

*Authenticate to a private registry*

Provide registry credentials via secured variables on the image definition.

bitbucket-pipelines.yml:
```
image:
  name: myorg/builder:latest
  username: $DOCKER_USERNAME
  password: $DOCKER_PASSWORD
```

> Store registry credentials as secured variables, never inline. Transient pull errors usually clear on a retry.

**Prevent recurrence.** Pin images to a stable tag or digest you control.

Store registry credentials as secured variables.

Mirror critical base images so an upstream outage does not block CI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-image-not-found-pull-failed

### Bitbucket Self-Hosted Runner Offline, Jobs Stuck Queued
<!-- slug: bitbucket-runner-offline -->
Area: bitbucket-pipelines · class: network · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-runner-offline

**Symptom.** Steps that target the self-hosted runner stay queued indefinitely. The Runners page shows the runner as offline or disabled. Restarting the runner clears the backlog, which points at a transient connectivity or process issue.

Bitbucket UI:
```
Runner "linux-build-01" is OFFLINE.
Waiting for a runner to become available...
```

**Likely causes**
- **The runner process stopped or the host lost network**: A crashed/stopped runner container, a rebooted host, or a network blip disconnects the runner from Bitbucket. It cannot accept jobs while disconnected.
- **Expired credentials or outdated runner**: A rotated OAuth token or an outdated runner version can prevent the runner from re-registering, so it never comes back online.

**Durable fix**

*Restart the runner and confirm it reconnects*

Terminal:
```
# on the runner host
docker restart <runner-container>
# or systemd-managed
systemctl restart bitbucket-runner
# then confirm it shows ONLINE on the Runners page
```

*Check connectivity, credentials, and version*

1. Verify the host can reach Bitbucket over the network/proxy.
2. Re-create the runner if its OAuth credentials were revoked or rotated.
3. Update to a current runner image so registration is not rejected.

**Prevent recurrence.** Run runners under a supervisor (systemd/Docker restart policy) so they self-recover.

Keep more than one runner online for redundancy.

Alert on runner offline status and keep the runner version current.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-runner-offline

### CircleCI Docker Registry Login Fails in a Step, Fix Auth
<!-- slug: circleci-docker-registry-auth-failed -->
Area: circleci · class: network · Source: https://latchkey.dev/learn/circleci/circleci-docker-registry-auth-failed

**Symptom.** A build step that logs in to a registry or pushes an image fails with "unauthorized" or "denied". Pulling a public base image works; authenticating to push is what fails, pointing at credentials, not the network.

job log:
```
$ echo "$REGISTRY_PASSWORD" | docker login -u "$REGISTRY_USER" --password-stdin
Error: Cannot perform an interactive login from a non TTY device
# or
denied: requested access to the resource is denied
```

**Likely causes**
- **Credentials missing or context not attached**: The `REGISTRY_USER`/`REGISTRY_PASSWORD` (or a token) env vars are unset because the context that holds them was not attached to the job.
- **Wrong login method for the registry**: ECR needs an `aws ecr get-login-password` token, GCR/Artifact Registry needs a service-account JSON or access token, GHCR needs a PAT/`GITHUB_TOKEN`. A plain user/password login fails for these.
- **Token scope or expiry**: A token without push scope, or an expired short-lived token (common with ECR), is rejected at push time even if login appeared to succeed.

**Durable fix**

*Authenticate with a non-interactive login*

.circleci/config.yml:
```
- run:
    name: Login and push
    command: |
      echo "$REGISTRY_PASSWORD" | docker login registry.example.com \
        -u "$REGISTRY_USER" --password-stdin
      docker push registry.example.com/org/app:latest
```

> Use --password-stdin, never an interactive prompt or a password on the command line (it leaks into logs/process lists).

*Use the registry’s own auth flow*

1. ECR: `aws ecr get-login-password | docker login --password-stdin <acct>.dkr.ecr...`.
2. GCR/Artifact Registry: authenticate with a service-account key or access token.
3. GHCR: log in with a PAT that has `write:packages` scope.
4. Store all secrets in an attached context, with push scope.

**Prevent recurrence.** Attach the context holding registry credentials to the pushing job.

Use the registry-native login flow (ECR/GCR/GHCR), not a generic password.

Scope tokens to push and refresh short-lived ones in the job.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-docker-registry-auth-failed

### CircleCI "Spin up environment" Image Pull Failed, Fix
<!-- slug: circleci-spin-up-environment-image-pull-failed -->
Area: circleci · class: network · Source: https://latchkey.dev/learn/circleci/circleci-spin-up-environment-image-pull-failed

**Symptom.** Before any of your steps run, the job fails pulling the image, a timeout, a 5xx from the registry, or a "toomanyrequests" rate limit. A re-run frequently succeeds, which is the signature of a transient pull failure rather than a config bug.

job log:
```
Spin up environment
Error pulling image cimg/node:20.11:
  received unexpected HTTP status: 503 Service Unavailable
# or
toomanyrequests: You have reached your pull rate limit.
```

**Likely causes**
- **Transient registry error**: A momentary 5xx or network blip from the registry interrupts the pull. Nothing is wrong with your config; the same image pulls fine on retry.
- **Docker Hub anonymous rate limit**: Unauthenticated pulls share a rate limit. A busy org hits "toomanyrequests"; authenticating raises the limit and clears the error.
- **Bad or retired image tag**: A non-transient case: the tag does not exist or was removed, so the pull deterministically fails every run.

**Durable fix**

*Authenticate pulls to lift the rate limit*

.circleci/config.yml:
```
jobs:
  build:
    docker:
      - image: cimg/node:20.11
        auth:
          username: $DOCKERHUB_USER
          password: $DOCKERHUB_PASS
    steps: [checkout, { run: npm ci }]
```

> Authenticated Docker Hub pulls have a much higher rate limit than anonymous ones, this removes the most common transient pull failure.

*Retry transient pulls and pin valid tags*

1. Re-run the workflow, a one-off 5xx/timeout in "Spin up environment" usually clears.
2. Pin a known-good, current image tag so the failure is not a missing tag.
3. For repeated rate limits, authenticate or mirror the image to a private registry.

**Prevent recurrence.** Authenticate Docker Hub pulls to avoid anonymous rate limits.

Pin valid, current image tags for job executors.

Mirror hot base images to a private registry for high-volume pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-spin-up-environment-image-pull-failed

### CircleCI "unauthorized" Pulling Private Image, Fix Auth
<!-- slug: circleci-unauthorized-private-image -->
Area: circleci · class: network · Source: https://latchkey.dev/learn/circleci/circleci-unauthorized-private-image

**Symptom.** The job fails during "Spin up environment" / image pull with "unauthorized: authentication required" or "pull access denied". Public images work; the private one is rejected.

job log:
```
Error response from daemon: pull access denied for myorg/app,
repository does not exist or may require 'docker login':
denied: requested access to the resource is denied
```

**Likely causes**
- **No registry auth on the image**: The `docker:` image entry has no `auth:` block, so CircleCI pulls anonymously and the private registry denies it.
- **Wrong or expired credentials**: The username/token env vars are missing, misspelled, scoped wrong, or expired, common when the context holding them is not attached.
- **Docker Hub rate limit on anonymous pulls**: Even for public images, anonymous pulls hit Docker Hub’s rate limit and return an auth-style error; authenticating raises the limit.

**Durable fix**

*Add auth to the private image*

.circleci/config.yml:
```
jobs:
  build:
    docker:
      - image: myorg/app:latest
        auth:
          username: $DOCKERHUB_USER
          password: $DOCKERHUB_PASS
    steps: [checkout, { run: ./build.sh }]
```

*Provide credentials via a context*

1. Store `DOCKERHUB_USER` / `DOCKERHUB_PASS` (or a registry token) in an org context.
2. Attach that context to the job in the workflow.
3. Use a token with read/pull scope, not a full-access password.

*Authenticate to beat Hub rate limits*

Even public images benefit from authenticated pulls, which lift the anonymous rate limit. This is a transient class of failure, auth makes it disappear.

**Prevent recurrence.** Always add an `auth:` block for private registry images.

Keep registry credentials in a shared context, scoped to pull.

Authenticate Docker Hub pulls to avoid anonymous rate limits.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-unauthorized-private-image

### psql "connection refused" - Postgres Service Not Ready in CI
<!-- slug: postgres-connection-refused-service-not-ready-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/postgres-connection-refused-service-not-ready-in-ci

**Symptom.** A `psql` or migration step fails immediately with "Connection refused", naming the host and port 5432. It frequently passes on a re-run once the Postgres container has finished initializing and started accepting connections.

psql:
```
psql: error: connection to server at "postgres" (172.18.0.2), port 5432 failed:
Connection refused
	Is the server running on that host and accepting TCP/IP connections?
```

**Likely causes**
- **Service container still starting**: GitHub Actions starts the Postgres service in parallel with your job. The first migrate/psql call can land before Postgres has bound its socket, so the connection is refused.
- **No healthcheck gating the job**: Without a `--health-cmd` on the service, the job does not wait for readiness and races the container boot.
- **Transient network blip**: A brief loss of connectivity on the runner network can refuse a connection that succeeds moments later.

**Durable fix**

*Add a service healthcheck so the job waits*

1. Attach a `pg_isready` healthcheck to the Postgres service.
2. GitHub Actions holds the job until the service reports healthy.
3. The race disappears because your step only runs once Postgres accepts connections.

.github/workflows/ci.yml:
```
services:
  postgres:
    image: postgres:16
    env:
      POSTGRES_PASSWORD: postgres
    options: >-
      --health-cmd "pg_isready -U postgres"
      --health-interval 5s
      --health-timeout 5s
      --health-retries 10
```

*Poll for readiness before connecting*

Block on `pg_isready` so the first real query never races the boot.

Terminal:
```
until pg_isready -h "$PGHOST" -p 5432 -U postgres; do
  echo "waiting for postgres..."; sleep 1
done
psql "$DATABASE_URL" -c 'select 1'
```

**Prevent recurrence.** Gate every database step on a healthcheck or `pg_isready`, never a fixed sleep.

Use the same readiness wait in local and CI scripts.

On managed runners (Latchkey), self-healing auto-retries transient failures, and a database container that is slow to accept connections is a classic transient case.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/postgres-connection-refused-service-not-ready-in-ci

### Postgres "could not connect to server: Connection refused" in CI
<!-- slug: postgres-could-not-connect-connection-refused-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/postgres-could-not-connect-connection-refused-in-ci

**Symptom.** Any libpq client (Python, Go, Node pg, etc.) fails at connect time with "could not connect to server: Connection refused", naming host 127.0.0.1 or the service name and port 5432. It often clears on retry once the database is up.

psql:
```
could not connect to server: Connection refused
	Is the server running on host "127.0.0.1" and accepting
	TCP/IP connections on port 5432?
```

**Likely causes**
- **Database not accepting connections yet**: In CI the database is commonly a service that has not finished starting when the client connects, so the connect is refused.
- **Wrong host for the network topology**: Using `localhost`/`127.0.0.1` when Postgres runs as a service container reachable only by its service name (or vice versa) refuses every attempt.
- **Port not mapped or exposed**: If the service port is not published on the runner network, the client connects to a closed port and is refused.

**Durable fix**

*Wait for readiness, then connect*

Poll until Postgres answers before the first client connection.

Terminal:
```
until pg_isready -h "$PGHOST" -p "$PGPORT"; do sleep 1; done
python manage.py migrate
```

*Match the host to your CI network*

1. When Postgres is a container reachable on the runner, use `localhost` with a published port, or the service hostname on a container network.
2. Confirm the port is the one the service actually exposes.
3. Retry once the service is healthy to confirm a transient cause.

**Prevent recurrence.** Pin the host/port to the CI network topology and keep it identical across steps.

Always gate on a readiness check before connecting.

On managed runners (Latchkey), self-healing auto-retries transient failures such as a database that is briefly slow to accept connections.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/postgres-could-not-connect-connection-refused-in-ci

### Postgres "could not translate host name 'postgres'" in CI
<!-- slug: postgres-could-not-translate-host-name-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/postgres-could-not-translate-host-name-in-ci

**Symptom.** `psql`/migrate fails with "could not translate host name to address: Name or service not known". It commonly appears when a step running directly on the runner (not in a container) uses the service name instead of `localhost`.

psql:
```
psql: error: could not translate host name "postgres" to address:
Name or service not known
```

**Likely causes**
- **Service name used from a non-container step**: On GitHub Actions, service hostnames like `postgres` resolve only inside container jobs. Steps running directly on the runner must use `localhost` with the mapped port.
- **Service alias not on this network**: The container is on a different network or under a different alias than the name in the connection string.
- **Transient DNS resolution hiccup**: A brief resolver delay or flake can intermittently fail to resolve an otherwise-valid name.

**Durable fix**

*Use localhost + mapped port for runner steps*

Map the service port and connect via `localhost` when your job is not containerized.

.github/workflows/ci.yml:
```
services:
  postgres:
    image: postgres:16
    ports: ['5432:5432']
    env: { POSTGRES_PASSWORD: postgres }
env:
  DATABASE_URL: postgresql://postgres:postgres@localhost:5432/app
```

*Or run the job in a container*

1. Add `container:` to the job so it joins the service network.
2. Then the service name (e.g. `postgres`) resolves correctly.
3. Pick one model consistently; do not mix `localhost` and service names.

**Prevent recurrence.** Decide container-job vs runner-step early and choose the host accordingly.

Map ports when connecting from the runner host.

On managed runners (Latchkey), self-healing auto-retries transient failures like a momentary DNS resolution flake.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/postgres-could-not-translate-host-name-in-ci

### Missing "wait for Postgres" Healthcheck - Migration Race in CI
<!-- slug: wait-for-postgres-healthcheck-race-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/wait-for-postgres-healthcheck-race-in-ci

**Symptom.** The same migrate step passes on some runs and fails with "connection refused" on others, with no code change. The flakiness tracks how quickly the database container happens to boot.

psql:
```
Run npx prisma migrate deploy
Error: P1001: Can't reach database server at `localhost`:`5432`
# (passes on the next run)
```

**Likely causes**
- **No healthcheck on the service**: Without a `--health-cmd`, GitHub Actions does not wait for the database before starting steps, so the migrate step can win the race.
- **Fixed sleep instead of readiness probe**: A hard-coded `sleep 5` is sometimes too short on a slow runner, reintroducing the race.

**Durable fix**

*Add a service healthcheck*

Let the job block until the database reports healthy.

.github/workflows/ci.yml:
```
services:
  db:
    image: postgres:16
    env: { POSTGRES_PASSWORD: postgres }
    options: >-
      --health-cmd "pg_isready -U postgres"
      --health-interval 5s --health-timeout 5s --health-retries 10
```

*Poll readiness instead of sleeping*

Replace fixed sleeps with an actual readiness probe.

Terminal:
```
until pg_isready -h localhost -p 5432; do sleep 1; done
```

**Prevent recurrence.** Always pair a database service with a healthcheck or readiness probe.

Never rely on a fixed sleep to mask a startup race.

On managed runners (Latchkey), self-healing auto-retries transient failures, and a database that is slow to accept connections is the canonical transient case.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/wait-for-postgres-healthcheck-race-in-ci

### MySQL "ERROR 2002 (HY000): Can't connect ... through socket" in CI
<!-- slug: mysql-error-2002-cant-connect-through-socket-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/mysql-error-2002-cant-connect-through-socket-in-ci

**Symptom.** `mysql` or a migration tool fails with "ERROR 2002 (HY000): Can't connect to local MySQL server through socket". It happens when the host is `localhost` (which triggers a socket connection) instead of `127.0.0.1` (which forces TCP).

mysql:
```
ERROR 2002 (HY000): Can't connect to local MySQL server through socket
'/var/run/mysqld/mysqld.sock' (2)
```

**Likely causes**
- **localhost forces a socket connection**: With the MySQL client, `localhost` means "use the Unix socket". In CI the database is a TCP service, so there is no local socket to use.
- **Service not ready yet**: If you do connect over TCP, the container may still be starting, which is transient and clears on retry.

**Durable fix**

*Force TCP with 127.0.0.1*

Use `127.0.0.1` (or `--protocol=TCP`) so the client connects over the network instead of a missing socket.

Terminal:
```
mysql --protocol=TCP -h 127.0.0.1 -P 3306 -uroot -p"$MYSQL_PWD" -e 'select 1'
```

*Point the app/URL at 127.0.0.1*

.github/workflows/ci.yml:
```
env:
  DATABASE_URL: mysql://root:${{ secrets.MYSQL_PASSWORD }}@127.0.0.1:3306/app
```

**Prevent recurrence.** Use `127.0.0.1`/`--protocol=TCP` for MySQL in CI, never `localhost`.

Gate the connection on a readiness check.

On managed runners (Latchkey), self-healing auto-retries genuinely transient connection failures while the database finishes starting.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/mysql-error-2002-cant-connect-through-socket-in-ci

### MySQL "ERROR 2003 (HY000): Can't connect to MySQL server on host" in CI
<!-- slug: mysql-error-2003-cant-connect-to-host-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/mysql-error-2003-cant-connect-to-host-in-ci

**Symptom.** `mysql`/migrate fails with "ERROR 2003 (HY000): Can't connect to MySQL server on host 'db' (111)". It frequently passes on retry once the MySQL container finishes initializing.

mysql:
```
ERROR 2003 (HY000): Can't connect to MySQL server on 'db' (111)
```

**Likely causes**
- **MySQL not ready yet**: MySQL initialization (especially first boot) takes time; connecting before it is ready is refused. This is transient.
- **Wrong host or port**: A host/port that does not match the reachable service refuses every attempt the same way.
- **Transient network blip**: A brief connectivity drop can refuse a connection that succeeds moments later.

**Durable fix**

*Wait for MySQL before connecting*

Block on a ping until the server answers.

Terminal:
```
until mysqladmin ping -h 127.0.0.1 -P 3306 --silent; do sleep 1; done
mysql -h 127.0.0.1 -uroot -p"$MYSQL_PWD" -e 'select 1'
```

*Add a healthcheck to the service*

.github/workflows/ci.yml:
```
services:
  mysql:
    image: mysql:8
    env: { MYSQL_ROOT_PASSWORD: root }
    options: >-
      --health-cmd "mysqladmin ping -h 127.0.0.1"
      --health-interval 5s --health-retries 12
```

**Prevent recurrence.** Gate MySQL connections on `mysqladmin ping` or a healthcheck.

Keep host/port aligned with the CI network.

On managed runners (Latchkey), self-healing auto-retries transient failures such as MySQL being briefly slow to accept connections.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/mysql-error-2003-cant-connect-to-host-in-ci

### MySQL Container "ready for connections" Race in CI
<!-- slug: mysql-container-ready-for-connections-race-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/mysql-container-ready-for-connections-race-in-ci

**Symptom.** MySQL-backed CI jobs fail intermittently with connection or access errors early in the run, then pass on retry. The container logs show "ready for connections" appearing twice - only the second is the real server.

mysql:
```
[Server] /usr/sbin/mysqld ... ready for connections. (init phase)
... mysqld will now restart ...
[Server] /usr/sbin/mysqld ... ready for connections. (real server)
```

**Likely causes**
- **Connecting during the init-phase server**: The first "ready for connections" is the temporary init server. A client that connects then may be cut off when it shuts down to start the real server.
- **No robust readiness probe**: A naive log-grep or short sleep can latch onto the first readiness message and proceed too early.

**Durable fix**

*Probe with a real query loop*

Loop on an actual ping/query so a momentary drop during the restart is retried rather than fatal.

Terminal:
```
for i in $(seq 1 30); do
  mysqladmin ping -h 127.0.0.1 -P 3306 --silent && \
    mysql -h 127.0.0.1 -uroot -p"$MYSQL_PWD" -e 'select 1' && break
  sleep 2
done
```

*Use the service healthcheck with retries*

.github/workflows/ci.yml:
```
options: >-
  --health-cmd "mysqladmin ping -h 127.0.0.1 --silent"
  --health-interval 5s --health-timeout 5s --health-retries 15
```

**Prevent recurrence.** Probe MySQL readiness with a real query, tolerating one drop during the init restart.

Give the healthcheck generous retries to outlast first-boot initialization.

On managed runners (Latchkey), self-healing auto-retries this kind of transient first-boot drop automatically.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/mysql-container-ready-for-connections-race-in-ci

### Redis "Connection refused" on 127.0.0.1:6379 in CI
<!-- slug: redis-connection-refused-localhost-6379-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/redis-connection-refused-localhost-6379-in-ci

**Symptom.** A test or migration step fails with "connect ECONNREFUSED 127.0.0.1:6379" (or a similar refused error from your Redis client). It commonly passes on retry once the Redis service container is up.

psql:
```
Error: connect ECONNREFUSED 127.0.0.1:6379
    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1595:16)
```

**Likely causes**
- **Redis service not ready**: The Redis service container is still starting when the client connects, so the connection is refused. Transient.
- **Wrong host/port mapping**: The port is not published on the runner, or the client points at the wrong host for the job type.

**Durable fix**

*Add a Redis healthcheck and wait*

.github/workflows/ci.yml:
```
services:
  redis:
    image: redis:7
    ports: ['6379:6379']
    options: >-
      --health-cmd "redis-cli ping"
      --health-interval 5s --health-retries 10
```

*Poll redis-cli ping before use*

Terminal:
```
until redis-cli -h 127.0.0.1 -p 6379 ping | grep -q PONG; do sleep 1; done
```

**Prevent recurrence.** Gate Redis usage on a `redis-cli ping` healthcheck.

Publish the Redis port and use the matching host for the job.

On managed runners (Latchkey), self-healing auto-retries transient failures such as Redis being briefly slow to accept connections.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/redis-connection-refused-localhost-6379-in-ci

### MongoDB "MongoNetworkError: connect ECONNREFUSED" in CI
<!-- slug: mongodb-connect-econnrefused-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/mongodb-connect-econnrefused-in-ci

**Symptom.** A driver call fails at connect time with "MongoNetworkError: connect ECONNREFUSED 127.0.0.1:27017". It often passes on retry once the Mongo service container finishes initializing.

psql:
```
MongoNetworkError: connect ECONNREFUSED 127.0.0.1:27017
    at connectionFailureError (.../connection.js)
```

**Likely causes**
- **Mongo service not ready**: The Mongo container is still starting when the driver connects, so the connection is refused. Transient.
- **Wrong host/port**: A port that is not published, or the wrong host for the job type, refuses every attempt the same way.

**Durable fix**

*Wait for Mongo readiness*

Ping the server with a quick command before the driver connects.

Terminal:
```
until mongosh --quiet --host 127.0.0.1 --eval 'db.runCommand({ping:1})' >/dev/null 2>&1; do
  sleep 1
done
```

*Add a healthcheck to the service*

.github/workflows/ci.yml:
```
services:
  mongo:
    image: mongo:7
    ports: ['27017:27017']
    options: >-
      --health-cmd "mongosh --eval 'db.runCommand({ping:1})'"
      --health-interval 5s --health-retries 10
```

**Prevent recurrence.** Gate Mongo usage on a ping healthcheck.

Publish the port and use the right host for the job.

On managed runners (Latchkey), self-healing auto-retries transient failures such as Mongo being briefly slow to accept connections.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/mongodb-connect-econnrefused-in-ci

### Prisma "P1001: Can't reach database server" in CI
<!-- slug: prisma-p1001-cant-reach-database-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/prisma-p1001-cant-reach-database-in-ci

**Symptom.** `prisma migrate deploy` aborts immediately with `P1001`, naming the host and port. It typically passes on retry once the database service is accepting connections.

prisma:
```
Error: P1001: Can't reach database server at `db`:`5432`

Please make sure your database server is running at `db`:`5432`.
```

**Likely causes**
- **Database service not ready**: The database is a service container still booting when Prisma connects, so the connection cannot complete in time.
- **Transient network blip**: A brief connectivity or DNS hiccup can stop the connection from completing inside the connect timeout.
- **Wrong host/port**: If the host or port in `DATABASE_URL` is wrong for the CI network, every attempt fails the same way.

**Durable fix**

*Wait for readiness before migrating*

Block on the database accepting connections rather than racing it.

Terminal:
```
until pg_isready -h "$DB_HOST" -p "$DB_PORT"; do sleep 1; done
npx prisma migrate deploy
```

*Use a service healthcheck*

.github/workflows/ci.yml:
```
services:
  db:
    image: postgres:16
    env: { POSTGRES_PASSWORD: postgres }
    options: >-
      --health-cmd "pg_isready -U postgres"
      --health-interval 5s --health-retries 10
```

**Prevent recurrence.** Gate migrate steps on `pg_isready`/healthcheck, not a fixed sleep.

Keep `DATABASE_URL` host/port in sync with the CI network.

On managed runners (Latchkey), self-healing auto-retries transient failures, and a database slow to accept connections is a classic transient case.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/prisma-p1001-cant-reach-database-in-ci

### Sequelize "SequelizeConnectionRefusedError" in CI
<!-- slug: sequelize-connection-refused-error-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/sequelize-connection-refused-error-in-ci

**Symptom.** `sequelize-cli db:migrate` fails with "SequelizeConnectionRefusedError: connect ECONNREFUSED". It often passes on retry once the database service container is up.

psql:
```
SequelizeConnectionRefusedError: connect ECONNREFUSED 127.0.0.1:5432
    at Client._connectionCallback (.../sequelize/lib/dialects/postgres/connection-manager.js)
```

**Likely causes**
- **Database service not ready**: The database container is still starting when sequelize-cli connects, so the connection is refused. Transient.
- **Wrong host/port in config**: The `config/config.json` (or env) host/port does not match the reachable service, refusing every attempt.
- **Transient network blip**: A brief connectivity drop can refuse a connection that succeeds moments later.

**Durable fix**

*Wait for the database before migrating*

Terminal:
```
until pg_isready -h 127.0.0.1 -p 5432; do sleep 1; done
npx sequelize-cli db:migrate
```

*Verify the Sequelize config host/port*

1. Confirm `config/config.json` (or `DATABASE_URL`) matches the CI service host/port.
2. Use `127.0.0.1` with a published port when connecting from the runner.
3. Retry once the service is healthy to confirm a transient cause.

**Prevent recurrence.** Gate `db:migrate` on a readiness check.

Keep the Sequelize config aligned with the CI network.

On managed runners (Latchkey), self-healing auto-retries transient failures such as a database slow to accept connections.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/sequelize-connection-refused-error-in-ci

### Flyway "Unable to obtain connection from database" in CI
<!-- slug: flyway-unable-to-obtain-connection-from-database-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/flyway-unable-to-obtain-connection-from-database-in-ci

**Symptom.** `flyway migrate`/`info` fails up front with "Unable to obtain connection from database", wrapping a JDBC "Connection refused" or timeout. It frequently passes on retry once the database service is up.

flyway:
```
ERROR: Unable to obtain connection from database
(jdbc:postgresql://db:5432/app) for user 'app':
Connection to db:5432 refused.
```

**Likely causes**
- **Database service not ready**: A database service container is still starting when Flyway runs, so the JDBC connection is refused. Transient.
- **Wrong JDBC URL or credentials**: An incorrect host/port in the JDBC URL, or wrong user/password, prevents the connection entirely.
- **Transient network blip**: A brief connectivity drop to a remote database can fail a connection that succeeds on retry.

**Durable fix**

*Let Flyway retry the connection*

connectRetries makes Flyway wait out a slow-starting database.

Terminal:
```
flyway -connectRetries=10 -connectRetriesInterval=5 migrate
```

*Wait for readiness, then migrate*

Terminal:
```
until pg_isready -h db -p 5432; do sleep 1; done
flyway -url=jdbc:postgresql://db:5432/app migrate
```

**Prevent recurrence.** Use `connectRetries` so Flyway tolerates a slow-starting database.

Keep the JDBC URL and credentials in sync with the CI network.

On managed runners (Latchkey), self-healing auto-retries transient failures such as a database slow to accept connections.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/flyway-unable-to-obtain-connection-from-database-in-ci

### Liquibase "Connection could not be created to ... JDBC" in CI
<!-- slug: liquibase-connection-could-not-be-created-in-ci -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/liquibase-connection-could-not-be-created-in-ci

**Symptom.** `liquibase update`/`status` fails with "Connection could not be created to <jdbc-url> with driver ...", wrapping a "Connection refused" or timeout. It frequently passes on retry once the database service is up.

flyway:
```
Unexpected error running Liquibase: Connection could not be created to
jdbc:postgresql://db:5432/app with driver org.postgresql.Driver.
Connection to db:5432 refused.
```

**Likely causes**
- **Database service not ready**: A database service container is still starting when Liquibase runs, so the JDBC connection is refused. Transient.
- **Wrong JDBC URL, credentials, or driver**: An incorrect host/port, wrong user/password, or a missing/mismatched JDBC driver prevents the connection.
- **Transient network blip**: A brief connectivity drop to a remote database can fail a connection that succeeds on retry.

**Durable fix**

*Wait for the database, then run Liquibase*

Terminal:
```
until pg_isready -h db -p 5432; do sleep 1; done
liquibase --url=jdbc:postgresql://db:5432/app update
```

*Verify URL, credentials, and driver*

1. Confirm the JDBC host/port/database match the reachable service.
2. Check the user/password against the service env.
3. Ensure the correct JDBC driver is on the classpath for your database.

**Prevent recurrence.** Gate Liquibase on a readiness check or service healthcheck.

Keep the JDBC URL, credentials, and driver aligned with the CI setup.

On managed runners (Latchkey), self-healing auto-retries transient failures such as a database slow to accept connections.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/liquibase-connection-could-not-be-created-in-ci

### Prisma "prisma generate" Engine Download Failed in CI
<!-- slug: prisma-generate-engine-download-failed -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/prisma-generate-engine-download-failed

**Symptom.** `prisma generate` (or `postinstall`) fails while fetching the engine, reporting a download/timeout error against binaries.prisma.sh. It frequently succeeds on retry once the network or CDN recovers.

prisma output:
```
Error: Failed to fetch the engine file at
https://binaries.prisma.sh/.../libquery_engine-debian-openssl-3.0.x.so.node.gz
  request to ... failed, reason: connect ETIMEDOUT
```

**Likely causes**
- **Transient network blip to the binaries CDN**: A brief connectivity drop or slow CDN response makes the engine download exceed its timeout. Nothing is wrong with your schema, the fetch just did not finish.
- **Proxy or firewall blocking binaries.prisma.sh**: A locked-down runner may not be allowed to reach the Prisma CDN, so every download attempt fails until the host is allow-listed or a mirror is configured.
- **No engine cache between runs**: Without caching, every CI run re-downloads the engine, multiplying the chance of hitting a flaky network.

**Durable fix**

*Retry generation for a transient failure*

Because the download is usually transient, a bounded retry clears it with no change.

Terminal:
```
for i in 1 2 3; do
  npx prisma generate && break
  echo "engine download retry $i"; sleep 5
done
```

*Cache the Prisma engines and node_modules*

Caching avoids re-downloading the engine each run, so a flaky CDN matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      node_modules/.prisma
      ~/.cache/prisma
    key: prisma-${{ hashFiles('prisma/schema.prisma') }}
```

*Allow the CDN or use a mirror*

1. Allow-list `binaries.prisma.sh` through the proxy/firewall on the runner.
2. For locked-down networks, set `PRISMA_ENGINES_MIRROR` to an internal mirror of the binaries.
3. Confirm the generated `binaryTargets` match the runtime so only needed engines download.

**Prevent recurrence.** Cache the Prisma engine directory keyed on the schema.

Allow `binaries.prisma.sh` (or set `PRISMA_ENGINES_MIRROR`) on restricted runners.

Pin the Prisma version so the engine set is stable and cacheable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/prisma-generate-engine-download-failed

### Ecto "mix ecto.migrate" Connection Refused in CI
<!-- slug: ecto-migrate-connection-refused -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/ecto-migrate-connection-refused

**Symptom.** `mix ecto.migrate` (or `ecto.setup`) fails with `DBConnection.ConnectionError` / "connection refused", often while the database service is still booting. It commonly clears on retry once Postgres accepts connections.

Elixir output:
```
** (DBConnection.ConnectionError) connection not available and request was
dropped from queue after 2000ms ... connection refused - :econnrefused
```

**Likely causes**
- **Postgres service not ready yet**: In CI the database is often a service container still starting when `ecto.migrate` runs, so the connection is refused. This is transient.
- **Repo config points at the wrong host/port**: The `config/test.exs` (or env-driven) Repo settings reference a host the runner cannot reach, so every connect fails the same way.
- **Transient network blip**: A brief connectivity drop to a remote database causes an intermittent failure that succeeds on retry.

**Durable fix**

*Wait for Postgres, then migrate*

Block on readiness so the migrate task does not race the database boot.

Terminal:
```
until pg_isready -h "$PGHOST" -p "$PGPORT"; do sleep 1; done
mix ecto.create && mix ecto.migrate
```

*Add a service healthcheck*

.github/workflows/ci.yml:
```
services:
  postgres:
    image: postgres:16
    env: { POSTGRES_PASSWORD: postgres }
    options: >-
      --health-cmd pg_isready --health-interval 5s --health-retries 10
```

*Verify the Repo configuration*

1. Confirm the Repo `hostname`/`port`/credentials match the reachable service (service name, not `localhost`, with containers).
2. Check that the right config environment (`MIX_ENV=test`) is loaded.
3. Retry once dependencies are healthy to confirm a transient failure.

**Prevent recurrence.** Gate `ecto.migrate` on `pg_isready` or a service healthcheck.

Keep Repo host/port/credentials aligned with the CI network.

Set `MIX_ENV=test` so the correct config is used.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/ecto-migrate-connection-refused

### dbmate "could not connect" / DATABASE_URL Errors in CI
<!-- slug: dbmate-connection-refused -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/dbmate-connection-refused

**Symptom.** `dbmate up`/`migrate` fails with a connection error or a complaint that `DATABASE_URL` is not set. The readiness variant clears on retry; the URL variant does not.

dbmate output:
```
Error: unable to open database connection:
dial tcp 127.0.0.1:5432: connect: connection refused
# or
Error: DATABASE_URL environment variable not set
```

**Likely causes**
- **Database not ready yet**: A service-container database still starting refuses the connection. This is transient and clears once it accepts connections.
- **DATABASE_URL unset or malformed**: dbmate requires a valid `DATABASE_URL` (with the right scheme, e.g. `postgres://...?sslmode=disable`). An absent or malformed URL fails before connecting.
- **Transient network blip**: A brief connectivity drop to a remote database causes an intermittent failure that succeeds on retry.

**Durable fix**

*Wait for readiness, then migrate*

Block on the database accepting connections before running dbmate.

Terminal:
```
export DATABASE_URL="postgres://app:pass@db:5432/app?sslmode=disable"
until pg_isready -h db -p 5432; do sleep 1; done
dbmate up
```

*Set and validate DATABASE_URL*

1. Provide `DATABASE_URL` from a secret at the job level.
2. Confirm the scheme and parameters match the driver (e.g. `sslmode` for Postgres).
3. Assert it is set early: `test -n "$DATABASE_URL"`.

**Prevent recurrence.** Set `DATABASE_URL` at the job level from a secret.

Gate dbmate on a readiness check.

Validate the URL scheme/params for the target driver.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/dbmate-connection-refused

### Prisma "P1001: Can't reach database server" in CI
<!-- slug: prisma-p1001-cant-reach-database-server -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/prisma-p1001-cant-reach-database-server

**Symptom.** `prisma migrate deploy` (or `migrate dev`) aborts immediately with `P1001`, naming the host and port it tried. It often passes on retry once a service container finishes booting or a network blip clears.

prisma output:
```
Error: P1001: Can't reach database server at `db`:`5432`

Please make sure your database server is running at `db`:`5432`.
```

**Likely causes**
- **Database service not ready yet**: In CI the database is often a service container that is still starting when the migrate step runs. Prisma connects before Postgres/MySQL is accepting connections and reports P1001.
- **Transient network blip or DNS hiccup**: A brief loss of connectivity, a slow DNS resolution, or a runner network flake can stop the TCP connection from completing inside the connect timeout.
- **Wrong host, port, or unexposed service**: If the host or port in `DATABASE_URL` is wrong, or the service port is not mapped on the runner network, every attempt fails the same way.

**Durable fix**

*Wait for the database to be ready before migrating*

Gate the migrate step on the database actually accepting connections rather than racing it.

Terminal:
```
# wait until Postgres answers, then migrate
until pg_isready -h "$DB_HOST" -p "$DB_PORT"; do sleep 1; done
npx prisma migrate deploy
```

*Use a service healthcheck in the workflow*

GitHub Actions can hold the job until the service container is healthy, eliminating the race.

.github/workflows/ci.yml:
```
services:
  db:
    image: postgres:16
    options: >-
      --health-cmd "pg_isready -U postgres"
      --health-interval 5s --health-retries 10
```

*Verify host and port*

1. Confirm `DATABASE_URL` points at the host the runner can actually reach (service name vs `localhost`).
2. Make sure the database port is exposed/mapped on the runner network.
3. Retry the job once dependencies are healthy, a clean retry confirms it was transient.

**Prevent recurrence.** Gate migrate steps on a `pg_isready`/healthcheck rather than a fixed sleep.

Define service-container healthchecks so the job waits for readiness.

Keep `DATABASE_URL` host/port in sync with the CI network topology.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/prisma-p1001-cant-reach-database-server

### Prisma "P1017: Server has closed the connection" in CI
<!-- slug: prisma-p1017-server-closed-connection -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/prisma-p1017-server-closed-connection

**Symptom.** `prisma migrate deploy` connects successfully and then fails with `P1017` partway through. Re-running the job frequently succeeds, the hallmark of a transient connection drop.

prisma output:
```
Error: P1017: Server has closed the connection.
```

**Likely causes**
- **Transient server restart or failover**: A managed database restarting, failing over, or recycling a node closes existing connections. Prisma sees the socket close mid-operation and reports P1017.
- **Idle or statement timeout on the server**: A server-side `idle_in_transaction_session_timeout` or connection-lifetime limit can terminate a connection that Prisma still holds.
- **Connection pooler dropping the link**: A pooler (PgBouncer, RDS Proxy) in front of the database may close a backend connection, surfacing as a closed connection to Prisma.

**Durable fix**

*Retry the migrate step*

Because the drop is transient, a bounded retry usually clears it without any change.

Terminal:
```
for i in 1 2 3; do
  npx prisma migrate deploy && break
  echo "retry $i after closed connection"; sleep 5
done
```

*Point migrations at a direct connection*

Run migrations against the direct database URL, not a transaction-mode pooler that may close backends.

schema.prisma:
```
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")   // used by migrate
}
```

> Prisma Migrate prefers `directUrl` when set, avoiding transaction-pooler quirks during DDL.

*Check server-side timeouts and load*

1. Look at the database logs around the failure for restarts, failovers, or timeout terminations.
2. Raise or disable aggressive idle timeouts for the migration window if you control the server.
3. Avoid running migrations against a database that is mid-deploy or under heavy load.

**Prevent recurrence.** Run migrations against a direct connection, not a transaction-mode pooler.

Wrap migrate in a bounded retry for transient drops.

Schedule migrations away from database restarts and peak load.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/prisma-p1017-server-closed-connection

### Rails "PG::ConnectionBad" During Migrations in CI
<!-- slug: rails-pg-connectionbad -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/rails-pg-connectionbad

**Symptom.** `rails db:migrate` (or `db:prepare`) fails with `PG::ConnectionBad` / `ConnectionNotEstablished`, often "could not connect to server" or "Connection refused". It frequently clears on retry once the database service is up.

Rails output:
```
ActiveRecord::ConnectionNotEstablished: connection to server at "127.0.0.1",
port 5432 failed: Connection refused
  Is the server running on that host and accepting TCP/IP connections?
(PG::ConnectionBad)
```

**Likely causes**
- **Database service not ready**: A Postgres service container is still starting when `db:migrate` runs, so the connection is refused. This is the most common CI cause and is transient.
- **Wrong host/port or DATABASE_URL**: The `database.yml` or `DATABASE_URL` points at a host the runner cannot reach (e.g. `localhost` vs the service name), so every connection fails.
- **Transient network blip**: A brief connectivity drop between the runner and a remote database can cause an intermittent connection failure that succeeds on retry.

**Durable fix**

*Wait for Postgres before migrating*

Block on readiness so the migrate step does not race the database boot.

Terminal:
```
until pg_isready -h "$PGHOST" -p "$PGPORT"; do sleep 1; done
bin/rails db:prepare
```

*Add a service healthcheck*

.github/workflows/ci.yml:
```
services:
  postgres:
    image: postgres:16
    env: { POSTGRES_PASSWORD: postgres }
    options: >-
      --health-cmd pg_isready --health-interval 5s --health-retries 10
```

*Verify the connection settings*

1. Confirm `DATABASE_URL`/`database.yml` host matches the CI network (service name, not `localhost`, when using containers).
2. Check the port is exposed and credentials match the service env.
3. Retry once dependencies are healthy to confirm a transient failure.

**Prevent recurrence.** Gate `db:migrate` on `pg_isready` or a service healthcheck.

Keep `DATABASE_URL` aligned with the CI network topology.

Use `db:prepare` so a fresh CI database is created and migrated consistently.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/rails-pg-connectionbad

### Flyway "Unable to obtain connection from database" in CI
<!-- slug: flyway-unable-to-obtain-connection -->
Area: db-migrations · class: network · Source: https://latchkey.dev/learn/db-migrations/flyway-unable-to-obtain-connection

**Symptom.** `flyway migrate`/`info` fails up front with "Unable to obtain connection from database", wrapping a JDBC "Connection refused" or timeout. It frequently passes on retry once a database service finishes starting.

flyway output:
```
ERROR: Unable to obtain connection from database
(jdbc:postgresql://db:5432/app) for user 'app':
Connection to db:5432 refused.
```

**Likely causes**
- **Database service not ready**: A database service container is still starting when Flyway runs, so the JDBC connection is refused. This is transient and clears once the service is up.
- **Wrong JDBC URL or credentials**: An incorrect host/port in the JDBC URL, or wrong user/password, prevents the connection from being established at all.
- **Transient network blip**: A brief connectivity drop to a remote database can cause an intermittent connection failure that succeeds when retried.

**Durable fix**

*Wait for the database, then migrate*

Block on readiness so Flyway does not race the database boot.

Terminal:
```
until pg_isready -h db -p 5432; do sleep 1; done
flyway -url=jdbc:postgresql://db:5432/app migrate
```

*Verify the JDBC URL and credentials*

1. Confirm host, port, and database name in the JDBC URL match the reachable service.
2. Check the user/password against the database service env.
3. Use connectRetries so Flyway waits for a briefly-unavailable database.

*Let Flyway retry the connection*

Terminal:
```
flyway -connectRetries=10 -connectRetriesInterval=5 migrate
```

> connectRetries makes Flyway wait out a slow-starting or briefly-unreachable database instead of failing on the first attempt.

**Prevent recurrence.** Use `connectRetries` so Flyway tolerates a slow-starting database.

Gate Flyway on a readiness check or service healthcheck.

Keep the JDBC URL and credentials in sync with the CI network.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/flyway-unable-to-obtain-connection

### Docker Registry "500 Internal Server Error" / Unexpected HTTP Status
<!-- slug: docker-registry-500-internal-server-error -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-registry-500-internal-server-error

**Symptom.** A push or pull fails partway with `received unexpected HTTP status: 500 Internal Server Error` (or 502/503). It is intermittent, re-running the same job minutes later often succeeds with no changes.

docker push/pull output:
```
received unexpected HTTP status: 500 Internal Server Error
# or during a blob upload:
error parsing HTTP 503 response body: ... <html>503 Service Unavailable</html>
```

**Likely causes**
- **Registry-side outage or overload**: The registry (Docker Hub, GHCR, ECR, a self-hosted registry) returned a 5xx because it was degraded, rate-limiting at the edge, or mid-deploy. Nothing about your image is wrong.
- **Network proxy or load balancer hiccup**: A proxy or load balancer between the runner and the registry can surface a 502/503 during a transient blip, which Docker reports as an unexpected HTTP status.

**Durable fix**

*Retry with backoff*

Because the failure is transient and server-side, a bounded retry usually succeeds without other changes.

Terminal:
```
for i in 1 2 3; do
  docker push myorg/api:1.4.2 && break
  echo "push failed (attempt $i), retrying..."; sleep $((i*10))
done
```

> Retries only help genuinely transient 5xx. A persistent 500 across many minutes points at a real registry incident, check the provider status page.

*Check status and fall back*

1. Check the registry provider status page to confirm an incident.
2. If pulling base images, fall back to a mirror or your own registry cache.
3. Avoid pushing huge single layers that are more likely to time out mid-upload.

**Prevent recurrence.** Wrap pushes/pulls in a bounded retry with backoff.

Mirror critical base images so a Hub incident does not block builds.

Keep layers reasonably sized to reduce mid-upload failures.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-registry-500-internal-server-error

### Docker "RUN apt-get" NO_PUBKEY / GPG Error, Fix apt Keys in Builds
<!-- slug: docker-apt-get-nopubkey-gpg-error -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-apt-get-nopubkey-gpg-error

**Symptom.** The build stops on `apt-get update` with `GPG error` and `NO_PUBKEY <key id>`, or `the following signatures couldn’t be verified`. Sometimes it passes on retry (keyserver flake), sometimes it never does (key genuinely missing).

docker build output:
```
W: GPG error: https://repo.example.com stable InRelease: The following
signatures couldn't be verified because the public key is not available:
NO_PUBKEY 1234ABCD5678EF90
E: The repository '...' is not signed.
```

**Likely causes**
- **The repository signing key is not installed**: A third-party apt source was added without importing its GPG key, so apt refuses to trust the index. This is deterministic and will not pass on retry.
- **Keyserver fetch timed out**: Importing a key from a keyserver (`hkp://`) can fail transiently when the keyserver is slow or unreachable from the build network.
- **Expired or rotated key**: The repository rotated its signing key and the old one baked into the image no longer verifies the new index.

**Durable fix**

*Install the signing key into a keyring*

Fetch the key over HTTPS and reference it from the source list (modern signed-by approach).

Dockerfile:
```
RUN curl -fsSL https://repo.example.com/key.gpg \
      | gpg --dearmor -o /usr/share/keyrings/example.gpg
RUN echo "deb [signed-by=/usr/share/keyrings/example.gpg] \
      https://repo.example.com stable main" > /etc/apt/sources.list.d/example.list
RUN apt-get update
```

*Retry transient keyserver imports*

When the key import itself flakes, a bounded retry over HTTPS (not a flaky keyserver) is the durable fix.

> Retry only the keyserver/network case. A genuinely missing or rotated key will not be fixed by retrying, import the correct current key.

**Prevent recurrence.** Pin and fetch repository keys over HTTPS with `signed-by`, not deprecated `apt-key`.

Cache base images that already include needed keys.

Re-verify third-party keys when a repo rotates them.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-apt-get-nopubkey-gpg-error

### Docker Compose Pull Fails with Rate Limit / 5xx, Fix Flaky Pulls
<!-- slug: docker-compose-pull-rate-limit -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-compose-pull-rate-limit

**Symptom.** `docker compose up`/`pull` fails while fetching one service’s image with `toomanyrequests` or `received unexpected HTTP status: 5xx`. Re-running often succeeds once the limit resets or the registry recovers.

docker compose output:
```
db Pulling
db Error   toomanyrequests: You have reached your pull rate limit.
Error response from daemon: ... pull rate limit
```

**Likely causes**
- **Anonymous pulls share a Hub rate limit**: Compose pulls several base images; unauthenticated on a shared CI IP, the combined pulls hit Docker Hub’s anonymous rate limit quickly.
- **Registry-side 5xx during a pull**: A transient registry outage can fail one image pull mid-`up`, aborting the whole compose start even though the file is fine.

**Durable fix**

*Authenticate and pull before up*

Log in, then pull images as a separate retryable step so `up` does not re-fetch.

.github/workflows/test.yml:
```
echo "${{ secrets.DOCKERHUB_TOKEN }}" | docker login -u "${{ secrets.DOCKERHUB_USERNAME }}" --password-stdin
for i in 1 2 3; do docker compose pull && break; sleep $((i*10)); done
docker compose up -d --no-build
```

> Retry helps only the transient rate-limit/5xx case; authenticating is what durably removes the anonymous limit.

*Mirror or cache compose images*

1. Pull service base images from a registry you control or a pull-through cache.
2. Pin image digests so cached layers are reused across runs.
3. Cache images between jobs to avoid re-pulling on every run.

**Prevent recurrence.** Authenticate to Docker Hub before any compose pull in CI.

Mirror compose service images into your own registry.

Wrap `compose pull` in a bounded retry with backoff.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-compose-pull-rate-limit

### Docker "buildx failed with: ERROR: failed to build: failed to receive status"
<!-- slug: docker-buildx-failed-to-receive-status -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-buildx-failed-to-receive-status

**Symptom.** A `docker buildx build` (often via build-push-action) fails with `failed to receive status: rpc error: code = Unavailable`. It is frequently transient, re-running the job succeeds, which points at the builder dying rather than your Dockerfile.

buildx output:
```
ERROR: buildx failed with: ERROR: failed to build: failed to receive status:
rpc error: code = Unavailable desc = error reading from server: EOF
```

**Likely causes**
- **The BuildKit builder was OOM-killed or crashed**: A memory-heavy build exhausts the builder container’s memory and the daemon is killed, severing the gRPC stream. The client reports a lost status rather than the underlying OOM.
- **The builder container or runner was terminated**: A runner running out of disk, a stopped builder container, or a runner reclaimed mid-job drops the connection to BuildKit.
- **Transient network blip to a remote builder**: When using a remote/Kubernetes BuildKit driver, a brief network interruption between the client and the builder surfaces as `Unavailable` / EOF.

**Durable fix**

*Recreate the builder and retry*

Reset buildx to a fresh builder and re-run; a transient drop usually clears.

Terminal:
```
docker buildx rm mybuilder 2>/dev/null || true
docker buildx create --name mybuilder --use
docker buildx build .
```

> Retrying helps when the drop was transient (network blip, reclaimed runner). If the builder is consistently OOM-killed, give it more memory instead, a retry will hit the same wall.

*Give the builder more headroom*

1. Run the build on a larger runner if the builder is being OOM-killed.
2. Reduce build parallelism or split heavy stages to lower peak memory.
3. Check `df -h`, a builder that fills the disk also drops the connection.

**Prevent recurrence.** Right-size runners for memory- and disk-heavy buildx jobs.

Pin and reuse a named builder rather than recreating it every step.

Wrap remote-builder builds in a bounded retry for transient drops.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-buildx-failed-to-receive-status

### Docker "x509: certificate signed by unknown authority", Fix Registry TLS
<!-- slug: docker-x509-certificate-signed-by-unknown-authority -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-x509-certificate-signed-by-unknown-authority

**Symptom.** A `docker pull`/`push` against a private registry fails during the TLS handshake with `x509: certificate signed by unknown authority`. Public registries work; only the private host fails, and it fails the same way every run until trust is fixed.

docker pull/push output:
```
Error response from daemon: Get "https://registry.internal:5000/v2/":
x509: certificate signed by unknown authority
```

**Likely causes**
- **Registry uses a self-signed or private-CA certificate**: A self-hosted registry signed by an internal CA presents a certificate the runner has never seen. Without the CA in the trust store, verification fails.
- **The CA bundle is missing on a minimal runner**: A slim runner image without up-to-date `ca-certificates` may not trust even a publicly-signed registry, surfacing the same x509 error.

**Durable fix**

*Install the registry’s CA for the daemon*

Place the CA certificate where the Docker daemon looks for per-registry certs, then restart the daemon.

Terminal:
```
sudo mkdir -p /etc/docker/certs.d/registry.internal:5000
sudo cp ca.crt /etc/docker/certs.d/registry.internal:5000/ca.crt
sudo systemctl restart docker
```

*Add the CA to the system trust store*

For tools beyond the daemon, trust the CA system-wide.

Terminal:
```
sudo cp corporate-root.crt /usr/local/share/ca-certificates/
sudo update-ca-certificates
```

> Trust the specific CA rather than disabling verification. Marking the registry "insecure" turns off TLS validation and exposes pulls to tampering.

**Prevent recurrence.** Bake the private registry’s CA into the runner image or trust store.

Keep `ca-certificates` current on runner images.

Prefer per-registry `certs.d` trust over a global insecure-registry setting.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-x509-certificate-signed-by-unknown-authority

### Docker BuildKit "failed to solve: lazy initialization", Fix Stale Cache Refs
<!-- slug: docker-lazy-initialization-failed -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-lazy-initialization-failed

**Symptom.** A build fails with `failed to solve: ... during lazy initialization` or `lazy blob ... not found`, often partway through after earlier steps succeeded. It is frequently transient (registry blip) but can persist if a cache reference is genuinely gone.

docker build output:
```
ERROR: failed to solve: failed to do request: Head "https://registry/v2/.../blobs/sha256:..."
during lazy initialization: ... (or: lazy blob sha256:... not found)
```

**Likely causes**
- **A deferred base-image or cache blob became unreachable**: BuildKit recorded a lazy reference to a layer and tried to fetch it later, but the registry returned an error or the blob was garbage-collected in the meantime.
- **Transient registry/network failure mid-build**: The deferred fetch hit a registry 5xx or a network blip. This class is flaky and often clears on retry.
- **Stale imported cache (--cache-from) no longer present**: A `--cache-from` registry cache that has been pruned leaves lazy references that cannot be resolved when BuildKit finally needs them.

**Durable fix**

*Retry, then rebuild without the stale cache*

A transient lazy-fetch failure usually passes on retry; a persistent one means the cache reference is gone.

Terminal:
```
docker buildx build . || docker buildx build --no-cache .
# or drop a pruned --cache-from and re-export fresh cache
```

> Retry helps the transient registry case. If --no-cache succeeds where the cached build fails, an imported cache reference is the culprit, refresh it.

*Pin base images by digest and refresh cache*

1. Reference base images by an immutable digest so lazy refs stay valid.
2. Re-export the build cache (`--cache-to`) so imported caches are current.
3. Mirror critical base images so a Hub blip does not break the lazy fetch.

**Prevent recurrence.** Pin base images by digest to keep lazy references stable.

Keep `--cache-from` references fresh and not subject to aggressive pruning.

Mirror base images to reduce dependence on a single registry during the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-lazy-initialization-failed

### Docker "failed commit on ref ... unexpected status", Fix Push/Commit Errors
<!-- slug: docker-failed-commit-on-ref -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-failed-commit-on-ref

**Symptom.** A `docker buildx build --push` fails near the end with `failed commit on ref "layer-sha256:...": unexpected status: 401/403/413/500`. The image built fine locally; the export to the registry is what broke.

docker buildx output:
```
ERROR: failed to solve: failed commit on ref "manifest-sha256:9f2c...":
unexpected status: 500 Internal Server Error
```

**Likely causes**
- **Registry-side error during the commit (5xx)**: A transient 500/503 from the registry while finalizing a blob or manifest. This is server-side and usually clears on retry.
- **Auth/permission failure on export (401/403)**: The push credentials expired or lack write scope, so the commit of the layer is rejected, even though the local build succeeded.
- **Layer too large for the registry (413)**: A single oversized layer can exceed a registry’s upload limit, returning 413 on commit.

**Durable fix**

*Retry transient commits; re-auth for 401/403*

Distinguish a transient 5xx from an auth failure by the status code.

Terminal:
```
docker login ghcr.io -u "$USER" -p "$TOKEN"   # refresh write creds
for i in 1 2 3; do docker buildx build --push . && break; sleep $((i*10)); done
```

> Retry only the 5xx case. A repeating 401/403 needs fresh, write-scoped credentials; a 413 needs smaller layers.

*Reduce layer size for 413*

1. Split a giant single layer into smaller RUN/COPY steps.
2. Strip large intermediate files before the layer is committed.
3. Check the registry’s max blob/upload size limit.

**Prevent recurrence.** Mint write-scoped registry tokens in the same job that pushes.

Keep layers reasonably sized to stay under registry upload limits.

Wrap pushes in a bounded retry for transient registry 5xx.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-failed-commit-on-ref

### Docker "blob unknown to registry" on Push, Fix Cross-Repo Layer Mounts
<!-- slug: docker-blob-unknown-to-registry-push -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-blob-unknown-to-registry-push

**Symptom.** A `docker push` fails partway with `blob unknown to registry` (or `BLOB_UNKNOWN`). It can be transient (eventual consistency on a distributed registry) or persistent (a layer genuinely missing).

docker push output:
```
failed to push manifest: manifest blob unknown: blob unknown to registry
# or per-layer:
unknown blob sha256:9f2c... : blob unknown to registry
```

**Likely causes**
- **A cross-repo layer mount was assumed but failed**: Registries optimize pushes by mounting an existing layer from another repo. If the source layer was removed or the mount lacked permission, the manifest references a blob the registry does not actually have.
- **Eventual consistency on a distributed registry**: On a registry backed by object storage, a freshly-uploaded blob may not be visible yet when the manifest is committed, surfacing as "blob unknown" transiently.
- **A referenced base/cache blob was garbage-collected**: Aggressive registry GC can delete a layer that an in-flight push expected to reuse.

**Durable fix**

*Retry the push; force a full re-upload if it persists*

A transient consistency issue clears on retry; a persistent one needs the layers re-pushed without relying on a cross-repo mount.

Terminal:
```
for i in 1 2 3; do docker push myorg/api:1.4.2 && break; sleep $((i*10)); done
# if it persists, rebuild --no-cache so all layers are uploaded fresh
docker build --no-cache -t myorg/api:1.4.2 . && docker push myorg/api:1.4.2
```

> Retry handles the eventual-consistency case. A persistent BLOB_UNKNOWN means a referenced layer is genuinely gone, rebuild without cache so every blob is re-uploaded.

*Avoid relying on pruned cross-repo layers*

1. Confirm the source repo of any mounted layer still exists.
2. Re-tag and push the full image rather than depending on shared blobs.
3. Loosen registry GC so in-use layers are not pruned mid-pipeline.

**Prevent recurrence.** Wrap pushes in a bounded retry for distributed-registry consistency.

Do not depend on cross-repo layer reuse for repos that get pruned.

Tune registry garbage collection to keep referenced blobs.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-blob-unknown-to-registry-push

### Docker "net/http: request canceled (Client.Timeout exceeded)" on Pull/Push
<!-- slug: docker-net-http-request-canceled-timeout -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-net-http-request-canceled-timeout

**Symptom.** A `docker pull`/`push` fails with `net/http: request canceled while waiting for connection (Client.Timeout exceeded while awaiting headers)`. It is intermittent, re-running the job often succeeds with no change.

docker pull/push output:
```
Error response from daemon: Get "https://registry-1.docker.io/v2/": net/http:
request canceled while waiting for connection (Client.Timeout exceeded while
awaiting headers)
```

**Likely causes**
- **Transient network or registry slowness**: A brief connectivity blip, an overloaded registry edge, or a congested runner network makes the request exceed Docker’s client timeout. Nothing about your image is wrong.
- **DNS resolution stalling**: Slow or failing DNS for the registry host delays the connection past the timeout, especially on runners with a flaky resolver.
- **A proxy/firewall silently dropping the connection**: An HTTP(S) proxy or firewall that blackholes the registry connection causes the client to wait until it times out.

**Durable fix**

*Retry with backoff*

Because the failure is transient, a bounded retry usually succeeds without other changes.

Terminal:
```
for i in 1 2 3; do
  docker pull myorg/api:1.4.2 && break
  echo "pull timed out (attempt $i), retrying..."; sleep $((i*10))
done
```

> Retry handles genuine network blips. A consistent timeout points at DNS or a proxy blackholing the registry, fix the resolver/proxy instead.

*Fix DNS and proxy reachability*

1. Confirm the registry host resolves (`getent hosts registry-1.docker.io`).
2. Set `HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY` correctly for the daemon if a proxy is required.
3. Use a closer mirror or pull-through cache to reduce round-trip time.

**Prevent recurrence.** Wrap pulls/pushes in a bounded retry with backoff.

Ensure reliable DNS and correct proxy settings on runners.

Mirror or cache base images to cut dependence on a slow public registry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-net-http-request-canceled-timeout

### Docker BuildKit "frontend dockerfile.v0 not found" / Unknown Frontend
<!-- slug: docker-frontend-dockerfile-v0-not-found -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-frontend-dockerfile-v0-not-found

**Symptom.** A `docker build`/`buildx build` fails before any step with `failed to solve: frontend dockerfile.v0 not found` or `no frontend attribute`. With a custom `# syntax=` line it may instead fail pulling the frontend image, often transiently if the registry blipped.

docker build output:
```
ERROR: failed to solve: frontend dockerfile.v0 not found
# or, with a custom syntax frontend:
ERROR: failed to solve: failed to load frontend "docker/dockerfile:1.7": pull access denied
```

**Likely causes**
- **A bad or unreachable # syntax= frontend image**: A `# syntax=docker/dockerfile:1.x` directive tells BuildKit to fetch that frontend image. A typo, a private mirror, or a registry blip makes the frontend unloadable.
- **BuildKit is too old or misconfigured**: An old BuildKit/buildx without the built-in `dockerfile.v0` frontend, or a daemon where BuildKit is disabled, cannot resolve the default frontend.
- **Air-gapped runner cannot pull the frontend**: On a runner without registry access, the external syntax frontend image cannot be pulled, so the build never starts.

**Durable fix**

*Pin a reachable syntax frontend (or drop it)*

Reference a frontend image the runner can pull, or remove the directive to use the built-in one.

Dockerfile:
```
# syntax=docker/dockerfile:1
# (built-in frontend — no external pull needed if you omit the line entirely)
FROM alpine:3.20
```

> A transient pull failure of the frontend image clears on retry; a persistent one means the reference is wrong or the runner cannot reach the registry.

*Update buildx/BuildKit and confirm it is active*

Terminal:
```
docker buildx version
DOCKER_BUILDKIT=1 docker build --progress=plain .
```

**Prevent recurrence.** Pin `# syntax=` to a digest your runners can always pull, or mirror it.

Keep buildx/BuildKit current so the built-in frontend is available.

Pre-pull the syntax frontend image on air-gapped runners.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-frontend-dockerfile-v0-not-found

### Docker "--cache-to type=registry" Fails to Authenticate in CI
<!-- slug: docker-cache-backend-registry-auth-failed -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-cache-backend-registry-auth-failed

**Symptom.** A `docker buildx build` with `--cache-to type=registry,...` or `--cache-from type=registry,...` fails the cache step with `unauthorized` / `denied` (export) or `failed to configure registry cache` (import). The image push itself may be fine; only the cache reference is rejected.

docker buildx output:
```
ERROR: failed to solve: error writing cache to ghcr.io/myorg/api:buildcache:
unexpected status: 401 Unauthorized
# or on import: failed to configure registry cache importer: ... 403 Forbidden
```

**Likely causes**
- **No login (or wrong scope) for the cache repository**: Exporting cache writes to the registry, so the job needs write access to the cache ref. A read-only or missing login fails the `--cache-to` export with 401/403.
- **Cache ref points at a different registry/namespace**: If the cache reference lives in a registry you did not authenticate to (or a namespace your token cannot write), the cache step is denied even when the main push works.
- **Transient registry 5xx during cache export**: A registry blip while writing the cache manifest surfaces as a cache failure that often clears on retry.

**Durable fix**

*Authenticate to the cache registry with write scope*

Log in to the exact registry that holds the cache ref before building, with a token that can write it.

Terminal:
```
echo "$TOKEN" | docker login ghcr.io -u "$USER" --password-stdin
docker buildx build \
  --cache-to type=registry,ref=ghcr.io/myorg/api:buildcache,mode=max \
  --cache-from type=registry,ref=ghcr.io/myorg/api:buildcache \
  --push -t ghcr.io/myorg/api:1.4.2 .
```

*Make cache export non-fatal, retry transients*

Treat a transient cache 5xx as retryable; keep the cache ref in a repo your token controls.

> Retry only the transient 5xx case. A repeating 401/403 needs a write-scoped login to the cache registry, retrying will hit the same wall.

**Prevent recurrence.** Log in to the cache registry with write scope in the same job that builds.

Keep the cache ref in a registry/namespace your CI credentials own.

Wrap cache export in a bounded retry for transient registry 5xx.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-cache-backend-registry-auth-failed

### Docker "scout cves", Command Fails or Gates the Build in CI
<!-- slug: docker-scout-cves-fails-or-blocks-build -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-scout-cves-fails-or-blocks-build

**Symptom.** A `docker scout cves <image>` step errors with `docker: 'scout' is not a docker command`, an authentication error, or exits non-zero because vulnerabilities exceeded the configured threshold. The first two are setup problems; the last is the gate working as intended.

docker scout output:
```
docker: 'scout' is not a docker command.
# or: failed to analyze image: authentication required
# or (policy gate): Policy "no critical CVEs" failed — 2 critical vulnerabilities found
```

**Likely causes**
- **The Scout CLI plugin is not installed**: On a runner without the Scout plugin, `docker scout` is an unknown command. It ships with recent Docker Desktop but must be installed separately on bare CI runners.
- **No Docker login for analysis**: Scout authenticates to fetch advisory data and analyze images. Without a `docker login`, analysis can fail with an authentication error.
- **A vulnerability policy failed by design**: If you run Scout as a gate, a non-zero exit may be the intended result, the image has CVEs that exceed your threshold, and the job is meant to fail.

**Durable fix**

*Install the Scout plugin and authenticate*

Install the CLI plugin and log in before analyzing.

Terminal:
```
curl -fsSL https://raw.githubusercontent.com/docker/scout-cli/main/install.sh | sh
echo "$DOCKERHUB_TOKEN" | docker login -u "$DOCKERHUB_USERNAME" --password-stdin
docker scout cves myorg/api:1.4.2
```

*Treat a policy failure as a real finding*

When the gate fails on CVEs, fix or accept the vulnerabilities rather than suppressing the check.

> A transient analysis/network error clears on retry. A policy failure is not transient, it means the image has CVEs over your threshold; remediate the image instead of retrying.

**Prevent recurrence.** Install and pin the Scout CLI plugin on runner images.

Authenticate to Docker before running Scout analysis.

Decide deliberately whether Scout is advisory or a hard gate in CI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-scout-cves-fails-or-blocks-build

### Docker "registry-mirrors" Ignored or Unreachable, Pull-Through Cache Not Working in CI
<!-- slug: docker-registry-mirror-not-used-or-unreachable -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-registry-mirror-not-used-or-unreachable

**Symptom.** Pulls still hit Docker Hub (and its rate limit) despite a configured mirror, or pulls of non-Hub images ignore the mirror entirely. A `docker info` shows the mirror, but the cache is not being used as expected.

docker pull / docker info:
```
# daemon.json had: { "registry-mirrors": ["https://mirror.example.com"] }
# yet pulls still fail with:
toomanyrequests: You have reached your pull rate limit
# (the mirror was unreachable, or the image was not a Docker Hub image)
```

**Likely causes**
- **Mirrors only apply to Docker Hub images**: `registry-mirrors` is a pull-through cache for `docker.io` only. Images from GHCR, ECR, or other registries ignore the mirror entirely.
- **The mirror is unreachable or misconfigured**: A typo, a wrong scheme/port, or a down mirror makes the daemon fall back to the upstream registry, so pulls still hit Hub and its limits.
- **Daemon not reloaded after editing daemon.json**: Changes to `registry-mirrors` only take effect after a daemon restart. Without it, the running daemon still uses the old (or no) mirror.

**Durable fix**

*Configure a reachable Hub mirror and restart*

Point at a working pull-through cache for Docker Hub and reload the daemon.

daemon.json / Terminal:
```
# /etc/docker/daemon.json
{ "registry-mirrors": ["https://mirror.example.com"] }

sudo systemctl restart docker
docker info | grep -A2 'Registry Mirrors'
```

*Mirror non-Hub registries differently*

1. For GHCR/ECR/etc., pull through your cloud provider’s registry cache or copy images into your own registry.
2. Confirm the mirror host is reachable from the runner network.
3. Authenticate to Docker Hub as well, a mirror does not remove the auth-based rate limits.

**Prevent recurrence.** Remember `registry-mirrors` only caches Docker Hub images.

Verify the mirror is reachable and restart the daemon after config changes.

Use provider-specific caches for non-Hub registries.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-registry-mirror-not-used-or-unreachable

### Docker "context use", Cannot Connect to a Remote Docker Host in CI
<!-- slug: docker-context-use-remote-host-unreachable -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-context-use-remote-host-unreachable

**Symptom.** After selecting a remote context, `docker` commands fail with `error during connect` / `connection refused` / `Permission denied (publickey)` against the remote endpoint. Switching back to the `default` (local) context makes them work again.

docker (remote context):
```
error during connect: Get "http://docker.example.com:2376/v1.45/version":
dial tcp: connect: connection refused
# or over SSH: ssh: handshake failed: ... Permission denied (publickey)
```

**Likely causes**
- **The remote host is unreachable**: The selected context targets a remote daemon (TCP `:2376` or `ssh://`). If the host is down, firewalled, or the port is closed, every command fails to connect.
- **SSH key/auth not available in CI**: An `ssh://` context needs a usable key and known-host entry. A fresh CI shell without the key in an agent gets `Permission denied (publickey)`.
- **The wrong context is selected**: A leftover `docker context use <remote>` (or `DOCKER_CONTEXT`/`DOCKER_HOST` env) points the CLI at a host you did not intend, so local builds run against the wrong daemon.

**Durable fix**

*Confirm and select the intended context*

List contexts, check the active one, and switch back to local if a remote was left selected.

Terminal:
```
docker context ls
docker context use default        # local daemon
# or target the remote deliberately:
docker context use prod-builder
```

*Make the remote endpoint reachable*

1. For `ssh://`, load the key into an agent and add the host to known_hosts before any docker command.
2. For TCP, confirm the port is open and TLS certs are present.
3. Verify with `docker context inspect <name>` that the endpoint is what you expect.

**Prevent recurrence.** Set the docker context explicitly at the start of the job.

Provide SSH keys/known-hosts (or TLS certs) for remote contexts in CI.

Unset stray `DOCKER_HOST`/`DOCKER_CONTEXT` that override your intent.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-context-use-remote-host-unreachable

### Docker Build "apt-get update" 404 / Release Moved in CI
<!-- slug: docker-apt-get-update-404-release-moved-in-ci -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-apt-get-update-404-release-moved-in-ci

**Symptom.** A `RUN apt-get update` step fails with `404 Not Found`, `Repository ... Release file ... is no longer valid`, or `E: The repository ... does not have a Release file`. A later `apt-get install` then aborts because the index never updated.

docker:
```
#7 1.83 Err:1 http://deb.debian.org/debian bullseye/main amd64 Packages
#7 1.83   404  Not Found
#7 1.90 E: Failed to fetch http://deb.debian.org/debian/dists/bullseye/main/...  404  Not Found
```

**Likely causes**
- **The base image targets an old or moved release**: When a Debian/Ubuntu release ages out, its packages move to an archive host; the original `deb.debian.org` path 404s until the sources are pointed at the archive.
- **A stale or out-of-sync mirror**: A mirror partway through syncing can serve a Release file that no longer matches its index, producing 404s and "no longer valid" errors, often transient.
- **Pinned suite renamed**: A hard-coded suite name in `sources.list` that the distro renamed leaves apt fetching a path that no longer exists.

**Durable fix**

*Pin a current base image and update sources together*

Move to a supported release tag, or repoint sources at the archive for an EOL release.

Dockerfile:
```
# move off the EOL tag:
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
 && rm -rf /var/lib/apt/lists/*
```

*Retry transient mirror 404s; fix EOL sources*

A briefly out-of-sync mirror clears on retry; an EOL release needs its sources repointed.

> Latchkey managed runners auto-retry transient infrastructure failures like a mirror that is momentarily out of sync, so a flaky apt 404 often clears without a code change. A persistent 404 from an EOL release is not transient, update the base image or repoint sources.

**Prevent recurrence.** Track supported base-image release tags; avoid building on EOL suites.

Pin a specific base image digest so the release does not silently age out.

Repoint apt sources to the archive host when you must build an old release.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-apt-get-update-404-release-moved-in-ci

### Docker Build "apk add" Network Failure in CI
<!-- slug: docker-apk-add-network-failed-in-ci -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-apk-add-network-failed-in-ci

**Symptom.** A `RUN apk add ...` step fails with `temporary error (try again later)`, `Could not connect to ... dl-cdn.alpinelinux.org`, or `fetch ... failed`. The same Dockerfile builds fine when the network is healthy.

docker:
```
#6 1.20 fetch https://dl-cdn.alpinelinux.org/alpine/v3.20/main/x86_64/APKINDEX.tar.gz
#6 1.45 ERROR: unable to select packages:
#6 1.45   temporary error (try again later)
```

**Likely causes**
- **A flaky or slow Alpine mirror**: The CDN mirror can briefly fail or time out, so the index fetch (and thus package selection) fails. This is usually transient.
- **DNS resolution failing in the build**: If the builder cannot resolve `dl-cdn.alpinelinux.org`, every fetch fails before it even connects.
- **No outbound network for the step**: A `--network=none` step, or a runner with restricted egress, leaves apk with nothing to fetch.

**Durable fix**

*Update the index and retry within the step*

Refresh the index and let the package manager retry the fetch.

Dockerfile:
```
RUN apk update && apk add --no-cache ca-certificates curl
```

*Confirm egress and DNS for the build*

Make sure the build step has network and can resolve the mirror.

> Latchkey managed runners auto-retry transient infrastructure failures, so a flaky Alpine-mirror fetch usually clears on the next attempt without any change. If apk fails every time, the build step has no egress or no DNS, fix the network, not the retry.

**Prevent recurrence.** Use `apk add --no-cache` and keep package lists minimal.

Ensure the build step has outbound network and working DNS.

Consider a pinned internal mirror for high-volume CI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-apk-add-network-failed-in-ci

### Docker Build "Could not resolve host: deb.debian.org" in CI
<!-- slug: docker-could-not-resolve-host-build-in-ci -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-could-not-resolve-host-build-in-ci

**Symptom.** A build step that downloads (apt, pip, npm, curl) fails with `Could not resolve host: deb.debian.org` or `Temporary failure in name resolution`. The host is reachable from the runner shell but not from inside the build.

docker:
```
#8 0.42 W: Failed to fetch http://deb.debian.org/debian/...  Could not resolve 'deb.debian.org'
#8 0.42 E: Some index files failed to download.
```

**Likely causes**
- **No DNS resolver inside the build network**: BuildKit steps use the builder network; if the daemon has no working DNS (empty/incorrect `dns` in daemon.json, broken resolv.conf), every name lookup fails.
- **The build step has no network**: A `--network=none` step, or a builder with no egress, cannot resolve or reach anything.
- **Transient DNS blip on the runner**: A momentary resolver failure on the host or upstream DNS can make a single build fail and pass on retry.

**Durable fix**

*Set DNS for the daemon and confirm egress*

Give the daemon working resolvers and make sure the build network reaches them.

daemon.json / Terminal:
```
# /etc/docker/daemon.json
{ "dns": ["1.1.1.1", "8.8.8.8"] }

sudo systemctl restart docker
```

*Retry transient resolver failures*

A brief DNS blip clears on retry; a persistent failure is a config problem.

> Latchkey managed runners auto-retry transient infrastructure failures, so a momentary DNS blip during a build usually clears on its own. If every build resolves nothing, the daemon DNS or build-network egress is misconfigured, fix that rather than relying on retries.

**Prevent recurrence.** Configure working `dns` resolvers in daemon.json on runner images.

Ensure the build network has outbound egress for download steps.

Avoid `--network=none` on steps that need DNS.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-could-not-resolve-host-build-in-ci

### Docker Build "failed to load cache key" in CI
<!-- slug: docker-failed-to-load-cache-key-in-ci -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-failed-to-load-cache-key-in-ci

**Symptom.** A build logs `failed to load cache key` for a `--cache-from` source. The build may continue without that cache (slower) or fail if the cache import is treated as fatal.

docker:
```
#3 importing cache manifest from ghcr.io/myorg/api:buildcache
#3 ERROR: failed to load cache key: ghcr.io/myorg/api:buildcache: not found
# or a transient: failed to load cache key: ... 503 Service Unavailable
```

**Likely causes**
- **The cache reference does not exist yet**: On the first build (or after the cache tag was deleted), `--cache-from` points at a ref that is not there, so there is no key to load.
- **No read access to the cache backend**: A registry cache ref the job cannot pull, or a GHA cache scope it cannot read, fails the cache import with an auth/not-found error.
- **Transient registry error during import**: A 5xx from the registry while reading the cache manifest fails the load and usually clears on retry.

**Durable fix**

*Tolerate a missing cache and authenticate for reads*

Treat a missing cache as a cold build; log in so the cache ref is readable.

Terminal:
```
echo "$TOKEN" | docker login ghcr.io -u "$USER" --password-stdin
docker buildx build \
  --cache-from type=registry,ref=ghcr.io/myorg/api:buildcache \
  --cache-to type=registry,ref=ghcr.io/myorg/api:buildcache,mode=max \
  -t ghcr.io/myorg/api:1.4.2 --push .
```

*Retry transient cache 5xx*

A registry blip during cache import clears on retry; a persistent not-found just means cold build.

> Latchkey managed runners auto-retry transient infrastructure failures, so a registry 5xx while loading the cache typically resolves on retry. A repeating not-found is expected on the first build, it is not an error to fix, just a cold cache.

**Prevent recurrence.** Authenticate to the cache backend before importing cache.

Treat a missing cache ref as a normal cold build, not a failure.

Use `mode=max` cache export so later builds have keys to load.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-failed-to-load-cache-key-in-ci

### Docker buildx "failed to push" to Registry in CI
<!-- slug: docker-buildx-failed-to-push-registry-in-ci -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-buildx-failed-to-push-registry-in-ci

**Symptom.** A `docker buildx build --push` (or build-push-action with `push: true`) fails at the push with `failed to solve: failed to push <ref>: ...`, naming an auth, not-found, or server error.

docker:
```
ERROR: failed to solve: failed to push ghcr.io/myorg/api:1.4.2:
unexpected status from POST request to https://ghcr.io/v2/myorg/api/blobs/uploads/: 401 Unauthorized
```

**Likely causes**
- **Not logged in (or token expired) for the registry**: A push needs valid write credentials for the target registry. A missing `docker login`, a wrong token, or an expired one fails the push with 401/403.
- **The target repository does not exist or is not writable**: Some registries (ECR) require the repository to exist first; a namespace your token cannot write fails the push.
- **Transient registry error during upload**: A 5xx or dropped connection while uploading blobs fails the push and usually clears on retry.

**Durable fix**

*Authenticate with write scope before pushing*

Log in to the exact registry with a token that can write the repository.

Terminal:
```
echo "${{ secrets.GHCR_TOKEN }}" | docker login ghcr.io -u "${{ github.actor }}" --password-stdin
docker buildx build --push -t ghcr.io/myorg/api:1.4.2 .
```

*Ensure the repo exists and retry transients*

Create the repository if the registry requires it; retry a transient 5xx.

> Latchkey managed runners auto-retry transient infrastructure failures, so a registry 5xx during blob upload typically succeeds on retry. A repeating 401/403 is an auth/permission problem, fix the login scope rather than retrying.

**Prevent recurrence.** Log in to the target registry with write scope in the same job.

Create ECR/registry repositories before the first push.

Wrap pushes in a bounded retry for transient registry 5xx.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-buildx-failed-to-push-registry-in-ci

### Docker "toomanyrequests: You have reached your pull rate limit" (Anonymous) in CI
<!-- slug: docker-toomanyrequests-anonymous-pull-rate-limit-in-ci -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-toomanyrequests-anonymous-pull-rate-limit-in-ci

**Symptom.** A `docker pull` / `FROM docker.io/...` fails with `toomanyrequests: You have reached your pull rate limit. You may increase the limit by authenticating and upgrading`. Pulls succeed again later or after logging in.

docker:
```
toomanyrequests: You have reached your pull rate limit. You may increase the limit
by authenticating and upgrading: https://www.docker.com/increase-rate-limit
```

**Likely causes**
- **Anonymous pulls share a low IP-based limit**: Unauthenticated pulls count against a per-IP quota shared by everyone behind the same egress, so CI hits it fast.
- **No Docker Hub authentication in CI**: Without `docker login`, pulls use the anonymous tier; an authenticated account has a higher limit.
- **Repeated base-image pulls without a cache/mirror**: Pulling the same base image on every job, with no pull-through mirror, multiplies the request count.

**Durable fix**

*Authenticate to Docker Hub in CI*

Log in with an account so pulls use the higher authenticated limit.

.github/workflows/build.yml:
```
echo "${{ secrets.DOCKERHUB_TOKEN }}" | docker login -u "${{ secrets.DOCKERHUB_USERNAME }}" --password-stdin
docker pull node:20-slim
```

*Mirror/cache base images and retry transient throttles*

Pull base images from a mirror or your own registry, and retry an isolated throttle.

> Latchkey managed runners auto-retry transient infrastructure failures, so a brief rate-limit blip often clears on retry. A persistent limit is not transient, authenticate to Docker Hub or pull base images from a mirror/your own registry to raise the ceiling.

**Prevent recurrence.** Authenticate to Docker Hub in every job that pulls from it.

Mirror or cache base images to cut pull volume.

Pin base images in your own registry where practical.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-toomanyrequests-anonymous-pull-rate-limit-in-ci

### Docker "toomanyrequests: rate limit exceeded", Fix Docker Hub Pull Limits
<!-- slug: docker-toomanyrequests-rate-limit -->
Area: docker · class: network · Source: https://latchkey.dev/learn/docker/docker-toomanyrequests-rate-limit

**Symptom.** An image pull fails with a `429 Too Many Requests` from Docker Hub. It is intermittent by nature, the same workflow passes minutes later once the limit window resets.

docker pull output:
```
Error response from daemon: toomanyrequests: You have reached your pull rate
limit. You may increase the limit by authenticating and upgrading:
https://www.docker.com/increase-rate-limit
```

**Likely causes**
- **Anonymous pulls share an IP-based quota**: Hosted CI runners pull from a shared NAT IP. Docker Hub counts pulls per IP for anonymous users, so your job is rate-limited by everyone else’s pulls too.
- **No authentication**: Authenticated pulls get a much higher quota tied to your account rather than the shared runner IP.

**Durable fix**

*Authenticate to Docker Hub*

Log in with an access token before pulling. This moves you off the anonymous shared-IP quota.

.github/workflows/build.yml:
```
- name: Log in to Docker Hub
  uses: docker/login-action@v3
  with:
    username: ${{ secrets.DOCKERHUB_USERNAME }}
    password: ${{ secrets.DOCKERHUB_TOKEN }}
```

*Cache or mirror base images*

1. Pull base images through a registry mirror or your cloud provider’s registry cache.
2. Mirror frequently-used base images into your own registry (GHCR, ECR, Artifact Registry) and pull from there.
3. Cache built images between runs so you do not re-pull bases on every job.

*Add a bounded retry*

Because the limit is a transient, time-windowed condition, a short backoff retry often succeeds without any other change.

> Retrying only helps when the failure is genuinely transient. If you are unauthenticated and consistently over quota, authenticate instead, a retry will just hit the same wall.

**Prevent recurrence.** Always authenticate to Docker Hub in CI, even for public images.

Pull base images from a registry you control or a pull-through cache.

Pin base image digests so cached layers are reused.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/docker/docker-toomanyrequests-rate-limit

### NuGet "NU1301: Unable to load the service index" in CI
<!-- slug: nuget-nu1301-unable-to-load-service-index -->
Area: dotnet · class: network · Source: https://latchkey.dev/learn/dotnet/nuget-nu1301-unable-to-load-service-index

**Symptom.** A `dotnet restore` (or an implicit restore inside `dotnet build`) aborts with `NU1301` naming the source it could not reach. It frequently clears on its own when a public feed has a transient blip, which is the hallmark of a network issue rather than a config one.

dotnet restore output:
```
error NU1301: Unable to load the service index for source
https://api.nuget.org/v3/index.json.
```

**Likely causes**
- **Transient feed outage or DNS blip**: A momentary DNS failure or a 5xx from the feed makes the service index unreachable for that run. Public feeds occasionally return transient errors that succeed on retry.
- **Feed firewalled off the runner**: An internal feed that the runner cannot route to, or an egress firewall blocking the feed host, makes the index request fail every time until connectivity is restored.

**Durable fix**

*Retry and confirm reachability*

Because NU1301 is usually transient, re-run restore and check the source resolves from the runner.

Terminal:
```
dotnet restore --verbosity normal
dotnet nuget list source
curl -I https://api.nuget.org/v3/index.json
```

*Open egress to the feed host*

1. Allowlist the feed host (and its CDN/blob storage) through the runner firewall.
2. Set `HTTP_PROXY`/`HTTPS_PROXY` if the runner must egress through a proxy.
3. Confirm internal feeds are reachable from the runner subnet, not just from a developer VPN.

**Prevent recurrence.** Wrap `dotnet restore` in a bounded retry for transient NU1301 failures.

Cache the global packages folder so a feed blip does not block a re-run.

Mirror critical packages into an internal feed to reduce dependence on public feeds.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/dotnet/nuget-nu1301-unable-to-load-service-index

### NuGet restore 503 / 5xx, Transient Feed Errors in CI
<!-- slug: nuget-restore-503-feed-unavailable -->
Area: dotnet · class: network · Source: https://latchkey.dev/learn/dotnet/nuget-restore-503-feed-unavailable

**Symptom.** Restore fails partway through with a 5xx status from the feed, often "503 (Service Unavailable)". Re-running the job a minute later usually succeeds with no change, which distinguishes it from a 401/403 (deterministic auth) or NU1101 (deterministic resolution).

dotnet restore output:
```
error : Response status code does not indicate success: 503 (Service Unavailable).
error : Unable to load the service index for source
https://pkgs.dev.azure.com/contoso/_packaging/internal/nuget/v3/index.json.
```

**Likely causes**
- **Feed temporarily overloaded or in maintenance**: A hosted feed under heavy load or mid-deploy returns 503/502 for a window. Azure Artifacts, GitHub Packages, and nuget.org all occasionally throttle or 5xx.
- **Upstream/CDN hiccup behind the feed**: A feed backed by blob storage or a CDN can surface a transient upstream 5xx even when the index endpoint itself is up.

**Durable fix**

*Add a bounded retry around restore*

A short retry loop absorbs a transient 5xx without a full job re-run.

Terminal:
```
for i in 1 2 3; do
  dotnet restore && break
  echo "restore failed (attempt $i), retrying in 15s"; sleep 15
done
```

*Cache packages so a blip does not block*

A warm global-packages cache means most packages are already local and a feed 5xx matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.nuget/packages
    key: nuget-${{ hashFiles('**/packages.lock.json') }}
```

**Prevent recurrence.** Retry restore on 5xx rather than failing the whole job immediately.

Cache the NuGet global packages folder keyed on the lock file.

Use an internal upstream/pull-through feed to smooth over public-feed blips.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/dotnet/nuget-restore-503-feed-unavailable

### NuGet "Unable to load the service index for source"
<!-- slug: nuget-unable-to-load-service-index -->
Area: dotnet · class: network · Source: https://latchkey.dev/learn/dotnet/nuget-unable-to-load-service-index

**Symptom.** A `dotnet restore` (or `nuget restore`) aborts early, before downloading any package, complaining it could not load the service index for one of the configured sources. It often clears on its own when the feed is a public one having a transient blip.

dotnet restore output:
```
error : Unable to load the service index for source https://api.nuget.org/v3/index.json.
      An error occurred while sending the request.
      The remote name could not be resolved: 'api.nuget.org'
```

**Likely causes**
- **Transient feed outage or network blip**: A momentary DNS hiccup or a 5xx from the feed makes the service index unreachable. nuget.org and hosted feeds occasionally return transient errors that succeed on retry.
- **Wrong or unreachable feed URL**: A typo in `NuGet.config`, an internal feed that is firewalled off the runner, or a v2 URL where a v3 `index.json` is expected all make the service index fail to load.
- **Proxy or TLS interception in the way**: A corporate proxy that blocks the feed host, or TLS interception the runner does not trust, breaks the HTTPS request to the index.

**Durable fix**

*Retry with more detail and a longer timeout*

Because most service-index failures are transient, re-run restore verbosely so you can see which source and what underlying error.

Terminal:
```
dotnet restore --verbosity normal
# isolate one source to confirm reachability
dotnet nuget list source
curl -I https://api.nuget.org/v3/index.json
```

*Verify the source URLs in NuGet.config*

Make sure each `<add>` source points at the correct v3 `index.json` endpoint and is reachable from the runner.

NuGet.config:
```
<configuration>
  <packageSources>
    <clear />
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" />
  </packageSources>
</configuration>
```

*Trust the proxy or open the firewall*

1. If a proxy intercepts TLS, add its root CA to the runner trust store.
2. Allowlist the feed host (and `*.nuget.org` plus `*.blob.core.windows.net` for nuget.org) through the firewall.
3. Set `HTTP_PROXY`/`HTTPS_PROXY` so NuGet uses the proxy instead of failing the direct connection.

**Prevent recurrence.** Add a bounded retry around `dotnet restore` for transient feed failures.

Keep feed URLs in a committed `NuGet.config`, not ad hoc command flags.

Mirror critical packages into an internal feed to reduce dependence on public nuget.org.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/dotnet/nuget-unable-to-load-service-index

### NuGet restore Timeouts, Fix Slow or Hanging Feeds in CI
<!-- slug: nuget-restore-timeout -->
Area: dotnet · class: network · Source: https://latchkey.dev/learn/dotnet/nuget-restore-timeout

**Symptom.** Restore hangs and then fails with a timeout or "The operation was canceled", often partway through downloading packages. Re-running the job frequently succeeds with no change.

dotnet restore output:
```
error : The operation was canceled.
error : Unable to load the service index for source https://api.nuget.org/v3/index.json.
   The request was canceled due to the configured HttpClient.Timeout of 100 seconds elapsing.
```

**Likely causes**
- **Slow or overloaded feed**: A busy public feed or an under-provisioned internal feed serves packages slowly enough to exceed the request timeout.
- **Large package graph over a congested link**: Restoring many packages (or large native assets) on a slow runner network can blow past the default timeout before everything downloads.

**Durable fix**

*Raise the timeout and retry count*

Give NuGet more time per request and more attempts for transient blips.

Terminal:
```
# raise per-request timeout (seconds) and retries
dotnet restore --verbosity normal
export NUGET_HTTP_REQUEST_TIMEOUT=300
# or in NuGet.config: <config><add key="http_request_timeout" value="300" /></config>
```

*Cache the global packages folder*

Caching `~/.nuget/packages` between runs means most packages are already local, so feed slowness matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.nuget/packages
    key: nuget-${{ hashFiles('**/packages.lock.json') }}
```

*Use a closer or internal feed*

1. Point restore at a geographically closer mirror or pull-through cache.
2. Host an internal feed (Azure Artifacts upstream, BaGet) for high-volume pipelines.
3. Commit a lock file so the restore set is stable and cacheable.

**Prevent recurrence.** Cache the NuGet global packages folder keyed on the lock file.

Enable a locked restore (`packages.lock.json`) so downloads are deterministic.

Use an internal feed/upstream to reduce dependence on public nuget.org.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/dotnet/nuget-restore-timeout

### Dependency Download Timeout / Registry 5xx on GitLab CI, Causes and Fixes
<!-- slug: gitlab-registry-network-timeout -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-registry-network-timeout

**Symptom.** A dependency install or image pull fails with a connection timeout, reset, or a 5xx/429 from the registry. It is intermittent, a re-run usually passes.

GitLab CI log:
```
Connection timed out / received unexpected HTTP status: 503 Service Unavailable
```

**Likely causes**
- **Transient registry/network instability**: Package and image registries shed load with 5xx/429 or time out; none reflect a problem with your project.
- **Shared CI egress and rate limits**: Unauthenticated, high-volume pulls from shared runner IPs get throttled.

**Durable fix**

*Retry with backoff*

These failures are transient, wrap the step in a bounded retry-with-backoff; most blips pass within a minute.

*Cache and mirror dependencies*

Cache the dependency store and pull through a mirror/proxy or your own registry to reduce reliance on a single upstream.

**Prevent recurrence.** Right-size GitLab CI runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-registry-network-timeout

### Dependency Download Timeout / Registry 5xx on CircleCI, Causes and Fixes
<!-- slug: circleci-registry-network-timeout -->
Area: circleci · class: network · Source: https://latchkey.dev/learn/circleci/circleci-registry-network-timeout

**Symptom.** A dependency install or image pull fails with a connection timeout, reset, or a 5xx/429 from the registry. It is intermittent, a re-run usually passes.

CircleCI log:
```
Connection timed out / received unexpected HTTP status: 503 Service Unavailable
```

**Likely causes**
- **Transient registry/network instability**: Package and image registries shed load with 5xx/429 or time out; none reflect a problem with your project.
- **Shared CI egress and rate limits**: Unauthenticated, high-volume pulls from shared runner IPs get throttled.

**Durable fix**

*Retry with backoff*

These failures are transient, wrap the step in a bounded retry-with-backoff; most blips pass within a minute.

*Cache and mirror dependencies*

Cache the dependency store and pull through a mirror/proxy or your own registry to reduce reliance on a single upstream.

**Prevent recurrence.** Right-size CircleCI runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-registry-network-timeout

### Dependency Download Timeout / Registry 5xx on Jenkins, Causes and Fixes
<!-- slug: jenkins-registry-network-timeout -->
Area: jenkins · class: network · Source: https://latchkey.dev/learn/jenkins/jenkins-registry-network-timeout

**Symptom.** A dependency install or image pull fails with a connection timeout, reset, or a 5xx/429 from the registry. It is intermittent, a re-run usually passes.

Jenkins log:
```
Connection timed out / received unexpected HTTP status: 503 Service Unavailable
```

**Likely causes**
- **Transient registry/network instability**: Package and image registries shed load with 5xx/429 or time out; none reflect a problem with your project.
- **Shared CI egress and rate limits**: Unauthenticated, high-volume pulls from shared runner IPs get throttled.

**Durable fix**

*Retry with backoff*

These failures are transient, wrap the step in a bounded retry-with-backoff; most blips pass within a minute.

*Cache and mirror dependencies*

Cache the dependency store and pull through a mirror/proxy or your own registry to reduce reliance on a single upstream.

**Prevent recurrence.** Right-size Jenkins runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-registry-network-timeout

### Dependency Download Timeout / Registry 5xx on Azure Pipelines, Causes and Fixes
<!-- slug: azure-registry-network-timeout -->
Area: azure-pipelines · class: network · Source: https://latchkey.dev/learn/azure-pipelines/azure-registry-network-timeout

**Symptom.** A dependency install or image pull fails with a connection timeout, reset, or a 5xx/429 from the registry. It is intermittent, a re-run usually passes.

Azure Pipelines log:
```
Connection timed out / received unexpected HTTP status: 503 Service Unavailable
```

**Likely causes**
- **Transient registry/network instability**: Package and image registries shed load with 5xx/429 or time out; none reflect a problem with your project.
- **Shared CI egress and rate limits**: Unauthenticated, high-volume pulls from shared runner IPs get throttled.

**Durable fix**

*Retry with backoff*

These failures are transient, wrap the step in a bounded retry-with-backoff; most blips pass within a minute.

*Cache and mirror dependencies*

Cache the dependency store and pull through a mirror/proxy or your own registry to reduce reliance on a single upstream.

**Prevent recurrence.** Right-size Azure Pipelines runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-registry-network-timeout

### Dependency Download Timeout / Registry 5xx on Bitbucket Pipelines, Causes and Fixes
<!-- slug: bitbucket-registry-network-timeout -->
Area: bitbucket-pipelines · class: network · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-registry-network-timeout

**Symptom.** A dependency install or image pull fails with a connection timeout, reset, or a 5xx/429 from the registry. It is intermittent, a re-run usually passes.

Bitbucket Pipelines log:
```
Connection timed out / received unexpected HTTP status: 503 Service Unavailable
```

**Likely causes**
- **Transient registry/network instability**: Package and image registries shed load with 5xx/429 or time out; none reflect a problem with your project.
- **Shared CI egress and rate limits**: Unauthenticated, high-volume pulls from shared runner IPs get throttled.

**Durable fix**

*Retry with backoff*

These failures are transient, wrap the step in a bounded retry-with-backoff; most blips pass within a minute.

*Cache and mirror dependencies*

Cache the dependency store and pull through a mirror/proxy or your own registry to reduce reliance on a single upstream.

**Prevent recurrence.** Right-size Bitbucket Pipelines runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-registry-network-timeout

### Git "RPC failed; curl 92/56 HTTP/2" on Clone in CI
<!-- slug: git-rpc-failed-curl-http2 -->
Area: git · class: network · Source: https://latchkey.dev/learn/git/git-rpc-failed-curl-http2

**Symptom.** A clone or fetch of a large repo dies with `RPC failed; curl 92 HTTP/2 stream 0 was not closed cleanly` or `curl 56 Recv failure: Connection reset by peer`, often partway through "Receiving objects". Small repos are fine; the big one fails, sometimes at a different point each run.

git clone output:
```
error: RPC failed; curl 92 HTTP/2 stream 0 was not closed cleanly:
PROTOCOL_ERROR (err 1)
fatal: the remote end hung up unexpectedly
fatal: early EOF
```

**Likely causes**
- **A proxy/LB mishandling HTTP/2 streams**: An intermediary that does not cleanly proxy long HTTP/2 streams resets the connection on a big pack, surfacing as curl 92 or curl 56.
- **A large pack over an unstable link**: A multi-gigabyte transfer is more likely to hit a transient reset; the bigger the repo, the more a single blip aborts the whole clone.

**Durable fix**

*Force HTTP/1.1 for Git*

Pinning HTTP/1.1 avoids the HTTP/2 stream-reset path entirely and is the most reliable fix for curl 92.

Terminal:
```
git config --global http.version HTTP/1.1
git clone https://github.com/org/big-repo.git
```

*Shrink the transfer or raise the buffer*

A shallow clone moves far less data; a larger post buffer helps proxies that choke on long streams.

Terminal:
```
git clone --depth 1 https://github.com/org/big-repo.git
# or
git config --global http.postBuffer 524288000   # 500 MB
```

*Retry the transient reset*

When the reset is a one-off, a bounded retry around the clone clears it.

Terminal:
```
for i in 1 2 3; do
  git clone https://github.com/org/big-repo.git && break
  echo "clone failed (attempt $i), retrying..."; sleep 5
done
```

> Retries help only for genuinely transient resets. A proxy that always breaks HTTP/2 will fail every attempt, pin HTTP/1.1 instead.

**Prevent recurrence.** Set `http.version HTTP/1.1` on runners behind HTTP/2-incompatible proxies.

Use shallow clones in CI unless full history is required.

Raise `http.postBuffer` for large monorepos behind buffering proxies.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/git/git-rpc-failed-curl-http2

### Git "fatal: the remote end hung up unexpectedly" in CI
<!-- slug: git-remote-end-hung-up -->
Area: git · class: network · Source: https://latchkey.dev/learn/git/git-remote-end-hung-up

**Symptom.** A clone, fetch, or (most often) a `git push` of many/large objects fails with `fatal: the remote end hung up unexpectedly`, sometimes after "Writing objects" reaches 100%. Smaller pushes succeed; the big one drops.

git push output:
```
Writing objects: 100% (1242/1242), 312.40 MiB | 4.21 MiB/s, done.
fatal: the remote end hung up unexpectedly
fatal: sha1 file '<stdout>' write error: Broken pipe
```

**Likely causes**
- **A large transfer exceeding a proxy/server limit**: A big push or clone over HTTPS can exceed a proxy body-size limit or idle timeout, so the far end closes the connection mid-stream.
- **Transient network drop**: A brief connectivity blip aborts the in-flight transfer. Nothing is wrong with the repo, a retry often completes.

**Durable fix**

*Raise the HTTP post buffer*

A larger buffer lets Git send bigger chunks before flushing, which avoids tripping small proxy limits on a large push.

Terminal:
```
git config --global http.postBuffer 524288000   # 500 MB
```

*Shrink the transfer or push in batches*

1. Clone shallow (`--depth 1`) so a fetch moves far less data.
2. For a huge first push, push in smaller commit ranges rather than one giant pack.
3. Switch to the SSH remote if HTTPS proxies keep truncating the transfer.

*Retry the transient drop*

If the disconnect is intermittent, a bounded retry around the operation usually succeeds on the next attempt.

Terminal:
```
for i in 1 2 3; do
  git push origin main && break
  echo "push failed (attempt $i), retrying..."; sleep 5
done
```

**Prevent recurrence.** Raise `http.postBuffer` on runners that push large packs through a proxy.

Use shallow clones in CI to keep transfers small.

Prefer SSH for large pushes behind body-size-limited HTTPS proxies.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/git/git-remote-end-hung-up

### Git "fatal: early EOF" / "index-pack failed" on Clone in CI
<!-- slug: git-early-eof-index-pack -->
Area: git · class: network · Source: https://latchkey.dev/learn/git/git-early-eof-index-pack

**Symptom.** A clone gets some way through "Receiving objects" then aborts with `fatal: early EOF` followed by `fatal: index-pack failed`. It often fails at a different percentage on each attempt, which points at a transport drop rather than a corrupt repo.

git clone output:
```
remote: Compressing objects: 100% (84211/84211), done.
remote: Total 482931 (delta 0), reused 482931 (delta 0)
fetch-pack: unexpected disconnect while reading sideband packet
fatal: early EOF
fatal: index-pack failed
```

**Likely causes**
- **A large pack over an unstable connection**: Transferring a big pack over a network that stalls or drops cuts the stream before all objects arrive, so index-pack cannot complete.
- **A proxy with a small buffer or idle timeout**: An intermediary that truncates long responses or times out idle streams ends the transfer early, producing the EOF.

**Durable fix**

*Shallow-clone to shrink the transfer*

A shallow clone moves a fraction of the data and rarely hits the cutoff.

Terminal:
```
git clone --depth 1 https://github.com/org/big-repo.git
```

> On GitHub Actions, `actions/checkout` already defaults to `fetch-depth: 1`; only raise it when you need history.

*Raise the buffer and retry*

A larger post buffer helps with truncating proxies, and a bounded retry absorbs transient drops.

Terminal:
```
git config --global http.postBuffer 524288000   # 500 MB
for i in 1 2 3; do
  git clone https://github.com/org/big-repo.git && break
  sleep 5
done
```

**Prevent recurrence.** Use shallow clones in CI unless full history is genuinely needed.

Raise `http.postBuffer` on runners behind buffering proxies.

Cache or mirror very large repositories instead of full-cloning each run.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/git/git-early-eof-index-pack

### Git SSH "kex_exchange_identification: Connection closed" in CI
<!-- slug: git-kex-exchange-identification -->
Area: git · class: network · Source: https://latchkey.dev/learn/git/git-kex-exchange-identification

**Symptom.** An SSH clone/fetch fails with `kex_exchange_identification: Connection closed by remote host` and `fatal: Could not read from remote repository`. It can be intermittent (succeeds on retry) or consistent when port 22 is blocked.

git clone output:
```
kex_exchange_identification: Connection closed by remote host
Connection closed by 140.82.x.x port 22
fatal: Could not read from remote repository.
```

**Likely causes**
- **Port 22 blocked or proxied**: A firewall or network that does not allow outbound SSH on port 22 closes the connection before the handshake completes.
- **Transient rate limit or network blip**: The host may briefly drop connections under load or rate limiting, so the same command succeeds on a retry.

**Durable fix**

*Use SSH over the HTTPS port (443)*

GitHub serves SSH on port 443 via `ssh.github.com`, which bypasses a blocked port 22.

Terminal:
```
cat >> ~/.ssh/config <<'EOF'
Host github.com
  Hostname ssh.github.com
  Port 443
EOF
ssh -T git@github.com
```

*Retry the transient failure*

When the cutoff is intermittent, a bounded retry around the clone clears most blips.

Terminal:
```
for i in 1 2 3; do
  git clone git@github.com:org/repo.git && break
  echo "ssh clone failed (attempt $i), retrying..."; sleep 5
done
```

> Retries help only for transient cutoffs. A firewall that always blocks port 22 will fail every attempt, use port 443 or HTTPS instead.

**Prevent recurrence.** Allow outbound SSH (port 22), or use `ssh.github.com:443` on locked-down networks.

Wrap SSH clones in a bounded retry to absorb transient cutoffs.

Fall back to the HTTPS remote where SSH egress is not permitted.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/git/git-kex-exchange-identification

### Git "Failed to connect to github.com port 443" in CI
<!-- slug: git-unable-to-access-443 -->
Area: git · class: network · Source: https://latchkey.dev/learn/git/git-unable-to-access-443

**Symptom.** A clone or fetch over HTTPS fails with `fatal: unable to access ...: Failed to connect to github.com port 443`. When it is a transient blip it passes on a retry; when it is a firewall or proxy gap it fails every time from that runner.

git clone output:
```
fatal: unable to access 'https://github.com/org/repo.git/':
Failed to connect to github.com port 443 after 130000 ms:
Connection timed out
```

**Likely causes**
- **Transient network drop**: A brief connectivity blip between the runner and the remote causes the connection attempt to time out. Nothing is wrong with your repo or credentials, a retry usually succeeds.
- **Egress blocked by a firewall**: A locked-down runner network may block outbound 443 to the host. Every attempt then fails identically until the firewall rule is changed.
- **A proxy is required but not configured**: In corporate environments outbound traffic must go through an HTTP proxy. Without `http.proxy`/`https_proxy` set, Git tries to connect directly and times out.

**Durable fix**

*Retry the transient failure*

If the failure is intermittent, a short bounded retry around the clone clears most network blips.

Terminal:
```
for i in 1 2 3; do
  git clone https://github.com/org/repo.git && break
  echo "clone failed (attempt $i), retrying..."; sleep 5
done
```

> Retries only help when the failure is genuinely transient. A consistent firewall/proxy block will fail every attempt, fix egress instead.

*Configure the proxy*

Point Git (and the environment) at the required proxy so outbound HTTPS is routed correctly.

Terminal:
```
git config --global http.proxy http://proxy.example.com:8080
export HTTPS_PROXY=http://proxy.example.com:8080
```

*Allow egress to the remote host*

1. Confirm the runner can reach the host: `curl -sS -o /dev/null -w "%{http_code}\n" https://github.com`.
2. Open outbound 443 to the Git host in the firewall / security group.
3. If only SSH egress is open, switch the remote to the SSH URL instead.

**Prevent recurrence.** Allowlist the Git host on outbound 443 for CI runners.

Set proxy variables centrally for runners behind a corporate proxy.

Wrap clones in a bounded retry to absorb transient drops.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/git/git-unable-to-access-443

### Git "RPC failed; curl 18 transfer closed" on Large Clones
<!-- slug: git-clone-rpc-failed-curl-error -->
Area: git · class: network · Source: https://latchkey.dev/learn/git/git-clone-rpc-failed-curl-error

**Symptom.** A clone of a large repository gets some way through "Receiving objects" then dies with `RPC failed; curl 18 transfer closed` and `early EOF` / `fetch-pack: unexpected disconnect`. Small repos clone fine; the big one fails, often at a different percentage each time.

git clone output:
```
remote: Enumerating objects: 482931, done.
error: RPC failed; curl 18 transfer closed with outstanding read data remaining
error: 7423 bytes of body are still expected
fetch-pack: unexpected disconnect while reading sideband packet
fatal: early EOF
fatal: index-pack failed
```

**Likely causes**
- **A large pack over an unstable connection**: Transferring a multi-gigabyte pack over a network that drops or stalls causes the HTTP transfer to close before completing. The bigger the repo, the more likely a single blip aborts it.
- **A proxy or buffer truncating the response**: An intermediary proxy with a small buffer or an aggressive idle timeout can cut off a long-running pack transfer, producing curl 18.

**Durable fix**

*Shallow-clone to shrink the transfer*

Most CI only needs the tip. A shallow clone transfers a fraction of the data and rarely hits the timeout.

Terminal:
```
git clone --depth 1 https://github.com/org/big-repo.git
```

> On GitHub Actions, `actions/checkout` already defaults to `fetch-depth: 1`; only raise it when you need history.

*Raise the HTTP buffer*

A larger post buffer lets Git move bigger chunks before flushing, which helps with proxies that choke on long streams.

Terminal:
```
git config --global http.postBuffer 524288000   # 500 MB
```

*Retry, or fetch in stages*

1. Retry the clone, a transient disconnect often succeeds on the next attempt.
2. Clone shallow, then deepen incrementally with `git fetch --deepen 100` if you need more history.
3. Prefer the SSH remote if HTTPS proxies keep truncating the transfer.

**Prevent recurrence.** Use shallow clones in CI unless full history is genuinely needed.

Cache the repository or use a partial clone for very large monorepos.

Raise `http.postBuffer` on runners that sit behind buffering proxies.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/git/git-clone-rpc-failed-curl-error

### Git LFS "Smudge error" / "error downloading object" in CI
<!-- slug: git-lfs-smudge-error -->
Area: git · class: network · Source: https://latchkey.dev/learn/git/git-lfs-smudge-error

**Symptom.** A checkout fails with `Error downloading object` and `smudge filter lfs failed`, sometimes `external filter 'git-lfs filter-process' failed`. It is often intermittent, re-running the job succeeds without any change.

git lfs output:
```
Downloading assets/video.mp4 (210 MB)
Error downloading object: assets/video.mp4 (a1b2c3): Smudge error: Error
downloading assets/video.mp4: batch request: io: read/write on closed pipe
error: external filter 'git-lfs filter-process' failed
fatal: assets/video.mp4: smudge filter lfs failed
```

**Likely causes**
- **Transient LFS download failure**: A dropped connection or timeout while streaming a large object from the LFS store aborts the smudge filter. Nothing is wrong with the repo, a retry usually completes the download.
- **A large object over a slow or flaky link**: Big LFS files over a congested runner network can exceed transfer limits, closing the pipe mid-download and failing the filter.
- **A genuinely missing object**: If the object was never pushed to the LFS store (e.g. pushed with LFS disabled), the download 404s and the smudge fails every time, not a transient case.

**Durable fix**

*Retry the LFS pull*

For transient failures, defer LFS and retry the pull with a bounded loop after the plain checkout.

Terminal:
```
GIT_LFS_SKIP_SMUDGE=1 git clone https://github.com/org/repo.git
cd repo
for i in 1 2 3; do git lfs pull && break; sleep 5; done
```

> Retrying only helps transient network failures. A consistently missing object (404) will fail every attempt, fix the push, not the retry.

*Raise LFS transfer resilience*

Increase concurrency/timeout tolerance and let LFS resume partial transfers.

Terminal:
```
git config --global lfs.transfer.maxretries 5
git lfs pull
```

*Confirm the object exists*

1. If it fails every time, the object may never have been pushed to LFS.
2. Check with `git lfs ls-files` and verify the object on the remote.
3. Re-push the content with LFS enabled if it is genuinely missing.

**Prevent recurrence.** Cache LFS objects so flaky downloads matter less.

Raise `lfs.transfer.maxretries` for large-object repos.

Verify objects were pushed to LFS (not committed as pointers only).

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/git/git-lfs-smudge-error

### Git LFS Pull Timeout on Large Objects in CI
<!-- slug: git-lfs-pull-timeout -->
Area: git · class: network · Source: https://latchkey.dev/learn/git/git-lfs-pull-timeout

**Symptom.** A `git lfs pull` or LFS checkout hangs on a large file and then fails with a client timeout. It is intermittent, re-running usually succeeds, and it is worse for the biggest objects.

git lfs output:
```
Downloading assets/dataset.tar (3.4 GB)
LFS: Client error: timeout awaiting response headers
error: failed to fetch some objects from
'https://github.com/org/repo.git/info/lfs'
```

**Likely causes**
- **A large object over a slow link**: Multi-gigabyte LFS objects on a congested CI network can stall past the default client activity timeout, aborting the transfer before it completes.
- **Too little retry/timeout headroom**: The default LFS activity timeout and retry count are tuned for typical files; very large objects on a flaky network exceed them.

**Durable fix**

*Raise the LFS timeout and retries*

Give large transfers more time and more attempts.

Terminal:
```
git config --global lfs.activitytimeout 300
git config --global lfs.transfer.maxretries 5
git lfs pull
```

> Raising the timeout helps a genuinely slow-but-progressing transfer. If the link is dead, increase resilience and cache instead.

*Cache LFS objects between runs*

Persist the LFS object store so most jobs reuse local objects instead of re-downloading huge files.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: .git/lfs
    key: lfs-${{ hashFiles('.lfs-assets-id') }}
```

**Prevent recurrence.** Cache LFS objects keyed on the LFS file list.

Raise `lfs.activitytimeout` for repos with very large objects.

Fetch only the LFS paths a job needs to cut transfer volume.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/git/git-lfs-pull-timeout

### GitHub Actions setup-node "Unable to find Node version" in CI
<!-- slug: setupnode-version-not-found -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/setupnode-version-not-found

**Symptom.** The Setup Node step fails with "Unable to find a version that satisfied the version spec", or a network error while downloading the Node distribution.

Actions log:
```
Error: Unable to find a version that satisfied the version spec '20.99'
# or
Error: getaddrinfo EAI_AGAIN nodejs.org
```

**Likely causes**
- **Version or range matches nothing**: A node-version like 20.99 or an over-narrow range has no published release. setup-node resolves against the version manifest and finds no match.
- **Missing version file**: Using node-version-file pointed at a .nvmrc or .node-version that does not exist (or is empty) leaves setup-node with nothing to resolve.
- **Transient download failure**: A momentary network or mirror blip while fetching the Node tarball fails the step even though the version is valid.

**Durable fix**

*Request a resolvable version*

Use a major version or a valid range so setup-node can pick the latest matching release.

.github/workflows/ci.yml:
```
- uses: actions/setup-node@v4
  with:
    node-version: '20'   # latest 20.x
    check-latest: true
```

*Fix the version file or retry*

1. Ensure .nvmrc / .node-version exists and contains a valid version when using node-version-file.
2. Re-run the job if the failure was a download/network error.
3. Pin to an LTS major (18, 20, 22) rather than an exact patch that may not exist.

**Prevent recurrence.** Pin to a major version or LTS line rather than an exact unverified patch.

Commit a valid .nvmrc when using node-version-file.

Treat one-off download failures as transient and retry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/setupnode-version-not-found

### GitHub Actions setup-python "Version not found for this OS/arch"
<!-- slug: setuppython-version-not-found -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/setuppython-version-not-found

**Symptom.** The Setup Python step fails with "Version 3.10 not found" (or a similar spec), often because the value was read as 3.1, or no prebuilt exists for the runner architecture.

Actions log:
```
Error: Version 3.1 with arch x64 not found
# python-version: 3.10 was parsed as the number 3.1
```

**Likely causes**
- **Unquoted version coerced by YAML**: python-version: 3.10 is read as the float 3.1. It must be quoted ("3.10") so the trailing zero is preserved.
- **No prebuilt for this OS/arch**: A specific patch or an older release may have no python-versions prebuilt binary for the runner, especially on arm64 or macOS, so setup-python cannot install it.

**Durable fix**

*Quote the version string*

Always quote python-version so YAML does not coerce it to a number.

.github/workflows/ci.yml:
```
- uses: actions/setup-python@v5
  with:
    python-version: '3.10'
```

*Use an available version for the runner*

1. Pick a version that has a prebuilt for the runner OS/arch, or set allow-prereleases / a broader range.
2. On arm64, confirm the requested version is published for that architecture.
3. Re-run if the failure was a transient download of the Python build.

**Prevent recurrence.** Always quote python-version values to avoid float coercion.

Check prebuilt availability for the runner architecture before pinning.

Prefer a major.minor range over an exact unverified patch.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/setuppython-version-not-found

### GitHub Actions setup-java "Could not find satisfied version"
<!-- slug: setupjava-version-not-found -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/setupjava-version-not-found

**Symptom.** The Setup Java step fails with "Could not find satisfied version for SemVer", or errors that the distribution input is required and missing.

Actions log:
```
Error: Could not find satisfied version for SemVer '21'.
# the selected distribution has no 21 build for this runner, or
Error: Input required and not supplied: distribution
```

**Likely causes**
- **Distribution lacks the requested version**: Each distribution (temurin, zulu, corretto, liberica) ships a specific set of JDK versions per OS/arch. Requesting a version that distribution does not provide fails resolution.
- **Missing distribution input**: setup-java@v4 requires distribution. Omitting it fails because there is no default distribution.

**Durable fix**

*Set a distribution that has the version*

Specify both distribution and java-version, choosing a distribution that ships the JDK you need.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'
```

*Pick an available version/arch combination*

1. Confirm the distribution publishes the version for the runner OS and architecture.
2. Try an alternate distribution (zulu, corretto) if temurin lacks the build.
3. Re-run if the JDK download itself failed transiently.

**Prevent recurrence.** Always set the distribution input for setup-java.

Verify the distribution ships your JDK version for the runner arch.

Pin to an LTS JDK that all distributions provide.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/setupjava-version-not-found

### GitHub Actions Service Container Unhealthy, Postgres/Redis Not Ready
<!-- slug: gha-service-container-unhealthy -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-service-container-unhealthy

**Symptom.** The job fails during "Initialize containers", or a step gets "connection refused" connecting to the service, because the container was not ready when the step ran.

Actions log:
```
Error: Failed to initialize container postgres:16: health check never passed
# or
psql: error: connection to server at "localhost", port 5432 failed: Connection refused
```

**Likely causes**
- **No or failing health check**: Without a health check, GitHub cannot tell when the service is ready, so steps may run before the database accepts connections.
- **Port or host mismatch**: Steps must connect to the mapped port on localhost (for container-on-host jobs) or the service name (for container jobs). Using the wrong host/port refuses the connection.

**Durable fix**

*Add a health check and map the port*

Define a health check so the job waits for readiness, and connect to the mapped port.

.github/workflows/ci.yml:
```
services:
  postgres:
    image: postgres:16
    env: { POSTGRES_PASSWORD: pw }
    ports: ['5432:5432']
    options: >-
      --health-cmd "pg_isready -U postgres"
      --health-interval 10s --health-timeout 5s --health-retries 5
```

*Connect to the right host and wait*

1. From a job running on the host, connect to localhost on the mapped port.
2. From a container job, connect to the service by its label name (e.g. host postgres).
3. Add a short wait/retry loop in the step if the client needs the DB fully initialized.

**Prevent recurrence.** Always define a health check for service containers.

Map and connect to the correct port/host for your job type.

Retry the first connection so initialization races do not fail the job.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-service-container-unhealthy

### GitHub Actions Docker Action Fails, Docker Hub Pull Rate Limit (429)
<!-- slug: gha-docker-action-image-pull-rate-limit -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-docker-action-image-pull-rate-limit

**Symptom.** A step that pulls a Docker Hub image fails with "toomanyrequests: You have reached your pull rate limit". It is intermittent because the limit is per-IP across many runners.

Actions log:
```
Error response from daemon: toomanyrequests: You have reached your pull rate
limit. You may increase the limit by authenticating and upgrading.
```

**Likely causes**
- **Anonymous Docker Hub pulls are rate-limited**: Unauthenticated pulls share a low per-IP limit. On busy shared runner IPs that limit is reached quickly, returning 429.
- **No mirror or registry auth configured**: Pulling base images directly from Docker Hub without logging in, or without a pull-through mirror, leaves the job dependent on the anonymous quota.

**Durable fix**

*Authenticate to Docker Hub*

Log in with docker/login-action so pulls count against your account’s higher limit instead of the anonymous one.

.github/workflows/ci.yml:
```
- uses: docker/login-action@v3
  with:
    username: ${{ secrets.DOCKERHUB_USERNAME }}
    password: ${{ secrets.DOCKERHUB_TOKEN }}
- run: docker pull node:20
```

*Pull from a different registry or retry*

1. Use the image from GHCR or a registry mirror that is not rate-limited.
2. Re-run the job; the per-IP limit usually clears shortly.
3. Cache built images so you do not re-pull base layers every run.

**Prevent recurrence.** Authenticate to Docker Hub or use GHCR/a mirror for base images.

Cache image layers to reduce repeated pulls.

Treat 429 pull limits as transient and retry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-docker-action-image-pull-rate-limit

### GitHub Actions "cache service responded with 429", Throttled Cache
<!-- slug: gha-cache-service-429-throttled -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-cache-service-429-throttled

**Symptom.** An actions/cache step logs "cache service responded with 429" during restore or save, often when many concurrent jobs hammer the cache. The dependency work itself is unaffected if caching is non-fatal.

Actions log:
```
Warning: Failed to restore: cache service responded with 429 (Too Many Requests)
```

**Likely causes**
- **Too many concurrent cache requests**: A large matrix or many parallel jobs hitting the cache at once can trip the service rate limit, returning 429 to some of them.
- **Transient backend throttling**: The cache backend may briefly throttle requests independent of your volume. It clears on its own shortly after.

**Durable fix**

*Make caching non-fatal*

actions/cache already warns rather than fails by default; ensure a 429 does not break the job and the real install still runs.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  continue-on-error: true
  with:
    path: ~/.npm
    key: npm-${{ hashFiles('package-lock.json') }}
- run: npm ci   # still runs on a cache miss/throttle
```

*Reduce concurrent cache pressure*

1. Re-run the job; 429s are transient and usually clear.
2. Stagger or reduce parallelism in very large matrices.
3. Share one cache key across legs where the content is identical instead of N near-duplicate caches.

**Prevent recurrence.** Keep caching non-fatal so a 429 never fails the job.

Avoid generating many near-duplicate caches across a wide matrix.

Retry transient cache throttling rather than treating it as an error.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-service-429-throttled

### GitHub Actions "Failed to restore: Cache service responded with 503"
<!-- slug: gha-cache-restore-503 -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-cache-restore-503

**Symptom.** An actions/cache restore step logs "Warning: Failed to restore: Cache service responded with 503". It is a warning, not a failure, so the job proceeds with a cache miss.

Actions log:
```
Warning: Failed to restore: Cache service responded with 503
```

**Likely causes**
- **Transient cache backend unavailability**: A brief outage or degraded window in the cache service returns 503 to restore requests until it recovers.
- **Restore treated as fatal**: If a workflow wraps the cache step to fail on any error, a transient 503 wrongly fails the job instead of falling back to a clean install.

**Durable fix**

*Let the job continue on a restore miss*

Keep the cache step non-fatal so a 503 falls back to installing dependencies normally.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  id: cache
  continue-on-error: true
  with:
    path: ~/.cache/pip
    key: pip-${{ hashFiles('requirements.txt') }}
- run: pip install -r requirements.txt
```

*Retry the transient outage*

1. Re-run the job; 503s from the cache service are short-lived.
2. Do not gate the build on a successful cache restore.
3. Check the GitHub status page if 503s persist across many runs.

**Prevent recurrence.** Treat cache restore as best-effort, never required.

Always keep the real install step so a miss is harmless.

Retry transient 503s instead of failing the job.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-restore-503

### GitHub Actions "Cache upload failed ... 400", Failed Cache Save
<!-- slug: gha-cache-upload-400 -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-cache-upload-400

**Symptom.** An actions/cache save (post step) logs "Cache upload failed because the cache service responded with 400". The job result is unaffected, only the cache was not stored this run.

Actions log:
```
Warning: Failed to save: Cache upload failed because the cache service
responded with 400.
```

**Likely causes**
- **Transient upload failure**: A brief backend hiccup during the multi-part cache upload returns 400. The next run typically saves the cache cleanly.
- **Duplicate key or oversized entry**: Trying to save a key that already exists, or an entry too large for the cache, can be rejected, the cache is immutable per key.

**Durable fix**

*Let the save be best-effort*

A failed save does not fail the job. Ensure nothing depends on the save succeeding within the same run.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.gradle/caches
    key: gradle-${{ hashFiles('**/*.gradle*') }}
# a 400 on the post-save step only warns; the build still passes
```

*Avoid duplicate/oversized saves*

1. Make the key reflect content so you are not re-saving an identical existing key.
2. Reduce cache size by excluding large, regenerable files from the cached path.
3. Re-run if the 400 was a one-off upload blip.

**Prevent recurrence.** Key caches on content so saves are not redundant.

Keep cached paths lean to avoid oversized entries.

Never make a run depend on its own cache save succeeding.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-upload-400

### GitHub Actions "lost communication" After Sleep/Idle on Self-Hosted Runner
<!-- slug: gha-runner-no-runner-version-match -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-runner-no-runner-version-match

**Symptom.** A job on a self-hosted runner stops with a lost-communication or canceled message after a stretch of inactivity, and the host turns out to have slept or suspended. Disabling sleep on the host fixes it.

Actions log:
```
The self-hosted runner: my-laptop-runner lost communication with the server.
The operation was canceled.
```

**Likely causes**
- **Host slept or suspended mid-job**: An OS idle-sleep timer, a closed laptop lid, or a power-saving suspend pauses the runner process and breaks its heartbeat, so GitHub cancels the job.
- **Runner runs in a user session that locks**: A runner started in an interactive session can be paused when the session locks or the user logs out, dropping the connection.

**Durable fix**

*Disable sleep and run as a service*

1. Disable system sleep/suspend and lid-close sleep on the runner host.
2. Install the runner as a service (svc.sh) so it survives logout and runs headless.
3. Re-run the canceled job; the interruption is transient once power management is fixed.

*Prefer always-on hosts for runners*

Run self-hosted runners on always-on servers or VMs rather than laptops, so idle power management cannot interrupt jobs.

> An idle-sleep disconnect is host-side, not a workflow bug. Fix the host power settings and retry rather than changing the workflow.

**Prevent recurrence.** Disable sleep/suspend on self-hosted runner hosts.

Install runners as a managed service, not in an interactive session.

Use always-on machines for runners instead of laptops.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-runner-no-runner-version-match

### GitHub Actions "Unable to reserve cache ... another job may be creating it"
<!-- slug: gha-cache-reserve-already-exists -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-cache-reserve-already-exists

**Symptom.** A matrix or parallel job warns that it could not reserve the cache key because another job is creating it, and that job's save is skipped. The cache still gets created by the winning job.

Actions log:
```
Warning: Failed to save: Unable to reserve cache with key deps-abc123, another
job may be creating this cache. More than one cache cannot be created with the
same key in the same run.
```

**Likely causes**
- **Concurrent jobs share an identical key**: Parallel matrix legs computing the same cache key race to reserve it. Only the first wins; the rest get the reservation conflict and skip saving.
- **Same key across a fan-out**: A key that does not include a per-job dimension (os, node version) collides whenever those jobs run at once.

**Durable fix**

*Make keys unique per parallel job*

Include the matrix dimensions in the cache key so concurrent legs do not contend for one entry.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.npm
    key: deps-${{ runner.os }}-${{ matrix.node }}-${{ hashFiles('package-lock.json') }}
```

*Treat the warning as benign when keys must match*

1. If sharing one key is intentional, the warning is harmless, one job still creates the cache.
2. Use restore-keys so all jobs can read the single shared entry once created.
3. Avoid relying on every job saving; one successful save is enough.

**Prevent recurrence.** Include matrix dimensions in cache keys to avoid concurrent-key collisions.

Use restore-keys so jobs share a single created cache.

Treat the reserve conflict as benign when the key is deliberately shared.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-reserve-already-exists

### GitHub Actions github-script "secondary rate limit" / 403 Abuse Detection
<!-- slug: gha-github-script-rate-limit-secondary -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-github-script-rate-limit-secondary

**Symptom.** A loop of API calls (commenting, labeling, dispatching) starts failing partway with a 403 mentioning a secondary rate limit or abuse detection, even though the token has permission.

github-script:
```
RequestError [HttpError]: You have exceeded a secondary rate limit.
Please wait a few minutes before you try again.  (status 403)
```

**Likely causes**
- **Too many requests too fast**: Bursty write traffic (many comments, labels, or content writes in a tight loop) trips the secondary rate limit, which is separate from the hourly primary limit.
- **No throttling or backoff**: Octokit can retry and throttle, but a hand-rolled loop with no delay or retry will hit the limit and fail hard.

**Durable fix**

*Add delays and retry on 403*

Space out write requests and retry with backoff when a secondary limit is hit.

.github/workflows/ci.yml:
```
- uses: actions/github-script@v7
  with:
    script: |
      const sleep = (ms) => new Promise(r => setTimeout(r, ms));
      for (const n of numbers) {
        await github.rest.issues.addLabels({ ...context.repo, issue_number: n, labels: ['triage'] });
        await sleep(1000);   // throttle writes
      }
```

*Batch and reduce request volume*

1. Combine operations where the API supports it to cut request count.
2. Re-run the job after a short wait, secondary limits clear quickly.
3. For heavy automation, use the throttling plugin or a queue instead of a tight loop.

**Prevent recurrence.** Throttle write-heavy github-script loops with small delays.

Retry on secondary-rate-limit 403s with backoff.

Batch operations to keep request volume low.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-github-script-rate-limit-secondary

### GitHub Actions ruby/setup-ruby bundler-cache Fails to Restore Gems
<!-- slug: gha-ruby-setup-bundler-cache-failed -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-ruby-setup-bundler-cache-failed

**Symptom.** The setup-ruby step fails during dependency installation, complaining about a missing lockfile or a gem that could not be fetched. With bundler-cache enabled, setup-ruby owns the bundle install, so the failure surfaces there.

Actions log:
```
Error: bundler-cache requires a Gemfile.lock to be checked in
# or
Could not reach https://rubygems.org/ (transient fetch error)
```

**Likely causes**
- **No committed Gemfile.lock**: bundler-cache keys the cache on Gemfile.lock. If the lockfile is gitignored or absent, setup-ruby has nothing stable to cache against and errors.
- **Transient gem index/network fetch failure**: bundle install pulls gems over the network. A brief rubygems.org or source outage makes the install step fail even though the configuration is correct.

**Durable fix**

*Commit the lockfile and enable the cache*

.github/workflows/ci.yml:
```
- uses: ruby/setup-ruby@v1
  with:
    ruby-version: '3.3'
    bundler-cache: true   # needs a committed Gemfile.lock
```

*Re-run transient fetch failures*

A failed gem fetch from a source blip is an infrastructure issue, not a config bug. Re-running on a healthy runner usually succeeds once the index is reachable again.

> Only a network/index fetch failure is safe to simply retry. A missing Gemfile.lock is a real configuration error, commit the lockfile instead of retrying.

**Prevent recurrence.** Commit Gemfile.lock so bundler-cache has a stable cache key.

Keep ruby/setup-ruby on v1 (it tracks rolling fixes).

Retry transient gem-source fetch failures rather than disabling the cache.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-ruby-setup-bundler-cache-failed

### GitHub Actions gradle/actions/setup-gradle Fails to Download the Distribution
<!-- slug: gha-gradle-setup-distribution-failed -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-gradle-setup-distribution-failed

**Symptom.** The setup-gradle (or first gradlew) step fails while downloading the Gradle distribution, with a network read timeout or a checksum verification error. Re-running frequently succeeds, which points to a transient fetch.

Actions log:
```
Exception in thread "main" java.io.IOException: Downloading from
https://services.gradle.org/distributions/gradle-8.7-bin.zip failed: timeout
```

**Likely causes**
- **Transient distribution download failure**: Fetching the Gradle distribution over the network can time out or reset during a brief services.gradle.org or registry outage, failing the step through no fault of the config.
- **Wrapper checksum or version mismatch**: A distributionSha256Sum in gradle-wrapper.properties that does not match, or a non-existent gradle-version, makes the download fail validation deterministically.

**Durable fix**

*Pin a valid version and let it cache*

.github/workflows/ci.yml:
```
- uses: gradle/actions/setup-gradle@v4
  with:
    gradle-version: wrapper   # use the version from gradle-wrapper.properties
```

*Retry transient downloads; fix real checksum errors*

1. Re-run the job when the failure is a timeout or connection reset on the distribution download.
2. If it is a checksum mismatch, correct distributionSha256Sum in gradle-wrapper.properties.
3. Confirm the requested gradle-version actually exists.

**Prevent recurrence.** Use gradle-version: wrapper so the version comes from the committed wrapper.

Keep a correct distribution checksum in gradle-wrapper.properties.

Retry transient distribution-download failures rather than churning config.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-gradle-setup-distribution-failed

### GitHub Actions hashicorp/setup-terraform Fails to Install Terraform
<!-- slug: gha-terraform-setup-download-failed -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-terraform-setup-download-failed

**Symptom.** The setup-terraform step fails while resolving or downloading the binary, with a version-not-found message or a network error fetching the release. Later terraform commands then fail with "command not found".

Actions log:
```
Error: Unable to find Terraform version '1.99.0'
# or
Error: getaddrinfo EAI_AGAIN releases.hashicorp.com (transient)
```

**Likely causes**
- **Non-existent terraform_version**: A pinned terraform_version that was never released (or a typo) cannot be resolved against the HashiCorp release index.
- **Transient download failure**: The binary is fetched from releases.hashicorp.com; a brief DNS or connectivity blip fails the download even with a valid version.

**Durable fix**

*Pin a real version (or a constraint)*

.github/workflows/ci.yml:
```
- uses: hashicorp/setup-terraform@v3
  with:
    terraform_version: "1.8.5"   # a released version, or "~> 1.8"
```

*Retry transient fetches; keep the wrapper in mind*

1. Re-run when the failure is a DNS/connection error to releases.hashicorp.com.
2. Set terraform_wrapper: false if its stdout wrapping interferes with parsing command output.
3. Verify the pinned version exists before committing it.

**Prevent recurrence.** Pin to a released terraform_version or a version constraint.

Retry transient binary-download failures.

Disable terraform_wrapper when you parse raw command output.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-terraform-setup-download-failed

### GitHub Actions aws-actions/amazon-ecr-login Fails to Authenticate
<!-- slug: gha-ecr-login-pull-rate-or-auth -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-ecr-login-pull-rate-or-auth

**Symptom.** The ecr-login step fails with an access-denied or credentials error, or a later docker push fails with "no basic auth credentials" because login never succeeded.

Actions log:
```
Error: User: arn:aws:sts::...:assumed-role/... is not authorized to perform:
ecr:GetAuthorizationToken
```

**Likely causes**
- **No AWS credentials configured in the job**: amazon-ecr-login needs AWS credentials in the environment, normally from a prior aws-actions/configure-aws-credentials step. Without them it cannot call ECR.
- **Role lacks ECR permissions**: The assumed role must allow ecr:GetAuthorizationToken (and push/pull actions). Missing IAM permissions fail the login with access denied.

**Durable fix**

*Configure credentials, then log in*

.github/workflows/ci.yml:
```
- uses: aws-actions/configure-aws-credentials@v4
  with:
    role-to-assume: arn:aws:iam::123456789012:role/ci-ecr
    aws-region: us-east-1
- uses: aws-actions/amazon-ecr-login@v2
```

*Grant ECR permissions and retry blips*

1. Allow ecr:GetAuthorizationToken plus the push/pull actions on the role.
2. Confirm the aws-region matches the registry region.
3. Re-run if the failure is a transient ECR endpoint/network error rather than access-denied.

**Prevent recurrence.** Always run configure-aws-credentials before amazon-ecr-login.

Scope the CI role to the exact ECR actions it needs.

Retry transient ECR endpoint errors; fix IAM for access-denied.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-ecr-login-pull-rate-or-auth

### GitHub Actions shivammathur/setup-php "Could not find PHP version"
<!-- slug: gha-setup-php-version-not-found -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-setup-php-version-not-found

**Symptom.** The setup-php step fails resolving the version or installing an extension, and later php/composer steps fail with "command not found". Re-runs succeed when the cause was a transient download.

Actions log:
```
Error: PHP version 8.9 is not supported
# or
Failed to download extension from PECL (transient network error)
```

**Likely causes**
- **Unsupported or non-existent php-version**: A version like 8.9 that has not shipped, or one not supported on the selected runner OS, cannot be resolved by setup-php.
- **Transient extension/tool fetch failure**: Extensions and tools are downloaded during setup. A brief PECL or package-source outage fails the install even with a valid version.

**Durable fix**

*Request a supported version*

.github/workflows/ci.yml:
```
- uses: shivammathur/setup-php@v2
  with:
    php-version: '8.3'
    extensions: mbstring, intl
```

*Retry transient downloads*

1. Pin php-version to a released, supported version for your runner OS.
2. Re-run when the failure is an extension/tool download error rather than an unsupported-version error.
3. Trim the extensions list to only what the build needs.

**Prevent recurrence.** Pin php-version to a supported release.

Retry transient extension-download failures.

Keep the extensions list minimal.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-setup-php-version-not-found

### GitHub Actions dtolnay/rust-toolchain Cannot Install the Toolchain
<!-- slug: gha-setup-rust-toolchain-not-found -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-setup-rust-toolchain-not-found

**Symptom.** The toolchain step fails with an invalid-channel or missing-component error, or a network failure fetching the toolchain. Later cargo commands then fail because no toolchain is active.

Actions log:
```
error: invalid toolchain name: 'stabel'
# or
error: component 'clippy' is unavailable for download for channel 'nightly-2099-01-01'
```

**Likely causes**
- **Unknown channel or component**: A typo (stabel), a non-existent dated nightly, or a component not built for that channel cannot be installed by rustup.
- **Transient toolchain download failure**: The toolchain is fetched from static.rust-lang.org. A brief outage fails the install even with a valid channel.

**Durable fix**

*Request a valid channel and components*

.github/workflows/ci.yml:
```
- uses: dtolnay/rust-toolchain@stable
  with:
    components: clippy, rustfmt
```

*Retry transient fetches; verify the channel*

1. Use stable, beta, nightly, or a real dated nightly that exists.
2. Request only components built for that channel.
3. Re-run when the failure is a download error from static.rust-lang.org.

**Prevent recurrence.** Pin to a valid channel and verify dated nightlies exist.

Request only components available for the chosen channel.

Retry transient toolchain-download failures.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-setup-rust-toolchain-not-found

### GitHub Actions docker/setup-buildx-action Fails to Create the Builder
<!-- slug: gha-setup-buildx-driver-failed -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-setup-buildx-driver-failed

**Symptom.** The buildx setup step fails to create or bootstrap the builder, or a later multi-arch build fails with an exec format error because QEMU was never installed.

Actions log:
```
ERROR: failed to initialize builder: failed to bootstrap builder:
failed to pull moby/buildkit:buildx-stable-1 (transient)
```

**Likely causes**
- **Missing QEMU for cross-arch builds**: Building for a non-native platform needs docker/setup-qemu-action before buildx, or the emulated build fails with an exec format error.
- **Transient buildkit image pull**: The docker-container driver pulls a buildkit image to bootstrap. A brief registry blip fails the bootstrap even when the configuration is correct.

**Durable fix**

*Set up QEMU then buildx*

.github/workflows/ci.yml:
```
- uses: docker/setup-qemu-action@v3
- uses: docker/setup-buildx-action@v3
- uses: docker/build-push-action@v6
  with:
    platforms: linux/amd64,linux/arm64
```

*Retry transient bootstrap failures*

1. Add setup-qemu-action before buildx for any non-native platform.
2. Re-run when the bootstrap fails pulling the buildkit image.
3. Keep the buildx and build-push actions on compatible majors.

**Prevent recurrence.** Install QEMU before buildx for multi-arch builds.

Retry transient buildkit-image pulls.

Keep the Docker setup/build actions on matching majors.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-setup-buildx-driver-failed

### GitHub Actions codecov/codecov-action "Token required" / Upload Rejected
<!-- slug: gha-codecov-action-token-required -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-codecov-action-token-required

**Symptom.** The codecov step fails saying a token is required, that no coverage reports were found, or with a transient upload error. Coverage does not appear on Codecov for the run.

Actions log:
```
Error: Codecov token not found. Please provide a token via the token input.
# or
['error'] There was an error fetching the storage URL during upload: 503
```

**Likely causes**
- **Missing token on a private repo**: Tokenless upload works for some public repos, but private repos require CODECOV_TOKEN passed to the action, or the upload is rejected.
- **No coverage file or transient endpoint error**: If the test step did not produce a coverage report at the expected path, there is nothing to upload; separately, the upload endpoint can fail transiently with a 5xx.

**Durable fix**

*Pass the token and point at the report*

.github/workflows/ci.yml:
```
- uses: codecov/codecov-action@v4
  with:
    token: ${{ secrets.CODECOV_TOKEN }}
    files: ./coverage/lcov.info
```

*Confirm the report exists; retry blips*

1. Ensure the test step actually wrote a coverage file at the path you reference.
2. Set fail_ci_if_error thoughtfully so a transient 5xx does not block merges.
3. Re-run when the failure is an upload-endpoint 5xx rather than a missing token.

**Prevent recurrence.** Provide CODECOV_TOKEN for private repositories.

Verify the coverage report path before uploading.

Treat upload-endpoint 5xx errors as retryable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-codecov-action-token-required

### GitHub Actions slackapi/slack-github-action Fails to Post
<!-- slug: gha-slack-action-webhook-failed -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-slack-action-webhook-failed

**Symptom.** The Slack step fails with an invalid_payload, no_text, or auth error, or a transient HTTP failure. The notification never reaches the channel.

Actions log:
```
Error: An API error occurred: invalid_payload
# or
Error: Need to provide at least one botToken or webhook to use this action
```

**Likely causes**
- **Missing or wrong credential**: The action needs either an incoming-webhook URL or a bot token. A missing secret, or supplying the wrong one for the technique you configured, fails authentication.
- **Payload does not match the technique**: The webhook and bot-token techniques expect different payload shapes. A payload built for one rejected by the other yields invalid_payload or no_text.

**Durable fix**

*Supply the credential and a matching payload*

.github/workflows/notify.yml:
```
- uses: slackapi/slack-github-action@v2
  with:
    webhook: ${{ secrets.SLACK_WEBHOOK_URL }}
    webhook-type: incoming-webhook
    payload: |
      text: "Build ${{ job.status }} for ${{ github.ref_name }}"
```

*Match payload to technique; retry blips*

1. Use webhook + webhook-type for incoming webhooks, or a bot token for chat.postMessage.
2. Build the payload in the shape the chosen technique expects.
3. Re-run when the failure is a transient Slack HTTP error rather than an auth/payload error.

**Prevent recurrence.** Store the webhook URL or bot token as a secret and reference it consistently.

Match the payload shape to the posting technique.

Retry transient Slack API errors.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-slack-action-webhook-failed

### GitHub Actions "The runner has received a shutdown signal" / Lost Connection
<!-- slug: gha-runner-lost-communication -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-runner-lost-communication

**Symptom.** A running job stops abruptly with "The operation was canceled" or "lost communication with the server", often after a period of no output. Re-running frequently succeeds, which points to an infrastructure blip.

Actions log:
```
The runner has received a shutdown signal.
The operation was canceled.
# or
Error: The self-hosted runner lost communication with the server.
```

**Likely causes**
- **Host crashed, OOM-killed, or spot-reclaimed**: If the runner VM runs out of memory, panics, or is a spot/preemptible instance that gets reclaimed, the agent dies mid-job and GitHub reports lost communication.
- **Transient network drop**: A brief loss of outbound connectivity breaks the runner long-poll. GitHub cancels the job once the heartbeat is gone for too long.

**Durable fix**

*Add retries and right-size the host*

1. Re-run failed jobs; transient drops usually pass on retry.
2. Give memory-heavy jobs a larger runner so they are not OOM-killed.
3. For spot/preemptible runners, handle reclaim with an autoscaler that re-queues the job.

*Harden the runner connection*

Ensure stable outbound HTTPS and keep the runner agent updated so it reconnects cleanly after blips.

> Lost communication is an infrastructure failure, not a workflow bug. A clean retry on a healthy runner is the right first response.

**Prevent recurrence.** Right-size runners so memory-heavy jobs do not OOM the host.

Use stable on-demand runners for critical jobs, or auto-retry on spot reclaim.

Monitor runner host health (memory, network) alongside job logs.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-runner-lost-communication

### GitHub Actions "Cache service responded with 5xx", Transient Cache Errors
<!-- slug: gha-cache-service-responded-with-error -->
Area: github-actions · class: network · Source: https://latchkey.dev/learn/github-actions/gha-cache-service-responded-with-error

**Symptom.** A Restore or Save cache step logs "Cache service responded with 500" (or 503), and sometimes the whole job fails over a cache operation that has nothing to do with your code.

Actions log:
```
Warning: Failed to restore: Cache service responded with 503
# or
Error: Cache service responded with 500 during upload chunk
```

**Likely causes**
- **Transient cache backend failure**: The cache service occasionally returns 5xx during incidents or load. The operation typically succeeds on a later run with no change.
- **Caching treated as fatal**: If a cache miss or save error aborts the job, a transient backend blip turns into a red build even though the real work could proceed.

**Durable fix**

*Make caching non-fatal*

Caching is an optimization; do not let a cache error fail the job. Continue on cache errors and let the build proceed cold.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  continue-on-error: true
  with:
    path: ~/.npm
    key: npm-${{ hashFiles('package-lock.json') }}
```

*Retry the run*

Because 5xx from the cache service is transient, re-running the job usually succeeds without any change.

> Retrying only helps for genuinely transient backend errors. A persistent cache miss from a bad key needs a key fix, not a retry.

**Prevent recurrence.** Add continue-on-error to cache steps so a blip never fails the build.

Keep the build correct without the cache so a cold run still works.

Retry on transient cache-service 5xx.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-service-responded-with-error

### GitLab CI "fatal: unable to access", Runner Repo Clone/Fetch Fails
<!-- slug: gitlab-runner-clone-fetch-failed -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-runner-clone-fetch-failed

**Symptom.** The job fails in the "Getting source from Git repository" step with "fatal: unable to access" or "could not resolve host". Your script never runs because the workspace was never populated.

Job log:
```
Getting source from Git repository
fatal: unable to access 'https://gitlab.example.com/group/repo.git/':
Could not resolve host: gitlab.example.com
```

**Likely causes**
- **Transient DNS or network failure**: A momentary DNS resolution or connectivity blip from the runner to GitLab fails the clone. It is environmental and usually clears on its own.
- **Proxy or TLS misconfiguration**: A runner behind a proxy without the right env vars, or missing the GitLab CA, cannot reach the repo host over HTTPS.
- **Shallow-clone / GIT_STRATEGY contention**: A very low `GIT_DEPTH` against a force-pushed ref, or a corrupted cached clone on the runner, can make the fetch fail until the workspace is reset.

**Durable fix**

*Retry transient clone failures*

Scope an automatic retry to runner/infra failures so a transient clone blip self-heals.

.gitlab-ci.yml:
```
default:
  retry:
    max: 2
    when:
      - runner_system_failure
      - stuck_or_timeout_failure
```

> A DNS/network clone failure is transient, re-running the job after connectivity returns usually succeeds with no config change.

*Fix proxy/TLS and clone strategy*

1. Set proxy env vars and the GitLab CA on the runner if it is behind a proxy.
2. From the runner host, `curl -I https://gitlab.example.com` to prove reachability.
3. If a cached clone is corrupt, set `GIT_STRATEGY: clone` to force a fresh checkout.

**Prevent recurrence.** Add `retry: when: [runner_system_failure, stuck_or_timeout_failure]` for clone resilience.

Keep runner proxy and CA configuration current.

Use a reasonable `GIT_DEPTH` and fresh clones on flaky workspaces.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-runner-clone-fetch-failed

### GitLab "This job is stuck ... no runners online", Fix It
<!-- slug: gitlab-job-stuck-no-runners-online -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-job-stuck-no-runners-online

**Symptom.** The job sits in `pending` indefinitely with a banner: "This job is stuck because the project does not have any runners online, or no runners with matching tags." Nothing runs until a matching runner comes online.

Job page:
```
This job is stuck because the project doesn't have any runners online assigned to it.
Go to project CI/CD settings and enable a shared runner, or set up a specific runner.
```

**Likely causes**
- **No runner enabled for the project**: Shared runners may be disabled for the project, and no project/group runner is registered. With zero eligible runners, the job never starts.
- **Runners offline or paused**: A self-hosted runner whose `gitlab-runner` service stopped, lost network, or was paused shows as offline and cannot pick up jobs.
- **Runners do not accept untagged jobs**: If every runner is restricted to tagged jobs and the job has no matching tag, none will run it, the same "stuck" banner appears.

**Durable fix**

*Enable a runner for the project*

1. Open Settings → CI/CD → Runners; enable shared runners or register a project/group runner.
2. Confirm at least one runner shows a green "online" indicator.
3. Re-run the stuck job once a runner is available.

*Bring a self-hosted runner back online*

On the runner host, confirm the service is up and registered.

Runner host:
```
gitlab-runner verify
sudo gitlab-runner status
sudo systemctl restart gitlab-runner
```

> A transient runner/network outage clears on its own, re-running the job after the runner reconnects usually succeeds with no config change.

**Prevent recurrence.** Monitor runner online status and alert when a runner drops off.

Keep a fallback shared/managed runner enabled for critical projects.

Match job tags to at least one online runner (or allow untagged jobs).

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-job-stuck-no-runners-online

### GitLab "No active runners" After Registration
<!-- slug: gitlab-no-active-runners -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-no-active-runners

**Symptom.** The Runners page lists the runner but marks it inactive/offline, and jobs queue without being picked up. Unlike a tag mismatch, the runner itself is simply not contacting GitLab.

Runner log:
```
Runners page: "No active runners"
gitlab-runner: ERROR: Checking for jobs... failed  runner=AbC123 status=couldn't execute POST against https://gitlab.com/api/v4/jobs/request: dial tcp: i/o timeout
```

**Likely causes**
- **Runner service not running**: The `gitlab-runner` daemon is stopped or crashed, so it never long-polls for jobs and stays offline.
- **Cannot reach the GitLab URL**: A firewall, proxy, or wrong `url`/CA in `config.toml` blocks the runner from reaching GitLab’s API, so registration succeeded but polling fails.

**Durable fix**

*Verify and restart the runner*

Runner host:
```
sudo gitlab-runner status
gitlab-runner verify --delete   # prune dead registrations
sudo systemctl restart gitlab-runner
sudo gitlab-runner run --debug   # watch it poll
```

*Confirm connectivity and config*

1. Check `config.toml` has the correct `url` and token.
2. From the host, `curl -I https://gitlab.example.com` to prove network/TLS reachability.
3. If behind a proxy, set the proxy env vars for the runner service.

> Transient DNS/network blips that stop polling clear once connectivity returns, the runner re-registers and queued jobs drain without changes.

**Prevent recurrence.** Run the runner under systemd so it restarts on crash.

Monitor the runner’s last-contact time and alert on staleness.

Keep the runner’s CA bundle and proxy config current.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-no-active-runners

### GitLab "Job failed (system failure): preparing environment"
<!-- slug: gitlab-preparing-environment-system-failure -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-preparing-environment-system-failure

**Symptom.** The job fails almost instantly with "Job failed (system failure): preparing environment". Your script output never appears. It is often intermittent and tied to one runner or executor.

Job log:
```
ERROR: Job failed (system failure): preparing environment:
exit status 1. Check https://docs.gitlab.com/runner/shells/#shell-profile-loading for more information
```

**Likely causes**
- **Shell profile loading fails**: For the shell executor, the runner sources the user’s shell profile. A profile that errors or prints to stderr (e.g. a broken `.bashrc`) fails environment preparation.
- **Executor/host transient problem**: A Docker/Kubernetes executor that briefly cannot create the container, mount volumes, or reach the host runtime fails in the prepare stage. Often transient.

**Durable fix**

*Fix the runner shell profile*

1. On a shell-executor runner, check `~/.bashrc`/`~/.bash_profile` of the gitlab-runner user for errors.
2. Remove commands that exit non-zero or write to stderr during login.
3. Re-run the job; preparation should pass.

*Retry transient executor failures*

When the cause is a momentary executor/host hiccup, an automatic retry on system failure recovers it.

.gitlab-ci.yml:
```
default:
  retry:
    max: 2
    when:
      - runner_system_failure
```

> Scope the retry to `runner_system_failure` so genuine script failures are not silently re-run.

**Prevent recurrence.** Keep the gitlab-runner user’s shell profile minimal and non-failing.

Add `retry: when: runner_system_failure` for flaky infrastructure.

Monitor executor/host health (Docker daemon, node pressure).

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-preparing-environment-system-failure

### GitLab CI "failed to pull image" / "no basic auth credentials"
<!-- slug: gitlab-image-pull-failed -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-image-pull-failed

**Symptom.** The job fails during preparation while pulling the `image:`, "manifest unknown", "not found", "no basic auth credentials", or "toomanyrequests". Your script never runs because there is no container.

Job log:
```
ERROR: Job failed: failed to pull image "registry.example.com/app:latst"
with specified policies [always]: Error response from daemon:
manifest for registry.example.com/app:latst not found: manifest unknown
```

**Likely causes**
- **Wrong image name or tag**: A typo in the repository or tag (`latst` for `latest`), or a tag that was never pushed, yields "manifest unknown"/"not found".
- **Private registry without credentials**: Pulling from a private registry needs auth. Without `DOCKER_AUTH_CONFIG` or a CI/CD job-token login, the runner gets "no basic auth credentials".
- **Registry rate limit**: Anonymous Docker Hub pulls are rate-limited ("toomanyrequests"). Under load the pull is throttled and fails transiently.

**Durable fix**

*Use a correct, existing tag*

Pin to a tag you know exists in the registry; verify with a manual pull.

.gitlab-ci.yml:
```
image: registry.example.com/app:1.4.2
```

*Provide registry credentials*

For the GitLab registry, log in with the CI job token; for others, set `DOCKER_AUTH_CONFIG`.

Job script:
```
# GitLab Container Registry
docker login -u "$CI_REGISTRY_USER" -p "$CI_REGISTRY_PASSWORD" "$CI_REGISTRY"
```

> For job `image:` pulls (not in-script), set the `DOCKER_AUTH_CONFIG` CI/CD variable so the runner authenticates before your script starts.

**Prevent recurrence.** Pin image tags and verify they exist before merging.

Configure `DOCKER_AUTH_CONFIG` for private registries.

Use a pull-through mirror or authenticated pulls to dodge rate limits.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-image-pull-failed

### GitLab CI "image pull access denied" From the Registry
<!-- slug: gitlab-ci-image-pull-access-denied -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-image-pull-access-denied

**Symptom.** The job fails during preparation while pulling the `image:` with "pull access denied" or "denied: requested access to the resource is denied". The script never runs because there is no container.

gitlab-ci:
```
ERROR: Job failed: failed to pull image "registry.example.com/app:1.4"
with specified policies [always]: Error response from daemon:
pull access denied, repository does not exist or may require authorization
```

**Likely causes**
- **Private registry without credentials**: Pulling a private image needs auth. Without `DOCKER_AUTH_CONFIG` or a CI job-token login, the runner pulls anonymously and is denied.
- **Wrong repository path or insufficient scope**: A misspelled repository, or a token lacking read-registry scope for that project, produces an access-denied response identical to a missing-image error.

**Durable fix**

*Provide DOCKER_AUTH_CONFIG for the job image*

For `image:` pulls (before your script), set the `DOCKER_AUTH_CONFIG` CI/CD variable so the runner authenticates ahead of preparation.

CI/CD variable:
```
# DOCKER_AUTH_CONFIG (CI/CD variable), masked:
{
  "auths": {
    "registry.example.com": {
      "auth": "BASE64_OF_user:token"
    }
  }
}
```

*Use the GitLab Container Registry token in-script*

For images pulled inside the script, log in with the CI job token.

Job script:
```
docker login -u "${CI_REGISTRY_USER}" -p "${CI_REGISTRY_PASSWORD}" "${CI_REGISTRY}"
```

**Prevent recurrence.** Set `DOCKER_AUTH_CONFIG` for any private job image.

Grant the pipeline token read access to the registry project.

Verify the image path and tag exist before merging.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-image-pull-access-denied

### GitLab "Job failed (system failure): prepare environment"
<!-- slug: gitlab-ci-system-failure-prepare-environment -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-system-failure-prepare-environment

**Symptom.** The job fails almost instantly with "Job failed (system failure): prepare environment" and no script output. It is often intermittent and tied to one runner or executor.

gitlab-ci:
```
ERROR: Job failed (system failure): prepare environment:
exit status 1. Check https://docs.gitlab.com/runner/shells/#shell-profile-loading for more information
```

**Likely causes**
- **Shell profile loading fails**: For the shell executor the runner sources the user's profile. A `.bashrc` that errors or writes to stderr at login fails environment preparation.
- **Executor or host transient problem**: A Docker or Kubernetes executor that briefly cannot create the container, mount volumes, or reach the host runtime fails in the prepare stage - often transient.

**Durable fix**

*Fix the runner shell profile*

1. On a shell-executor runner, check the gitlab-runner user's `.bashrc`/`.bash_profile` for errors.
2. Remove commands that exit non-zero or write to stderr during login.
3. Re-run the job; preparation should pass.

*Retry transient executor failures*

When the cause is a momentary executor hiccup, an automatic retry on system failure recovers it. If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry this class of transient infrastructure failure for you.

.gitlab-ci.yml:
```
default:
  retry:
    max: 2
    when:
      - runner_system_failure
```

**Prevent recurrence.** Keep the gitlab-runner user's shell profile minimal and non-failing.

Add `retry: when: runner_system_failure` for flaky infrastructure.

Monitor executor and host health (Docker daemon, node pressure).

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-system-failure-prepare-environment

### GitLab CI "Uploading artifacts ... 401 Unauthorized"
<!-- slug: gitlab-ci-uploading-artifacts-401 -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-uploading-artifacts-401

**Symptom.** The "Uploading artifacts" step fails with "401 Unauthorized" or "403 Forbidden" from the coordinator, marking an otherwise-green job as failed. It often coincides with a very long job whose token expired.

gitlab-ci:
```
Uploading artifacts...
WARNING: Uploading artifacts as "archive" to coordinator... 401 Unauthorized
FATAL: invalid argument                              id=1234 token=xxxxx
```

**Likely causes**
- **Job token expired before upload**: The CI job token is valid only while the job runs. A job that ran past the token lifetime before uploading is rejected with 401.
- **Clock skew or coordinator trust issue**: A runner whose clock is far off, or one talking to a coordinator URL it is not authorized against, can have its token rejected at upload time.

**Durable fix**

*Shorten time-to-upload on long jobs*

1. Reduce job wall time so the upload happens well within the token lifetime.
2. Split very long jobs so each finishes and uploads promptly.
3. Retry the job; a fresh token usually uploads successfully.

> This is a transient auth class. If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry the job on transient upload/auth failures.

*Fix runner clock and coordinator URL*

Runner host:
```
sudo timedatectl set-ntp true   # keep the runner clock synced
gitlab-runner verify             # confirm registration/URL
```

**Prevent recurrence.** Keep runner clocks synced via NTP.

Avoid jobs whose runtime approaches the token lifetime.

Monitor for repeated 401s as a sign of a misconfigured coordinator URL.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-uploading-artifacts-401

### GitLab "This job is stuck ... project does not have any runners"
<!-- slug: gitlab-ci-job-is-stuck-no-runners -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-job-is-stuck-no-runners

**Symptom.** The job sits in `pending` indefinitely with a banner: "This job is stuck because the project does not have any runners online, or no runners with matching tags." Nothing runs until a matching runner comes online.

gitlab-ci:
```
This job is stuck because the project doesn't have any runners online assigned to it.
Go to project CI/CD settings and enable a shared runner, or set up a specific runner.
```

**Likely causes**
- **No runner enabled for the project**: Shared runners are disabled and no project/group runner is registered, so there is nothing eligible to run the job.
- **Runners offline or paused**: A self-hosted runner whose service stopped, lost network, or was paused shows offline and cannot pick up jobs.
- **No runner accepts the job tags**: If every runner is restricted to tags the job does not carry (or refuses untagged jobs), none will run it.

**Durable fix**

*Enable a runner for the project*

1. Open Settings - CI/CD - Runners; enable shared runners or register a project/group runner.
2. Confirm at least one runner shows a green "online" indicator.
3. Re-run the stuck job once a runner is available.

*Bring a self-hosted runner back online*

On the runner host, confirm the service is up and registered.

Runner host:
```
gitlab-runner verify
sudo gitlab-runner status
sudo systemctl restart gitlab-runner
```

> A transient runner/network outage clears on its own. If you run on GitHub Actions, self-healing managed runners such as Latchkey provision capacity on demand and auto-retry, so jobs do not starve in queue.

**Prevent recurrence.** Monitor runner online status and alert when a runner drops off.

Keep a fallback shared/managed runner enabled for critical projects.

Match job tags to at least one online runner, or allow untagged jobs.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-job-is-stuck-no-runners

### GitLab CI "Job failed: failed to pull image" (Runner)
<!-- slug: gitlab-ci-runner-failed-to-pull-image -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-runner-failed-to-pull-image

**Symptom.** The job fails during preparation while pulling the `image:` with "manifest unknown", "not found", or "toomanyrequests". Your script never runs because there is no container.

gitlab-ci:
```
ERROR: Job failed: failed to pull image "registry.example.com/app:latst"
with specified policies [always]: Error response from daemon:
manifest for registry.example.com/app:latst not found: manifest unknown
```

**Likely causes**
- **Wrong image name or tag**: A typo in the repository or tag (`latst` for `latest`), or a tag never pushed, yields "manifest unknown"/"not found".
- **Registry rate limit**: Anonymous Docker Hub pulls are rate-limited ("toomanyrequests"). Under load the pull is throttled and fails transiently.

**Durable fix**

*Pin a correct, existing tag*

Use a tag you know exists in the registry; verify with a manual pull.

.gitlab-ci.yml:
```
image: registry.example.com/app:1.4.2
```

*Beat rate limits with authenticated/mirrored pulls*

1. Authenticate pulls so they use a higher rate limit.
2. Use a pull-through registry mirror for popular base images.
3. Retry the job; transient rate-limit/network pull failures usually clear.

> If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry transient image-pull failures so a single rate-limited pull does not fail the run.

**Prevent recurrence.** Pin image tags and verify they exist before merging.

Use authenticated pulls or a mirror to avoid rate limits.

Configure registry credentials for any private base image.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-runner-failed-to-pull-image

### GitLab "Preparation failed: Docker executor" Errors
<!-- slug: gitlab-ci-runner-docker-executor-prep-failed -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-runner-docker-executor-prep-failed

**Symptom.** The job fails early with "Preparation failed" naming a Docker-executor problem (cannot create container, volume mount error, daemon unreachable). No script output appears; it is often intermittent.

gitlab-ci:
```
ERROR: Preparation failed: Cannot connect to the Docker daemon at unix:///var/run/docker.sock
# or
ERROR: Preparation failed: error during connect: failed to create container
```

**Likely causes**
- **Host Docker daemon unreachable**: The runner's Docker executor talks to a host daemon. If that daemon is down, restarting, or its socket path is wrong, preparation fails before the job starts.
- **Container/volume creation error**: A transient failure creating the container or mounting a configured volume (full disk, bad mount path, image not yet pulled) fails the prepare stage.

**Durable fix**

*Check the host Docker daemon*

Runner host:
```
sudo systemctl status docker
sudo systemctl restart docker
docker info   # confirm the daemon answers
```

*Fix runner volume/config and retry*

1. Verify the executor's configured volumes and socket path in `config.toml`.
2. Ensure the host has free disk so containers can be created.
3. Add `retry: when: runner_system_failure` for momentary prepare failures.

> If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry these transient executor-preparation failures so they do not fail the run.

**Prevent recurrence.** Run the host Docker daemon under systemd so it restarts on crash.

Keep runner disk healthy so container creation does not fail.

Add `retry: when: runner_system_failure` for flaky executor hosts.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-runner-docker-executor-prep-failed

### GitLab "No active runners online" After Registration
<!-- slug: gitlab-ci-no-active-runners-online -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-no-active-runners-online

**Symptom.** The Runners page lists the runner but marks it inactive/offline, and jobs queue without being picked up. Unlike a tag mismatch, the runner itself is simply not contacting GitLab.

gitlab-ci:
```
Runners page: "No active runners online"
gitlab-runner: ERROR: Checking for jobs... failed  runner=AbC123 status=couldn't execute POST against https://gitlab.com/api/v4/jobs/request: dial tcp: i/o timeout
```

**Likely causes**
- **Runner service not running**: The `gitlab-runner` daemon is stopped or crashed, so it never long-polls for jobs and stays offline.
- **Cannot reach the GitLab URL**: A firewall, proxy, or wrong `url`/CA in `config.toml` blocks the runner from reaching GitLab's API, so registration succeeded but polling fails.

**Durable fix**

*Verify and restart the runner*

Runner host:
```
sudo gitlab-runner status
gitlab-runner verify --delete   # prune dead registrations
sudo systemctl restart gitlab-runner
sudo gitlab-runner run --debug   # watch it poll
```

*Confirm connectivity and config*

1. Check `config.toml` has the correct `url` and token.
2. From the host, `curl -I https://gitlab.example.com` to prove network/TLS reachability.
3. If behind a proxy, set the proxy env vars for the runner service.

> Transient DNS/network blips clear once connectivity returns. If you run on GitHub Actions, self-healing managed runners such as Latchkey keep capacity online and auto-retry so queued jobs drain without manual intervention.

**Prevent recurrence.** Run the runner under systemd so it restarts on crash.

Monitor the runner's last-contact time and alert on staleness.

Keep the runner's CA bundle and proxy config current.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-no-active-runners-online

### GitLab "Job failed (system failure): lost connection to runner"
<!-- slug: gitlab-ci-runner-lost-connection-system-failure -->
Area: gitlab-ci · class: network · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-runner-lost-connection-system-failure

**Symptom.** A previously-progressing job ends with a system failure noting the runner connection was lost. The log cuts off abruptly; re-running on a healthy runner usually succeeds.

gitlab-ci:
```
ERROR: Job failed (system failure): aborted: terminated
# or
WARNING: Job failed: failed to update job: couldn't execute PUT ... connection reset by peer
```

**Likely causes**
- **Runner crashed or was scaled down**: An autoscaled or spot runner removed while the job ran, or a crashed runner process, severs the connection and aborts the job.
- **Network drop between runner and GitLab**: A transient network failure stops the runner from updating the job, so the coordinator declares the connection lost.

**Durable fix**

*Retry on runner system failure*

Let GitLab automatically re-run jobs aborted by a lost runner.

.gitlab-ci.yml:
```
default:
  retry:
    max: 2
    when:
      - runner_system_failure
```

> This is a transient infrastructure class. If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry jobs interrupted by a lost or reclaimed runner.

*Stabilize the runner fleet*

1. For autoscaled/spot runners, use graceful draining so jobs are not killed mid-run.
2. Run runners under systemd so a crashed process restarts.
3. Investigate network stability between the runner host and GitLab.

**Prevent recurrence.** Add `retry: when: runner_system_failure` for autoscaled fleets.

Drain spot/autoscaled runners gracefully before termination.

Monitor runner host and network stability.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-runner-lost-connection-system-failure

### CircleCI "Cannot pull image" / Authentication Required
<!-- slug: circleci-cannot-pull-image-authentication-required -->
Area: circleci · class: network · Source: https://latchkey.dev/learn/circleci/circleci-cannot-pull-image-authentication-required

**Symptom.** The job fails during "Spin up environment" / image pull with "unauthorized: authentication required" or "pull access denied". Public images work; the private one is rejected.

circleci:
```
Error response from daemon: pull access denied for myorg/app,
repository does not exist or may require 'docker login':
denied: requested access to the resource is denied
```

**Likely causes**
- **No auth block on the image**: The `docker:` image entry has no `auth:`, so CircleCI pulls anonymously and the private registry denies it.
- **Wrong, expired, or unattached credentials**: The username/token env vars are missing, misspelled, or live in a context that was never attached to the job.
- **Docker Hub anonymous rate limit**: Even public images hit Docker Hub's anonymous pull limit and return an auth-style error; authenticating raises the limit.

**Durable fix**

*Add auth to the private image*

.circleci/config.yml:
```
jobs:
  build:
    docker:
      - image: myorg/app:latest
        auth:
          username: ${DOCKERHUB_USER}
          password: ${DOCKERHUB_PASS}
    steps: [checkout, { run: ./build.sh }]
```

*Provide credentials via a context*

1. Store the registry user/token in an org context.
2. Attach that context to the job in the workflow.
3. Authenticate Docker Hub pulls to dodge anonymous rate limits.

> Rate-limit and registry blips are transient. If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry transient image-pull failures.

**Prevent recurrence.** Always add an `auth:` block for private registry images.

Keep registry credentials in a shared context, scoped to pull.

Authenticate Docker Hub pulls to avoid anonymous rate limits.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-cannot-pull-image-authentication-required

### CircleCI "Spin up environment: failed"
<!-- slug: circleci-spin-up-environment-failed -->
Area: circleci · class: network · Source: https://latchkey.dev/learn/circleci/circleci-spin-up-environment-failed

**Symptom.** The job fails on the "Spin up environment" step before any of your steps run. The message may reference an image pull, a provisioning error, or simply "failed". It is often intermittent.

circleci:
```
Spin up environment
Error response from daemon: ... failed to spin up environment
# or
Error: failed to provision executor (transient infrastructure error)
```

**Likely causes**
- **Image pull failure during provisioning**: A bad image tag, missing registry auth, or a rate-limited pull stops the environment from coming up.
- **Transient infrastructure or capacity issue**: A momentary platform-side provisioning failure or capacity constraint for the requested resource class fails spin-up. These usually clear on retry.

**Durable fix**

*Rule out image and auth problems*

1. Confirm the `docker`/`machine` image tag exists and is spelled correctly.
2. Add an `auth:` block or context for private images.
3. Validate the resource class is available for your plan.

*Retry transient provisioning failures*

When spin-up fails for infrastructure reasons, a re-run typically succeeds.

> This is a transient infrastructure class. If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry jobs whose environment fails to provision, so a one-off spin-up failure does not fail the run.

**Prevent recurrence.** Pin valid image tags and provide registry auth up front.

Use resource classes available on your plan.

Add retry-on-failure for jobs prone to transient spin-up issues.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-spin-up-environment-failed

### Go "go: downloading go1.X" Toolchain Fetch Failures in CI
<!-- slug: go-toolchain-download-failed -->
Area: go · class: network · Source: https://latchkey.dev/learn/go/go-toolchain-download-failed

**Symptom.** A command prints `go: downloading go1.23 (linux/amd64)` and then fails with an `i/o timeout`, `connection reset`, or `5xx` while pulling the toolchain. Re-running the job usually succeeds, the hallmark of a transient network failure.

go output:
```
go: downloading go1.23 (linux/amd64)
go: download go1.23: golang.org/toolchain@v0.0.1-go1.23.linux-amd64:
	reading https://proxy.golang.org/.../@v/....zip: dial tcp: i/o timeout
```

**Likely causes**
- **Transient network failure fetching the toolchain**: The toolchain zip is downloaded through the module proxy. A brief connectivity blip or an overloaded proxy makes that fetch time out or reset.
- **A newer toolchain required but not preinstalled**: go.mod (or a dependency) requires a Go version newer than the runner ships, so every job triggers an on-demand download that depends on the network.

**Durable fix**

*Preinstall the required toolchain*

Install the exact Go version your module needs so no on-demand download is required at build time.

.github/workflows/ci.yml:
```
- uses: actions/setup-go@v5
  with:
    go-version: '1.23'
```

*Retry the transient download*

Because the failure is a network blip, a bounded retry usually clears it.

Terminal:
```
for i in 1 2 3; do go build ./... && break; sleep 5; done
```

> Retry only transient fetch failures. If the toolchain genuinely cannot be reached (air-gapped runner), preinstall it instead.

*Cache the downloaded toolchain*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/go/pkg/mod/golang.org/toolchain
    key: go-toolchain-${{ hashFiles('go.mod') }}
```

**Prevent recurrence.** Preinstall the toolchain your go.mod requires with `actions/setup-go`.

Cache the toolchain download so re-fetches are rare.

Keep the runner Go version aligned with your `go`/`toolchain` directives.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-toolchain-download-failed

### Go Checksum Database Errors, Fix sum.golang.org Failures in CI
<!-- slug: go-sumdb-verification-failed -->
Area: go · class: network · Source: https://latchkey.dev/learn/go/go-sumdb-verification-failed

**Symptom.** A fetch fails with `verifying <module>@<version>: <path>: reading https://sum.golang.org/...: 404 Not Found` or a timeout. Public modules verify fine; the failure is on a private path or an intermittent network blip.

go output:
```
verifying github.com/yourorg/internal@v1.2.0/go.mod:
	github.com/yourorg/internal@v1.2.0/go.mod: reading
	https://sum.golang.org/lookup/github.com/yourorg/internal@v1.2.0: 404 Not Found
```

**Likely causes**
- **A private module sent to the public sum DB**: Without `GONOSUMCHECK`/`GONOSUMDB`/`GOPRIVATE` covering it, Go asks sum.golang.org to verify a private module it cannot see, and gets a 404.
- **Transient failure reaching the sum database**: A brief network or DNS issue reaching sum.golang.org surfaces as a verification failure that clears on retry.

**Durable fix**

*Exclude private modules from the sum database*

Mark internal paths private so Go skips both the public proxy and the checksum database for them.

Terminal:
```
export GOPRIVATE=github.com/yourorg/*
# GOPRIVATE implies GONOSUMCHECK + GONOSUMDB for those paths
go mod download
```

*Set GONOSUMDB / GONOSUMCHECK explicitly*

When you need finer control than GOPRIVATE, name the paths to skip in the sum DB directly.

Terminal:
```
export GONOSUMDB=github.com/yourorg/*
export GOFLAGS=-mod=mod
```

> Only skip the sum DB for modules you trust and control. Disabling verification for public modules removes a real tamper check.

*Retry a transient sum-DB failure*

A genuine 404 for a private path will not fix itself, but an intermittent network error reaching sum.golang.org usually clears on a second attempt.

> Retry only when the failure looks transient. A reproducible 404 means the path needs GOPRIVATE/GONOSUMDB, not a retry.

**Prevent recurrence.** Set `GOPRIVATE` for every internal module path.

Keep `GONOSUMDB`/`GONOSUMCHECK` aligned with your private paths.

Cache the module cache so sum-DB lookups happen less often.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-sumdb-verification-failed

### Go "dial tcp: lookup proxy.golang.org: no such host", Fix DNS in CI
<!-- slug: go-dial-tcp-lookup-proxy-no-such-host -->
Area: go · class: network · Source: https://latchkey.dev/learn/go/go-dial-tcp-lookup-proxy-no-such-host

**Symptom.** A `go mod download` or build fails with `dial tcp: lookup proxy.golang.org: no such host`. It can be transient (a DNS hiccup that clears on retry) or persistent (a locked-down runner with no route to the public proxy).

go output:
```
go: github.com/example/lib@v1.4.0: reading
https://proxy.golang.org/github.com/example/lib/@v/v1.4.0.info:
dial tcp: lookup proxy.golang.org: no such host
```

**Likely causes**
- **Transient DNS resolution failure**: A brief DNS outage or an overloaded resolver makes the proxy hostname fail to resolve for a single attempt, then succeed on retry.
- **A runner with no outbound DNS to the public proxy**: A sandboxed or air-gapped runner cannot resolve external names, so every fetch through the public proxy fails until an internal mirror or DNS is provided.
- **A network policy blocking the lookup**: An egress firewall or proxy that blocks DNS for golang.org domains turns every public-proxy fetch into a no-such-host error.

**Durable fix**

*Retry a transient DNS failure*

A momentary resolver blip usually clears on a second attempt.

Terminal:
```
for i in 1 2 3; do go mod download && break; sleep 5; done
```

> Retry only when the failure looks transient. A runner with no DNS route to the proxy will fail every time, point it at a reachable mirror instead.

*Point GOPROXY at a reachable mirror*

On a locked-down runner, route module fetches through an internal proxy whose hostname does resolve.

Terminal:
```
export GOPROXY=https://goproxy.internal.example.com,direct
go mod download
```

*Serve modules from a warm cache*

Caching the module cache between runs means most fetches never hit DNS at all.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/go/pkg/mod
    key: go-${{ hashFiles('go.sum') }}
```

**Prevent recurrence.** Cache `~/go/pkg/mod` so most builds skip the proxy entirely.

Provide an internal GOPROXY mirror for sandboxed runners.

Allow DNS/egress for the proxy domains your pipeline depends on.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-dial-tcp-lookup-proxy-no-such-host

### Go "verifying ...: 404 Not Found", Fix GONOSUMDB / GOFLAGS in CI
<!-- slug: go-sumdb-404-gonosumcheck -->
Area: go · class: network · Source: https://latchkey.dev/learn/go/go-sumdb-404-gonosumcheck

**Symptom.** A fetch through an internal mirror fails at `verifying <module>@<version>: ... 404 Not Found`. The module downloads, but the public sum DB lookup 404s because it has never seen that module path.

go output:
```
verifying github.com/org/lib@v1.2.0: github.com/org/lib@v1.2.0:
reading https://sum.golang.org/lookup/github.com/org/lib@v1.2.0:
404 Not Found
```

**Likely causes**
- **A mirror-only module the public sum DB does not know**: A module served exclusively by an internal proxy/mirror was never published publicly, so sum.golang.org returns 404 when Go tries to verify it.
- **Transient failure reaching the sum DB**: An intermittent network or DNS issue reaching sum.golang.org can surface as a verification failure that clears on retry.

**Durable fix**

*Scope the module out of the public sum DB*

Name the paths whose checksums should not be looked up publicly so Go trusts the mirror instead.

Terminal:
```
export GONOSUMDB=github.com/org/*
# or skip the sum DB entirely for internal builds
export GOFLAGS=-mod=mod GONOSUMCHECK=1
```

> GONOSUMCHECK / GONOSUMDB disable the tamper check for the named paths, only use them for modules you trust and serve yourself.

*Point GOSUMDB at off for mirror-served builds*

When every module comes from a trusted internal mirror, turn the public sum DB off for the job.

Terminal:
```
export GOSUMDB=off
go mod download
```

*Retry a transient sum-DB failure*

A genuine 404 for a mirror-only path will not fix itself, but an intermittent network error reaching the sum DB usually clears on a second attempt.

> Retry only when the failure looks transient. A reproducible 404 means the path needs GONOSUMDB/GOSUMDB=off, not a retry.

**Prevent recurrence.** Set `GONOSUMDB`/`GOSUMDB=off` for modules served only by an internal mirror.

Keep public modules on the public sum DB so the tamper check stays intact.

Cache the module cache so sum-DB lookups happen less often.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-sumdb-404-gonosumcheck

### Go GOTOOLCHAIN "toolchain not available", Fix Auto Downloads in CI
<!-- slug: go-gotoolchain-auto-disabled-download -->
Area: go · class: network · Source: https://latchkey.dev/learn/go/go-gotoolchain-auto-disabled-download

**Symptom.** A command fails with `go: toolchain go1.23 not available` or `cannot download toolchain: GOPROXY=off`. It is either a transient fetch failure (clears on retry) or a configuration that blocks the download entirely (no retry will help).

go output:
```
go: toolchain go1.23 required by go.mod, but GOTOOLCHAIN=local
# or, with the proxy disabled:
go: download toolchain: GOPROXY list is not the empty string but contains no entries
```

**Likely causes**
- **GOTOOLCHAIN=local or GOPROXY=off blocks the download**: A pinned `local` toolchain or a disabled proxy means Go cannot fetch the newer toolchain go.mod requires, so it fails deterministically.
- **Transient failure fetching the toolchain**: When `auto` is allowed, the toolchain still comes over the network; a brief proxy or DNS blip can make that fetch fail and then succeed on retry.

**Durable fix**

*Preinstall the required toolchain*

On air-gapped or proxy-off runners, install the exact Go version so no download is needed.

.github/workflows/ci.yml:
```
- uses: actions/setup-go@v5
  with:
    go-version: '1.23'
```

*Allow the auto-download and retry transient failures*

Terminal:
```
export GOTOOLCHAIN=auto
for i in 1 2 3; do go build ./... && break; sleep 5; done
```

> Retry only helps a transient fetch. If `GOTOOLCHAIN=local` or `GOPROXY=off` is blocking the download, preinstall the toolchain instead.

*Cache the downloaded toolchain*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/go/pkg/mod/golang.org/toolchain
    key: go-toolchain-${{ hashFiles('go.mod') }}
```

**Prevent recurrence.** Preinstall the toolchain on air-gapped or proxy-off runners.

Leave `GOTOOLCHAIN=auto` and a reachable `GOPROXY` for on-demand fetches.

Cache the toolchain download so re-fetches are rare.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-gotoolchain-auto-disabled-download

### Go GOPROXY "410 Gone" / "reading ... 404", Fix Proxy Fetch Errors
<!-- slug: go-goproxy-410-gone -->
Area: go · class: network · Source: https://latchkey.dev/learn/go/go-goproxy-410-gone

**Symptom.** A module fetch fails with `reading https://proxy.golang.org/.../@v/vX.Y.Z.info: 410 Gone` or a 404. It can be deterministic (a genuinely missing version) or transient (a proxy hiccup that clears on retry).

go output:
```
go: github.com/example/lib@v1.9.9: reading
https://proxy.golang.org/github.com/example/lib/@v/v1.9.9.info: 410 Gone
	server response: not found: ... invalid version: unknown revision v1.9.9
```

**Likely causes**
- **The version does not exist on the proxy**: A tag was deleted upstream, never published, or mistyped. The public proxy returns 410/404 because it has nothing to serve for that exact version.
- **A private module routed through the public proxy**: Without `GOPRIVATE`/`GONOSUMDB`, Go asks proxy.golang.org for a private repo it cannot see, and gets a not-found.
- **Transient proxy or network failure**: An intermittent proxy error or DNS blip can surface as a fetch failure that succeeds on retry.

**Durable fix**

*Verify the version exists and is spelled right*

Terminal:
```
go list -m -versions github.com/example/lib
# then pin a version that actually exists
go get github.com/example/lib@v1.9.0
```

*Exclude private modules from the public proxy*

Tell Go which paths are private so it bypasses the proxy and checksum database for them.

Terminal:
```
export GOPRIVATE=github.com/yourorg/*
# or route everything direct
export GOFLAGS=-mod=mod GOPROXY=direct
```

*Retry transient proxy failures*

A genuine 410 for a missing version will not fix itself, but an intermittent proxy/network error usually clears on a second attempt.

> Retry only when the failure looks transient. A reproducible 410 for a specific version means that version is gone, pin a different one instead.

**Prevent recurrence.** Pin to versions that exist and are not force-pushable.

Set `GOPRIVATE` for internal modules so they skip the public proxy.

Cache the module download cache so CI re-fetches less from the proxy.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-goproxy-410-gone

### Go Module Download Timeout, Fix GOPROXY 5xx / i/o timeout in CI
<!-- slug: go-proxy-download-timeout -->
Area: go · class: network · Source: https://latchkey.dev/learn/go/go-proxy-download-timeout

**Symptom.** A `go mod download` or build fails part way through fetching a module with an `i/o timeout`, `connection reset by peer`, or a `5xx` from the proxy. Re-running the job usually works unchanged, the hallmark of a transient network issue.

go output:
```
go: github.com/example/lib@v1.4.0: reading
https://proxy.golang.org/github.com/example/lib/@v/v1.4.0.zip:
dial tcp: lookup proxy.golang.org: i/o timeout
```

**Likely causes**
- **Transient proxy or network failure**: A brief connectivity blip, DNS hiccup, or an overloaded proxy causes the download to time out or reset. Nothing is wrong with your modules.
- **Large module zips over a slow link**: Big module archives on a congested runner network can exceed the default timeouts, especially when the cache is cold.

**Durable fix**

*Cache the module download cache*

Caching the module cache between runs means most modules are already local, so a flaky proxy matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/go/pkg/mod
      ~/.cache/go-build
    key: go-${{ hashFiles('go.sum') }}
```

*Retry the download with a bounded loop*

Because the failure is transient, a short retry usually clears it.

Terminal:
```
for i in 1 2 3; do go mod download && break; sleep 5; done
```

*Use a closer or internal proxy*

1. Point GOPROXY at a geographically closer mirror or an internal pull-through cache (e.g. Athens).
2. Set `GOPROXY=https://proxy.example.com,direct` so a private fallback exists.
3. Pin go.sum so the set of downloads is stable and cacheable.

**Prevent recurrence.** Cache `~/go/pkg/mod` keyed on `go.sum`.

Run an internal module proxy for high-volume pipelines.

Pin versions so downloads are deterministic and reusable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-proxy-download-timeout

### Pulumi "no resource plugin found", Install the Provider Plugin
<!-- slug: pulumi-no-resource-plugin-found -->
Area: iac-deploy · class: network · Source: https://latchkey.dev/learn/iac-deploy/pulumi-no-resource-plugin-found

**Symptom.** `pulumi preview`/`up` aborts with `no resource plugin "<name>" found`, naming the provider and a version. When the auto-download from the plugin registry timed out, re-running often succeeds, the signature of a transient fetch rather than a real version mismatch.

pulumi output:
```
error: no resource plugin 'aws' found in the workspace or on your $PATH,
install the plugin using `pulumi plugin install resource aws v6.40.0`
    error downloading provider: failed to download plugin: connection reset
```

**Likely causes**
- **Plugin not installed on the runner**: A fresh CI runner has no plugin cache. If the program’s SDK version is not satisfied by a pre-installed plugin, Pulumi must download it, and that step may be missing from the workflow.
- **Auto-download failed transiently**: Pulumi tries to fetch the plugin from its registry. A network blip, reset, or registry slowness makes the download fail, which clears on retry.

**Durable fix**

*Install the exact plugin version before previewing*

Install the provider plugin matching your SDK so the program has it locally and no download races the build.

Terminal:
```
pulumi plugin install resource aws v6.40.0
pulumi preview --stack org/proj/dev
```

*Cache plugins and retry the fetch*

1. Cache `~/.pulumi/plugins` keyed on your lockfile so plugins persist between runs.
2. Keep the provider SDK version pinned so the required plugin version is stable.
3. If a download failed mid-fetch, re-run, a transient registry error usually clears.

**Prevent recurrence.** Pin provider SDK versions so the required plugin version is deterministic.

Cache `~/.pulumi/plugins` keyed on the dependency lockfile.

Run `pulumi plugin install` explicitly rather than relying on lazy auto-download.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/iac-deploy/pulumi-no-resource-plugin-found

### Ansible "ansible-galaxy install" Fails to Fetch Roles in CI
<!-- slug: ansible-galaxy-install-failed -->
Area: iac-deploy · class: network · Source: https://latchkey.dev/learn/iac-deploy/ansible-galaxy-install-failed

**Symptom.** `ansible-galaxy install -r requirements.yml` exits non-zero while fetching. A genuine 404 (bad name) fails identically every run; a network/registry error fails this run but succeeds on retry, distinguishing the two is the key.

ansible-galaxy output:
```
ERROR! - sample.role was NOT installed successfully:
failed to download the file: HTTP Error 503: Service Unavailable
ERROR! Failed to get data from the API server
```

**Likely causes**
- **Wrong name, source, or requirements path**: A misspelled `namespace.role`, a private Git source without credentials, or pointing `-r` at a file that does not exist yields a deterministic failure (often 404).
- **Transient Galaxy or Git source error**: A 5xx from the Galaxy API, a reset to a Git host, or a slow mirror makes the download fail for this run only. Re-running typically succeeds.

**Durable fix**

*Pin requirements and retry transient fetches*

Install from a versioned requirements file; for flaky networks, retry the install step.

requirements.yml:
```
# requirements.yml
roles:
  - name: geerlingguy.docker
    version: "7.4.1"
collections:
  - name: community.docker
    version: "3.10.4"
```

*Verify the name and source for hard failures*

1. Confirm the exact `namespace.name` exists on Galaxy (a 404 is not transient, fix the name).
2. For private Git sources, supply credentials and use the `src: git+https://...` form.
3. Point `-r` at the correct requirements path and re-run.

**Prevent recurrence.** Pin role and collection versions in `requirements.yml`.

Cache the Galaxy install path keyed on the requirements file.

Add a retry around `ansible-galaxy install` for transient registry errors.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/iac-deploy/ansible-galaxy-install-failed

### CDK "Failed to publish asset", Fix Asset Upload in CI
<!-- slug: cdk-asset-publishing-failed -->
Area: iac-deploy · class: network · Source: https://latchkey.dev/learn/iac-deploy/cdk-asset-publishing-failed

**Symptom.** `cdk deploy` reaches the asset-publishing phase and fails with `Failed to publish asset`. A permissions/missing-bucket cause fails identically each run; a network/throttling cause during the upload often succeeds on retry.

cdk output:
```
Failed to publish asset 4f3c...:current_account-us-east-1
❌  MyStack failed: Error: Failed to publish one or more assets.
  AccessDenied: Access Denied (Service: S3, Status Code: 403)
```

**Likely causes**
- **Publish role lacks bucket/ECR access**: The deploy identity cannot write to the bootstrap asset bucket or push to the ECR repo, a missing `s3:PutObject`/`ecr` permission, or a bucket policy/KMS key that denies it.
- **Transient upload or throttling error**: A reset connection, an S3/ECR throttle, or a flaky network during a large asset upload fails the publish for this run only and clears on retry.

**Durable fix**

*Grant publish access, then re-deploy*

1. Confirm the deploy role can assume the CDK file/image publishing roles created by bootstrap.
2. Ensure write access to the bootstrap S3 bucket and ECR repo (and decrypt on the bootstrap KMS key).
3. Re-run, if the failure was a transient upload error, the retry publishes cleanly.

*Verify the bootstrap stack exists and is current*

A missing or stale bootstrap means there is no bucket/repo to publish to. Re-bootstrap the account/region.

Terminal:
```
cdk bootstrap aws://123456789012/us-east-1
cdk deploy MyStack --require-approval never
```

**Prevent recurrence.** Bootstrap the account/region so the asset bucket and ECR repo exist.

Grant the deploy identity the publish-role and KMS permissions CDK needs.

Retry the deploy on transient publish failures rather than treating them as fatal.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/iac-deploy/cdk-asset-publishing-failed

### Ansible "UNREACHABLE! Failed to connect to the host via ssh"
<!-- slug: ansible-unreachable-ssh-connection -->
Area: iac-deploy · class: network · Source: https://latchkey.dev/learn/iac-deploy/ansible-unreachable-ssh-connection

**Symptom.** A play aborts at the gathering-facts or first-task stage with `UNREACHABLE!` and an SSH error. When the cause is a timed-out or reset connection, re-running often succeeds, which is the signature of a transient network problem rather than a config error.

ansible output:
```
fatal: [web01]: UNREACHABLE! => {"changed": false, "msg": "Failed to connect to
the host via ssh: ssh: connect to host 10.0.3.21 port 22: Connection timed out",
"unreachable": true}
```

**Likely causes**
- **Transient network or host-not-yet-ready**: A freshly provisioned instance may not have SSH up yet, or a brief network blip drops the connection. Timeouts and resets here are usually transient and clear on retry.
- **DNS, security group, or host-key issue**: The hostname does not resolve, a firewall/security group blocks port 22, or strict host-key checking rejects an unknown key, each presents as UNREACHABLE.

**Durable fix**

*Add connection retries and wait for SSH*

Wait for the port to come up before running the play, and let Ansible retry the transport.

playbook / ansible.cfg:
```
- name: Wait for SSH
  ansible.builtin.wait_for_connection:
    timeout: 120
# ansible.cfg
[ssh_connection]
retries = 3
```

*Fix reachability and host-key handling*

1. Confirm the host resolves and port 22 is open from the runner (`nc -vz host 22`).
2. For ephemeral hosts in CI, set `ANSIBLE_HOST_KEY_CHECKING=False` or pre-seed `known_hosts`.
3. Check the security group / firewall allows the runner’s egress IP.

**Prevent recurrence.** Use `wait_for_connection` before the first real task on freshly booted hosts.

Set sane SSH `retries` and `timeout` in `ansible.cfg` for flaky networks.

Manage `known_hosts` deliberately instead of disabling host-key checking in production.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/iac-deploy/ansible-unreachable-ssh-connection

### AWS CLI "ExpiredToken", Fix Expired Session Credentials in CI
<!-- slug: aws-cli-expired-token -->
Area: iac-deploy · class: network · Source: https://latchkey.dev/learn/iac-deploy/aws-cli-expired-token

**Symptom.** A job that started fine begins failing partway through with `ExpiredToken`, typically after a long step. Re-running the job (which re-assumes the role) succeeds, marking this as a renewable, time-based failure rather than a permission problem.

Terminal:
```
An error occurred (ExpiredToken) when calling the UploadPart operation:
The provided token has expired.
```

**Likely causes**
- **Session shorter than the job**: OIDC/STS sessions have a max duration (often 1 hour). A deploy that runs longer than the session has its credentials expire mid-flight.
- **Credentials assumed too early**: If the role is assumed at the start of a long pipeline and used much later, the remaining lifetime may be too short by the time the AWS call runs.

**Durable fix**

*Re-assume the role close to the AWS work*

Refresh credentials right before the long step, and raise the session duration if the role allows it.

.github/workflows/deploy.yml:
```
- uses: aws-actions/configure-aws-credentials@v4
  with:
    role-to-assume: arn:aws:iam::1234567890:role/ci-deploy
    aws-region: us-east-1
    role-duration-seconds: 3600
- run: ./long-deploy.sh   # runs immediately after credentials refresh
```

*Shorten or split the long step*

1. Break a multi-hour deploy into stages so no single step outlives the session.
2. Ensure the role’s `MaxSessionDuration` is high enough for the longest step.
3. Re-run the job to refresh, `ExpiredToken` is transient and clears on a fresh assume.

**Prevent recurrence.** Assume the role immediately before the AWS-heavy step, not at job start.

Set `role-duration-seconds` to comfortably exceed the longest step.

Split very long deploys so they fit inside one session.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/iac-deploy/aws-cli-expired-token

### CI "Could not resolve host" (DNS Failure)
<!-- slug: could-not-resolve-host-dns-in-ci -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/could-not-resolve-host-dns-in-ci

**Symptom.** A clone, install, or curl fails with `Could not resolve host: <host>`. Re-running the same job, unchanged, usually succeeds, the signature of a transient resolution blip.

shell:
```
fatal: unable to access 'https://github.com/org/repo.git/': Could not resolve host: github.com
```

**Likely causes**
- **Transient DNS resolution failure**: A momentary DNS timeout or resolver hiccup on the runner network breaks the lookup; the host itself is fine.
- **A genuinely wrong or private hostname**: A typo or an internal-only host that the runner cannot resolve fails every time, not just once.

**Durable fix**

*Retry the network step*

Wrap flaky network calls in a bounded retry so a single DNS blip does not fail the build.

shell:
```
for i in 1 2 3; do
  curl -fsSL https://example.com/install.sh && break
  sleep $((i*5))
done
```

*Confirm the host and resolver*

1. Verify the hostname is correct and publicly resolvable.
2. Test resolution directly (`getent hosts <host>` / `nslookup <host>`).
3. For private hosts, ensure the runner has the right DNS/VPC config.

**Prevent recurrence.** Add retries around network-dependent steps.

Pin dependencies/mirrors to reduce lookups.

On managed runners, transient DNS blips are detected and the job is automatically retried, so a one-off failure does not break the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/could-not-resolve-host-dns-in-ci

### CI "Connection timed out" (ETIMEDOUT) Downloading
<!-- slug: connection-timed-out-downloading-ci -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/connection-timed-out-downloading-ci

**Symptom.** A download or API call fails with `ETIMEDOUT` / `Connection timed out` after a hang. Re-running the unchanged job usually succeeds, the hallmark of a transient blip.

shell:
```
npm error code ETIMEDOUT
npm error network request to https://registry.npmjs.org/... failed, reason: connect ETIMEDOUT 104.16.0.35:443
```

**Likely causes**
- **Transient network congestion or packet loss**: A momentary stall between the runner and the remote host keeps the connection from completing in time.
- **A slow or overloaded upstream**: A registry or mirror under load may not answer within the client timeout.

**Durable fix**

*Retry with backoff and a sane timeout*

Bounded retries absorb a transient stall.

shell:
```
npm config set fetch-retries 5
npm config set fetch-retry-maxtimeout 120000
npm ci
```

*Reduce exposure to the slow path*

1. Cache dependencies so fewer downloads are needed.
2. Use a closer/faster mirror where available.
3. Pin versions to avoid extra metadata round-trips.

**Prevent recurrence.** Configure client retries for network fetches.

Cache dependencies between runs.

On managed runners, transient timeouts are detected and the job is automatically retried, so a one-off stall does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/connection-timed-out-downloading-ci

### CI "Temporary failure in name resolution" (EAI_AGAIN)
<!-- slug: temporary-failure-in-name-resolution-ci -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/temporary-failure-in-name-resolution-ci

**Symptom.** A step fails with `Temporary failure in name resolution` or `getaddrinfo EAI_AGAIN <host>`. Re-running the same job typically succeeds without any change.

shell:
```
curl: (6) Could not resolve host: registry.example.com
Temporary failure in name resolution
```

**Likely causes**
- **The DNS resolver was momentarily unavailable**: A transient resolver timeout returns EAI_AGAIN; a retry a moment later resolves fine.
- **Network not fully up yet**: Very early in a job or container start, networking/DNS may not be ready, causing a brief EAI_AGAIN window.

**Durable fix**

*Retry the resolution-dependent step*

A short backoff loop absorbs the transient resolver failure.

shell:
```
for i in 1 2 3 4 5; do
  getent hosts registry.example.com && break
  sleep 3
done
```

*Stabilize resolution*

1. Ensure networking is up before the first lookup.
2. Verify resolver config (`/etc/resolv.conf`).
3. Use a reliable upstream resolver if you control the runner.

**Prevent recurrence.** Add retries around the first network calls in a job.

Avoid lookups before the network is ready.

On managed runners, EAI_AGAIN-class blips are detected and the job is automatically retried, so a one-off failure does not break the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/temporary-failure-in-name-resolution-ci

### CI "TLS handshake timeout" Reaching a Registry
<!-- slug: tls-handshake-timeout-in-ci -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/tls-handshake-timeout-in-ci

**Symptom.** A pull, push, or HTTPS request fails with `net/http: TLS handshake timeout`. Re-running the same job usually succeeds, indicating a transient blip.

shell:
```
Error response from daemon: Get "https://registry-1.docker.io/v2/": net/http: TLS handshake timeout
```

**Likely causes**
- **Transient network stall during the handshake**: Packet loss or congestion stops the TLS exchange from completing within the client timeout.
- **An overloaded or rate-limited endpoint**: A registry under load may accept the TCP connection but lag on the handshake.

**Durable fix**

*Retry the secure request*

Bounded retries cover a transient handshake stall.

shell:
```
for i in 1 2 3; do
  docker pull alpine:3 && break
  sleep $((i*10))
done
```

*Reduce load on the endpoint*

1. Authenticate to registries to lift anonymous rate limits.
2. Use a pull-through cache/mirror to cut direct hits.
3. Pin and cache images to reduce handshakes.

**Prevent recurrence.** Retry registry/HTTPS calls in CI.

Authenticate to avoid anonymous throttling.

On managed runners, transient TLS-handshake timeouts are detected and the job is automatically retried, so a one-off blip does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/tls-handshake-timeout-in-ci

### CI "Connection reset by peer" (ECONNRESET)
<!-- slug: connection-reset-by-peer-econnreset-ci -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/connection-reset-by-peer-econnreset-ci

**Symptom.** A network step fails with `Connection reset by peer`, `ECONNRESET`, or `socket hang up`. Re-running the unchanged job usually succeeds.

shell:
```
npm error code ECONNRESET
npm error network request to https://registry.npmjs.org/lodash failed, reason: read ECONNRESET
```

**Likely causes**
- **The upstream dropped the connection**: A load balancer or server reset an in-flight connection, often under load or during a brief restart.
- **Transient network instability**: Packet loss or a brief path change can surface as a reset on the runner side.

**Durable fix**

*Retry the interrupted transfer*

Retries absorb a one-off reset.

shell:
```
npm config set fetch-retries 5
npm ci
# or for git
git config --global http.lowSpeedLimit 1000
git config --global http.lowSpeedTime 30
```

*Reduce stress on the connection*

1. Lower download concurrency to ease pressure on the upstream.
2. Use a mirror/cache to shorten the path.
3. Authenticate to avoid throttling-induced resets.

**Prevent recurrence.** Configure retries for network operations.

Cache dependencies to reduce remote hits.

On managed runners, transient connection resets are detected and the job is automatically retried, so a one-off reset does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/connection-reset-by-peer-econnreset-ci

### curl: (6) Could not resolve host in CI
<!-- slug: curl-6-could-not-resolve-host -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/curl-6-could-not-resolve-host

**Symptom.** A `curl` step fails with `curl: (6) Could not resolve host: <host>`. Re-running the unchanged job usually succeeds, the mark of a transient resolution blip.

shell:
```
curl: (6) Could not resolve host: get.example.com
```

**Likely causes**
- **Transient DNS resolution failure**: A momentary resolver timeout breaks the lookup; the host is reachable a moment later.
- **A wrong or private hostname**: A typo or internal-only host fails consistently, not intermittently.

**Durable fix**

*Use curl built-in retries*

curl can retry transient failures itself.

shell:
```
curl --retry 5 --retry-all-errors --retry-delay 3 \
  -fsSL https://get.example.com/install.sh | bash
```

*Verify the host*

1. Confirm the hostname is correct and public.
2. Test resolution (`getent hosts <host>`).
3. For internal hosts, check runner DNS/VPC settings.

**Prevent recurrence.** Use `--retry` / `--retry-all-errors` for curl in CI.

Prefer cached or pinned downloads.

On managed runners, transient DNS blips are detected and the job is automatically retried, so a one-off curl (6) does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/curl-6-could-not-resolve-host

### CI 503/502 from a Package Registry
<!-- slug: registry-503-502-bad-gateway-ci -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/registry-503-502-bad-gateway-ci

**Symptom.** An install fails with `503 Service Unavailable` or `502 Bad Gateway` from the registry. Re-running the unchanged job typically succeeds once the upstream recovers.

shell:
```
npm error code E503
npm error 503 Service Unavailable - GET https://registry.npmjs.org/react
```

**Likely causes**
- **The registry or its gateway was briefly down**: A momentary outage or deploy on the registry side returns 502/503 until it recovers.
- **Upstream overload**: A spike in traffic can make a registry shed load with 5xx for a short window.

**Durable fix**

*Retry on 5xx*

Client retries cover a transient upstream error.

shell:
```
npm config set fetch-retries 5
npm config set fetch-retry-factor 2
npm ci
```

*Reduce dependence on one upstream*

1. Use a pull-through cache or private mirror.
2. Cache dependencies so a registry blip does not block the build.
3. Pin versions to reduce metadata round-trips.

**Prevent recurrence.** Configure retries for registry fetches.

Run a caching proxy/mirror for dependencies.

On managed runners, transient registry 5xx responses are detected and the job is automatically retried, so a one-off blip does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/registry-503-502-bad-gateway-ci

### CI 429 Too Many Requests (Rate Limit)
<!-- slug: too-many-requests-429-rate-limit-ci -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/too-many-requests-429-rate-limit-ci

**Symptom.** An install or pull fails with `429 Too Many Requests` (e.g. Docker Hub anonymous limits). Waiting and retrying, or authenticating, succeeds with no change to the request.

shell:
```
Error response from daemon: toomanyrequests: You have reached your pull rate limit.
##[error] 429 Too Many Requests
```

**Likely causes**
- **Anonymous or shared-IP rate limits**: Unauthenticated pulls from a shared CI IP hit per-IP limits quickly (Docker Hub is a common case).
- **A burst of requests in a short window**: Highly parallel jobs hammering one API can trip its rate limiter.

**Durable fix**

*Back off and respect Retry-After*

Honor the throttle and retry after the indicated delay.

shell:
```
for i in 1 2 3 4 5; do
  curl -fsSL "$URL" -o out && break
  sleep $((i*15))
done
```

*Authenticate and cache*

1. Log in to the registry to get a higher rate limit.
2. Use a pull-through cache/mirror for images.
3. Cache dependencies so repeat runs do not re-fetch.

**Prevent recurrence.** Authenticate to registries in CI.

Cache images and dependencies.

On managed runners, transient 429 throttling is detected and the job is automatically retried with backoff, so a one-off rate limit does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/too-many-requests-429-rate-limit-ci

### apt-get update "Failed to fetch" from Mirror in CI
<!-- slug: apt-get-update-failed-to-fetch-mirror -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/apt-get-update-failed-to-fetch-mirror

**Symptom.** `apt-get update` or `install` prints `Failed to fetch ...` with a connection or 5xx error against a mirror. Re-running the unchanged job usually succeeds once the mirror recovers.

shell:
```
E: Failed to fetch http://archive.ubuntu.com/ubuntu/dists/jammy/InRelease  Connection timed out
E: Some index files failed to download.
```

**Likely causes**
- **A mirror was briefly unreachable**: The configured mirror had a transient outage or network blip during the fetch.
- **Network stall to the mirror**: Momentary congestion or packet loss broke the download mid-flight.

**Durable fix**

*Retry the update*

A short retry loop rides out a transient mirror blip.

shell:
```
for i in 1 2 3; do
  sudo apt-get update && break
  sleep $((i*5))
done
```

*Use a more reliable mirror*

1. Point apt at a fast, nearby mirror.
2. Use a caching apt proxy for CI.
3. Pin package versions to reduce index churn.

**Prevent recurrence.** Retry `apt-get update` in CI.

Use a caching apt proxy/mirror.

On managed runners, transient mirror fetch failures are detected and the job is automatically retried, so a one-off blip does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/apt-get-update-failed-to-fetch-mirror

### CI "read tcp ... connection reset by peer"
<!-- slug: read-tcp-connection-reset-ci -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/read-tcp-connection-reset-ci

**Symptom.** A pull, push, or API call fails with `read tcp <local>-><remote>: connection reset by peer`. Re-running the unchanged job usually succeeds.

shell:
```
Get "https://registry-1.docker.io/v2/": read tcp 10.0.0.5:51234->44.205.64.79:443: read: connection reset by peer
```

**Likely causes**
- **The upstream reset the connection mid-read**: A load balancer or server dropped the in-flight connection, often under load or during a restart.
- **Transient network instability**: Brief packet loss or a path change surfaces as a TCP reset on the read side.

**Durable fix**

*Retry the operation*

Bounded retries absorb a single reset.

shell:
```
for i in 1 2 3; do
  docker pull "$IMAGE" && break
  sleep $((i*10))
done
```

*Reduce stress and shorten the path*

1. Lower transfer concurrency.
2. Use a registry mirror/cache closer to the runner.
3. Authenticate to avoid throttle-driven resets.

**Prevent recurrence.** Retry network transfers in CI.

Use a caching mirror for images.

On managed runners, transient TCP resets are detected and the job is automatically retried, so a one-off reset does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/read-tcp-connection-reset-ci

### Maven "PKIX path building failed" (TLS) to Repo, Fix in CI
<!-- slug: maven-pkix-tls-handshake-failed -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-pkix-tls-handshake-failed

**Symptom.** A transfer fails with `PKIX path building failed: sun.security.provider.certpath.SunCertPathBuilderException: unable to find valid certification path to requested target`. The host is reachable; the certificate is the problem.

mvn output:
```
[ERROR] Failed to execute goal ... Could not transfer artifact
com.example:lib:jar:1.0.0 from/to internal (https://nexus.example.com):
PKIX path building failed: unable to find valid certification path
to requested target
```

**Likely causes**
- **CA not in the JVM truststore**: An internal CA or a self-signed Nexus certificate is not in `cacerts`, so the JVM cannot build a trust chain and rejects the connection.
- **TLS-intercepting proxy re-signs traffic**: A corporate proxy presents its own certificate for outbound HTTPS. Without the proxy CA imported, every repository transfer fails certificate validation.

**Durable fix**

*Import the CA into the JVM truststore*

Add the repository or proxy CA to cacerts so the JVM trusts it.

Terminal:
```
keytool -importcert -noprompt \
  -alias internal-ca \
  -file internal-ca.crt \
  -keystore "${JAVA_HOME}/lib/security/cacerts" \
  -storepass changeit
```

*Point Maven at a custom truststore*

Avoid mutating the JDK by supplying a truststore via wagon system properties.

Terminal:
```
mvn -B \
  -Djavax.net.ssl.trustStore=./.ci/truststore.jks \
  -Djavax.net.ssl.trustStorePassword=changeit \
  verify
```

> If the repo is intermittently reachable behind a flaky proxy, self-healing managed runners (Latchkey) auto-retry the transient transfer; a true certificate-trust gap, though, fails every time until the CA is trusted.

**Prevent recurrence.** Bake the internal/proxy CA into the runner truststore and resolve through a stable mirror so certificate trust is established once, not per build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-pkix-tls-handshake-failed

### Java Tests "Connection refused" to Test DB in CI, Fix Connectivity
<!-- slug: connection-refused-test-database-ci -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/connection-refused-test-database-ci

**Symptom.** A test fails with `java.net.ConnectException: Connection refused` while opening a JDBC connection (e.g. to `localhost:5432`). Often the DB service container is still booting when the first test connects.

junit:
```
Caused by: java.net.ConnectException: Connection refused
        at java.base/sun.nio.ch.Net.connect0(Native Method)
org.postgresql.util.PSQLException: Connection to localhost:5432 refused.
Check that the hostname and port are correct and the server is accepting TCP/IP connections.
```

**Likely causes**
- **Database not ready when tests started**: A `services:` DB container (or a separately launched DB) accepts connections only after it finishes initializing; tests that connect first get "Connection refused" (transient).
- **Wrong host/port or DB not started**: The JDBC URL points at the wrong host/port, or the DB was never started in CI, so the refusal is deterministic until fixed.

**Durable fix**

*Wait for the DB to be healthy before tests*

Gate tests on a health check so they only run once the DB accepts connections.

.github/workflows/ci.yml:
```
services:
  postgres:
    image: postgres:16
    env: { POSTGRES_PASSWORD: test }
    ports: ['5432:5432']
    options: >-
      --health-cmd "pg_isready -U postgres"
      --health-interval 5s --health-timeout 5s --health-retries 10
```

*Verify the JDBC target*

1. Confirm the JDBC URL host/port match the service mapping (e.g. `localhost:5432`).
2. For flaky readiness, prefer Testcontainers, which waits for the DB before returning the URL.
3. Add a brief connection retry in test setup for service-container races.

**Prevent recurrence.** Gate tests on a DB health check (or use Testcontainers), and keep the JDBC URL in sync with the service mapping so connectivity is deterministic.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/connection-refused-test-database-ci

### Maven "Connection reset" on Artifact Transfer, Fix Flaky Downloads
<!-- slug: maven-could-not-transfer-connection-reset -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-could-not-transfer-connection-reset

**Symptom.** Resolution fails partway through a download with `Could not transfer artifact ...: Connection reset`. A re-run often completes cleanly, which is the signature of a transient drop rather than a config problem.

mvn output:
```
[ERROR] Failed to execute goal ... Could not transfer artifact
org.apache.commons:commons-lang3:jar:3.14.0 from/to central
(https://repo.maven.apache.org/maven2): Connection reset
```

**Likely causes**
- **Transient TCP reset from the repo or proxy**: An overloaded mirror, a proxy idle-timeout, or a brief network blip sends an RST mid-transfer. Nothing in the build is wrong.
- **Keep-alive/idle timeout on a slow large download**: A large artifact downloaded over a slow link can exceed a proxy or LB idle timeout, which then resets the connection.

**Durable fix**

*Enable wagon retries*

Let the HTTP wagon retry the transfer so a single reset does not fail the build.

Terminal:
```
mvn -B \
  -Dmaven.wagon.http.retryHandler.count=3 \
  -Dmaven.wagon.http.retryHandler.requestSentEnabled=true \
  clean verify
```

*Cache ~/.m2 and resolve through a mirror*

Most artifacts already present means fewer live downloads to drop. A stable mirror reduces resets further.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.m2/repository
    key: maven-${{ hashFiles('**/pom.xml') }}
```

> Because the failure is transient, an automatic retry usually clears it, but a connection that resets every run points at a proxy timeout to fix, not a flake.

**Prevent recurrence.** Set wagon retry counts so one reset does not fail the build.

Cache ~/.m2/repository keyed on the POMs.

Resolve through a pull-through mirror to cut live downloads.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-could-not-transfer-connection-reset

### Maven "Return code is: 501 / 502 / 503" from Repository, Fix in CI
<!-- slug: maven-return-code-501 -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-return-code-501

**Symptom.** A transfer fails with `Transfer failed for ... Return code is: 501` (or 502/503). Unlike a 401/403, the request reached the server and the server itself errored.

mvn output:
```
[ERROR] Failed to execute goal ... Could not transfer artifact
org.example:lib:jar:1.0 from/to central (https://repo.example.com/...):
Transfer failed for https://repo.example.com/.../lib-1.0.jar 501 Not Implemented
```

**Likely causes**
- **Transient backend error (502/503)**: The repository or its load balancer was briefly overloaded or restarting. A 502 Bad Gateway or 503 Service Unavailable typically clears on retry.
- **Proxy refuses the HTTP method (501)**: A 501 Not Implemented often means a forward proxy does not support the method Maven sent (e.g. a HEAD or a tunneled request), or mishandles the URL.

**Durable fix**

*Retry transient 5xx with the wagon*

For 502/503, a bounded retry usually succeeds once the backend recovers.

Terminal:
```
mvn -B -Dmaven.wagon.http.retryHandler.count=3 clean verify
```

*Fix proxy handling for a 501*

1. Confirm the proxy supports the methods Maven uses (GET/HEAD).
2. Try resolving directly (bypassing the proxy) to confirm the proxy is the cause.
3. Update the proxy config or use a pull-through mirror that the proxy handles correctly.

**Prevent recurrence.** Resolve through a reliable mirror rather than directly hitting public Central.

Set wagon retries so transient 5xx do not fail the build.

Verify the proxy supports the HTTP methods build tools use.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-return-code-501

### Maven "Checksum validation failed", Fix Corrupted Downloads in CI
<!-- slug: maven-checksum-validation-failed -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-checksum-validation-failed

**Symptom.** Resolution warns or fails with `Checksum validation failed, expected <sha1> but is <sha1>` for a specific artifact. Deleting that path from ~/.m2 and re-resolving typically fixes it.

mvn output:
```
[WARNING] Checksum validation failed, expected
3a1b... but is 0000... for org.example:lib:jar:1.0
[ERROR] Could not validate integrity of download from
https://repo.example.com/.../lib-1.0.jar
```

**Likely causes**
- **Truncated or corrupted download**: An interrupted transfer or a flaky mirror left a partial/garbled file in the local repository. Its checksum no longer matches the expected value.
- **Mirror served a wrong or HTML error body**: A misconfigured mirror can return an error page or a stale artifact in place of the real jar, so the bytes hash to something unexpected.

**Durable fix**

*Purge the bad artifact and re-resolve*

Remove the corrupt path from ~/.m2 and force a fresh download.

Terminal:
```
rm -rf ~/.m2/repository/org/example/lib/1.0
mvn -U -B dependency:resolve
```

*Choose the right checksum policy*

Keep validation strict to catch corruption; only relax it deliberately and temporarily.

Terminal:
```
# strict (recommended) — fail on a bad checksum:
mvn -B -C verify
# warn instead of fail (temporary triage only):
# mvn -B -c verify
```

> A retry that pulls a clean copy usually fixes a one-off truncation; a repeatable mismatch points at a broken mirror serving the wrong bytes.

**Prevent recurrence.** Resolve through a single trusted mirror that proxies and caches correctly.

Avoid persisting ~/.m2 from interrupted/OOM-killed runs.

Keep checksum policy strict (`-C`) so corruption fails fast.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-checksum-validation-failed

### Gradle "Could not download" Artifact, Fix Flaky Fetches in CI
<!-- slug: gradle-could-not-download-artifact -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/gradle-could-not-download-artifact

**Symptom.** Resolution fails with `Could not download <group:name:version>` and an underlying `Read timed out` or `Connection reset`. Re-running the job often succeeds with no change.

gradle output:
```
> Could not download lib-2.3.1.jar (com.example:lib:2.3.1)
   > Could not get resource 'https://repo.maven.apache.org/.../lib-2.3.1.jar'.
      > Read timed out
```

**Likely causes**
- **Transient timeout or reset mid-download**: A slow mirror or a brief network drop times out the transfer. The artifact exists; only the download failed.
- **No local cache, so every jar is fetched live**: Without a warm `~/.gradle/caches`, CI downloads everything on each run, multiplying the chance one fetch fails.

**Durable fix**

*Raise Gradle’s network timeouts and retry*

Give downloads a longer timeout so slow mirrors do not abort, and let CI retry the step.

Terminal:
```
./gradlew build \
  -Dorg.gradle.internal.http.connectionTimeout=60000 \
  -Dorg.gradle.internal.http.socketTimeout=60000
```

*Cache the Gradle caches in CI*

A warm cache means most artifacts are already present, so a live download failure is rare.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.gradle/caches
      ~/.gradle/wrapper
    key: gradle-${{ hashFiles('**/*.gradle*', 'gradle/wrapper/gradle-wrapper.properties') }}
```

> Transient by nature, an automatic retry usually clears it. A download that fails every run points at a missing repo or auth, not a flake.

**Prevent recurrence.** Cache ~/.gradle/caches and ~/.gradle/wrapper in CI.

Raise connection/socket timeouts for slow mirrors.

Resolve through a pull-through mirror to reduce live downloads.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-could-not-download-artifact

### Gradle Toolchain "Could not download" JDK, Fix in CI
<!-- slug: jdk-toolchain-download-failed -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/jdk-toolchain-download-failed

**Symptom.** Configuration fails with `Could not download <jdk-archive>` / `Unable to download toolchain matching ...` while resolving a `languageVersion` toolchain. The build never compiles because the toolchain JDK is missing.

gradle output:
```
> Could not resolve all files for configuration ':app:compileClasspath'.
   > Could not download jdk-21.0.2+13 (org.example:jdk:21).
      > Unable to download toolchain. Read timed out.
```

**Likely causes**
- **Restricted or offline runner**: CI that blocks outbound access to the JDK download host cannot auto-provision the toolchain JDK, so the fetch times out or is refused.
- **Transient download failure**: A blip or a slow endpoint times out the one-time JDK download. A re-run with a warm Gradle cache often succeeds.

**Durable fix**

*Pre-install the JDK and let Gradle detect it*

Install the toolchain JDK with setup-java so auto-download is unnecessary.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'
# Gradle detects the installed JDK; no download needed
```

*Cache or mirror toolchains for restricted CI*

Cache ~/.gradle so a downloaded JDK is reused, or point auto-provisioning at an internal mirror.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.gradle/jdks
    key: gradle-jdks-${{ hashFiles('**/build.gradle*') }}
# or set org.gradle.jvm.toolchain.install.* to an internal source
```

> A transient download blip clears on retry; a hard network restriction does not, pre-install the JDK instead of relying on auto-download.

**Prevent recurrence.** Pre-install toolchain JDKs with setup-java on restricted runners.

Cache ~/.gradle/jdks so a provisioned JDK is reused.

Mirror JDK downloads internally for offline CI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jdk-toolchain-download-failed

### Maven "Could not find artifact ... in central", Fix in CI
<!-- slug: maven-could-not-find-artifact-in-central -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-could-not-find-artifact-in-central

**Symptom.** Resolution fails with `Could not find artifact <groupId>:<artifactId>:<packaging>:<version> in central (https://repo.maven.apache.org/maven2)`. The line names the exact coordinates Central could not serve.

mvn output:
```
[ERROR] Failed to execute goal on project app: Could not resolve dependencies
for project com.example:app:jar:1.0.0: Could not find artifact
com.example:internal-lib:jar:3.2.0 in central
(https://repo.maven.apache.org/maven2)
```

**Likely causes**
- **Version or artifact not published to Central**: The exact version named was never released to Maven Central. A pre-release, an internal build, or a typo in the version means Central has nothing to return.
- **Artifact lives only on a private/vendor repo**: Internal libraries are not on Central. Without the hosting `<repository>` declared, Maven only queries Central and reports a miss.
- **Transient miss on a flaky mirror**: A pull-through mirror or CDN edge can briefly 404 an artifact that genuinely exists, especially right after publish. The same `-U` re-resolve then succeeds.

**Durable fix**

*Confirm the artifact really is on Central*

Check the coordinates against search.maven.org. If it is internal, it will never be on Central.

Terminal:
```
# does this exact version exist on Central?
curl -sI https://repo.maven.apache.org/maven2/com/example/internal-lib/3.2.0/internal-lib-3.2.0.pom
```

*Declare the private repository that hosts it*

Point Maven at the repo that actually holds an internal artifact.

pom.xml:
```
<repositories>
  <repository>
    <id>company-releases</id>
    <url>https://nexus.example.com/repository/maven-releases/</url>
  </repository>
</repositories>
```

*Force a fresh re-resolve for a flaky miss*

If the artifact does exist on Central, a `-U` re-resolve clears a cached negative and a transient mirror 404.

Terminal:
```
mvn -U -B dependency:resolve
```

> A one-off 404 from a mirror clears on retry; a version that was never published to Central fails identically every run until you point at the right repo.

**Prevent recurrence.** Keep internal artifacts behind a declared private repository or mirror.

Pin versions that are actually published; avoid referencing un-released builds.

Resolve through one pull-through mirror so a public-Central edge miss is absorbed.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-could-not-find-artifact-in-central

### Maven "Failed to read artifact descriptor", Fix in CI
<!-- slug: maven-failed-to-read-artifact-descriptor -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-failed-to-read-artifact-descriptor

**Symptom.** Resolution fails early with `Failed to read artifact descriptor for <groupId>:<artifactId>:<packaging>:<version>`, often followed by a `Could not transfer` or `Could not find` cause for the dependency’s POM.

mvn output:
```
[ERROR] Failed to execute goal on project app: Could not resolve dependencies
for project com.example:app:jar:1.0.0:
Failed to read artifact descriptor for com.example:lib:jar:2.3.1:
Could not transfer artifact com.example:lib:pom:2.3.1 from/to central: Connection reset
```

**Likely causes**
- **Corrupt or truncated POM in the local repo**: An interrupted download can leave a half-written `.pom` in `~/.m2`. Maven then cannot parse the descriptor and fails before downloading the jar.
- **Dependency POM or its parent is unreachable**: The descriptor references a parent POM or a repository Maven cannot reach. The jar might exist, but without a readable POM resolution stops.

**Durable fix**

*Purge the bad descriptor and re-resolve*

Remove the offending path from the local repo and force a fresh fetch of the POM.

Terminal:
```
rm -rf ~/.m2/repository/com/example/lib/2.3.1
mvn -U -B dependency:resolve
```

*Ensure the descriptor’s repo and parent resolve*

1. Run `mvn -X dependency:resolve` to see exactly which POM (and which repo) failed.
2. If the descriptor’s parent lives on a private repo, declare that repository.
3. For a transient transfer error, enable wagon retries so a single blip does not fail the read.

**Prevent recurrence.** Avoid persisting `~/.m2` from interrupted/OOM-killed runs that can truncate POMs.

Declare every repository a dependency descriptor needs, including for its parent.

Set `-Dmaven.wagon.http.retryHandler.count` so a transient POM transfer retries.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-failed-to-read-artifact-descriptor

### Maven "Plugin ... or one of its dependencies could not be resolved"
<!-- slug: maven-plugin-or-deps-could-not-be-resolved -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-plugin-or-deps-could-not-be-resolved

**Symptom.** The build fails during plugin resolution with `Plugin <groupId>:<artifactId>:<version> or one of its dependencies could not be resolved`, followed by a `Could not find`/`Could not transfer` cause.

mvn output:
```
[ERROR] Plugin org.apache.maven.plugins:maven-shade-plugin:3.5.0 or one of its
dependencies could not be resolved: Could not find artifact
org.apache.maven.plugins:maven-shade-plugin:jar:3.5.0 in central
(https://repo.maven.apache.org/maven2)
```

**Likely causes**
- **Plugin version missing or not on a reachable repo**: A non-existent plugin version, or a plugin hosted on a private repo not declared under `<pluginRepositories>`, cannot be fetched.
- **A transitive plugin dependency is unavailable**: The plugin itself resolves but one of its own dependencies does not, often because a needed repository is missing or a transient transfer failed.

**Durable fix**

*Pin a valid version and declare the plugin repo*

Use a published plugin version and, for non-Central plugins, declare a `<pluginRepository>`.

pom.xml:
```
<pluginRepositories>
  <pluginRepository>
    <id>company-plugins</id>
    <url>https://nexus.example.com/repository/maven-public/</url>
  </pluginRepository>
</pluginRepositories>
```

*Force a clean plugin re-resolve*

Rule out a cached miss or a transient transfer error.

Terminal:
```
mvn -U -B verify
```

> A transient transfer failure clears on `-U` retry; a non-existent plugin version or a missing plugin repository fails identically every run.

**Prevent recurrence.** Pin plugin versions in `<build><pluginManagement>` so they are explicit and reproducible.

Declare `<pluginRepositories>` for any plugin not on Central.

Cache `~/.m2/repository` so plugins resolve from cache after the first run.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-plugin-or-deps-could-not-be-resolved

### Maven "The following artifacts could not be resolved", Fix in CI
<!-- slug: maven-following-artifacts-could-not-be-resolved -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-following-artifacts-could-not-be-resolved

**Symptom.** Resolution ends with `Could not resolve dependencies for project ...: The following artifacts could not be resolved: <a>, <b>, ...` plus a reason like "not found" or "transfer failed" for each.

mvn output:
```
[ERROR] Failed to execute goal on project app: Could not resolve dependencies
for project com.example:app:jar:1.0.0: The following artifacts could not be
resolved: com.example:core:jar:1.0.0 (absent), com.example:util:jar:1.0.0 (absent):
Could not find artifact com.example:core:jar:1.0.0 in central
```

**Likely causes**
- **Sibling modules not built into the local repo**: In a multi-module build, depending on `com.example:core` requires `core` to be in the reactor or already installed. Building one module alone leaves the siblings unresolved.
- **Artifacts missing or on an undeclared repo**: Each listed artifact was never published, or lives on a private repo Maven is not configured for, so every one in the list fails to resolve.

**Durable fix**

*Build sibling modules together with -am*

Build the target module plus the upstream modules it needs in one reactor.

Terminal:
```
mvn -B -pl :app -am install
# -am ("also make") builds com.example:core and :util first
```

*Declare the repo or force a re-resolve*

1. For external artifacts, declare the hosting repository so each resolves.
2. Run `mvn -U` to clear cached negatives after publishing the missing artifacts.
3. Use `mvn dependency:tree` to confirm which configuration pulls each missing item.

> A transient transfer failure for one artifact clears on `-U` retry; an un-built sibling module fails every run until it is in the reactor or installed.

**Prevent recurrence.** Build multi-module projects from the aggregator with `-am` when targeting one module.

Install or deploy shared modules before building dependents in isolation.

Declare every repository hosting the listed artifacts.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-following-artifacts-could-not-be-resolved

### Maven "Failed to execute goal ... copy-dependencies", Fix in CI
<!-- slug: maven-copy-dependencies-goal-failed -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-copy-dependencies-goal-failed

**Symptom.** The build fails at the `copy-dependencies` goal (often bound to `package`) with `Failed to execute goal org.apache.maven.plugins:maven-dependency-plugin:<v>:copy-dependencies`, and a cause naming an unresolved artifact or a directory it could not write.

mvn output:
```
[ERROR] Failed to execute goal
org.apache.maven.plugins:maven-dependency-plugin:3.6.1:copy-dependencies
(copy-deps) on project app: Unable to resolve artifact:
Could not find artifact com.example:lib:jar:2.3.1 in central
```

**Likely causes**
- **A dependency to copy cannot be resolved**: copy-dependencies must resolve every dependency before copying it. A missing or unreachable artifact fails the goal, exactly like ordinary resolution.
- **Output directory unwritable or path wrong**: If the configured `outputDirectory` (e.g. `${project.build.directory}/lib`) is read-only or its parent does not exist, the plugin cannot write the copied jars.

**Durable fix**

*Resolve the missing dependency first*

Fix resolution before copying, declare the repo or pin a published version.

Terminal:
```
mvn -B dependency:resolve   # confirm everything resolves
mvn -B package              # then copy-dependencies can copy them
```

*Point copy-dependencies at a writable directory*

Ensure the output directory exists and is writable for the job user.

pom.xml:
```
<configuration>
  <outputDirectory>${project.build.directory}/lib</outputDirectory>
  <overWriteReleases>false</overWriteReleases>
</configuration>
```

> A transient resolution blip clears on retry; an unwritable output directory or a genuinely missing artifact fails identically until fixed.

**Prevent recurrence.** Ensure all dependencies resolve before binding copy-dependencies in the lifecycle.

Write copied jars under `target/`, which CI always treats as writable.

Cache `~/.m2` so the dependencies the goal copies are already present.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-copy-dependencies-goal-failed

### Gradle "Could not determine the dependencies of task", Fix in CI
<!-- slug: gradle-could-not-determine-dependencies-of-task -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/gradle-could-not-determine-dependencies-of-task

**Symptom.** The build fails with `Could not determine the dependencies of task ':module:task'`, followed by a nested `Could not resolve`/`Could not find` cause naming the dependency or repository that failed.

gradle output:
```
* What went wrong:
Could not determine the dependencies of task ':app:compileJava'.
> Could not resolve all dependencies for configuration ':app:compileClasspath'.
   > Could not find com.example:lib:2.3.1.
     Searched in the following locations: ...
```

**Likely causes**
- **A configuration the task needs cannot resolve**: The task’s input configuration (compileClasspath, runtimeClasspath, an annotation-processor path) has a dependency that is missing, on an undeclared repo, or needs auth, so the whole configuration fails.
- **No variant matches the consumer’s attributes**: A dependency that publishes Gradle Module Metadata may have no variant matching your JVM target/attributes, so Gradle cannot select files for the configuration.

**Durable fix**

*Resolve the failing configuration directly*

Inspect the exact configuration the task depends on to see what failed.

Terminal:
```
./gradlew :app:dependencies --configuration compileClasspath
./gradlew :app:dependencyInsight --dependency com.example:lib
```

*Declare the repo / fix the coordinates*

Add the hosting repository (with credentials if private) or correct the version.

build.gradle.kts:
```
repositories {
    mavenCentral()
    maven { url = uri("https://nexus.example.com/repository/maven-releases/") }
}
```

> A transient download failure clears on retry; a missing repo, wrong coordinate, or no-matching-variant fails identically every run.

**Prevent recurrence.** Centralize repositories in settings.gradle `dependencyResolutionManagement`.

Use a version catalog so coordinates are defined once.

Cache `~/.gradle/caches` so configurations resolve from cache after the first run.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-could-not-determine-dependencies-of-task

### Maven Jib / spring-boot:build-image Failure, Fix Image Build in CI
<!-- slug: maven-jib-build-image-failed -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-jib-build-image-failed

**Symptom.** The image build fails with `Build to <registry>/... failed`, `Unauthorized`/`403 Forbidden` against the registry, `Cannot run program "docker"`, or a base-image pull timeout. The compile and test phases succeeded; only image creation failed.

mvn output:
```
[ERROR] Failed to execute goal com.google.cloud.tools:jib-maven-plugin:3.4.3:build
(default-cli) on project app: Build image failed, perhaps you should make sure
your credentials for 'registry.example.com/app' are set up correctly ...
Unauthorized (401)
```

**Likely causes**
- **Registry authentication missing or wrong**: Jib pushes (and may pull a private base) using credential helpers or `<to>`/`<from>` auth. Absent or stale CI credentials yield 401/403 against the registry.
- **No Docker daemon for build-image, or a base-image pull failure**: Spring Boot `build-image` runs buildpacks against a Docker daemon, none available means `Cannot run program "docker"`. A slow or unreachable base-image registry can also time out the pull (often transient).

**Durable fix**

*Supply registry credentials in CI*

Provide auth for both the source (base image) and target registries via environment or plugin config.

.github/workflows/ci.yml:
```
- run: mvn -B compile jib:build \
    -Djib.to.auth.username=${{ secrets.REG_USER }} \
    -Djib.to.auth.password=${{ secrets.REG_TOKEN }} \
    -Djib.from.auth.username=${{ secrets.BASE_USER }} \
    -Djib.from.auth.password=${{ secrets.BASE_TOKEN }}
```

*For build-image, ensure a Docker daemon (or use jib:build daemonless)*

build-image needs Docker; Jib’s `jib:build` pushes to a registry without a daemon, which is friendlier to CI.

Terminal:
```
# build-image needs Docker available:
docker info >/dev/null   # must succeed
mvn -B spring-boot:build-image
# OR avoid the daemon entirely with Jib registry push:
mvn -B compile jib:build
```

> A base-image pull timeout is transient and clears on retry; missing registry auth or no Docker daemon fails identically every run until fixed.

**Prevent recurrence.** Inject registry credentials from CI secrets for both `from` and `to`.

Prefer `jib:build` (daemonless registry push) in CI over Docker-dependent build-image.

Pin and mirror base images to reduce dependence on a public registry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-jib-build-image-failed

### Gradle Jib / bootBuildImage Failure, Fix Image Build in CI
<!-- slug: gradle-jib-build-image-failed -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/gradle-jib-build-image-failed

**Symptom.** The `jib`/`bootBuildImage` task fails with `Build image failed`, `Unauthorized (401)`/`403 Forbidden`, `Connection to the Docker daemon ... failed`, or a base-image pull timeout. Compile and test passed; only the image step failed.

gradle output:
```
> Task :app:jib FAILED
com.google.cloud.tools.jib.plugins.common.BuildStepsExecutionException:
Build image failed, perhaps you should make sure your credentials for
'registry.example.com/app' are set up correctly. Unauthorized (401)
```

**Likely causes**
- **Registry authentication missing or wrong**: Jib pushes (and may pull a private base) using credential helpers or `to`/`from` auth. Absent or stale CI credentials produce 401/403.
- **No Docker daemon for bootBuildImage, or a base-image pull failure**: `bootBuildImage` runs buildpacks against a Docker daemon, none available means a daemon-connection failure. An unreachable base-image registry can also time out the pull (often transient).

**Durable fix**

*Supply registry credentials in CI*

Provide auth for source and target registries via task config or `-P`/environment.

build.gradle.kts:
```
jib {
    from { image = "eclipse-temurin:21-jre" }
    to {
        image = "registry.example.com/app:latest"
        auth {
            username = System.getenv("REG_USER")
            password = System.getenv("REG_TOKEN")
        }
    }
}
```

*Ensure a Docker daemon for bootBuildImage (or use jib registry push)*

bootBuildImage needs Docker; Jib’s `jib` task pushes to a registry without a daemon.

Terminal:
```
docker info >/dev/null   # bootBuildImage needs this to succeed
./gradlew bootBuildImage
# OR daemonless registry push:
./gradlew jib
```

> A base-image pull timeout is transient and clears on retry; missing registry auth or no Docker daemon fails identically every run until fixed.

**Prevent recurrence.** Inject registry credentials from CI secrets for both `from` and `to`.

Prefer the daemonless `jib` task in CI over Docker-dependent `bootBuildImage`.

Pin and mirror base images to reduce dependence on a public registry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-jib-build-image-failed

### Gradle Toolchain Auto-Provisioning Failed, Fix JDK Download in CI
<!-- slug: gradle-toolchain-auto-provisioning-failed -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/gradle-toolchain-auto-provisioning-failed

**Symptom.** The build fails resolving a toolchain with `Unable to download toolchain matching the requirements (languageVersion=21, ...)`, or `No matching toolchains found ... and auto-provisioning failed` / `Toolchain download repositories have not been configured`.

gradle output:
```
> Could not determine the dependencies of task ':app:compileJava'.
> Failed to calculate the value of task ':app:compileJava' property 'javaCompiler'.
   > Unable to download toolchain matching the requirements
     ({languageVersion=21, vendor=any, implementation=vendor-specific}) ...
       > Read timed out
```

**Likely causes**
- **Transient download failure from the toolchain provider**: Auto-provisioning downloads a JDK from a remote provider (e.g. the Foojay resolver). A network blip or provider slowness times out the fetch, usually clears on retry.
- **No toolchain download repository configured**: Modern Gradle requires a toolchain resolver plugin (e.g. `foojay-resolver-convention`) in settings. Without it, no local match means auto-provisioning has no source and fails hard.

**Durable fix**

*Configure a toolchain resolver and provide the JDK in CI*

Add the Foojay resolver in settings and pre-install the JDK so provisioning can match locally without a download.

settings.gradle.kts:
```
// settings.gradle.kts
plugins {
    id("org.gradle.toolchains.foojay-resolver-convention") version "0.8.0"
}
```

*Pre-provision the toolchain JDK to avoid a live download*

Install the JDK with setup-java and let Gradle detect it instead of downloading.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'
- run: ./gradlew build -Dorg.gradle.java.installations.auto-download=false
```

> A download timeout is transient and clears on retry; a missing resolver plugin or no matching local JDK with auto-download disabled fails identically until configured.

**Prevent recurrence.** Add the foojay-resolver-convention plugin so toolchains can resolve.

Pre-install toolchain JDKs in CI and let Gradle detect them (avoid live downloads).

Cache `~/.gradle/jdks` so a provisioned toolchain is reused across jobs.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-toolchain-auto-provisioning-failed

### Maven "Connection refused" / Transfer Failures to Repository in CI
<!-- slug: maven-mirror-connection-refused -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/maven-mirror-connection-refused

**Symptom.** Resolution fails with `Could not transfer artifact ...: Connection refused` or `Connection timed out`. Re-running the job often succeeds without any change, the hallmark of a transient network failure.

mvn output:
```
[ERROR] Failed to execute goal ... Could not transfer artifact
org.apache.commons:commons-lang3:jar:3.14.0 from/to central
(https://repo.maven.apache.org/maven2): Connect to repo.maven.apache.org:443
failed: Connection timed out
```

**Likely causes**
- **Transient network or mirror slowness**: A brief connectivity drop or an overloaded mirror causes the connection to fail. Nothing is wrong with the POM, the next run usually works.
- **Proxy or DNS misconfiguration**: If the runner sits behind a proxy that Maven does not know about, or DNS for the repo host fails, every transfer fails until the network config is fixed.

**Durable fix**

*Retry with bounded backoff*

Because the failure is transient, a short retry of the resolution step often succeeds. Configure the wagon to retry rather than failing on the first blip.

Terminal:
```
mvn -B \
  -Dmaven.wagon.http.retryHandler.count=3 \
  -Dmaven.wagon.httpconnectionManager.ttlSeconds=120 \
  clean verify
```

*Use a mirror and cache ~/.m2*

Resolve through a stable internal mirror and cache the local repository so most artifacts are already present.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.m2/repository
    key: maven-${{ hashFiles('**/pom.xml') }}
```

*Configure the proxy if one is required*

Declare the proxy in settings.xml so all wagon transfers route through it.

~/.m2/settings.xml:
```
<proxies>
  <proxy>
    <id>corp</id><active>true</active><protocol>https</protocol>
    <host>proxy.example.com</host><port>3128</port>
  </proxy>
</proxies>
```

**Prevent recurrence.** Resolve through a pull-through mirror (Nexus/Artifactory) to reduce dependence on public Central.

Cache `~/.m2/repository` keyed on the POMs.

Set wagon retry counts so a single blip does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-mirror-connection-refused

### Gradle Wrapper "Could not download/install" Distribution in CI
<!-- slug: gradle-wrapper-distribution-failed -->
Area: java-jvm · class: network · Source: https://latchkey.dev/learn/java-jvm/gradle-wrapper-distribution-failed

**Symptom.** The very first `./gradlew` invocation fails before any build logic, while downloading or unpacking the distribution zip named in gradle-wrapper.properties.

gradle output:
```
Downloading https://services.gradle.org/distributions/gradle-8.8-bin.zip
Exception in thread "main" java.io.IOException: Downloading from
https://services.gradle.org/distributions/gradle-8.8-bin.zip failed:
timeout (Read timed out)
```

**Likely causes**
- **Transient network failure fetching the zip**: The distribution download is a one-time network fetch. A blip or a slow mirror times out, and the wrapper aborts. Re-running often succeeds.
- **Bad distributionUrl or checksum mismatch**: A wrong URL (typo, removed version) or a `distributionSha256Sum` that does not match the downloaded zip causes a hard, non-transient failure.

**Durable fix**

*Cache the wrapper distribution*

Cache `~/.gradle/wrapper` so the distribution is downloaded once and reused across jobs.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.gradle/wrapper
      ~/.gradle/caches
    key: gradle-${{ hashFiles('**/*.gradle*', 'gradle/wrapper/gradle-wrapper.properties') }}
```

*Verify the distributionUrl and checksum*

Confirm the pinned version exists and the checksum matches.

gradle-wrapper.properties:
```
# gradle/wrapper/gradle-wrapper.properties
distributionUrl=https\://services.gradle.org/distributions/gradle-8.8-bin.zip
distributionSha256Sum=<sha256 from gradle.org>
```

> A checksum mismatch is not transient, fix the sum or remove it. A read timeout, by contrast, usually clears on retry; caching the distribution removes the dependency on a live download.

**Prevent recurrence.** Cache `~/.gradle/wrapper` and `~/.gradle/caches` in CI.

Pin the distribution with a verified `distributionSha256Sum`.

Mirror the Gradle distribution internally for high-volume pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-wrapper-distribution-failed

### Jenkins JNLP Agent "Connection refused", Fix Inbound Agent Connect
<!-- slug: jenkins-jnlp-agent-connection-refused -->
Area: jenkins · class: network · Source: https://latchkey.dev/learn/jenkins/jenkins-jnlp-agent-connection-refused

**Symptom.** The agent process logs `Failed to connect` / `Connection refused` to the JNLP4-connect endpoint and never comes online. A transient version (controller still starting, brief network blip) often connects on retry; a config/firewall version does not.

Jenkins agent log:
```
INFO: Trying protocol: JNLP4-connect
java.net.ConnectException: Connection refused (Connection refused)
SEVERE: Failed to connect to https://jenkins.example.com:50000
```

**Likely causes**
- **Inbound agent port blocked or wrong**: The TCP port for inbound agents is closed, firewalled, or different from what the agent is told. The agent cannot open the remoting socket.
- **Controller URL/secret mismatch**: A wrong controller URL, or an agent secret that does not match the node’s secret, causes the connection to be refused during the handshake.
- **Transient: controller not ready or brief network drop**: During a controller restart or a momentary network blip, the inbound port is briefly unavailable, so the first connect attempts are refused and then succeed.

**Durable fix**

*Let the agent retry while the controller stabilizes*

Inbound agents reconnect automatically; transient refusals at boot or during a restart clear on their own once the port is reachable.

> Latchkey self-healing treats a transient JNLP connect failure (controller restarting, brief network drop) as a network fault and retries the affected build on a healthy agent. A persistent wrong-port/firewall refusal is configuration and must be fixed.

*Open the port and fix URL/secret*

1. Confirm the inbound agent TCP port is enabled (Manage Jenkins → Security) and open through firewalls/security groups.
2. Point the agent at the correct controller URL and use the exact node secret.
3. For containerized agents, expose/route the inbound port and the controller’s HTTP port.

**Prevent recurrence.** Fix the inbound agent port and open it through all firewalls/security groups.

Provision agents with the correct controller URL and per-node secret.

Allow auto-reconnect so brief controller restarts recover without intervention.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-jnlp-agent-connection-refused

### Jenkins "ChannelClosedException", Agent Connection Dropped
<!-- slug: jenkins-channelclosedexception-agent -->
Area: jenkins · class: network · Source: https://latchkey.dev/learn/jenkins/jenkins-channelclosedexception-agent

**Symptom.** A running build aborts with `hudson.remoting.ChannelClosedException: channel is already closed`, sometimes wrapped in `Remote call ... failed`. Re-running on a healthy agent often succeeds with no code change, the hallmark of a transient connectivity issue.

Jenkins console:
```
hudson.remoting.ChannelClosedException: Channel "...": Remote call on JNLP4-connect
connection from agent-7 failed. The channel is closing down or has closed down
	at hudson.remoting.Channel.call(Channel.java:998)
```

**Likely causes**
- **Transient network drop between controller and agent**: A brief network interruption, a load balancer idle-timeout, or a VPN flap severs the long-lived remoting connection mid-build.
- **Agent process or host died**: The agent JVM was OOM-killed, the container/pod was evicted, or the host rebooted, taking the channel down with it.

**Durable fix**

*Retry the build on a healthy agent*

Because the drop is usually transient, an automatic retry recovers most occurrences without intervention.

Jenkinsfile:
```
retry(2) {
  node('linux') {
    sh './build.sh'
  }
}
```

> Latchkey self-healing classifies controller-agent channel drops as transient infrastructure failures and retries the build on a fresh agent automatically.

*Stabilize the connection*

1. Check the agent log around the drop for OOM-kill, eviction, or a network error.
2. Raise idle/keep-alive timeouts on any proxy or LB in front of the agent inbound port.
3. Give ephemeral (container/Kubernetes) agents enough memory so they are not killed mid-build.

**Prevent recurrence.** Wrap flaky-network-sensitive stages in `retry {}`.

Increase remoting/keep-alive timeouts on proxies between controller and agents.

Size agent containers so they are not OOM-killed during builds.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-channelclosedexception-agent

### Jenkins "Cannot contact agent", Fix Agent Communication Failures
<!-- slug: jenkins-cannot-contact-agent -->
Area: jenkins · class: network · Source: https://latchkey.dev/learn/jenkins/jenkins-cannot-contact-agent

**Symptom.** A step fails with `Cannot contact <agent>: java.lang.InterruptedException` or `hudson.remoting.RequestAbortedException`. The build was progressing, then the controller could no longer reach the agent to continue. A retry on a fresh agent typically works.

Jenkins console:
```
Cannot contact agent-linux-3: java.lang.InterruptedException
hudson.remoting.RequestAbortedException: java.io.IOException: Unexpected termination of the channel
```

**Likely causes**
- **Agent became unreachable mid-build**: A network partition, a paused/disconnected agent, or an evicted ephemeral agent leaves the controller unable to contact it to keep running the step.
- **Agent overloaded or swapping**: A starved agent (CPU pegged, swapping under memory pressure) can stop responding to remoting pings long enough that the controller declares it uncontactable.

**Durable fix**

*Retry on a healthy node*

Transient loss of contact recovers on retry; route the retry to any available agent with the right label.

Jenkinsfile:
```
retry(2) {
  node('docker') {
    checkout scm
    sh 'make test'
  }
}
```

> Latchkey self-healing treats "cannot contact agent" as a transient network failure and re-runs the affected build on a fresh agent.

*Reduce agent overload and instability*

1. Lower the agent’s executor count so it is not over-subscribed.
2. Add memory/CPU headroom (or limits/requests for Kubernetes agents) to prevent swapping.
3. Confirm the network path and any firewall/idle timeouts between controller and agent.

**Prevent recurrence.** Right-size executors per agent so they stay responsive under load.

Wrap network-sensitive node blocks in `retry {}`.

Monitor agent CPU/memory and keep ephemeral agents from being evicted mid-build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-cannot-contact-agent

### Jenkins "FATAL: command execution failed", Diagnose Agent Failures
<!-- slug: jenkins-fatal-command-execution-failed -->
Area: jenkins · class: network · Source: https://latchkey.dev/learn/jenkins/jenkins-fatal-command-execution-failed

**Symptom.** A build ends abruptly with `FATAL: command execution failed`, often followed by a remoting stack trace mentioning the channel "closing down". The step did not return a normal exit code; the agent connection failed under it.

Jenkins console:
```
FATAL: command execution failed
hudson.remoting.ChannelClosedException: Channel "...": Remote call ... failed.
The channel is closing down or has closed down
	at hudson.remoting.Channel.call(Channel.java:998)
Caused: java.io.IOException: Backing channel is disconnected.
```

**Likely causes**
- **Remoting channel broke during the command**: A network drop, agent restart, or evicted ephemeral agent severs the channel while the launcher is running the command, surfacing as a FATAL launcher error.
- **Agent process killed mid-command**: An OOM-kill or host shutdown takes the agent JVM down while a step runs, so the command can neither finish nor report an exit code.

**Durable fix**

*Retry on a fresh agent*

When the cause is a dropped/killed agent, retrying recovers without code changes.

Jenkinsfile:
```
retry(2) {
  node('linux') { sh './deploy.sh' }
}
```

> Latchkey self-healing recognizes FATAL launcher/channel failures as transient agent-side faults and re-runs the build on a healthy agent.

*Stabilize the agent and connection*

1. Check the agent log for OOM-kill, eviction, or network errors at the failure time.
2. Give ephemeral agents more memory so they are not killed mid-command.
3. Tune proxy/LB idle timeouts so long-running steps do not get their channel cut.

**Prevent recurrence.** Wrap connection-sensitive steps in `retry {}`.

Size agents so they are not OOM-killed during builds.

Keep remoting/keep-alive timeouts generous between controller and agents.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-fatal-command-execution-failed

### Coverage Report Upload Failed (Codecov/Coveralls) in CI
<!-- slug: coverage-report-upload-failed -->
Area: test-runners · class: network · Source: https://latchkey.dev/learn/test-runners/coverage-report-upload-failed

**Symptom.** The uploader exits non-zero with "failed to upload," "No coverage reports found," or "Rate limit reached / token required." Tests passed; only the upload step failed, sometimes intermittently.

CI log:
```
[error] There was an error running the uploader: Error uploading to
https://codecov.io: Error: HTTP 429 - Rate limit reached.

# or:
No coverage reports found. Please make sure you're generating reports.
```

**Likely causes**
- **Missing or invalid upload token**: Private repos need a `CODECOV_TOKEN` (or Coveralls token). If it is absent or wrong, the uploader is rejected.
- **Report not found at the expected path**: The coverage step did not emit `lcov.info`/`coverage-final.json`, or the uploader looked in the wrong directory, so there is nothing to upload.
- **Transient network or rate limit**: A network blip or the service's rate limit (HTTP 429/5xx) makes a single upload attempt fail even though everything is configured correctly.

**Durable fix**

*Provide the token and point at the report*

Terminal:
```
# generate lcov first, then upload
npx jest --coverage --coverageReporters=lcov
codecov -t "$CODECOV_TOKEN" -f coverage/lcov.info
```

*Make the upload resilient*

1. Confirm the coverage file exists before uploading (`ls coverage/`).
2. Enable the uploader's built-in retries, or wrap it in a retry loop.
3. Keep the upload from failing the whole build if coverage is informational.

> Self-healing managed runners (Latchkey) auto-retry transient network/rate-limit upload failures; a missing token or wrong path is not transient, fix the config.

**Prevent recurrence.** Store the upload token as a CI secret and pass it explicitly.

Verify the coverage report path before the upload step.

Enable uploader retries so a single blip does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/coverage-report-upload-failed

### kubectl "Unable to connect to the server: dial tcp ... i/o timeout"
<!-- slug: kubectl-unable-to-connect-i-o-timeout -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/kubectl-unable-to-connect-i-o-timeout

**Symptom.** `kubectl` hangs then fails with `Unable to connect to the server: dial tcp <ip>:<port>: i/o timeout`. It is a connectivity failure, the request never reached the server, so auth/RBAC are not even in play.

kubectl output:
```
Unable to connect to the server: dial tcp 10.0.12.34:443: i/o timeout
```

**Likely causes**
- **Runner has no network path to the API server**: A private EKS/GKE endpoint, a missing VPN/peering, or a security group/firewall that does not allow the runner’s egress to the API port leaves the connection timing out.
- **Stale or wrong endpoint**: The kubeconfig points at an old load-balancer IP or a cluster that moved/was recreated, so the address no longer routes.
- **Transient network blip**: A brief network interruption can cause a one-off timeout that clears on retry.

**Durable fix**

*Confirm reachability of the endpoint*

Find the server address and test the TCP path independently of kubectl.

Terminal:
```
kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'; echo
nc -vz <api-host> 443
```

*Fix the network path or endpoint*

1. For a private cluster, run CI from inside the VPC/VPN, or add the runner CIDR to the API allowlist/security group.
2. Regenerate the kubeconfig after any cluster recreation (`aws eks update-kubeconfig` / `gcloud ... get-credentials`).
3. Wrap the call in a bounded retry to ride out a transient blip.

Terminal:
```
for i in 1 2 3; do kubectl get ns --request-timeout=20s && break; sleep $((i*5)); done
```

**Prevent recurrence.** Run CI runners where they can reach the cluster API (VPC/VPN/allowlist).

Regenerate kubeconfig endpoints after cluster changes.

Add a bounded retry around the first cluster call to absorb transient timeouts.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-unable-to-connect-i-o-timeout

### kubectl "net/http: TLS handshake timeout", Fix API Server TLS in CI
<!-- slug: kubectl-tls-handshake-timeout -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/kubectl-tls-handshake-timeout

**Symptom.** `kubectl` fails with `Unable to connect to the server: net/http: TLS handshake timeout`. Unlike a flat `i/o timeout`, the TCP connection succeeded, the delay is in the TLS negotiation. A retry frequently works.

kubectl output:
```
Unable to connect to the server: net/http: TLS handshake timeout
```

**Likely causes**
- **Overloaded or cold API endpoint**: A control plane under load, or a load balancer with cold/unhealthy targets, completes the TCP connect but stalls the TLS handshake until it times out.
- **Proxy or MITM interfering**: A corporate proxy, `HTTPS_PROXY` misconfiguration, or a TLS-inspecting middlebox between the runner and the API server disrupts the handshake.

**Durable fix**

*Retry with backoff*

Because the handshake stall is usually transient, a bounded retry clears most occurrences.

Terminal:
```
for i in 1 2 3; do
  kubectl version --request-timeout=30s && break
  sleep $((i*5))
done
```

*Rule out a proxy and check endpoint health*

1. Check `HTTPS_PROXY`/`NO_PROXY`, the API host may need to bypass a TLS-inspecting proxy.
2. Confirm the API load balancer targets are healthy (control plane not overloaded).
3. Test the handshake directly: `openssl s_client -connect <api-host>:443`.

**Prevent recurrence.** Add `NO_PROXY` entries so the API host bypasses TLS-inspecting proxies.

Wrap initial cluster calls in a bounded retry.

Keep the control plane appropriately sized so handshakes are not starved under load.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-tls-handshake-timeout

### Kubernetes Image Pull "net/http: TLS handshake timeout" in CI
<!-- slug: k8s-image-pull-net-http-tls-handshake-timeout -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/k8s-image-pull-net-http-tls-handshake-timeout

**Symptom.** Pod events show `Failed to pull image ...: Get "https://<registry>/v2/...": net/http: TLS handshake timeout`, then `ImagePullBackOff`. It is intermittent and node-/timing-dependent.

kubectl describe pod:
```
Failed to pull image "registry.example.com/api:1.0": rpc error: code =
Unknown desc = failed to pull and unpack image ...: Get
"https://registry.example.com/v2/": net/http: TLS handshake timeout
```

**Likely causes**
- **Congested or slow registry connection**: A busy node, a saturated link, or a slow/overloaded registry stalls the TLS handshake until it times out. The condition is time-windowed and clears on its own.
- **Registry throttling or transient 5xx**: A registry under load may slow or drop handshakes; the kubelet’s back-off retry typically succeeds once the pressure eases.

**Durable fix**

*Let the kubelet retry the transient pull*

Pull TLS-handshake timeouts are transient. The kubelet’s built-in back-off retry usually recovers without intervention.

> Retry only helps a transient stall. If every node times out persistently, suspect a proxy/MTU/DNS or a genuinely unreachable registry instead.

*Reduce registry pressure and round-trips*

1. Serve images from a closer/faster registry or a pull-through cache.
2. Pre-pull hot images (DaemonSet) so fewer pods hit the registry at once.
3. Pin digests so cached layers are reused across nodes.

**Prevent recurrence.** Use a nearby registry or pull-through cache to cut handshake latency.

Pre-pull and digest-pin hot images to reduce per-pod registry round-trips.

Spread rollouts so many nodes do not pull from one registry simultaneously.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-image-pull-net-http-tls-handshake-timeout

### kubectl "couldn't get current server API group list: connection refused" in CI
<!-- slug: kubectl-couldnt-get-api-group-connection-refused -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/kubectl-couldnt-get-api-group-connection-refused

**Symptom.** Nearly every kubectl command prints `E0000 ... couldn't get current server API group list: Get "https://...": dial tcp <ip>:<port>: connect: connection refused`, then `The connection to the server <host> was refused`. A retry once the endpoint is up usually clears it.

kubectl output:
```
E0625 10:14:02.118 couldn't get current server API group list: Get
"https://10.0.0.10:6443/api?timeout=32s": dial tcp 10.0.0.10:6443: connect:
connection refused
```

**Likely causes**
- **Control plane not ready or restarting**: A just-created cluster, a restarting API server, or a paused control plane refuses connections on the API port until it is back up, discovery is the first thing to fail.
- **Wrong endpoint or no network path**: kubeconfig points at a stale/local address (e.g. a `127.0.0.1` or old LB IP) the runner cannot reach, so the TCP connect is refused.

**Durable fix**

*Wait for the API server, then retry discovery*

When the control plane is briefly down, a bounded retry on a cheap call lets discovery succeed once it is up.

Terminal:
```
for i in 1 2 3 4 5; do
  kubectl version --request-timeout=10s >/dev/null 2>&1 && break
  sleep $((i*3))
done
kubectl get nodes
```

*Verify the endpoint kubectl is dialing*

1. Run `kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}'` and confirm it is the real, reachable API address.
2. Regenerate kubeconfig for cloud clusters (`aws eks update-kubeconfig`, `gcloud ... get-credentials`).
3. Confirm the runner can reach the API port (no firewall/SG/VPN blocking 443/6443).

**Prevent recurrence.** Wait for the control plane to be Ready before running kubectl in fresh-cluster pipelines.

Generate kubeconfig fresh in CI rather than baking a possibly-stale endpoint.

Wrap early kubectl calls in a bounded retry to absorb a not-yet-ready API server.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-couldnt-get-api-group-connection-refused

### kubectl "dial tcp: lookup ... no such host", Fix DNS in CI
<!-- slug: kubectl-server-no-such-host -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/kubectl-server-no-such-host

**Symptom.** A command fails with `Unable to connect to the server: dial tcp: lookup <host> on <resolver>: no such host`. It fails before the TLS handshake, name resolution never produced an address.

kubectl output:
```
Unable to connect to the server: dial tcp: lookup
abc123.gr7.us-east-1.eks.amazonaws.com on 10.0.0.2:53: no such host
```

**Likely causes**
- **Stale or wrong API server hostname**: The kubeconfig `server:` points at a cluster endpoint that was deleted/renamed, so the DNS name no longer exists.
- **Transient DNS failure on the runner**: A momentary resolver hiccup or a not-yet-propagated record for a brand-new cluster makes lookup fail; it often resolves on retry.

**Durable fix**

*Verify the hostname resolves and retry*

Resolve the endpoint directly; if it is transient, a short retry clears it.

Terminal:
```
host=$(kubectl config view --minify -o jsonpath='{.clusters[0].cluster.server}')
echo "$host"
nslookup "${host#https://}"
for i in 1 2 3; do kubectl get nodes && break; sleep 5; done
```

*Regenerate kubeconfig for the current endpoint*

1. For cloud clusters, refresh credentials so the current API hostname is written.
2. Confirm the cluster still exists and its endpoint name is current.
3. Check the runner’s resolver is reachable (VPC DNS, corporate resolver).

Terminal:
```
aws eks update-kubeconfig --name my-cluster --region us-east-1
```

**Prevent recurrence.** Generate kubeconfig fresh in CI so the endpoint name is always current.

Wrap early kubectl calls in a bounded retry to absorb DNS blips.

Ensure the runner uses a resolver that can see the cluster’s DNS zone.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-server-no-such-host

### Kubernetes "pull QPS exceeded" / "context canceled" Image Pull, Fix in CI
<!-- slug: k8s-image-pull-progress-deadline -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/k8s-image-pull-progress-deadline

**Symptom.** Pod events show a pull that started then aborted with `context canceled` or a pull that makes no progress and is retried, before the image finally lands. It is intermittent, a re-pull (or simply waiting for the kubelet retry) succeeds.

kubectl describe pod:
```
Failed to pull image "registry/api:1.0": rpc error: code = Canceled desc =
context canceled
Normal  Pulling  kubelet  Pulling image "registry/api:1.0"   (retry)
```

**Likely causes**
- **Large image over a slow/congested link**: A multi-gigabyte image pulled over a congested node network stalls long enough to trip the kubelet’s pull progress deadline, aborting that attempt.
- **Transient registry/network interruption**: A momentary connection drop or registry slowdown cancels the in-flight pull; the next attempt usually proceeds normally.

**Durable fix**

*Let the kubelet retry, and confirm progress*

These aborts are transient. The kubelet retries pulls automatically; watch the events to confirm it ultimately succeeds.

Terminal:
```
kubectl get events --field-selector involvedObject.name=<pod> --watch
```

> Retrying only helps a transient stall. If the pull fails for auth (401/403) or a missing tag (404), no number of retries will fix it, address that instead.

*Reduce pull time so it does not stall*

1. Shrink images (multi-stage builds, slimmer bases) so pulls finish well within the deadline.
2. Pre-pull hot images (DaemonSet) or pin digests so cached layers are reused across nodes.
3. Serve images from a closer/internal registry or pull-through cache to cut transfer time.

**Prevent recurrence.** Keep images small so pulls complete quickly and reliably.

Use a nearby registry/mirror and pin digests for layer reuse.

Pre-pull large base images onto nodes to avoid per-pod transfer stalls.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-image-pull-progress-deadline

### Kubernetes Image Pull "i/o timeout" / "connection reset", Fix Transient Pulls
<!-- slug: k8s-image-pull-network-flaky -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/k8s-image-pull-network-flaky

**Symptom.** Pod events show `failed to pull image ... dial tcp <ip>:443: i/o timeout` or `connection reset by peer`, then `ImagePullBackOff`, then a successful pull on a later attempt. It is intermittent and not tied to a specific image.

kubectl describe pod:
```
Failed to pull image "registry/api:1.0": rpc error: code = Unknown desc =
failed to do request: Head "https://registry/v2/api/manifests/1.0":
dial tcp 10.0.0.5:443: i/o timeout
```

**Likely causes**
- **Transient node→registry network fault**: A brief connectivity blip, NAT gateway saturation, or a momentary registry outage makes the node’s pull time out or get reset. Nothing is wrong with the image.
- **Registry under load**: An overloaded or rate-pressured registry drops/resets connections intermittently; the same pull works moments later.

**Durable fix**

*Let the kubelet retry the transient failure*

The kubelet backs off and retries pulls. For a network blip this usually clears without intervention.

Terminal:
```
kubectl describe pod <pod> | grep -A2 -i 'failed to pull'
kubectl get events --field-selector involvedObject.name=<pod>
```

> Retry only fixes transient network faults. A persistent timeout to one host points at DNS/egress/firewall, fix the network path, not by retrying forever.

*Harden the path for repeated blips*

1. Use an in-region/internal registry or pull-through cache to shorten and stabilize the path.
2. Pin digests and pre-pull hot images so fewer pulls cross the flaky link.
3. If timeouts are persistent to one registry, check node egress, NAT, DNS, and security groups.

**Prevent recurrence.** Serve images from a nearby/internal registry to reduce exposure to WAN blips.

Pre-pull and digest-pin images so transient pulls matter less.

Monitor node egress/NAT capacity so saturation does not cause pull timeouts.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-image-pull-network-flaky

### Kubernetes DNS "no servers could be reached" / SERVFAIL, Fix In-Cluster DNS in CI
<!-- slug: k8s-coredns-resolution-failure -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/k8s-coredns-resolution-failure

**Symptom.** An app or test fails to resolve `*.svc.cluster.local` (or external hosts) with `no servers could be reached` / `SERVFAIL`, while pod-to-pod by IP works. It can be intermittent when CoreDNS is overloaded or restarting.

pod shell:
```
$ nslookup api.prod.svc.cluster.local
;; connection timed out; no servers could be reached
# or from the app:
Error: getaddrinfo EAI_AGAIN api.prod.svc.cluster.local
```

**Likely causes**
- **CoreDNS unhealthy or overloaded**: CoreDNS pods crashing, OOMKilled, or saturated cause lookups to time out or SERVFAIL. A transient restart produces intermittent failures that recover on their own.
- **Traffic to DNS blocked**: A NetworkPolicy or firewall dropping UDP/TCP 53 to kube-dns means queries never reach CoreDNS, surfacing as "no servers could be reached".
- **Resolver/ndots misconfiguration**: A wrong cluster DNS IP in the pod resolv.conf, or a high `ndots` causing many search-domain permutations, makes lookups slow or fail under load.

**Durable fix**

*Check CoreDNS health and DNS reachability*

Terminal:
```
kubectl -n kube-system get pods -l k8s-app=kube-dns
kubectl -n kube-system logs -l k8s-app=kube-dns --tail=50
kubectl run dnstest --rm -it --image=busybox:1.36 --restart=Never -- nslookup kubernetes.default
```

*Restore DNS, then let transient blips retry*

1. If CoreDNS is crashing/OOM, fix its resources/config so it is healthy.
2. If a NetworkPolicy blocks 53, allow egress to kube-dns explicitly.
3. For a brief CoreDNS restart, a retry/backoff in the client clears the transient failure.

> Retry only helps a transient CoreDNS blip. A NetworkPolicy block or a wrong DNS IP fails every time, fix the config rather than retrying.

**Prevent recurrence.** Run CoreDNS with adequate resources/replicas and monitor its health.

Allow DNS egress (UDP/TCP 53) whenever you apply default-deny NetworkPolicies.

Keep cluster DNS config (resolv.conf, ndots) correct on nodes/pods.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-coredns-resolution-failure

### Kubernetes Image Pull "dial tcp i/o timeout" to Registry, Fix in CI
<!-- slug: k8s-image-pull-i-o-timeout-registry -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/k8s-image-pull-i-o-timeout-registry

**Symptom.** Pod events show `Failed to pull image "..." : ... dial tcp <ip>:443: i/o timeout`, then a retry. It is intermittent, some pulls on the same node succeed, and re-pulling the image generally works.

kubectl describe pod:
```
Failed to pull image "registry.example.com/api:1.0": rpc error: code = Unknown
desc = failed to resolve reference ...: dial tcp 203.0.113.10:443: i/o timeout
```

**Likely causes**
- **Transient network/egress blip**: A momentary loss of egress (NAT gateway hiccup, route flap) keeps the node from reaching the registry within the timeout. The next attempt usually connects.
- **Registry slow or overloaded**: A registry that is briefly slow to accept connections causes the dial to time out; it recovers as load eases.

**Durable fix**

*Confirm it is transient and let the kubelet retry*

Watch the events, the kubelet re-pulls on a back-off. A retry succeeding confirms a network blip, not a config error.

Terminal:
```
kubectl get events --field-selector involvedObject.name=<pod> --watch
kubectl describe pod <pod> | grep -A2 -i 'i/o timeout'
```

> Retry only helps a transient timeout. A 401/403 (auth) or 404/manifest-unknown (bad reference) fails every time, fix those instead of retrying.

*Reduce dependence on a flaky path*

1. Serve images from an in-region registry or pull-through cache to shorten the network path.
2. Pre-pull hot images onto nodes (DaemonSet) so per-pod pulls are rare.
3. Ensure node egress (NAT/route) is reliable and not saturated.

**Prevent recurrence.** Use a nearby/internal registry or pull-through cache to cut transfer distance.

Pre-pull and pin digests so cached layers are reused across nodes.

Keep node egress capacity healthy so transient timeouts are rare.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-image-pull-i-o-timeout-registry

### kubectl exec "error dialing backend" / WebSocket Upgrade Failed in CI
<!-- slug: kubectl-exec-websocket-upgrade-failed -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/kubectl-exec-websocket-upgrade-failed

**Symptom.** `kubectl exec` fails with `error dialing backend` or `unable to upgrade connection`. Re-running the same command shortly after often works, which points to a transient connectivity issue rather than a config error.

kubectl output:
```
error: unable to upgrade connection: error dialing backend: dial tcp 10.0.1.5:10250:
i/o timeout
# or
error: unable to upgrade connection: pod does not exist
```

**Likely causes**
- **Transient API-server↔kubelet connectivity blip**: The connection upgrade tunnels to the kubelet on the node. A brief network/route hiccup or a momentary kubelet stall fails the dial, and it clears once connectivity recovers.
- **Proxy/load-balancer dropping the upgrade**: An intermediary that does not cleanly pass WebSocket/SPDY upgrades, or is briefly overloaded, can intermittently fail the connection without a persistent cause.

**Durable fix**

*Retry the exec with a bounded backoff*

Because the failure is usually transient, a short bounded retry often clears it.

Terminal:
```
for i in 1 2 3; do
  kubectl exec deploy/api -- echo ok && break
  sleep $((i*3))
done
```

> Retry only helps when the cause is transient. If every attempt fails with the same backend address, check the kubelet/node health and any proxy in the path rather than retrying forever.

*Rule out a non-transient cause*

1. Confirm the pod is Running and the node is Ready (`kubectl get pod -o wide`, `kubectl get nodes`).
2. Check whether the node’s kubelet (port 10250) is reachable from the API server.
3. Verify any ingress proxy/LB in front of the API server forwards WebSocket upgrades.

**Prevent recurrence.** Wrap CI exec/port-forward calls in a bounded retry to absorb transient blips.

Keep nodes and kubelets healthy so the streaming backend is reachable.

Ensure proxies in front of the API server pass WebSocket/SPDY upgrades.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-exec-websocket-upgrade-failed

### Kubernetes Image Pull Rate Limit / Timeout, Fix in CI
<!-- slug: k8s-image-pull-rate-limit -->
Area: kubernetes · class: network · Source: https://latchkey.dev/learn/kubernetes/k8s-image-pull-rate-limit

**Symptom.** Pod events show `toomanyrequests: You have reached your pull rate limit` or a pull `i/o timeout`/`context deadline exceeded` from the registry, then `ImagePullBackOff`. It is intermittent, a retry frequently succeeds.

kubectl describe pod:
```
Failed to pull image "node:20": toomanyrequests: You have reached your pull
rate limit. https://www.docker.com/increase-rate-limit
```

**Likely causes**
- **Anonymous Docker Hub rate limit**: Nodes pulling anonymously from Docker Hub share an IP-based quota. On busy clusters/CI that quota is exhausted quickly, returning 429 toomanyrequests.
- **Slow or congested pull**: A large image over a congested link can exceed the runtime’s pull timeout, surfacing as a transient i/o timeout that succeeds on a later attempt.

**Durable fix**

*Authenticate pulls to raise the quota*

An authenticated pull is tied to your account, not the shared node IP, and gets a much higher limit.

Terminal:
```
kubectl create secret docker-registry dockerhub \
  --docker-server=https://index.docker.io/v1/ \
  --docker-username="$DH_USER" --docker-password="$DH_TOKEN"
# attach via the workload's ServiceAccount
```

*Mirror or cache base images*

1. Pull through a registry mirror or your own registry (ECR/GCR/GHCR).
2. Pin digests so already-pulled layers are reused across nodes.
3. Pre-pull hot images onto nodes (DaemonSet) to avoid per-pod pulls.

*Let the kubelet retry the transient failure*

Rate-limit and timeout pulls are time-windowed; the kubelet’s built-in back-off retry usually succeeds without intervention.

> Retrying only helps when the failure is transient. If you are unauthenticated and persistently over quota, authenticate or mirror, retrying alone will keep hitting the wall.

**Prevent recurrence.** Authenticate all Docker Hub pulls in CI/cluster, even for public images.

Serve base images from a registry you control or a pull-through cache.

Pin digests so cached layers are reused.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-image-pull-rate-limit

### Nx Cloud "Unauthorized" / Invalid Access Token in CI
<!-- slug: nx-cloud-access-token-unauthorized -->
Area: monorepo-tools · class: network · Source: https://latchkey.dev/learn/monorepo-tools/nx-cloud-access-token-unauthorized

**Symptom.** A run prints an Nx Cloud "Unauthorized" or "invalid access token" message and falls back to local execution (or fails the step). A missing/rotated token fails every time; a 5xx from Nx Cloud is intermittent and passes on rerun.

Nx output:
```
 NX   Nx Cloud Problem

   Unauthorized: the provided access token is invalid or has been revoked.
   Caching and distributed execution are disabled for this run.
```

**Likely causes**
- **Missing or wrong access token**: The `NX_CLOUD_ACCESS_TOKEN` (or `nxCloudAccessToken` in nx.json) is unset in CI, or a read-only token is used where a read-write one is required to write cache entries.
- **Token rotated or revoked**: A workspace token was rotated in Nx Cloud but the CI secret was not updated, so every run authenticates with a dead credential.
- **Transient Nx Cloud connectivity**: A timeout or 5xx from the Nx Cloud endpoint can surface as an auth/connection failure; these are transient and succeed on retry.

**Durable fix**

*Provide the token via secret*

Set the access token from a CI secret so runs authenticate. Use a read-write token on trusted CI to populate the cache.

.github/workflows/ci.yml:
```
env:
  NX_CLOUD_ACCESS_TOKEN: ${{ secrets.NX_CLOUD_ACCESS_TOKEN }}
# then
- run: nx affected -t build
```

*Rotate and re-sync the secret*

1. Generate a fresh token in the Nx Cloud workspace settings.
2. Update the CI secret to match, and confirm read-write scope for cache writes.
3. Re-run; the run should report Nx Cloud enabled.

*Degrade gracefully on outages*

Treat Nx Cloud as best-effort so a transient outage does not fail the build, the local cache still works.

> A 5xx or timeout from Nx Cloud is transient; a retry usually succeeds. On a self-healing runner a connectivity blip to the cache service can be retried automatically rather than failing CI.

**Prevent recurrence.** Store `NX_CLOUD_ACCESS_TOKEN` as a CI secret and rotate it in lockstep with Nx Cloud.

Use a read-write token only on trusted branches; PRs from forks should be read-only.

Do not hard-fail the pipeline on a transient Nx Cloud connectivity error.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/nx-cloud-access-token-unauthorized

### Turborepo Remote Cache Off, TURBO_TOKEN/TURBO_TEAM Missing in CI
<!-- slug: turbo-remote-cache-token-team-missing -->
Area: monorepo-tools · class: network · Source: https://latchkey.dev/learn/monorepo-tools/turbo-remote-cache-token-team-missing

**Symptom.** CI never reports remote cache hits and rebuilds everything, with no "FULL TURBO". A missing token/team fails this way every run; a 5xx from the cache backend is intermittent and recovers on rerun.

turbo output:
```
• Remote caching disabled
  (no TURBO_TOKEN / TURBO_TEAM provided)

Tasks:    6 successful, 6 total
Cached:    0 cached, 6 total
```

**Likely causes**
- **TURBO_TOKEN or TURBO_TEAM not set**: Remote caching needs both an access token and the team/owner slug. Missing either disables remote caching and turbo falls back to local only.
- **Team slug mismatch**: A `TURBO_TEAM` that does not match the token’s team rejects cache reads/writes, so nothing is shared.
- **Transient remote-cache outage**: A timeout or 5xx from the remote cache endpoint temporarily disables sharing; this is transient and succeeds on retry.

**Durable fix**

*Provide token and team in CI*

Set both from secrets so remote caching authenticates.

.github/workflows/ci.yml:
```
env:
  TURBO_TOKEN: ${{ secrets.TURBO_TOKEN }}
  TURBO_TEAM: my-team
# then
- run: turbo run build
```

*Confirm caching engaged*

A summary run shows whether remote caching is active and what hit.

Terminal:
```
turbo run build --summarize
# inspect the .turbo/runs/*.json summary for "remoteCache": { "enabled": true }
```

*Tolerate a transient cache outage*

> A 5xx/timeout from the remote cache is transient; the local cache still works and a retry usually restores sharing. On a self-healing runner a remote-cache connectivity blip can be retried automatically.

**Prevent recurrence.** Set both `TURBO_TOKEN` and `TURBO_TEAM` as CI secrets/vars.

Keep `TURBO_TEAM` matched to the token’s team/owner slug.

Use `--summarize` to verify remote caching is actually engaged.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/turbo-remote-cache-token-team-missing

### Bazel "module not found" in MODULE.bazel (bzlmod), Fix in CI
<!-- slug: bazel-module-not-found-bzlmod -->
Area: monorepo-tools · class: network · Source: https://latchkey.dev/learn/monorepo-tools/bazel-module-not-found-bzlmod

**Symptom.** A build fails during module resolution with "module <name> not found" or "version <x> not found in registry". A typo/wrong version fails every time; a registry timeout is transient and passes on rerun.

Bazel output:
```
ERROR: Error computing the main repository mapping:
  in module dependency chain <root> -> rules_js@1.34.0:
  module "rules_js" version "1.34.0" not found in registry
  https://bcr.bazel.build/
```

**Likely causes**
- **Dependency or version not in the registry**: A `bazel_dep(name="rules_js", version="1.34.0")` referencing a version the registry does not have (typo, yanked, or not yet published) fails resolution.
- **Module not declared at all**: Loading from a repo whose `bazel_dep` is missing from `MODULE.bazel` leaves the module unresolved.
- **Registry unreachable**: A network blip or 5xx from the Bazel Central Registry (or a private registry) times out resolution; transient and retryable.

**Durable fix**

*Declare the dep with a valid version*

Add `bazel_dep` with a version that exists in the registry.

MODULE.bazel:
```
# MODULE.bazel
bazel_dep(name = "rules_js", version = "1.42.3")
bazel_dep(name = "aspect_rules_ts", version = "2.4.0")
```

*Resolve and inspect the module graph*

See exactly what bzlmod resolved (or failed to).

Terminal:
```
bazel mod graph
bazel mod explain rules_js
```

*Harden registry access*

1. Pin versions that exist in the Bazel Central Registry (or your private registry).
2. For transient registry failures, retry; the resolution is cached after success.
3. On a self-healing runner a registry connectivity blip can be retried automatically.

**Prevent recurrence.** Pin `bazel_dep` versions that exist in your registry; bump deliberately.

Run `bazel mod graph` in CI to validate the module graph.

Persist Bazel’s repository cache so registry flake is less impactful.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/bazel-module-not-found-bzlmod

### Bazel Remote Execution "capabilities" Failure in CI
<!-- slug: bazel-remote-execution-capabilities -->
Area: monorepo-tools · class: network · Source: https://latchkey.dev/learn/monorepo-tools/bazel-remote-execution-capabilities

**Symptom.** Actions fail with "Remote Execution Strategy unavailable" or a capabilities/platform mismatch against the RBE endpoint. A misconfig fails every run; an RBE outage is intermittent and recovers with `--remote_local_fallback` or a retry.

Bazel output:
```
ERROR: Failed to query remote execution capabilities:
  UNAVAILABLE: io exception
ERROR: Remote execution is requested but no remote executor is available.
```

**Likely causes**
- **RBE endpoint unreachable**: A network blip, DNS failure, or overloaded RBE backend times out the capabilities query, so no actions can run remotely.
- **Execution platform/capabilities mismatch**: The declared `--remote_executor` platform or the toolchain’s exec properties do not match what the backend offers, rejecting actions.
- **Auth/TLS misconfiguration**: A missing credential or TLS trust problem rejects the connection to the RBE service.

**Durable fix**

*Fall back locally on RBE outages*

Let actions run locally when the executor is briefly unavailable so a transient outage does not fail the build.

.bazelrc:
```
# .bazelrc
build:remote --remote_executor=grpcs://rbe.example:443
build:remote --remote_local_fallback
build:remote --remote_retries=3 --remote_timeout=120
```

> `--remote_local_fallback` plus retries keeps CI green during a transient RBE outage. On a self-healing runner an RBE connectivity blip can be retried automatically.

*Fix platform and auth config*

1. Match the exec platform / `exec_properties` to what the RBE backend supports.
2. Verify the executor URL, scheme, and port, and refresh credentials/TLS trust.
3. Use `--announce_rc` to confirm the remote config group actually applied.

**Prevent recurrence.** Set `--remote_local_fallback` so RBE outages degrade to local builds.

Keep exec platform/properties matched to the RBE backend.

Rotate RBE credentials before expiry and monitor backend availability.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/bazel-remote-execution-capabilities

### Bazel "bazel test" Flaky Tests, Fix Intermittent Failures in CI
<!-- slug: bazel-test-flaky-retries -->
Area: monorepo-tools · class: network · Source: https://latchkey.dev/learn/monorepo-tools/bazel-test-flaky-retries

**Symptom.** A `bazel test` target fails intermittently and passes when re-run, often as TIMEOUT or a network/order-dependent failure. The same target passes most of the time, which distinguishes flake from a real regression.

Bazel output:
```
//svc:integration_test    FAILED in 1 out of 3 in 30.4s
  Stats over 3 runs: max = 30.4s, min = 1.2s, avg = 12.0s
  (one run TIMED OUT contacting a live endpoint)
```

**Likely causes**
- **Non-hermetic test (network/time/shared state)**: A test hitting a live endpoint, depending on wall-clock time, or sharing mutable state with other tests fails intermittently.
- **Timeout under runner load**: On a busy runner a test exceeds its declared `timeout`/`size`, failing as TIMEOUT even though the logic is fine.
- **Order or parallelism dependence**: A test that assumes it runs alone breaks when Bazel schedules it concurrently with others.

**Durable fix**

*Isolate the test and right-size its budget*

Make the test hermetic and give it a realistic size/timeout so load does not fail it.

BUILD.bazel:
```
sh_test(
    name = "integration_test",
    size = "large",          # bigger time budget
    flaky = True,            # retry known-flaky tests
    tags = ["exclusive"],    # do not run concurrently
)
```

*Retry transient flakes while fixing the root cause*

Allow a few attempts so a transient network blip does not fail CI, but treat persistent flake as a bug.

Terminal:
```
bazel test //svc:integration_test --flaky_test_attempts=3 --runs_per_test=5
```

> Retries mask a network blip but not a real defect. On a self-healing runner a transient network-bound test failure can be retried automatically; a test that fails every run is a genuine regression to fix.

**Prevent recurrence.** Make tests hermetic, no live network, no wall-clock assumptions, no shared state.

Right-size `size`/`timeout` and tag order-sensitive tests `exclusive`.

Quarantine known-flaky tests with `flaky = True` while you fix them.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/bazel-test-flaky-retries

### Bazel "Repository could not be fetched" in CI
<!-- slug: bazel-repository-could-not-be-fetched -->
Area: monorepo-tools · class: network · Source: https://latchkey.dev/learn/monorepo-tools/bazel-repository-could-not-be-fetched

**Symptom.** Fetching an external dependency fails with "Repository <name> could not be fetched" or "Error downloading". A retry frequently succeeds for network blips, while a moved URL or bad checksum fails the same way every time.

Bazel output:
```
ERROR: An error occurred during the fetch of repository 'com_google_protobuf':
   Error downloading [https://mirror.example/protobuf-3.21.tar.gz] to ...:
   Read timed out / 503 Service Unavailable
```

**Likely causes**
- **Transient network or mirror failure**: A timeout, reset, or 5xx from the download mirror fails the fetch. Nothing is wrong with the build, the source was briefly unreachable.
- **Moved or dead URL**: A release artifact relocated or was removed, so the declared `urls` no longer resolve and the fetch fails deterministically.
- **Checksum mismatch**: If the declared `sha256` does not match the downloaded bytes (re-tagged release, wrong URL), Bazel rejects the artifact.

**Durable fix**

*Retry, then add backup mirrors*

For transient failures a retry is enough; for resilience, list multiple `urls` so Bazel falls back.

MODULE.bazel / WORKSPACE:
```
http_archive(
    name = "com_google_protobuf",
    sha256 = "abc123...",
    urls = [
        "https://mirror.bazel.build/github.com/protocolbuffers/protobuf/...tar.gz",
        "https://github.com/protocolbuffers/protobuf/...tar.gz",
    ],
)
```

> Listing a mirror plus the canonical URL lets Bazel fall back automatically when one source is down, turning a hard failure into a retry.

*Fix a moved URL or checksum*

1. If the URL 404s, update `urls` to the current artifact location.
2. If the checksum mismatches, recompute `sha256` from the trusted artifact and update it.
3. Use a repository cache (`--repository_cache`) so a once-fetched artifact survives network flake.

**Prevent recurrence.** List a mirror plus the canonical URL for every external archive.

Pin and verify `sha256` for reproducible, tamper-evident fetches.

Persist `--repository_cache` across CI runs to reduce network dependence.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/bazel-repository-could-not-be-fetched

### Bazel Remote Cache Errors in CI, Fix Connection Failures
<!-- slug: bazel-remote-cache-error -->
Area: monorepo-tools · class: network · Source: https://latchkey.dev/learn/monorepo-tools/bazel-remote-cache-error

**Symptom.** The build prints remote-cache warnings or fails with "Failed to query remote execution capabilities" or repeated upload/download errors against the cache endpoint. Often intermittent and tied to the network or the cache service’s availability.

Bazel output:
```
WARNING: Error reading from the remote cache:
  Failed to query remote execution capabilities:
  UNAVAILABLE: io exception
ERROR: Failed to fetch blobs because they do not exist remotely.
```

**Likely causes**
- **Cache endpoint unreachable or slow**: A network blip, DNS failure, or an overloaded cache backend makes the gRPC/HTTP cache endpoint time out, so reads and writes fail.
- **Auth or TLS misconfiguration**: A missing/expired credential or a TLS trust problem rejects the connection to the remote cache or RBE service.

**Durable fix**

*Let Bazel tolerate cache failures*

Treat the remote cache as best-effort so a cache outage degrades to a local build instead of failing.

.bazelrc:
```
build --remote_cache=grpcs://cache.example:443
build --remote_local_fallback
build --remote_upload_local_results=true
# do not hard-fail on cache errors
build --noremote_accept_cached --remote_retries=3
```

> `--remote_local_fallback` (and not hard-failing on cache errors) keeps the build green when the cache is briefly unavailable, the cache is an optimization, not a dependency.

*Fix auth and endpoint config*

1. Verify the cache URL, scheme (grpc/grpcs/http/https), and port.
2. Refresh credentials/headers (`--remote_header`) and confirm TLS trust.
3. Raise `--remote_timeout` for slow links and add `--remote_retries`.

**Prevent recurrence.** Set `--remote_local_fallback` so cache outages do not fail builds.

Add `--remote_retries` and a sane `--remote_timeout` for flaky links.

Monitor cache backend availability and rotate credentials before expiry.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/monorepo-tools/bazel-remote-cache-error

### Xcode "resolvePackageDependencies" Fails in CI
<!-- slug: xcode-resolve-package-dependencies-failed -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/xcode-resolve-package-dependencies-failed

**Symptom.** `xcodebuild -resolvePackageDependencies` exits non-zero before any build, reporting it could not clone or resolve one of the package URLs. A network-caused failure often passes on retry; a missing credential or bad URL fails every time.

xcodebuild output:
```
xcodebuild -resolvePackageDependencies -workspace App.xcworkspace -scheme App
error: failed to resolve dependencies:
  Failed to clone repository https://github.com/your-org/private-kit.git:
  fatal: Authentication failed
```

**Likely causes**
- **Transient clone or network failure**: A timeout or reset while cloning a package from GitHub leaves the graph unresolved. These blips clear on their own and are unrelated to your manifest.
- **Private package without credentials**: A package hosted on a private repo needs a token or SSH key the runner does not have, so the clone is rejected with an auth error.

**Durable fix**

*Retry, and warm the package cache*

For transient failures, retry resolution; cache the resolved packages so most clones are already local.

Terminal:
```
for i in 1 2 3; do \
  xcodebuild -resolvePackageDependencies -workspace App.xcworkspace -scheme App && break || sleep 15; \
done
```

*Provide credentials for private packages*

Inject a token via a git credential helper (or use SSH) so private package URLs resolve.

Terminal:
```
git config --global url."https://x-access-token:${GH_TOKEN}@github.com/".insteadOf "https://github.com/"
xcodebuild -resolvePackageDependencies -workspace App.xcworkspace -scheme App
```

*Refresh a stale resolved file*

1. If `Package.resolved` pins a tag that was force-moved or deleted, resolution fails deterministically.
2. Delete `*.xcworkspace/xcshareddata/swiftpm/Package.resolved` and re-resolve to repin.
3. Commit the regenerated `Package.resolved` so every runner resolves the same graph.

**Prevent recurrence.** Commit `Package.resolved` so the package graph is reproducible.

Cache the SPM clone/derived-data directory keyed on `Package.resolved`.

Use a git credential helper or SSH for private package sources.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/xcode-resolve-package-dependencies-failed

### CocoaPods "pod repo update" Slow / Hanging in CI
<!-- slug: cocoapods-pod-repo-update-slow -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/cocoapods-pod-repo-update-slow

**Symptom.** `pod install`/`pod repo update` stalls for minutes on "Updating spec repo `master`" or "Setting up CocoaPods master repo". The job is not failing, it is downloading the entire legacy spec git history.

pod output:
```
Updating spec repo `master`
  $ /usr/bin/git -C ... fetch origin
  (no output for several minutes...)
```

**Likely causes**
- **Cloning the legacy git Specs repo**: The old `master` spec repo is gigabytes of git history. Cloning or fetching it on every CI run is slow and can look like a hang.
- **No cache for the CocoaPods state**: Without caching `~/.cocoapods`, every run re-fetches the index from scratch, multiplying the cost.

**Durable fix**

*Use the CDN source instead of the git repo*

The CDN serves only the specs you need, avoiding the giant git clone.

Podfile:
```
# Podfile
source 'https://cdn.cocoapods.org/'

# Then install without touching the legacy master repo:
pod install
```

*Cache CocoaPods state between runs*

Cache `~/.cocoapods` so the index is reused instead of re-fetched.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cocoapods
    key: pods-${{ hashFiles('Podfile.lock') }}
```

**Prevent recurrence.** Use the `cdn.cocoapods.org` source, not the git master repo.

Cache `~/.cocoapods` keyed on `Podfile.lock`.

Avoid `pod repo update` unless you actually need a fresh index.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/cocoapods-pod-repo-update-slow

### Elixir "mix deps.get" Hex Timeout in CI
<!-- slug: mix-deps-get-hex-timeout -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/mix-deps-get-hex-timeout

**Symptom.** `mix deps.get` fails partway through fetching with a timeout, closed connection, or Hex registry fetch error. Re-running the job usually succeeds with no change, the hallmark of a transient network issue.

mix output:
```
Failed to fetch record for 'hexpm/phoenix' from registry (using cache instead)
** (Mix) Could not fetch dependencies, error: :timeout
  request to https://repo.hex.pm/... timed out
```

**Likely causes**
- **Transient Hex/CDN network failure**: A timeout or reset while fetching from `repo.hex.pm` interrupts the download. These blips clear on their own and are unrelated to your dependencies.
- **No dep cache on the runner**: Without caching `deps`/the Hex cache, every run re-fetches from the network, amplifying the impact of any flake.

**Durable fix**

*Retry the fetch*

Because it is transient, a simple retry usually clears it.

Terminal:
```
for i in 1 2 3; do mix deps.get && break || sleep 15; done
```

*Cache deps and the Hex cache*

Caching between runs means most packages are already local.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      deps
      ~/.hex
      ~/.mix
    key: mix-${{ hashFiles('mix.lock') }}
```

*Use a Hex mirror on restricted networks*

Terminal:
```
export HEX_MIRROR=https://hexpm.your-mirror.example.com
mix deps.get
```

> HEX_MIRROR only changes where packages are fetched from; resolution is unchanged. Use a trusted mirror.

**Prevent recurrence.** Cache `deps`, `~/.hex`, and `~/.mix` keyed on `mix.lock`.

Wrap `mix deps.get` in a small retry loop for Hex flake.

Use an internal Hex mirror for high-volume pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/mix-deps-get-hex-timeout

### CocoaPods "CDN: trunk Repo update failed" in CI
<!-- slug: cocoapods-cdn-trunk-repo-update-failed -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/cocoapods-cdn-trunk-repo-update-failed

**Symptom.** `pod install` prints "CDN: trunk Repo update failed" with a timeout or HTTP 5xx, often mid-fetch of the spec index. Re-running the job usually succeeds with no change, the hallmark of a transient network issue.

pod output:
```
[!] CDN: trunk Repo update failed - 10 error(s):
CDN: trunk URL couldn't be downloaded:
https://cdn.cocoapods.org/all_pods_versions_a_b_c.txt
Response: Timeout was reached
```

**Likely causes**
- **Transient CDN outage or slowness**: The CocoaPods CDN briefly timed out or returned a 5xx. These blips clear on their own and are unrelated to your dependencies.
- **Restrictive network or low timeout on the runner**: A proxy, DNS hiccup, or a short default timeout can make a slow-but-working CDN look failed on a congested runner.

**Durable fix**

*Retry the install*

Because this is transient, a simple retry usually clears it.

Terminal:
```
for i in 1 2 3; do pod install && break || sleep 15; done
```

*Pre-fetch / cache the spec repo*

Cache CocoaPods state between runs so a flaky CDN matters less, and refresh once up front.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cocoapods
    key: pods-${{ hashFiles('Podfile.lock') }}
- run: pod install --repo-update
```

**Prevent recurrence.** Cache `~/.cocoapods` keyed on `Podfile.lock`.

Wrap `pod install` in a small retry loop for CDN flake.

Commit `Podfile.lock` so resolution is deterministic and cacheable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/cocoapods-cdn-trunk-repo-update-failed

### Flutter/Gradle "Could not resolve all artifacts" in CI
<!-- slug: flutter-could-not-resolve-all-artifacts -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/flutter-could-not-resolve-all-artifacts

**Symptom.** The Android build fails with "Could not resolve all artifacts for configuration ..." naming a dependency it could not fetch. When the cause is a network blip it passes on retry; when a repo or version is wrong it fails every time.

Gradle output:
```
Could not resolve all artifacts for configuration ':app:debugRuntimeClasspath'.
> Could not find com.example:widgets:1.4.0.
  Searched in the following locations:
    - https://repo.maven.apache.org/maven2/com/example/widgets/1.4.0/...
```

**Likely causes**
- **Transient download failure**: A timeout or 5xx from Maven Central / Google’s Maven mirror leaves an artifact unresolved. These are flaky and clear on retry.
- **Missing repository or non-existent version**: A dependency hosted on a repo not declared in the build, or a pinned version that was never published, cannot be found anywhere Gradle searched.

**Durable fix**

*Retry and offline-cache the build*

For transient failures, retry; cache the Gradle caches so most artifacts are already local.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.gradle/caches
    key: gradle-${{ hashFiles('**/*.gradle*') }}
- run: cd android && ./gradlew assembleDebug --stacktrace
```

*Declare the repository and fix the version*

If the artifact genuinely is not on the searched repos, add the right one and confirm the version exists.

android/build.gradle:
```
// android/build.gradle
allprojects {
  repositories {
    google()
    mavenCentral()
    maven { url 'https://your-org.example.com/maven' }
  }
}
```

**Prevent recurrence.** Cache `~/.gradle/caches` keyed on your Gradle files.

Declare every repository a dependency needs.

Pin versions that exist on a reachable repository.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/flutter-could-not-resolve-all-artifacts

### Flutter "pub get failed", Connection & Cache Errors in CI
<!-- slug: flutter-pub-get-failed -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/flutter-pub-get-failed

**Symptom.** `flutter pub get` fails with a connection-closed, timeout, or "Hash mismatch"/"Failed to extract" error while downloading. Re-running often works, and repairing the pub cache fixes a corrupt download.

pub output:
```
Connection closed while receiving data, package:dio.
pub get failed
Failed to extract package:image to cache: hash mismatch.
```

**Likely causes**
- **Transient pub.dev network failure**: A dropped connection or timeout while downloading a package. These are flaky and unrelated to your constraints.
- **Corrupt or partial pub cache**: A previous interrupted download left a bad archive in `~/.pub-cache`, so extraction fails with a hash mismatch until the cache is repaired.

**Durable fix**

*Retry, then repair the cache*

Retry the fetch; if a hash mismatch persists, repair the cache to re-download corrupt entries.

Terminal:
```
flutter pub get || (dart pub cache repair && flutter pub get)
```

*Cache the pub cache between runs*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.pub-cache
    key: pub-${{ hashFiles('pubspec.lock') }}
```

*Use a mirror for restricted networks*

On networks that cannot reach pub.dev directly, point pub at an internal mirror.

Terminal:
```
export PUB_HOSTED_URL=https://pub.your-mirror.example.com
flutter pub get
```

> PUB_HOSTED_URL only changes where packages are fetched from; it does not change resolution. Use a trusted mirror.

**Prevent recurrence.** Cache `~/.pub-cache` keyed on `pubspec.lock`.

Wrap `pub get` with a `pub cache repair` fallback for corruption.

Use an internal mirror for high-volume or restricted pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/flutter-pub-get-failed

### sbt "Server access Error" in CI
<!-- slug: sbt-server-access-error -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/sbt-server-access-error

**Symptom.** During `sbt update`/compile, resolution fails with "Server access Error: ... url=https://repo1.maven.org/...". Re-running the job usually succeeds, which is the signature of a transient network issue.

sbt output:
```
[error] Server access Error: Connection reset url=https://repo1.maven.org/maven2/
com/example/lib_2.13/1.0.0/lib_2.13-1.0.0.pom
[error] (update) sbt.librarymanagement.ResolveException: Error downloading com.example:lib_2.13:1.0.0
```

**Likely causes**
- **Transient repository or network failure**: A reset connection, timeout, or 5xx from Maven Central or a mirror interrupts the download. These clear on their own and are unrelated to your build.
- **Flaky proxy or congested runner network**: A proxy hiccup or saturated runner network can drop connections to the artifact repository mid-fetch.

**Durable fix**

*Retry the resolution*

Because it is transient, retrying the update usually clears it.

Terminal:
```
for i in 1 2 3; do sbt update && break || sleep 15; done
```

*Cache the Coursier/Ivy caches*

Caching resolved artifacts between runs means most are local, so a flaky network matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.cache/coursier
      ~/.ivy2/cache
    key: sbt-${{ hashFiles('**/build.sbt', 'project/**') }}
```

*Point at a closer or internal mirror*

1. Configure a repository mirror in `~/.sbt/repositories` or via Coursier.
2. Host an internal proxy (Artifactory/Nexus) for high-volume pipelines.
3. Pin a lockfile (sbt-dependency-lock) so downloads are stable and cacheable.

**Prevent recurrence.** Cache `~/.cache/coursier` and `~/.ivy2/cache` keyed on your build files.

Wrap `sbt update` in a small retry loop for transient flake.

Use an internal artifact mirror to reduce public-repo dependence.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/sbt-server-access-error

### Bun "bun install" Failed in CI, Network & Registry Errors
<!-- slug: bun-install-failed -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/bun-install-failed

**Symptom.** `bun install` fails fetching a package, a connection reset, timeout, 5xx, or a 401/403 for a private package. Transient network errors pass on retry; auth/config errors do not.

bun output:
```
error: Connection closed while downloading tarball for "react"
# or
error: GET https://registry.npmjs.org/@org%2fpkg - 401 Unauthorized
```

**Likely causes**
- **Transient registry failure**: A timeout, reset, or 5xx from the npm registry interrupts a download. These blips clear on their own and are unrelated to your manifest.
- **Missing registry config or auth token**: A private scope without a configured registry/token returns 401/403. Bun needs a `bunfig.toml` (or `.npmrc`) with the registry and credentials.

**Durable fix**

*Retry transient failures and cache installs*

Retry on network flake; cache Bun’s install cache so most packages are already local.

Terminal:
```
for i in 1 2 3; do bun install && break || sleep 10; done
```

*Configure the registry and token for private packages*

Set the scoped registry and an auth token (from a CI secret) so private packages authenticate.

bunfig.toml:
```
# bunfig.toml
[install.scopes]
"@org" = { token = "$BUN_AUTH_TOKEN", url = "https://registry.npmjs.org/" }
```

> Read the token from a CI secret env var; never commit it to bunfig.toml.

**Prevent recurrence.** Cache Bun’s install cache keyed on `bun.lockb`.

Configure private registries/tokens in `bunfig.toml` via CI secrets.

Wrap installs in a retry for transient registry flake.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/bun-install-failed

### Swift Package Manager "failed to resolve dependencies" in CI
<!-- slug: swift-package-resolution-failed -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/swift-package-resolution-failed

**Symptom.** A build or `xcodebuild -resolvePackageDependencies` fails with "failed to resolve dependencies", sometimes naming a package it could not fetch, sometimes a version conflict. Network causes pass on retry; conflicts and stale pins fail every time.

xcodebuild output:
```
error: failed to resolve dependencies:
Dependencies could not be resolved because root depends on 'swift-log' 1.5.0..<2.0.0
and 'metrics' depends on 'swift-log' 1.0.0..<1.5.0.
```

**Likely causes**
- **Stale or conflicting Package.resolved**: A `Package.resolved` that no longer matches `Package.swift`, or two packages requiring non-overlapping versions of a shared dependency, leaves SPM with no solvable set.
- **Unreachable package URL**: A transient network failure or an auth issue cloning a Git package URL (a private repo without credentials) makes resolution fail to fetch the package.

**Durable fix**

*Re-resolve and update the pins*

Refresh the resolved file so it matches the manifest, then resolve.

Terminal:
```
xcodebuild -resolvePackageDependencies -workspace App.xcworkspace -scheme App
# or update pins when a constraint changed:
swift package update
```

*Cache SPM and provide credentials for private packages*

Cache the resolved packages and ensure private Git URLs can authenticate.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/Library/Developer/Xcode/DerivedData/**/SourcePackages
    key: spm-${{ hashFiles('**/Package.resolved') }}
```

*Resolve a version conflict*

1. Read which two requirements conflict in the error.
2. Loosen your own version range so it overlaps the dependency’s.
3. Upgrade the lagging package to a release that accepts the newer shared dependency.

**Prevent recurrence.** Commit `Package.resolved` so CI resolves to the same versions.

Cache the SPM SourcePackages directory keyed on `Package.resolved`.

Provide credentials for any private Git package URLs in CI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/swift-package-resolution-failed

### Elixir/Hex "checksum mismatch" / mix.lock in CI
<!-- slug: elixir-checksum-mismatch -->
Area: more-languages · class: network · Source: https://latchkey.dev/learn/more-languages/elixir-checksum-mismatch

**Symptom.** `mix deps.get` fails with "checksum mismatch" for a package, or warns the dependency does not match the lock. A corrupt download clears after clearing the cache and re-fetching; a genuine lock disagreement needs the lock updated.

mix output:
```
** (Mix) Checksum mismatch against lock (jason 1.4.1)

The checksum on disk does not match the one in mix.lock.
This may happen if the package contents changed or the download was corrupted.
```

**Likely causes**
- **Corrupt or partial download**: An interrupted fetch left a bad archive in the Hex cache, so its checksum no longer matches the lock. Clearing the cache and re-fetching fixes it.
- **Lockfile disagrees with the registry**: A `mix.lock` entry references a checksum that no longer matches the published package (a republished or tampered release), so Mix flags the mismatch.

**Durable fix**

*Clear the Hex cache and re-fetch*

For a corrupt download, drop the cached copy and fetch again.

Terminal:
```
mix deps.clean jason
rm -rf ~/.hex/packages
mix deps.get
```

*Re-resolve the lock if the package legitimately changed*

1. Confirm the package was not maliciously altered before updating the lock.
2. Run `mix deps.update <dep>` to refresh the locked checksum.
3. Commit the updated `mix.lock`.

**Prevent recurrence.** Cache the Hex package cache keyed on `mix.lock`.

Commit `mix.lock` so checksums are reproducible across runners.

Retry `mix deps.get` on transient download corruption.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/elixir-checksum-mismatch

### Node.js "TypeError: fetch failed" (undici) in CI
<!-- slug: node-undici-fetch-failed-in-ci -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-undici-fetch-failed-in-ci

**Symptom.** A request made with the built-in `fetch` rejects with `TypeError: fetch failed`. The same call works locally and often passes when the job is retried, pointing at a flaky network rather than a code bug.

node:
```
TypeError: fetch failed
    at node:internal/deps/undici/undici:13392:13
  cause: Error: connect ECONNREFUSED 127.0.0.1:443
    code: 'ECONNREFUSED'
```

**Likely causes**
- **Transient network or DNS failure**: A dropped connection, slow DNS, or a momentary registry/API blip surfaces as `fetch failed`. These are intermittent and pass on retry.
- **A service or proxy not reachable from the runner**: The target host is firewalled, the proxy env is missing, or a local server under test is not up yet, so the connection is refused.

**Durable fix**

*Inspect err.cause and retry transient failures*

Log `err.cause` to see the underlying code, then wrap the request in a bounded retry for transient classes.

src/http.js:
```
try {
  const res = await fetch(url);
} catch (err) {
  console.error('fetch failed cause:', err.cause);
  throw err;
}
```

> Latchkey self-healing managed runners auto-retry transient network failures, so a one-off `fetch failed` from a network blip is absorbed without a manual rerun.

*Ensure the dependency is reachable*

Confirm DNS/proxy settings and that any local service the test calls is started before the request runs.

1. Check HTTP(S)_PROXY/NO_PROXY env in the runner.
2. Wait for local servers to be ready before issuing requests.
3. Verify the host resolves and is allowlisted from the runner.

**Prevent recurrence.** Always read `err.cause` to classify the underlying failure.

Add bounded retries around outbound calls for genuinely transient classes.

Wait for dependent services to be ready before making requests.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-undici-fetch-failed-in-ci

### Node.js "getaddrinfo ENOTFOUND" - DNS Lookup Failed in Tests in CI
<!-- slug: node-getaddrinfo-enotfound-test-in-ci -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-getaddrinfo-enotfound-test-in-ci

**Symptom.** A test fails with `getaddrinfo ENOTFOUND <host>`. The host name is correct, but resolution fails - sometimes intermittently, sometimes because the test should not hit the network at all.

node:
```
Error: getaddrinfo ENOTFOUND api.internal.test
    at GetAddrInfoReqWrap.onlookup (node:dns:107:26)
  errno: -3008,
  code: 'ENOTFOUND',
  hostname: 'api.internal.test'
```

**Likely causes**
- **Transient DNS resolution failure**: The runner momentarily could not resolve the host. This is intermittent and typically passes on retry.
- **A test reaching an unresolvable host**: A test points at a service alias or external API the CI runner cannot resolve, when it should target a mock or localhost.

**Durable fix**

*Mock or point tests at localhost*

Tests should not depend on external DNS. Use a mock server or a known local host.

1. Replace external hosts with a local mock or fixture server.
2. Inject the base URL via env so tests target 127.0.0.1.
3. Reserve real-network calls for a separate, retryable integration suite.

*Retry genuinely transient DNS blips*

For integration tests that must hit the network, add a bounded retry around the resolving call.

1. Wrap the resolving call (fetch/connect) in a bounded retry.
2. Treat ENOTFOUND as retryable with a small backoff.
3. Cap retries so a truly unresolvable host still fails fast.

> Latchkey self-healing managed runners auto-retry transient DNS/network failures, so an intermittent ENOTFOUND is rerun automatically rather than failing the job.

**Prevent recurrence.** Keep unit tests off the network with mocks and localhost.

Inject hostnames via env so they are environment-aware.

Isolate real-network integration tests into a retryable suite.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-getaddrinfo-enotfound-test-in-ci

### Node.js "connect ECONNREFUSED 127.0.0.1" - Test Server Not Up in CI
<!-- slug: node-econnrefused-test-server-in-ci -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-econnrefused-test-server-in-ci

**Symptom.** An integration test fails with `ECONNREFUSED 127.0.0.1:<port>` early in the run. The server is started in the same job but is not yet accepting connections when the first request fires.

node:
```
Error: connect ECONNREFUSED 127.0.0.1:3000
    at TCPConnectWrap.afterConnect (node:net:1494:16)
  errno: -111,
  code: 'ECONNREFUSED',
  address: '127.0.0.1',
  port: 3000
```

**Likely causes**
- **Tests start before the server listens**: The job launches the server and immediately runs tests. On a loaded runner, startup has not finished binding the port, so the connect is refused.
- **The server crashed or bound a different port**: If startup failed or the port came from an env var that was not set, nothing is listening where the test connects.

**Durable fix**

*Wait for the port before testing*

Use a readiness wait so tests only begin once the server accepts connections.

workflow:
```
- run: npm start &
- run: npx wait-on tcp:127.0.0.1:3000
- run: npm test
```

*Start the server inside the test setup*

Boot the server in a global setup hook and await its "listening" event so there is no race.

test/setup.ts:
```
await new Promise((resolve) =>
  server.listen(3000, resolve)
);
```

> Latchkey self-healing managed runners auto-retry transient startup-race failures, but a deterministic readiness wait is still the real fix.

**Prevent recurrence.** Always wait for readiness (wait-on/health check) before issuing requests.

Bind the server and await its listening event in test setup.

Surface server startup logs so a crash is distinguishable from a race.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-econnrefused-test-server-in-ci

### Node.js "read ECONNRESET" - Flaky HTTP Test in CI
<!-- slug: node-econnreset-flaky-http-test-in-ci -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-econnreset-flaky-http-test-in-ci

**Symptom.** An HTTP test intermittently fails with `read ECONNRESET`. Re-running the same job usually passes, which is the signature of a transient connection reset rather than a real bug.

node:
```
Error: read ECONNRESET
    at TCP.onStreamRead (node:internal/stream_base_commons:217:20)
  errno: -104,
  code: 'ECONNRESET',
  syscall: 'read'
```

**Likely causes**
- **The peer closed a keep-alive connection**: A server or proxy closed an idle keep-alive socket just as the client reused it, producing a reset mid-read. This is intermittent.
- **A transient network reset**: A momentary network disruption between the runner and the host resets the connection. It is not deterministic.

**Durable fix**

*Retry transient resets*

Wrap the request in a bounded retry that treats ECONNRESET as retryable.

test/helpers.ts:
```
async function withRetry(fn, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e) { if (e.code !== 'ECONNRESET' || i === tries - 1) throw e; }
  }
}
```

> Latchkey self-healing managed runners auto-retry transient ECONNRESET failures, so a flaky HTTP test is rerun automatically.

*Disable keep-alive reuse in tests*

Use a fresh connection per test request so a stale keep-alive socket cannot be reset under you.

test/http.ts:
```
const res = await fetch(url, { headers: { Connection: 'close' } });
```

**Prevent recurrence.** Add bounded retries for ECONNRESET in network-bound tests.

Avoid reusing keep-alive sockets across flaky test boundaries.

Isolate real-network tests so resets do not fail unrelated suites.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-econnreset-flaky-http-test-in-ci

### Node.js "Error: socket hang up" in CI
<!-- slug: node-socket-hang-up-in-ci -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-socket-hang-up-in-ci

**Symptom.** An HTTP request fails with `Error: socket hang up`. The failure is intermittent - the same request succeeds on retry - when the cause is a transient drop rather than a logic error.

node:
```
Error: socket hang up
    at connResetException (node:internal/errors:720:14)
    at TLSSocket.socketOnEnd (node:_http_client:519:23)
  code: 'ECONNRESET'
```

**Likely causes**
- **The server closed before responding**: A slow or overloaded server, or one that hit its own timeout, closed the socket before sending a full response. The client sees a hang up.
- **A transient network drop**: A momentary disruption between the runner and host tears down the connection mid-response. It is not deterministic.

**Durable fix**

*Add timeouts and retry transient hang-ups*

Set an explicit request timeout and retry the request when it fails with a hang up.

src/http.ts:
```
const res = await fetch(url, {
  signal: AbortSignal.timeout(10000),
});
```

> Latchkey self-healing managed runners auto-retry transient socket-hang-up failures, so a flaky run reruns automatically.

*Wait for the dependency to be ready*

Ensure the target server is fully up and not still warming before issuing requests in CI.

1. Add a readiness/health check before the first request.
2. Increase the server response timeout if it is genuinely slow.
3. Retry on hang up with a small backoff.

**Prevent recurrence.** Set explicit request timeouts so a slow server fails fast and predictably.

Retry transient hang-ups with bounded backoff.

Gate tests on a readiness check for dependent services.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-socket-hang-up-in-ci

### npm EINTEGRITY "sha512 … integrity checksum failed", Fix in CI
<!-- slug: npm-eintegrity-checksum -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-eintegrity-checksum

**Symptom.** `npm ci`/`npm install` fails mid-download for a specific package, reporting that the sha512 integrity checksum did not match. A clean re-run on a fresh cache often succeeds, which points at a corrupted fetch rather than a bad lockfile.

npm output:
```
npm error code EINTEGRITY
npm error sha512-XYZ... integrity checksum failed when using sha512:
npm error wanted sha512-XYZ... but got sha512-ABC...
npm error (12345 bytes)
```

**Likely causes**
- **Corrupted download or a flaky mirror**: A truncated or mangled tarball from a proxy, mirror, or transient network glitch hashes differently from the recorded integrity, so npm rejects it.
- **A poisoned or stale local/CI cache**: A bad tarball cached in ~/.npm (or a restored CI cache) is replayed on every run, so the same integrity error repeats until the cache entry is cleared.
- **The lockfile integrity no longer matches a republished version**: If a registry served different bytes for a version than the lockfile recorded, the hashes diverge. This is rare on npmjs.org but possible behind a custom registry.

**Durable fix**

*Clear the cache and reinstall*

Force-clean the npm cache so the bad tarball is re-fetched fresh.

Terminal:
```
npm cache clean --force
rm -rf node_modules
npm ci
```

> In CI, also invalidate any cached ~/.npm directory keyed on the lockfile so the poisoned entry is not restored.

*Retry past a flaky mirror*

1. Re-run the job, a corrupted fetch usually succeeds on retry.
2. Raise npm fetch retries so a single bad download self-recovers.
3. If it persists for one package, point at the canonical registry to rule out a bad mirror.

**Prevent recurrence.** Cache ~/.npm keyed on the lockfile, and bust it if EINTEGRITY recurs.

Prefer a reliable registry/mirror for high-volume pipelines.

Commit a clean lockfile so integrity values are stable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-eintegrity-checksum

### Corepack "Signature verification failed" / Cannot Download, Fix in CI
<!-- slug: corepack-signature-verification-failed -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/corepack-signature-verification-failed

**Symptom.** Enabling or running a package manager via Corepack fails with a signature/keyid error or a failed download, before your own install even starts. Re-running on a fresh runner sometimes works, pointing at network or a stale Corepack.

Corepack output:
```
Error: Cannot find matching keyid: {"signatures":[...]}
    at verifySignature (.../corepack/dist/lib/corepack.cjs)
Internal Error: Failed to fetch the latest version of pnpm
```

**Likely causes**
- **An outdated Corepack with a stale key set**: Corepack ships signing keys; an old bundled Corepack may not recognize a newer package-manager release’s signature, producing a keyid error.
- **The package-manager download was blocked or flaky**: Corepack fetches the binary from the registry/CDN. A proxy block or transient failure aborts the download.

**Durable fix**

*Update Corepack, then enable*

Install a current Corepack so its key bundle recognizes recent releases.

Terminal:
```
npm install -g corepack@latest
corepack enable
corepack prepare pnpm@9.7.0 --activate
pnpm install
```

> Pin the package manager via the `packageManager` field in package.json so Corepack provisions a deterministic version.

*Handle the download path*

1. Retry the job, a flaky CDN fetch usually recovers.
2. Ensure the proxy allows Corepack’s download host.
3. Pre-cache the package-manager binary in the runner image for offline-ish CI.

**Prevent recurrence.** Keep Corepack current in CI images.

Pin packageManager for reproducible provisioning.

Allow Corepack’s download host through proxies.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/corepack-signature-verification-failed

### npm "cb() never called!" / Unexpected EOF, Fix Corrupted npm State in CI
<!-- slug: npm-err-cb-never-called -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-err-cb-never-called

**Symptom.** An install aborts with an internal npm error like "cb() never called!" or "Unexpected end of JSON input". It is not a dependency conflict; it points at a damaged cache entry or a partially written file, and a clean cache often resolves it.

npm output:
```
npm error cb() never called!
npm error This is an error with npm itself. Please report this error at:
npm error <https://github.com/npm/cli/issues>
# or:
npm error Unexpected end of JSON input while parsing ...
```

**Likely causes**
- **Corrupted npm cache (_cacache)**: A truncated or damaged entry in ~/.npm/_cacache, often from a killed install or a flaky restore of a cached cache, makes npm read invalid data.
- **Truncated download or interrupted install**: A network drop mid-fetch, or a prior OOM/cancellation, can leave partial files that npm chokes on next run.

**Durable fix**

*Verify or clean the cache and reinstall*

Repair the cache, then do a clean install.

Terminal:
```
npm cache verify
# if that does not clear it:
npm cache clean --force
rm -rf node_modules
npm ci
```

> In CI, also invalidate any restored ~/.npm cache key so the corrupted entry is not brought back on the next run.

*Retry past transient corruption*

1. Re-run the job after cleaning, a one-off truncation usually does not recur.
2. Bust the CI cache key if the error repeats from a restored cache.
3. Update npm if you are on an old version with known cache bugs.

**Prevent recurrence.** Run `npm cache verify` periodically or bust caches on failure.

Avoid killing installs mid-run; let them finish or clean up after.

Keep npm reasonably current.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-err-cb-never-called

### yarn "Integrity check failed" / checksum mismatch, Fix in CI
<!-- slug: yarn-integrity-checksum-failed -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/yarn-integrity-checksum-failed

**Symptom.** `yarn install` fails with "Integrity check failed" (or a checksum-mismatch message in Berry) for a specific package. A clean cache and re-fetch usually fixes it, indicating corruption rather than a wrong lockfile.

yarn output:
```
error https://registry.yarnpkg.com/.../pkg.tgz:
Integrity check failed for "pkg" (computed integrity doesn't match
our records, got "sha512-ABC..." expected "sha512-XYZ...")
```

**Likely causes**
- **Corrupted yarn cache or download**: A damaged tarball in the yarn cache, or a truncated fetch from a mirror, hashes differently from the lockfile’s recorded checksum.
- **A mirror serving different bytes**: A proxy/mirror that returns a re-packaged or differing tarball than the canonical registry breaks the integrity check.

**Durable fix**

*Clean the cache and reinstall*

Force a fresh fetch so the cached bad tarball is discarded.

Terminal:
```
yarn cache clean
rm -rf node_modules
yarn install --immutable
```

> In CI, invalidate the cached yarn cache directory so the corrupted entry is not restored on the next run.

*Rule out a bad mirror*

1. Re-run the job, a transient corrupted fetch usually recovers.
2. Point at the canonical registry to confirm the mirror is the culprit.
3. Regenerate yarn.lock only if you have confirmed the published bytes legitimately changed.

**Prevent recurrence.** Bust the yarn cache when integrity errors recur.

Prefer a reliable registry/mirror in CI.

Keep yarn.lock committed and stable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/yarn-integrity-checksum-failed

### npm ENOTFOUND "request to … failed, reason: getaddrinfo ENOTFOUND", Fix in CI
<!-- slug: npm-enotfound-registry-dns -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-enotfound-registry-dns

**Symptom.** `npm install`/`npm ci` fails before downloading anything with `getaddrinfo ENOTFOUND` for the registry host. The hostname simply did not resolve, so npm never opened a connection.

npm output:
```
npm error code ENOTFOUND
npm error syscall getaddrinfo
npm error errno ENOTFOUND
npm error network request to https://registry.npmjs.org/lodash failed,
reason: getaddrinfo ENOTFOUND registry.npmjs.org
```

**Likely causes**
- **Transient DNS failure on the runner**: A momentary DNS outage or a slow resolver on the CI network means the registry hostname does not resolve. A retry on a fresh runner usually succeeds.
- **A typo or wrong custom registry host**: An `.npmrc` pointing at a misspelled or decommissioned registry hostname produces a permanent ENOTFOUND, the name genuinely does not exist.
- **A proxy or air-gapped network blocks name resolution**: Behind a restrictive proxy, direct DNS to public registries can be blocked; npm must be pointed at an internal mirror whose host the runner can resolve.

**Durable fix**

*Retry and confirm the registry host*

Re-run the job, and verify the configured registry resolves from the runner.

Terminal:
```
npm config get registry
# confirm the host resolves on the runner
node -e "require('dns').lookup('registry.npmjs.org', (e,a)=>console.log(e||a))"
npm ci
```

> A transient ENOTFOUND clears on retry. A persistent one means the configured registry hostname is wrong or unreachable from this network.

*Point at a resolvable mirror*

1. Behind a proxy, set `registry` to an internal mirror whose host the runner can resolve.
2. Raise npm fetch retries so a single DNS blip self-recovers.
3. Pre-warm or cache `~/.npm` so most installs do not hit the network at all.

**Prevent recurrence.** Use a registry host the CI network can always resolve.

Raise fetch-retries so transient DNS blips self-heal.

Cache the npm download cache keyed on the lockfile.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-enotfound-registry-dns

### npm ETIMEDOUT "network request … failed, reason: connect ETIMEDOUT", Fix in CI
<!-- slug: npm-etimedout-registry -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-etimedout-registry

**Symptom.** `npm install`/`npm ci` hangs while fetching, then fails with `connect ETIMEDOUT` or a request timeout for the registry. Re-running the job usually succeeds, the hallmark of a transient network stall.

npm output:
```
npm error code ETIMEDOUT
npm error syscall connect
npm error errno ETIMEDOUT
npm error network request to https://registry.npmjs.org/... failed,
reason: connect ETIMEDOUT 104.16.0.35:443
```

**Likely causes**
- **Transient network congestion or a slow registry**: A congested runner network or an overloaded registry/mirror means the connection cannot complete inside npm’s timeout window.
- **A proxy silently dropping connections**: An egress proxy that blocks or throttles the registry can leave connections hanging until they time out rather than refusing them outright.

**Durable fix**

*Raise the timeout and retries*

Give npm more time and more attempts so a single stall self-recovers.

Terminal:
```
npm config set fetch-retries 5
npm config set fetch-retry-maxtimeout 120000
npm config set fetch-timeout 120000
npm ci
```

*Reduce dependence on the slow path*

1. Cache `~/.npm` so most packages are already local.
2. Point at a closer or internal mirror for high-volume pipelines.
3. Confirm the proxy allows and does not throttle the registry host.

**Prevent recurrence.** Set generous fetch-timeout and fetch-retries in CI.

Cache the npm download cache keyed on the lockfile.

Use a nearby mirror to cut connection latency.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-etimedout-registry

### npm ECONNREFUSED "connect ECONNREFUSED", Fix Registry Connection Refused
<!-- slug: npm-econnrefused-registry -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-econnrefused-registry

**Symptom.** `npm install` fails with `connect ECONNREFUSED` and an IP:port. It frequently points at `127.0.0.1` or an internal mirror address, meaning the configured registry or proxy is down or on the wrong port.

npm output:
```
npm error code ECONNREFUSED
npm error syscall connect
npm error errno ECONNREFUSED
npm error request to http://127.0.0.1:4873/lodash failed,
reason: connect ECONNREFUSED 127.0.0.1:4873
```

**Likely causes**
- **A local or internal mirror is not running**: An `.npmrc` pointing at a local registry proxy (e.g. Verdaccio on 127.0.0.1:4873) gets refused when that service is not started in CI.
- **Wrong proxy host or port**: A `proxy`/`https-proxy` setting pointing at a port nothing listens on causes every request to be refused immediately.

**Durable fix**

*Point npm at a reachable registry*

Verify the registry/proxy address and that the service is actually up.

Terminal:
```
npm config get registry
npm config get proxy
# fall back to the public registry if the mirror is down
npm config set registry https://registry.npmjs.org/
npm ci
```

> ECONNREFUSED is a configuration/availability problem, not a flaky one, the target is reachable but refusing. Fix the host/port or start the mirror.

*Bring up or bypass the mirror*

1. Ensure any local registry proxy is started before `npm ci` in the job.
2. Clear stale `proxy`/`https-proxy` settings if no proxy is needed.
3. Confirm the mirror listens on the host/port your `.npmrc` references.

**Prevent recurrence.** Start internal mirrors before the install step.

Keep proxy settings accurate or unset.

Have a public-registry fallback for mirror outages.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-econnrefused-registry

### npm EAI_AGAIN "getaddrinfo EAI_AGAIN", Fix Temporary DNS Failure in CI
<!-- slug: npm-eai-again-dns-timeout -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-eai-again-dns-timeout

**Symptom.** npm fails with `getaddrinfo EAI_AGAIN` for the registry host, very often during a `docker build` step. The same install works on the host but fails in the build container, pointing at DNS inside the build environment.

npm output:
```
npm error code EAI_AGAIN
npm error syscall getaddrinfo
npm error errno EAI_AGAIN
npm error request to https://registry.npmjs.org/... failed,
reason: getaddrinfo EAI_AGAIN registry.npmjs.org
```

**Likely causes**
- **No working DNS resolver in the build container**: A `docker build` (especially with a custom network or behind a proxy) may have no usable resolver, so name lookups fail temporarily with EAI_AGAIN.
- **A transient resolver overload**: A momentarily overloaded DNS server returns EAI_AGAIN rather than a hard failure; retrying typically succeeds.

**Durable fix**

*Give the build a working resolver*

Configure DNS for the Docker build, or retry past the transient failure.

Terminal:
```
# transient: just retry the job, or raise npm retries
npm config set fetch-retries 5
# docker build with an explicit resolver
docker build --network=host -t app .
# or set DNS in the daemon: { "dns": ["1.1.1.1","8.8.8.8"] }
```

*Reduce DNS reliance*

1. Cache `~/.npm` so most packages resolve from disk, not the network.
2. Point at an internal mirror reachable from the build network.
3. Confirm the proxy/firewall permits DNS from inside the build.

**Prevent recurrence.** Ensure Docker builds have a working DNS resolver.

Raise fetch-retries so temporary lookups recover.

Cache the npm cache to cut DNS lookups.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-eai-again-dns-timeout

### npm ERR_SOCKET_TIMEOUT "Socket timeout", Fix Stalled Registry Downloads in CI
<!-- slug: npm-err-socket-timeout -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-err-socket-timeout

**Symptom.** A download stalls partway and npm aborts with `ERR_SOCKET_TIMEOUT` or "Socket timeout". It is intermittent and usually clears on retry, especially for large tarballs over a congested link.

npm output:
```
npm error code ERR_SOCKET_TIMEOUT
npm error network request to https://registry.npmjs.org/.../big-pkg.tgz failed,
reason: Socket timeout
npm error network This is a problem related to network connectivity.
```

**Likely causes**
- **A connection stalled mid-download**: Congestion or a flaky link lets a large tarball stop streaming long enough to trip the idle socket timeout, so npm kills the request.
- **A slow proxy or mirror under load**: An overloaded proxy/mirror can pause the byte stream past the timeout window, especially for big binary packages.

**Durable fix**

*Raise the socket timeout and retries*

Give slow downloads more headroom and more attempts.

Terminal:
```
npm config set fetch-timeout 300000
npm config set fetch-retries 5
npm config set fetch-retry-maxtimeout 120000
npm ci
```

*Make downloads smaller and local*

1. Cache `~/.npm` so large tarballs are not re-fetched each run.
2. Use a closer/internal mirror to steady the byte stream.
3. Re-run the job, an idle-socket timeout is usually transient.

**Prevent recurrence.** Set a generous fetch-timeout for pipelines pulling large packages.

Cache the npm download cache keyed on the lockfile.

Prefer a reliable, nearby mirror.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-err-socket-timeout

### pnpm ERR_PNPM_TARBALL_INTEGRITY "Got unexpected checksum", Fix in CI
<!-- slug: pnpm-err-pnpm-tarball-integrity -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/pnpm-err-pnpm-tarball-integrity

**Symptom.** `pnpm install` fails for a specific package with `ERR_PNPM_TARBALL_INTEGRITY`, reporting an unexpected checksum. A clean re-fetch on a fresh store often succeeds, pointing at a bad download rather than a bad lockfile.

pnpm output:
```
ERR_PNPM_TARBALL_INTEGRITY  Got unexpected checksum for
"https://registry.npmjs.org/lodash/-/lodash-4.17.21.tgz"
Expected: sha512-XYZ...
Actual:   sha512-ABC...
```

**Likely causes**
- **A corrupted download or flaky mirror**: A truncated or mangled tarball from a proxy, mirror, or transient glitch hashes differently from the recorded integrity, so pnpm rejects it.
- **A poisoned pnpm store or restored cache**: A bad tarball cached in the pnpm content-addressable store (or a restored CI store) replays the same integrity error until the store entry is cleared.
- **The version was republished with different bytes**: If a registry served different bytes than the lockfile recorded, the hashes diverge, rare on npmjs.org but possible behind a custom registry.

**Durable fix**

*Clear the store and reinstall*

Prune the pnpm store so the bad tarball is re-fetched fresh.

Terminal:
```
pnpm store prune
rm -rf node_modules
pnpm install
```

> In CI, also invalidate any cached pnpm store keyed on the lockfile so the poisoned entry is not restored.

*Retry past a flaky mirror*

1. Re-run the job, a corrupted fetch usually succeeds on retry.
2. If it persists for one package, point at the canonical registry to rule out a bad mirror.
3. Regenerate the lockfile only if a version was genuinely republished.

**Prevent recurrence.** Cache the pnpm store keyed on the lockfile, and bust it on integrity errors.

Prefer a reliable registry/mirror for high-volume pipelines.

Commit a clean `pnpm-lock.yaml` so integrity values are stable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/pnpm-err-pnpm-tarball-integrity

### pnpm "ERR_PNPM_NO_OFFLINE_META", Fix Offline Install Cache Miss in CI
<!-- slug: pnpm-err-pnpm-no-offline-meta -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/pnpm-err-pnpm-no-offline-meta

**Symptom.** `pnpm install --offline` (or with `network-concurrency=0`/offline config) fails with `ERR_PNPM_NO_OFFLINE_META`, naming a package whose metadata is not in the store. A normal (online) install would fetch it.

pnpm output:
```
ERR_PNPM_NO_OFFLINE_META  Failed to resolve lodash@^4.17.21 in offline mode.
No metadata in the store for the package.
```

**Likely causes**
- **Offline mode against an unprimed store**: A package (or version) was never fetched into the store, so offline resolution has no metadata for it.
- **A restored store missing some packages**: A partial or stale store cache restored in CI lacks metadata for dependencies the lockfile requires.

**Durable fix**

*Prime the store, then go offline*

Do an online fetch into the store first (or use prefer-offline), then offline installs resolve from it.

Terminal:
```
# prime the store online once:
pnpm fetch
# then offline installs resolve from the store:
pnpm install --offline
# or be lenient: try store first, fall back to network
pnpm install --prefer-offline
```

> `pnpm fetch` populates the store from the lockfile, ideal for warming a cache before offline installs. `--prefer-offline` is a softer option that only hits the network on a miss.

*Cache a complete store*

1. Run `pnpm fetch` keyed on the lockfile so the store has all required metadata.
2. Cache the pnpm store directory across runs.
3. Use `--prefer-offline` instead of strict `--offline` if occasional fetches are acceptable.

**Prevent recurrence.** Warm the store with `pnpm fetch` before offline installs.

Cache the complete pnpm store keyed on the lockfile.

Prefer `--prefer-offline` over strict `--offline` when possible.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/pnpm-err-pnpm-no-offline-meta

### Corepack Signature Mismatch, Fix "does not match signature" in CI
<!-- slug: corepack-signature-mismatch -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/corepack-signature-mismatch

**Symptom.** Corepack aborts before your install runs, reporting that the downloaded package manager does not match the expected signature/hash from the `packageManager` field. Re-running on a clean runner sometimes succeeds, which points at a transient/corrupted download.

Corepack output:
```
Error: Mismatch hashes. Expected sha224.abc..., got sha224.def...
    at validateStream (.../corepack/dist/lib/corepack.cjs)
# packageManager: "pnpm@9.7.0+sha224.<hash>"
```

**Likely causes**
- **A corrupted or partial download**: Corepack fetches the package-manager binary; a truncated or proxy-mangled download hashes differently from the pinned value, so verification fails.
- **A stale Corepack with an old key/hash set**: An outdated bundled Corepack may not validate a newer release’s signature correctly, producing a mismatch.
- **A wrong hash in the packageManager field**: If the `packageManager` hash was hand-edited or corrupted, it will never match the real artifact.

**Durable fix**

*Update Corepack and re-provision*

Install a current Corepack, then let it provision the pinned version.

Terminal:
```
npm install -g corepack@latest
corepack enable
corepack prepare --activate
pnpm install
```

> Re-pin the packageManager field with a known-good version+hash (e.g. via corepack use) rather than hand-editing the hash.

*Recover the download path*

1. Retry the job, a corrupted fetch usually succeeds on a clean runner.
2. Ensure the proxy allows Corepack’s download host so the artifact arrives intact.
3. If the hash is genuinely wrong, regenerate the packageManager field with corepack use.

**Prevent recurrence.** Keep Corepack current in CI images.

Pin packageManager with a valid version+hash via corepack use.

Allow Corepack’s download host through proxies.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/corepack-signature-mismatch

### npm Cache ENOENT on a Cached Tarball, Fix Corrupted _cacache in CI
<!-- slug: npm-cache-corrupted-enoent-tarball -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-cache-corrupted-enoent-tarball

**Symptom.** `npm ci`/`npm install` fails with an ENOENT for a path under `_cacache`, or an integrity error reading a cached tarball, even with the registry reachable. It typically follows a restored CI cache or a cancelled previous install. A clean cache fixes it.

npm output:
```
npm error code ENOENT
npm error syscall open
npm error path /home/runner/.npm/_cacache/content-v2/sha512/ab/cd/...
npm error errno -2
npm error Error: ENOENT: no such file or directory, open '.../_cacache/...'
```

**Likely causes**
- **A partially-restored or interrupted cache**: A restored CI cache that was uploaded mid-write, or an install killed partway, leaves `_cacache` with index entries pointing at content files that are not present.
- **A corrupted content-addressable entry**: A damaged cache entry fails the integrity/existence check, so npm errors reading its own store instead of fetching fresh.

**Durable fix**

*Verify or clean the cache and refetch*

Repair the cache (or force-clear it) so the missing/corrupt entry is re-fetched.

Terminal:
```
npm cache verify
# if that does not clear it:
npm cache clean --force
rm -rf node_modules
npm ci
```

> In CI, also bust any restored `~/.npm` cache key so the corrupted entry is not restored again on the next run.

*Avoid restoring a partial cache*

1. Key the npm cache on the lockfile and only save it on successful installs.
2. Do not restore a cache from a cancelled/failed job.
3. Raise fetch-retries so a single refetch self-recovers.

**Prevent recurrence.** Save the npm cache only on successful runs.

Bust the cache key when _cacache errors appear.

Run npm cache verify in flaky-cache pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-cache-corrupted-enoent-tarball

### Node.js "ERR_STREAM_PREMATURE_CLOSE", Fix Stream Closed Early
<!-- slug: node-err-stream-premature-close -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-err-stream-premature-close

**Symptom.** A download, upload, or `stream.pipeline()` rejects with `ERR_STREAM_PREMATURE_CLOSE`. In CI it can be intermittent, the same job passes on retry, when the cause is a flaky connection rather than a logic bug.

Node output:
```
Error [ERR_STREAM_PREMATURE_CLOSE]: Premature close
    at IncomingMessage.onclose (node:internal/streams/end-of-stream:154:30)
    at IncomingMessage.emit (node:events:519:28)
  code: 'ERR_STREAM_PREMATURE_CLOSE'
```

**Likely causes**
- **The connection dropped mid-stream**: A network blip, an aborted request, or a server that closed the socket early ends the stream before completion. When transient, it passes on retry.
- **A stream destroyed without finishing**: Code that calls `destroy()` (or returns early) on one end of a pipeline before the data has flushed triggers a premature close on the other end.

**Durable fix**

*Use pipeline and retry transient closes*

Prefer `stream.pipeline()` so cleanup is handled, and retry the operation when the close is caused by a flaky connection.

app.mjs:
```
import { pipeline } from 'node:stream/promises';
async function download() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return await pipeline(source(), dest()); }
    catch (err) {
      if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE' || attempt === 3) throw err;
    }
  }
}
```

*Stop destroying the stream early*

1. Check for an early `return` or `destroy()` that abandons a stream before it finishes.
2. Honour `AbortSignal` cleanly rather than tearing the socket down mid-write.
3. Wait for the `finish`/`close` event before treating the transfer as done.

**Prevent recurrence.** Use `stream.pipeline()` so partial failures clean up consistently.

Retry premature-close failures that stem from transient network drops.

Avoid destroying a stream until its peer has flushed.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-err-stream-premature-close

### Node.js "ECONNREFUSED 127.0.0.1", Fix Local Service Not Ready in CI
<!-- slug: node-econnrefused-localhost-service -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-econnrefused-localhost-service

**Symptom.** Tests or a script fail with `connect ECONNREFUSED 127.0.0.1:<port>`. Re-running often passes because the service had time to start. The hallmark is that the same job is green when the dependency happens to be ready in time.

Node output:
```
Error: connect ECONNREFUSED 127.0.0.1:5432
    at TCPConnectWrap.afterConnect (node:net:1595:16)
  errno: -111,
  code: 'ECONNREFUSED',
  address: '127.0.0.1',
  port: 5432
```

**Likely causes**
- **The service has not started yet**: A database or service container in CI is still initialising when the test connects. The port is not open, so the connection is refused. It is timing, not a wrong address.
- **Wrong host or port**: Less often, the service is reachable under a different host (a service container hostname, not `127.0.0.1`) or port, so the connection is genuinely refused.

**Durable fix**

*Wait for readiness before connecting*

Poll the port (or a health endpoint) until it accepts connections, then run the tests. This removes the race.

Terminal:
```
# wait for the port to open (up to 30s)
for i in $(seq 1 30); do
  nc -z 127.0.0.1 5432 && break
  sleep 1
done
npm test
```

*Use service health checks*

On GitHub Actions, give the service container a health check so the job only proceeds once it is ready.

.github/workflows/ci.yml:
```
services:
  postgres:
    image: postgres:16
    options: >-
      --health-cmd pg_isready
      --health-interval 5s
      --health-retries 5
```

**Prevent recurrence.** Add a readiness wait or health check before tests touch a service.

Confirm the correct host/port for service containers in your CI system.

Retry the initial connection with backoff to absorb slow starts.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-econnrefused-localhost-service

### Node.js "getaddrinfo ENOTFOUND", Fix DNS Failures Reaching the Registry
<!-- slug: node-getaddrinfo-enotfound-registry-dns -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-getaddrinfo-enotfound-registry-dns

**Symptom.** An install, fetch, or API call fails with `getaddrinfo ENOTFOUND <host>`. When it is the registry host, re-running often succeeds, the classic signature of a flaky DNS lookup rather than a code problem.

Node output:
```
Error: getaddrinfo ENOTFOUND registry.npmjs.org
    at GetAddrInfoReqWrap.onlookup [as oncomplete] (node:dns:107:26)
  errno: -3008,
  code: 'ENOTFOUND',
  hostname: 'registry.npmjs.org'
```

**Likely causes**
- **Transient DNS resolution failure**: A momentary resolver hiccup on the runner fails to resolve the host. Nothing is wrong with your project, the next attempt usually resolves fine.
- **Proxy, custom DNS, or a typo**: A misconfigured proxy, a broken `/etc/resolv.conf`, an air-gapped runner, or a typo in a registry/host URL makes the name genuinely unresolvable.

**Durable fix**

*Retry the operation on transient DNS errors*

For npm specifically, raise fetch retries so a flaky lookup self-recovers.

Terminal:
```
npm config set fetch-retries 5
npm config set fetch-retry-mintimeout 10000
npm ci
```

*Verify the host and resolver*

1. Confirm the host resolves on the runner: `node -e "require('dns').lookup('registry.npmjs.org', console.log)"`.
2. Check the registry URL in `.npmrc` for typos.
3. If a proxy or private DNS is required, configure it explicitly rather than relying on defaults.

**Prevent recurrence.** Add retries so a transient DNS blip recovers automatically.

Pin the correct registry/host URLs in committed config.

Cache dependencies so most runs do not hit external DNS at all.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-getaddrinfo-enotfound-registry-dns

### Node.js "self signed certificate in certificate chain", Fix TLS in CI
<!-- slug: node-self-signed-cert-tls-reject -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-self-signed-cert-tls-reject

**Symptom.** npm install, a fetch, or any HTTPS call fails with `self signed certificate in certificate chain` (code `SELF_SIGNED_CERT_IN_CHAIN`). It is environment-specific, it passes on an unproxied machine and fails behind the corporate proxy.

npm / Node output:
```
npm error code SELF_SIGNED_CERT_IN_CHAIN
npm error errno SELF_SIGNED_CERT_IN_CHAIN
npm error request to https://registry.npmjs.org/... failed,
reason: self signed certificate in certificate chain
```

**Likely causes**
- **A TLS-intercepting proxy**: A corporate proxy terminates TLS and re-signs traffic with its own root CA. Node does not trust that CA, so the chain validation fails with a self-signed-certificate error.
- **Missing CA bundle on a minimal image**: A slim runner image without an up-to-date CA store cannot validate otherwise-legitimate chains.

**Durable fix**

*Trust the proxy’s CA (correct fix)*

Point Node and npm at the extra CA file instead of disabling verification.

Terminal:
```
# Node: add the corporate root CA
export NODE_EXTRA_CA_CERTS=/etc/ssl/certs/corporate-root.pem
# npm: point at the same CA bundle
npm config set cafile /etc/ssl/certs/corporate-root.pem
npm ci
```

*Never disable verification permanently*

Setting `NODE_TLS_REJECT_UNAUTHORIZED=0` makes Node accept any certificate, it turns off the protection that catches real interception. Use it only to confirm the diagnosis, never as the fix.

Terminal:
```
# diagnosis ONLY — do not leave this set
NODE_TLS_REJECT_UNAUTHORIZED=0 node -e "require('https').get('https://registry.npmjs.org', r=>console.log(r.statusCode))"
```

> Node prints a security warning when you set this. Disabling verification exposes installs to tampering, trust the CA instead.

**Prevent recurrence.** Install the proxy’s root CA into the runner image and use `NODE_EXTRA_CA_CERTS`.

Keep `ca-certificates` current on runner images.

Never leave `NODE_TLS_REJECT_UNAUTHORIZED=0` set in CI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-self-signed-cert-tls-reject

### Node.js "unable to verify the first certificate", Fix Incomplete Chains
<!-- slug: node-unable-to-verify-first-certificate -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-unable-to-verify-first-certificate

**Symptom.** An HTTPS request or npm install fails with `unable to verify the first certificate` (`UNABLE_TO_VERIFY_LEAF_SIGNATURE`). It often appears against a private registry or proxy whose server is misconfigured to omit the intermediate.

npm / Node output:
```
npm error code UNABLE_TO_VERIFY_LEAF_SIGNATURE
npm error request to https://registry.internal/... failed,
reason: unable to verify the first certificate
```

**Likely causes**
- **Server sends an incomplete certificate chain**: The TLS server presents its leaf certificate but omits the intermediate CA that links it to a trusted root. Node cannot complete the chain, so verification fails.
- **The intermediate is not in the runner’s trust store**: When the server will not send the intermediate, the client must already have it. A minimal runner image without that intermediate cannot verify the leaf.

**Durable fix**

*Fix the server to send the full chain*

The proper fix is server-side: configure the registry/proxy to present leaf + intermediate(s). Verify what it actually sends.

Terminal:
```
# inspect the chain the server presents
openssl s_client -connect registry.internal:443 -showcerts
```

*Supply the intermediate to the client*

If you cannot change the server, provide the missing intermediate (and root) to Node and npm as an extra CA file.

Terminal:
```
export NODE_EXTRA_CA_CERTS=/etc/ssl/certs/intermediate-bundle.pem
npm config set cafile /etc/ssl/certs/intermediate-bundle.pem
npm ci
```

> Provide the real intermediate rather than disabling verification, the root is already trusted, only the chain link is missing.

**Prevent recurrence.** Configure TLS servers to present the full chain (leaf + intermediates).

Bundle required intermediates into runner images via `NODE_EXTRA_CA_CERTS`.

Test the chain with `openssl s_client -showcerts` when adding a new private host.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-unable-to-verify-first-certificate

### npm "cb() never called!", Diagnose the Legacy npm Internal Error
<!-- slug: npm-cb-never-called -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-cb-never-called

**Symptom.** An install or publish dies with `npm ERR! cb() never called!` and a note that this is an error with npm itself. It can be intermittent (a half-written cache entry) and frequently clears after wiping the cache or upgrading npm.

npm output:
```
npm ERR! cb() never called!
npm ERR! This is an error with npm itself. Please report this error at:
npm ERR! <https://github.com/npm/cli/issues>
npm ERR!     at cb (/usr/lib/node_modules/npm/.../index.js:...)
```

**Likely causes**
- **Corrupted npm cache**: A partially-written or damaged entry in `~/.npm/_cacache` can leave npm waiting on a callback that never resolves. Clearing the cache removes the bad entry.
- **An old npm with a known bug**: Several `cb() never called` reports trace to bugs fixed in later npm releases. An outdated npm bundled with an old Node hits them.

**Durable fix**

*Clear the cache and reinstall*

Verify and, if needed, force-clean the npm cache, then reinstall.

Terminal:
```
npm cache verify
npm cache clean --force
rm -rf node_modules
npm ci
```

*Upgrade npm (and Node)*

Move to a current npm where the known callback bugs are fixed.

Terminal:
```
npm install -g npm@latest
npm --version
```

> Pin the upgraded npm in CI (e.g. via the runner image or `packageManager`) so the fix persists across runs.

**Prevent recurrence.** Keep npm reasonably current in CI runner images.

Cache `~/.npm` but verify it; evict on corruption rather than reusing blindly.

Pin a `packageManager` version so npm does not silently drift.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-cb-never-called

### Node.js "AbortError: The operation was aborted", Fix Timeout Aborts in CI
<!-- slug: node-abort-error-signal-timeout -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/node-abort-error-signal-timeout

**Symptom.** A `fetch` or other abortable call rejects with `AbortError: The operation was aborted` (code `ABORT_ERR`/`ERR_ABORTED`). It can be intermittent, passing on retry, when the cause is a transiently slow request hitting a tight timeout.

Node output:
```
DOMException [AbortError]: The operation was aborted
    at node:internal/deps/undici/undici:...
  code: 20,
  name: 'AbortError'
```

**Likely causes**
- **A timeout fired on a slow but legitimate request**: A short `AbortSignal.timeout(ms)` cancels a fetch that was simply slow on a congested CI network. The operation would have succeeded with more time.
- **The signal was aborted by app logic**: Code explicitly called `controller.abort()` (e.g. on shutdown or a superseded request) and a pending operation tied to that signal rejected as designed.

**Durable fix**

*Raise the timeout and retry transient aborts*

Give slow CI networks more headroom and retry timeout-driven aborts.

app.mjs:
```
async function get(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      return await fetch(url, { signal: AbortSignal.timeout(15000) });
    } catch (err) {
      if (err.name !== 'AbortError' || i === 3) throw err;
    }
  }
}
```

*Distinguish timeout from intentional abort*

1. Check whether the abort came from your own `controller.abort()` or from a timeout signal.
2. For intentional aborts (shutdown, superseded request), treat the rejection as expected, not an error.
3. For timeouts, raise the budget or retry rather than failing the job.

**Prevent recurrence.** Size `AbortSignal.timeout` budgets for the slowest realistic CI network.

Retry timeout-driven aborts; do not retry intentional aborts.

Cache or mock external calls in tests so they do not depend on live latency.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-abort-error-signal-timeout

### npm Registry Errors in CI: ECONNRESET, ETIMEDOUT, and 5xx
<!-- slug: npm-registry-5xx-econnreset -->
Area: node-js · class: network · Source: https://latchkey.dev/learn/node-js/npm-registry-5xx-econnreset

**Symptom.** `npm install`/`npm ci` fails partway through fetching packages with a network error or a 4xx/5xx from the registry. Re-running the job usually succeeds with no change.

npm output:
```
npm error code ECONNRESET
npm error network request to https://registry.npmjs.org/... failed,
reason: read ECONNRESET
```

**Likely causes**
- **Transient network or registry instability**: Brief connectivity blips or registry load cause resets, timeouts, and 503s. None reflect a problem with your project.
- **Rate limiting on shared CI IPs**: Unauthenticated, high-volume installs from shared runner IPs can be throttled (429).

**Durable fix**

*Add registry retries*

npm has built-in fetch retry settings; raise them in CI.

Terminal:
```
npm config set fetch-retries 5
npm config set fetch-retry-factor 2
npm config set fetch-retry-mintimeout 10000
npm ci
```

*Cache and mirror*

1. Cache `~/.npm` between runs so most installs are local.
2. Use a registry proxy/mirror or your own private registry to reduce external calls.
3. Authenticate to raise rate limits.

**Prevent recurrence.** Cache the npm download cache keyed on your lockfile.

Pin dependencies with a committed lockfile and `npm ci`.

Use a mirror for high-volume pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-registry-5xx-econnreset

### Composer "The ... file could not be downloaded", Network Failures in CI
<!-- slug: composer-file-could-not-be-downloaded -->
Area: php · class: network · Source: https://latchkey.dev/learn/php/composer-file-could-not-be-downloaded

**Symptom.** Composer fails partway through fetching package metadata or a dist archive with "file could not be downloaded" or a curl timeout. Re-running the job usually works with no change, the hallmark of a transient network issue.

composer output:
```
  - Downloading symfony/console (v7.1.0)
The "https://api.github.com/repos/symfony/console/zipball/abc123" file could not
be downloaded (HTTP/2 0 ): Failed to connect to api.github.com port 443
[curl error 28] Operation timed out after 30000 milliseconds
```

**Likely causes**
- **Transient network or mirror slowness**: A brief connectivity blip, an overloaded Packagist mirror, or a slow GitHub zipball endpoint causes the download to time out. Nothing is wrong with your project.
- **Unauthenticated GitHub API rate limiting**: Without a GitHub token, Composer hits GitHub’s low anonymous rate limit and downloads start failing with 403/timeout under load.

**Durable fix**

*Retry and prefer dist archives*

Composer retries automatically, but you can re-run the install step and prefer cached dist downloads.

Terminal:
```
composer install --no-interaction --prefer-dist
# simple retry wrapper
for i in 1 2 3; do composer install --no-interaction && break; sleep 5; done
```

*Authenticate GitHub to avoid rate limits*

Provide a token so Composer uses the authenticated, higher rate limit.

Terminal:
```
composer config --global github-oauth.github.com "$GH_TOKEN"
```

*Cache the Composer cache between runs*

Caching `~/.composer/cache` (or `~/.cache/composer`) means most archives are already local, so a flaky network matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cache/composer
    key: composer-${{ hashFiles('composer.lock') }}
```

**Prevent recurrence.** Cache the Composer cache keyed on `composer.lock`.

Provide a `github-oauth` token in CI to avoid anonymous rate limits.

Use `--prefer-dist` so installs pull stable, cacheable archives.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/composer-file-could-not-be-downloaded

### Composer "Failed to download ... 404", Missing Dist Archives in CI
<!-- slug: composer-failed-download-404 -->
Area: php · class: network · Source: https://latchkey.dev/learn/php/composer-failed-download-404

**Symptom.** A download step fails with "Failed to download" and an HTTP 404 for one package, while the rest install fine. It can be a permanent removal or a transient mirror gap that clears on retry.

composer output:
```
  - Downloading acme/legacy-lib (1.4.2)
Failed to download acme/legacy-lib from dist: The "https://repo.packagist.org/
.../acme-legacy-lib-1.4.2.zip" file could not be downloaded (HTTP/2 404)
Now trying to download from source instead
```

**Likely causes**
- **The pinned tag was deleted or yanked**: A maintainer removed the exact version your `composer.lock` references. The dist URL 404s permanently, and re-running will not fix it.
- **A transient mirror gap**: Packagist mirrors can briefly lack an archive that exists upstream. The 404 clears on retry once the mirror catches up.

**Durable fix**

*Retry once to rule out a mirror gap*

If a mirror was momentarily out of sync, a retry (Composer also falls back to source) succeeds.

Terminal:
```
composer clear-cache
composer install --no-interaction --prefer-dist
```

*Re-pin to an existing version*

If the tag is genuinely gone, update the constraint to a version that still exists and re-lock.

Terminal:
```
composer require acme/legacy-lib:^1.4.3
git add composer.json composer.lock && git commit -m "Re-pin acme/legacy-lib"
```

> A deleted upstream tag is not a transient failure, re-pinning and committing the lockfile is the durable fix.

*Fall back to a source install for the package*

When only the dist is missing, install that package from its VCS source.

Terminal:
```
composer install --no-interaction --prefer-source
```

**Prevent recurrence.** Mirror critical dependencies to a private Composer registry to survive upstream deletions.

Commit `composer.lock` and review dependency removals before they hit CI.

Cache the Composer cache so previously fetched archives remain available.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/composer-failed-download-404

### Composer Cache Integrity, "zip archive ... corrupted" in CI
<!-- slug: composer-cache-integrity -->
Area: php · class: network · Source: https://latchkey.dev/learn/php/composer-cache-integrity

**Symptom.** A package that prints "Loading from cache" then fails to extract, complaining the zip archive is corrupted or the checksum does not match. Clearing the Composer cache and re-downloading fixes it.

composer output:
```
  - Installing acme/widgets (2.1.0): Loading from cache
Failed to extract acme/widgets: (9) ...
  This most likely is due to a corrupted zip archive. It was checked against the
  dist reference and the checksum did not match.
```

**Likely causes**
- **A corrupted or truncated cache entry**: An earlier interrupted download left a partial archive in `~/.cache/composer`. Composer loads it, and extraction or checksum validation fails.
- **A stale or shared CI cache**: A restored CI cache from a different lockfile state can contain archives that no longer match the expected checksum.

**Durable fix**

*Clear the Composer cache and reinstall*

Terminal:
```
composer clear-cache
composer install --no-interaction --prefer-dist
```

*Key the CI cache on the lockfile*

A precise cache key avoids restoring stale archives across unrelated dependency states.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cache/composer
    key: composer-${{ hashFiles('composer.lock') }}
    restore-keys: composer-
```

*Ensure unzip tooling is present*

Composer needs the zip extension or an unzip/7z binary to extract dist archives reliably.

Terminal:
```
apt-get update && apt-get install -y unzip
# and enable ext-zip in PHP if available
```

**Prevent recurrence.** Key the Composer cache strictly on `composer.lock`.

Install `unzip` (or enable `ext-zip`) so extraction is robust.

Run `composer clear-cache` in CI when archive corruption recurs.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/composer-cache-integrity

### pip "WARNING: Retrying ... after connection broken" in CI
<!-- slug: pip-retrying-connection-broken-urllib3 -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/pip-retrying-connection-broken-urllib3

**Symptom.** pip prints repeated "WARNING: Retrying ... after connection broken" lines while fetching the index or a wheel, then either recovers or finally errors. Re-running the job usually succeeds with no code change.

pip output:
```
WARNING: Retrying (Retry(total=4, connect=None, read=None, redirect=None,
status=None)) after connection broken by 'NewConnectionError(
'<pip._vendor.urllib3.connection.HTTPSConnection object at 0x...>:
Failed to establish a new connection: [Errno -3] Temporary failure
in name resolution')': /simple/requests/
```

**Likely causes**
- **Transient connectivity or DNS blip**: A brief network drop or DNS failure (`Temporary failure in name resolution`) breaks the connection. urllib3 retries; nothing is wrong with your project.
- **An overloaded or rate-limiting mirror**: A busy PyPI mirror or proxy resets connections under load, so pip has to retry the request.

**Durable fix**

*Raise retries and timeout*

Terminal:
```
pip install --retries 5 --timeout 60 -r requirements.txt
# or persist
export PIP_RETRIES=5 PIP_DEFAULT_TIMEOUT=60
```

*Cache wheels so retries matter less*

Caching the pip cache means most wheels are already local, so a transient drop rarely fails the job.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cache/pip
    key: pip-${{ hashFiles('requirements.txt') }}
```

*Check DNS/proxy if it persists*

1. If you see `name resolution` failures, verify the runner’s DNS and any proxy settings.
2. Point pip at a closer or internal mirror for high-volume pipelines.
3. Pin a lockfile so the download set is stable and cacheable.

**Prevent recurrence.** Set `PIP_RETRIES`/`PIP_DEFAULT_TIMEOUT` for resilience in CI.

Cache the pip cache keyed on the lockfile.

Use an internal mirror to reduce dependence on public PyPI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-retrying-connection-broken-urllib3

### pip "Max retries exceeded with url" (HTTPSConnectionPool) in CI
<!-- slug: pip-max-retries-exceeded-httpsconnectionpool -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/pip-max-retries-exceeded-httpsconnectionpool

**Symptom.** pip fails to reach PyPI (or a mirror) with `HTTPSConnectionPool(host=..., port=443): Max retries exceeded with url`. It often follows a string of "Retrying" warnings and may pass on a re-run if the cause was transient.

pip output:
```
Could not fetch URL https://pypi.org/simple/flask/: There was a problem
confirming the ssl certificate: HTTPSConnectionPool(host='pypi.org', port=443):
Max retries exceeded with url: /simple/flask/ (Caused by
NewConnectionError(... Failed to establish a new connection: [Errno 111]
Connection refused))
```

**Likely causes**
- **Transient outage or rate limit**: A brief outage, throttling, or a flaky link exhausts pip’s retries. The same command often works minutes later.
- **Proxy or firewall blocking the host**: A corporate proxy, egress firewall, or missing proxy env vars (`HTTPS_PROXY`) leaves pip unable to reach the index at all, `Connection refused` rather than a timeout.

**Durable fix**

*Raise retries and timeout, then re-run*

Terminal:
```
pip install --retries 5 --timeout 60 -r requirements.txt
```

*Configure the proxy if egress is restricted*

When the runner must go through a proxy, set the proxy env vars (or pip’s flag) so pip can reach the index.

Terminal:
```
export HTTPS_PROXY=http://proxy.internal:3128
export HTTP_PROXY=http://proxy.internal:3128
pip install -r requirements.txt
# or per command
pip install --proxy http://proxy.internal:3128 -r requirements.txt
```

*Use a reachable internal mirror*

1. Point pip at an internal index that the runner can reach without public egress.
2. Verify connectivity with `curl -I https://pypi.org/simple/` from the same step.
3. Cache the pip cache so most installs do not hit the network.

**Prevent recurrence.** Set `PIP_RETRIES`/`PIP_DEFAULT_TIMEOUT` for resilience.

Configure proxy env vars consistently on restricted runners.

Host or proxy an internal index to avoid public-network flakiness.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-max-retries-exceeded-httpsconnectionpool

### Poetry "HTTPError: 404 Client Error" Resolving a Package in CI
<!-- slug: py-poetry-source-404-not-found -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/py-poetry-source-404-not-found

**Symptom.** During `poetry install`/`lock`, Poetry fails with `HTTPError: 404 Client Error: Not Found for url: <index>/<pkg>/`. The URL in the error tells you which index and package it could not reach.

poetry output:
```
HTTPError: 404 Client Error: Not Found for url:
https://pypi.example.com/simple/internal-lib/
```

**Likely causes**
- **Misconfigured or missing source**: A `[[tool.poetry.source]]` URL is wrong, or the package is expected from a private index that was never configured, so the default index returns 404.
- **Private index needs credentials**: Some private registries return 404 (not 401) for unauthenticated requests to hide existence. Without configured credentials, Poetry cannot find the package.
- **Transient registry hiccup**: Occasionally a registry returns a spurious 404 under load or during a deploy; a retry succeeds.

**Durable fix**

*Configure the source and credentials*

Terminal:
```
poetry source add internal https://pypi.example.com/simple/
poetry config http-basic.internal "$PYPI_USER" "$PYPI_TOKEN"
poetry install
```

*Verify the package and URL*

1. Confirm the package name exists on the intended index.
2. Check the `[[tool.poetry.source]]` URL ends in `/simple/` for a PEP 503 index.
3. curl the URL from the runner to see whether it is auth (404/401) or genuinely missing.

**Prevent recurrence.** Declare private sources and credentials in CI config, not ad hoc.

Keep source URLs in `pyproject.toml` correct and PEP 503-shaped.

Use a CI secret for the index token; never hardcode it.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-poetry-source-404-not-found

### requests "SSLCertVerificationError", Fix CERTIFICATE_VERIFY_FAILED in CI
<!-- slug: py-requests-sslcertverificationerror -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/py-requests-sslcertverificationerror

**Symptom.** An HTTPS request via `requests` (or anything on urllib3) raises `requests.exceptions.SSLError: ... [SSL: CERTIFICATE_VERIFY_FAILED] unable to get local issuer certificate`. It passes on a developer machine but fails on a bare CI image, an environment trust-store issue, not a code bug.

Python traceback:
```
requests.exceptions.SSLError: HTTPSConnectionPool(host='api.example.com',
port=443): Max retries exceeded with url: /v1/data (Caused by
SSLError(SSLCertVerificationError(1, '[SSL: CERTIFICATE_VERIFY_FAILED]
certificate verify failed: unable to get local issuer certificate (_ssl.c:1006)')))
```

**Likely causes**
- **Missing or stale CA certificates**: A minimal image lacks `ca-certificates`, or `certifi` (the CA bundle requests uses) is outdated, so the issuing CA is not trusted.
- **A TLS-intercepting proxy**: A corporate proxy re-signs HTTPS with its own root CA. Unless that root is in the trust store, every verification fails.

**Durable fix**

*Install CA certificates and refresh certifi*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y ca-certificates
update-ca-certificates
pip install --upgrade certifi
```

*Trust the proxy root via REQUESTS_CA_BUNDLE*

Point requests at the proxy’s CA bundle rather than disabling verification.

Terminal:
```
export REQUESTS_CA_BUNDLE=/etc/ssl/certs/corporate-root.pem
# or in code, per call:
requests.get(url, verify="/etc/ssl/certs/corporate-root.pem")
```

> Avoid `verify=False` as a permanent fix, it disables verification and exposes traffic to tampering. Fix the trust store instead.

**Prevent recurrence.** Use a runner image with `ca-certificates` preinstalled.

Provide the corporate root CA via `REQUESTS_CA_BUNDLE`, not `verify=False`.

Keep `certifi` reasonably current.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-requests-sslcertverificationerror

### pytest "ConnectionError" / "could not connect" to the Test Database
<!-- slug: pytest-connectionerror-test-db -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/pytest-connectionerror-test-db

**Symptom.** Tests abort with `psycopg2.OperationalError: could not connect to server: Connection refused` (or `redis.exceptions.ConnectionError`, `pymysql ... Can't connect`). The code is fine; the database the tests depend on is down, not started, or on a different host than configured.

Python traceback:
```
psycopg2.OperationalError: could not connect to server: Connection refused
	Is the server running on host "localhost" (127.0.0.1) and accepting
	TCP/IP connections on port 5432?
```

**Likely causes**
- **DB service not started or not ready**: The CI service container started but is not accepting connections yet when tests run, so early connections are refused (a readiness race), or no DB service was declared at all.
- **Wrong host/port for the CI network**: Tests point at `localhost:5432`, but in the CI network the database is reachable at a service hostname (e.g. `postgres`) or a mapped port, a host/port mismatch.

**Durable fix**

*Declare the DB service and wait for readiness*

Run the database as a service container with a health check, then point the tests at it.

.github/workflows/ci.yml:
```
services:
  postgres:
    image: postgres:16
    env: { POSTGRES_PASSWORD: postgres }
    ports: ['5432:5432']
    options: >-
      --health-cmd "pg_isready -U postgres" --health-interval 5s
      --health-timeout 5s --health-retries 10
```

*Use the correct host and a readiness gate*

Set the DB URL the tests read, and wait until the port answers before running them.

Terminal:
```
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/test
until pg_isready -h localhost -p 5432; do sleep 1; done
pytest
```

**Prevent recurrence.** Run dependent databases as service containers with health checks.

Gate tests on a readiness probe instead of a fixed sleep.

Read DB host/port from env so local and CI configs differ cleanly.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pytest-connectionerror-test-db

### conda "CondaHTTPError: HTTP 000 / failed to fetch" in CI
<!-- slug: conda-http-error-channel-fetch -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/conda-http-error-channel-fetch

**Symptom.** A `conda install`/`env create` fails fetching channel metadata or a package with `CondaHTTPError: HTTP 000 CONNECTION FAILED` (or a 5xx). Re-running the job often works with no change, the hallmark of a transient network issue.

conda output:
```
CondaHTTPError: HTTP 000 CONNECTION FAILED for url
<https://conda.anaconda.org/conda-forge/linux-64/repodata.json>
Elapsed: -
An HTTP error occurred when trying to retrieve this URL.
```

**Likely causes**
- **Transient connectivity or mirror slowness**: A brief network drop or an overloaded channel mirror times out the fetch. Nothing is wrong with the environment spec.
- **A proxy or firewall in the path**: A corporate proxy or egress restriction intermittently blocks `conda.anaconda.org`, surfacing as a connection failure rather than a clean error.

**Durable fix**

*Raise remote retries and timeouts, then re-run*

Terminal:
```
conda config --set remote_max_retries 5
conda config --set remote_connect_timeout_secs 30
conda config --set remote_read_timeout_secs 120
conda install -c conda-forge numpy
```

*Configure the proxy if egress is restricted*

When the runner must go through a proxy, set the proxy env vars so conda can reach the channel.

Terminal:
```
export HTTPS_PROXY=http://proxy.internal:3128
export HTTP_PROXY=http://proxy.internal:3128
conda env create -f environment.yml
```

*Cache the package cache to reduce fetches*

1. Cache `~/conda_pkgs_dir` (or the configured pkgs dir) keyed on `environment.yml`.
2. Point conda at an internal channel mirror for high-volume pipelines.
3. Pin the environment so the fetch set is stable and cacheable.

**Prevent recurrence.** Set conda remote retries/timeouts for resilience in CI.

Cache the conda package cache keyed on the environment file.

Use an internal channel mirror to reduce public-network dependence.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/conda-http-error-channel-fetch

### Hypothesis "DeadlineExceeded" on Slow CI Runners
<!-- slug: pytest-hypothesis-deadline-exceeded -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/pytest-hypothesis-deadline-exceeded

**Symptom.** A property-based test fails with `hypothesis.errors.DeadlineExceeded: Test took N ms, which exceeds the deadline of 200.00 ms`, often intermittently, and passes on a re-run or on a faster machine. The logic is fine; timing tripped the gate.

pytest output:
```
hypothesis.errors.DeadlineExceeded: Test took 412.55ms, which exceeds the deadline
of 200.00ms
```

**Likely causes**
- **Slow or contended CI runner**: Shared runners run hotter and noisier than a laptop. An example that is fast locally can exceed the 200ms deadline under CI load, a transient, timing-driven failure.
- **Genuinely slow example**: Occasionally an example really is slow (heavy setup, large input). That is a perf signal, not a flake.

**Durable fix**

*Raise or disable the deadline for the test*

Set a more forgiving deadline (or `None`) where CI timing is the issue.

Python:
```
from hypothesis import settings, given

@settings(deadline=None)   # or deadline=timedelta(milliseconds=1000)
@given(...)
def test_property(...):
    ...
```

> Disabling the deadline removes a perf guard, prefer a larger deadline so genuinely slow examples still surface.

*Set a project-wide CI profile*

Register a profile with a relaxed deadline and activate it in CI.

conftest.py:
```
from hypothesis import settings
settings.register_profile("ci", deadline=1000)
# HYPOTHESIS_PROFILE=ci pytest
```

**Prevent recurrence.** Use a CI Hypothesis profile with a deadline tuned for slow runners.

Keep example setup cheap so timing stays well under the deadline.

Reserve `deadline=None` for tests where timing is irrelevant.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pytest-hypothesis-deadline-exceeded

### Python "ssl.SSLError" in Tests, Fix TLS Handshake Failures in CI
<!-- slug: pip-ssl-error-test-handshake -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/pip-ssl-error-test-handshake

**Symptom.** A test that talks to a server (a fixture, a localhost stub, or a real endpoint) raises `ssl.SSLError`, frequently `WRONG_VERSION_NUMBER` or `CERTIFICATE_VERIFY_FAILED`, during the handshake, before any request body is sent.

Python traceback:
```
ssl.SSLError: [SSL: WRONG_VERSION_NUMBER] wrong version number (_ssl.c:1006)
# or
ssl.SSLCertVerificationError: [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify
failed: self signed certificate (_ssl.c:1006)
```

**Likely causes**
- **HTTPS client against an HTTP server**: `WRONG_VERSION_NUMBER` almost always means the client tried a TLS handshake with a server speaking plain HTTP, a test pointed `https://` at a fixture that only serves `http://`.
- **Self-signed or untrusted test certificate**: A local test server presents a self-signed certificate the runner’s trust store doesn’t contain, so verification fails during the handshake.

**Durable fix**

*Match the scheme to the server*

If the fixture serves plain HTTP, use `http://`. Only use `https://` when the test server actually terminates TLS.

Python:
```
# fixture serves plain HTTP — use http, not https
resp = client.get("http://localhost:8000/health")
```

*Trust the test certificate explicitly*

For a self-signed test server, point the client at its CA bundle rather than disabling verification globally.

Python:
```
import ssl
ctx = ssl.create_default_context(cafile="tests/certs/test-ca.pem")
# pass ctx to your client, e.g. urlopen(url, context=ctx)
```

> Prefer trusting the test CA over `verify=False`/`CERT_NONE`. Disabling verification in tests can hide a real TLS regression in the code under test.

**Prevent recurrence.** Keep test fixtures’ scheme (http vs https) consistent with what they serve.

Ship a dedicated test CA and trust it explicitly instead of disabling verification.

Centralize the test server URL so the scheme isn’t hardcoded in many places.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-ssl-error-test-handshake

### requests "SSLError: CERTIFICATE_VERIFY_FAILED", REQUESTS_CA_BUNDLE & certifi
<!-- slug: py-requests-sslerror-ca-bundle-certifi -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/py-requests-sslerror-ca-bundle-certifi

**Symptom.** Code using `requests` (directly or via an SDK) fails with `requests.exceptions.SSLError: ... CERTIFICATE_VERIFY_FAILED` only in CI or behind a corporate network. The same call works on a developer machine whose system trust store includes the proxy CA.

Python traceback:
```
requests.exceptions.SSLError: HTTPSConnectionPool(host='api.example.com', port=443):
Max retries exceeded with url: /v1/data (Caused by SSLError(SSLCertVerificationError(
1, '[SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed: unable to get local
issuer certificate (_ssl.c:1006)')))
```

**Likely causes**
- **requests uses certifi, not the system store**: `requests` ships its own CA bundle (`certifi`) and ignores the OS trust store. A proxy CA added to the system store still won’t be trusted by requests.
- **TLS-intercepting proxy or private endpoint**: A corporate proxy re-signs HTTPS with its own root, or you call a private endpoint with a custom CA. Neither is in certifi, so verification fails.

**Durable fix**

*Point requests at the corporate CA bundle*

Set `REQUESTS_CA_BUNDLE` (honored by requests) to a PEM that includes the proxy/private root.

Terminal:
```
export REQUESTS_CA_BUNDLE=/etc/ssl/certs/corporate-root.pem
# urllib3/curl also honor:
export SSL_CERT_FILE=/etc/ssl/certs/corporate-root.pem
```

*Refresh certifi for public endpoints*

If the failure is against a public host, a stale certifi may be missing a newer intermediate. Upgrade it.

Terminal:
```
pip install --upgrade certifi
python -c "import certifi, requests; print(certifi.where())"
```

*Pass verify= for a one-off call*

You can point a single request at a CA file via `verify`.

Python:
```
requests.get(url, verify="/etc/ssl/certs/corporate-root.pem")
```

> Use a CA path, not `verify=False`. Disabling verification silences the error but exposes the call to interception.

**Prevent recurrence.** Provide the corporate root CA via `REQUESTS_CA_BUNDLE`/`SSL_CERT_FILE` in CI.

Keep `certifi` current for public TLS endpoints.

Avoid `verify=False`; trust the correct CA instead.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-requests-sslerror-ca-bundle-certifi

### pytest-timeout "Timeout >Ns", Test Killed for Hanging in CI
<!-- slug: pytest-timeout-plugin-killed-test -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/pytest-timeout-plugin-killed-test

**Symptom.** A test fails with `Failed: Timeout >Ns` and a thread dump showing where it was stuck, frequently inside a socket read, a lock acquire, or `join()`. It may be flaky, tripping only when an external call is slow.

pytest output:
```
tests/test_worker.py::test_consume FAILED
E   Failed: Timeout >30.0s
~~~~~~~~~~~~~~~~~~~~~ Stack of MainThread ~~~~~~~~~~~~~~~~~~~~~
  File ".../socket.py", line 705, in readinto
    return self._sock.recv_into(b)
```

**Likely causes**
- **A genuine hang in the test or code**: A blocking I/O call without its own timeout, a deadlock between threads, or an unjoined process can hang forever; pytest-timeout interrupts it at the limit.
- **Timeout too tight for a slow test**: A legitimately slow integration test (large fixture build, real network) exceeds a global timeout meant for fast unit tests.

**Durable fix**

*Find the hang from the stack dump*

1. Read the dumped stack, it shows exactly where the test was stuck when killed.
2. Add a timeout to the blocking call itself (socket, requests, lock acquire).
3. For deadlocks, fix the lock ordering rather than extending the timeout.

*Raise the limit for known-slow tests*

Keep a tight global default and override per-test where slowness is expected.

Python:
```
import pytest

@pytest.mark.timeout(120)
def test_large_integration():
    ...
```

> Use `--timeout-method=thread` for tests that block in C code where the default signal method can’t interrupt them.

**Prevent recurrence.** Give every blocking call (sockets, requests, locks) its own explicit timeout.

Keep a tight global timeout and raise it only on specific slow tests.

Treat repeated timeouts as a hang to fix, not flakiness to retry around.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pytest-timeout-plugin-killed-test

### uvicorn/gunicorn "[Errno 98] Address already in use" in CI
<!-- slug: py-uvicorn-address-already-in-use-ci -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/py-uvicorn-address-already-in-use-ci

**Symptom.** Starting uvicorn/gunicorn (or any socket server) for an integration test fails with `OSError: [Errno 98] Address already in use`. It often appears on a re-run within the same job, or when a background server from a prior step wasn’t stopped.

uvicorn output:
```
ERROR:    [Errno 98] error while attempting to bind on address ('0.0.0.0', 8000):
address already in use
# or
OSError: [Errno 98] Address already in use
```

**Likely causes**
- **A previous server still holds the port**: A background server started earlier in the job didn’t terminate, so its socket still owns the port when the next bind is attempted.
- **Port collision between steps or in TIME_WAIT**: Two services pick the same fixed port, or a just-closed socket is in TIME_WAIT, so the new bind is refused until it clears.

**Durable fix**

*Use an ephemeral port*

Bind port 0 (or a random free port) so collisions can’t happen, and read the assigned port back.

Terminal / Python:
```
# let the OS pick a free port
uvicorn app.main:app --port 0
# or in a fixture: bind to 0 and read sock.getsockname()[1]
```

*Stop the previous server before rebinding*

1. Track the background server PID and kill it in teardown (or trap EXIT in the shell).
2. Set `SO_REUSEADDR` so a socket in TIME_WAIT doesn’t block a rebind.
3. Avoid hardcoding the same fixed port across parallel jobs/steps.

**Prevent recurrence.** Bind ephemeral ports in tests and read the assigned port back.

Always stop background servers in teardown.

Enable `SO_REUSEADDR` and avoid fixed shared ports across steps.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-uvicorn-address-already-in-use-ci

### pip "SSL: CERTIFICATE_VERIFY_FAILED", Fix TLS Errors in CI
<!-- slug: pip-ssl-certificate-verify-failed -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/pip-ssl-certificate-verify-failed

**Symptom.** pip fails to reach PyPI (or a mirror) with an SSL error during the TLS handshake. It happens before any package downloads and is often environment-specific, it passes on a developer machine but fails on a bare CI image.

pip output:
```
Could not fetch URL https://pypi.org/simple/requests/: There was a problem
confirming the ssl certificate: HTTPSConnectionPool(host='pypi.org', port=443):
Max retries exceeded ... [SSL: CERTIFICATE_VERIFY_FAILED] certificate verify failed:
unable to get local issuer certificate (_ssl.c:1006)
```

**Likely causes**
- **Missing or stale CA certificates on the runner**: A minimal container image may not ship `ca-certificates`, so Python has no trust store to validate PyPI’s certificate against.
- **A proxy or firewall doing TLS interception**: Corporate proxies re-sign HTTPS with their own root CA. Unless that root is in the runner’s trust store, every verification fails.

**Durable fix**

*Install CA certificates and refresh certifi*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y ca-certificates
update-ca-certificates
pip install --upgrade certifi
```

*Trust the proxy’s root CA*

When a proxy intercepts TLS, point pip at the proxy’s CA bundle rather than disabling verification.

Terminal:
```
pip install --cert /etc/ssl/certs/corporate-root.pem -r requirements.txt
# or persist it
export PIP_CERT=/etc/ssl/certs/corporate-root.pem
```

> Avoid `--trusted-host pypi.org` as a permanent fix, it disables verification and exposes installs to tampering. Fix the trust store instead.

**Prevent recurrence.** Use a runner image with `ca-certificates` preinstalled.

Provide the corporate root CA to the trust store, not per-command flags.

Keep `certifi` reasonably current in CI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-ssl-certificate-verify-failed

### pip "ReadTimeoutError" / Connection Timeouts in CI
<!-- slug: pip-connection-timeout-readtimeouterror -->
Area: python · class: network · Source: https://latchkey.dev/learn/python/pip-connection-timeout-readtimeouterror

**Symptom.** pip fails partway through fetching a package with a read timeout or a broken connection. Re-running the job usually works with no change, the hallmark of a transient network issue.

pip output:
```
WARNING: Retrying (Retry(total=2, ...)) after connection broken by
'ReadTimeoutError("HTTPSConnectionPool(host='files.pythonhosted.org', port=443):
Read timed out. (read timeout=15)")'
ERROR: Could not install packages due to an OSError: ... Read timed out.
```

**Likely causes**
- **Transient network or mirror slowness**: A brief connectivity blip or an overloaded PyPI mirror causes the download to exceed pip’s default timeout. Nothing is wrong with your project.
- **Large wheels over a slow link**: Big binary wheels (PyTorch, scientific stacks) can exceed the default 15s read timeout on a congested runner network.

**Durable fix**

*Raise the timeout and retries*

Terminal:
```
pip install --timeout 60 --retries 5 -r requirements.txt
# or persist via env
export PIP_DEFAULT_TIMEOUT=60
```

*Cache the pip download cache*

Caching `~/.cache/pip` between runs means most wheels are already local, so a flaky network matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cache/pip
    key: pip-${{ hashFiles('requirements.txt') }}
```

*Use a closer or internal mirror*

1. Point pip at a geographically closer mirror or a pull-through cache.
2. Host an internal index (devpi, Artifactory) for high-volume pipelines.
3. Pin a lockfile so the set of downloads is stable and cacheable.

**Prevent recurrence.** Cache the pip cache keyed on the lockfile.

Raise `PIP_DEFAULT_TIMEOUT` for pipelines that pull large wheels.

Use an internal mirror to reduce dependence on public PyPI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-connection-timeout-readtimeouterror

### Bundler "Could not fetch specs from" rubygems.org in CI
<!-- slug: bundler-httperror-could-not-fetch-specs -->
Area: ruby · class: network · Source: https://latchkey.dev/learn/ruby/bundler-httperror-could-not-fetch-specs

**Symptom.** bundle install retries a few times fetching the spec index, then aborts with Bundler::HTTPError "Could not fetch specs from https://rubygems.org/". Re-running the job usually succeeds unchanged.

bundler output:
```
Fetching gem metadata from https://rubygems.org/.......
Retrying fetcher due to error (2/4): Bundler::HTTPError Could not fetch specs
from https://rubygems.org/

Bundler::HTTPError: Could not fetch specs from https://rubygems.org/
```

**Likely causes**
- **Transient rubygems.org or CDN outage**: A brief hiccup, a CDN blip, or rate limiting on the source returns an error while Bundler is pulling the index. Nothing in your Gemfile is wrong.
- **Flaky or congested runner network**: A DNS hiccup or a dropped connection on a busy shared CI network interrupts the index fetch before it completes.

**Durable fix**

*Raise Bundler retries*

Give Bundler more attempts so a transient blip self-recovers within the job.

Terminal:
```
bundle install --retry 5 --jobs 4
# or persist
bundle config set --global retry 5
```

*Cache the bundle so the source matters less*

When the installed bundle is restored from cache, most gems are already local and a flaky index fetch is far less likely to fail the job.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: vendor/bundle
    key: gems-${{ hashFiles('Gemfile.lock') }}
```

**Prevent recurrence.** Set a global Bundler retry count so transient fetches self-recover.

Cache vendor/bundle keyed on Gemfile.lock.

Use an internal mirror (Gemstash, Artifactory) for high-volume pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-httperror-could-not-fetch-specs

### Bundler "Net::OpenTimeout" Fetching Gems in CI
<!-- slug: bundler-net-opentimeout-fetch -->
Area: ruby · class: network · Source: https://latchkey.dev/learn/ruby/bundler-net-opentimeout-fetch

**Symptom.** bundle install stalls while connecting to rubygems.org and fails with an underlying Net::OpenTimeout (often shown as "execution expired"). The same job typically passes on a re-run.

bundler output:
```
Retrying fetcher due to error (3/4): Bundler::HTTPError Could not fetch specs
from https://rubygems.org/ due to underlying error <Net::OpenTimeout:
execution expired (https://index.rubygems.org/versions)>
```

**Likely causes**
- **Transient network or DNS slowness**: The runner could not establish the TCP connection in time, a brief network blip, slow DNS, or a congested egress path. It is timing, not configuration.
- **Egress through a slow proxy or firewall**: A proxy or firewall in front of the runner adds latency to connection setup, occasionally pushing it past Bundler’s connect timeout.

**Durable fix**

*Retry and raise the timeout*

More attempts plus a longer connect budget absorb a transient slow connection.

Terminal:
```
bundle config set --global retry 5
bundle config set --global timeout 60
bundle install
```

*Confirm and configure egress*

1. Verify the runner can reach rubygems.org (curl -I https://rubygems.org).
2. If traffic goes through a proxy, set https_proxy/HTTPS_PROXY so Bundler uses it.
3. For locked-down networks, point Bundler at an internal mirror it can reach quickly.

**Prevent recurrence.** Set a Bundler retry count and a generous timeout in CI.

Cache vendor/bundle so most installs do not hit the network.

Use a closer mirror or pull-through cache to cut connection latency.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-net-opentimeout-fetch

### Bundler "Gem::RemoteFetcher::FetchError ... SSL_connect" in CI
<!-- slug: bundler-remote-fetcher-ssl-connect -->
Area: ruby · class: network · Source: https://latchkey.dev/learn/ruby/bundler-remote-fetcher-ssl-connect

**Symptom.** gem install or bundle install fails fetching a gem with Gem::RemoteFetcher::FetchError and an SSL_connect message (returned=1, SSL_connect SYSCALL, or read timeout during handshake). It is often intermittent and clears on a re-run.

gem output:
```
Gem::RemoteFetcher::FetchError: SSL_connect returned=1 errno=0 state=error:
SSL_connect SYSCALL returned=5 errno=0 state=before SSL initialization
(https://rubygems.org/gems/rake-13.1.0.gem)
```

**Likely causes**
- **Transient TLS handshake failure**: The connection dropped or reset during the SSL handshake, a network blip or a momentary source-side issue. The retry loop usually clears it.
- **Intermittent proxy interference**: A flaky proxy that intermittently resets TLS connections can produce sporadic SSL_connect failures that look like a certificate problem but are really transport-level.

**Durable fix**

*Retry the fetch*

A handshake-level SSL_connect error almost always succeeds on a second attempt.

Terminal:
```
bundle config set --global retry 5
bundle install
```

*Rule out a real trust problem*

1. If it fails every time identically, treat it as a certificate-verify issue, not a transient one, install ca-certificates.
2. Confirm the runner clock is correct; a badly skewed clock breaks TLS.
3. If a proxy is involved, make sure Bundler is configured to use it consistently.

**Prevent recurrence.** Set a Bundler retry count so handshake blips self-recover.

Keep ca-certificates current and the runner clock in sync.

Cache vendor/bundle to reduce how often the network is touched.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-remote-fetcher-ssl-connect

### Bundler Corrupt / Incomplete Gem in Cache, Redownload in CI
<!-- slug: bundler-redownload-corrupt-gem -->
Area: ruby · class: network · Source: https://latchkey.dev/learn/ruby/bundler-redownload-corrupt-gem

**Symptom.** bundle install fails unpacking a specific gem with "package is corrupt", a Zlib inflate error, or a checksum mismatch. It points at one cached .gem; other gems are fine.

bundler output:
```
Bundler::GenericSystemCallError: Unknown error while installing nokogiri.
There was an error while trying to install nokogiri (1.16.0):
package is corrupt, exception while verifying: ...
Zlib::DataError: incorrect header check
```

**Likely causes**
- **Truncated download into the gem cache**: A connection dropped mid-download and left a partial .gem in the cache. The next install tries to unpack the truncated file and fails.
- **A corrupted cached gem restored in CI**: A bundle cache that captured a bad .gem (or one corrupted in transit) gets restored, so the corruption persists across runs until the file is replaced.

**Durable fix**

*Redownload the gems*

Force Bundler to fetch fresh copies, replacing the corrupt cached file.

Terminal:
```
bundle install --redownload
# or refresh a single installed gem from its source
gem pristine nokogiri
```

*Clear the gem cache and reinstall*

1. Delete the cached gems (rm -rf vendor/cache and the gem cache dir).
2. Re-run bundle install to fetch clean copies.
3. Invalidate the CI cache key so the corrupt artifact is not restored again.

**Prevent recurrence.** Bust the bundle cache key when corruption recurs so a bad artifact is not reused.

Set a Bundler retry count so truncated downloads are re-attempted.

Verify cache integrity, or cache the installed bundle rather than raw .gem files.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-redownload-corrupt-gem

### Bundler::HTTPError "could not fetch from source" (network) in CI
<!-- slug: bundler-httperror-could-not-fetch-from-source-ci -->
Area: ruby · class: network · Source: https://latchkey.dev/learn/ruby/bundler-httperror-could-not-fetch-from-source-ci

**Symptom.** bundle install retries fetching from the source a few times, then aborts with Bundler::HTTPError "Could not fetch from <url>". Re-running the same job typically succeeds with no code change.

bundler:
```
Retrying fetcher due to error (2/4): Bundler::HTTPError Could not fetch
from https://rubygems.org/ due to underlying error <connection reset by peer>

Bundler::HTTPError: Could not fetch from https://rubygems.org/
```

**Likely causes**
- **Transient source or CDN hiccup**: A brief outage, a dropped connection, or rate limiting on the source returns an error mid-fetch. Nothing in your project is wrong.
- **Flaky shared-runner network**: A DNS blip or a reset connection on a congested CI network interrupts the request before it completes.

**Durable fix**

*Raise Bundler retries*

Give Bundler more attempts so a transient blip self-recovers within the job.

Terminal:
```
bundle config set --global retry 5
bundle install --jobs 4
```

*Cache the bundle so the source matters less*

A restored bundle means most gems are already local and a flaky fetch is far less likely to fail the job.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: vendor/bundle
    key: gems-${{ hashFiles('Gemfile.lock') }}
```

> Latchkey’s self-healing managed runners detect transient network failures like this and automatically retry the job, so a one-off source hiccup does not fail your build.

**Prevent recurrence.** Set a global Bundler retry count so transient fetches self-recover.

Cache vendor/bundle keyed on Gemfile.lock.

Use an internal mirror (Gemstash, Artifactory) for high-volume pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-httperror-could-not-fetch-from-source-ci

### Composer "Failed to download X / curl error" (network) in CI
<!-- slug: composer-failed-to-download-curl-error-ci -->
Area: php · class: network · Source: https://latchkey.dev/learn/php/composer-failed-to-download-curl-error-ci

**Symptom.** composer install fails with "Failed to download <vendor/package> from dist" and an underlying curl error (e.g. curl error 28 for a timeout, or 56 for a reset). Re-running the job usually succeeds unchanged.

composer:
```
Failed to download acme/widget from dist:
  curl error 28 while downloading
  https://api.github.com/repos/acme/widget/zipball/abc123:
  Operation timed out after 30001 milliseconds with 0 bytes received
```

**Likely causes**
- **Transient network timeout or reset**: A slow or dropped connection on a shared CI network interrupts the archive download before it completes.
- **Source CDN or registry hiccup**: A brief outage or rate limit on GitHub/Packagist/CDN returns an error mid-transfer.

**Durable fix**

*Cache Composer downloads and retry*

A warm Composer cache means most archives are already local, so a flaky download is far less likely to fail the job.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.composer/cache/files
    key: composer-${{ hashFiles('composer.lock') }}
# then
composer install --no-interaction --prefer-dist
```

*Raise transport timeouts and confirm egress*

1. Increase the process timeout for slow networks (COMPOSER_PROCESS_TIMEOUT).
2. If traffic goes through a proxy, set HTTP_PROXY/HTTPS_PROXY so Composer uses it.
3. Re-run the install; a transient failure typically clears.

> Latchkey’s self-healing managed runners detect transient download failures like this and automatically retry the job, so a one-off network blip does not fail your build.

**Prevent recurrence.** Cache ~/.composer/cache/files keyed on composer.lock.

Use --prefer-dist with a warm cache to minimize fresh downloads.

Use an internal Composer mirror (Satis, Private Packagist) for high-volume pipelines.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/composer-failed-to-download-curl-error-ci

### Bundler 5xx / Network Failure Fetching from rubygems.org
<!-- slug: bundler-source-network-5xx -->
Area: ruby · class: network · Source: https://latchkey.dev/learn/ruby/bundler-source-network-5xx

**Symptom.** bundle install fails partway through fetching gem metadata or a .gem file with a timeout, a connection reset, or an HTTP 500/503 from rubygems.org. Re-running the job usually works with no change, the hallmark of a transient source issue.

bundler output:
```
Retrying fetcher due to error (2/4): Bundler::HTTPError Could not fetch
specs from https://rubygems.org/ due to underlying error <Net::OpenTimeout: ...>

Bundler::HTTPError: Could not fetch specs from https://rubygems.org/
```

**Likely causes**
- **Transient source outage or rate limiting**: A brief rubygems.org hiccup, a CDN blip, or rate limiting returns a 5xx or times out. Nothing is wrong with your Gemfile.
- **Flaky runner network**: A connection reset or DNS hiccup on the runner interrupts the fetch mid-download, especially on busy or shared CI networks.

**Durable fix**

*Raise Bundler retries and timeout*

Terminal:
```
bundle install --retry 5 --jobs 4
# or persist
bundle config set --global retry 5
```

*Cache the gems between runs*

Caching the installed bundle means most gems are already local, so a flaky source matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: vendor/bundle
    key: gems-${{ hashFiles('Gemfile.lock') }}
```

*Use a closer or internal mirror*

1. Point Bundler at a geographically closer mirror with bundle config mirror.rubygems.org.
2. Host an internal gem mirror (Gemstash, Artifactory) for high-volume pipelines.
3. Commit Gemfile.lock so the fetched set is stable and cacheable.

**Prevent recurrence.** Cache vendor/bundle keyed on Gemfile.lock.

Set a global retry count so transient source errors self-recover.

Use an internal mirror to reduce dependence on public rubygems.org.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-source-network-5xx

### CI "curl: (6) Could not resolve host", DNS Failure on Runner
<!-- slug: runner-curl-6-could-not-resolve-host -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-curl-6-could-not-resolve-host

**Symptom.** A `curl` download or API call fails immediately with `curl: (6) Could not resolve host: <name>`. Nothing connected because DNS returned nothing. The same step typically passes on a re-run with no change.

CI log:
```
curl: (6) Could not resolve host: api.github.com
```

**Likely causes**
- **Transient DNS resolver blip**: The upstream resolver briefly failed or timed out. DNS is best-effort UDP, so a momentary blip yields a hard "could not resolve" that clears on retry.
- **Missing or broken resolver configuration**: A container with an empty or wrong `/etc/resolv.conf`, or a runner whose DNS was not yet configured, cannot resolve any name until it is fixed.

**Durable fix**

*Confirm resolution and config*

Terminal:
```
getent hosts api.github.com || nslookup api.github.com
cat /etc/resolv.conf
```

*Retry, then fix config if it persists*

1. Re-run the step or wrap curl in a bounded retry, a one-off blip clears.
2. If it persists, set a working `nameserver` in `/etc/resolv.conf`.
3. For containers, pass `--dns` or fix the daemon DNS settings.

**Prevent recurrence.** Wrap network steps in bounded retry-with-backoff (`curl --retry`).

Ensure runners and containers ship a valid resolver config.

Cache or mirror dependencies to cut external DNS lookups.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-curl-6-could-not-resolve-host

### CI "curl: (7) Failed to connect", Connection Refused/Unreachable
<!-- slug: runner-curl-7-failed-to-connect -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-curl-7-failed-to-connect

**Symptom.** A `curl` call fails with `curl: (7) Failed to connect to <host> port <n> ... Connection refused` (or no route to host). Resolution worked, so it is not DNS, the connection itself did not establish. A retry often succeeds when the cause was transient.

CI log:
```
curl: (7) Failed to connect to localhost port 8080 after 0 ms: Connection refused
# or
curl: (7) Failed to connect to mirror.example.com port 443: No route to host
```

**Likely causes**
- **The service is not up yet (race)**: A common CI pattern: a curl health-check runs before a service container or local server has finished starting, so the port is not listening yet and the connection is refused.
- **Transient unreachability or a closed port**: A brief network drop, an overloaded upstream that stopped accepting connections, or a firewall change makes the host unreachable for that moment.

**Durable fix**

*Wait for readiness before connecting*

Poll the endpoint with a bounded loop so the check does not race service startup.

Terminal:
```
for i in $(seq 1 30); do
  curl -fsS http://localhost:8080/health && break
  sleep 2
done
```

*Retry and verify reachability*

1. For external hosts, retry with backoff, a transient blip usually clears.
2. Confirm the host/port is correct and actually listening (`ss -ltn`, `nc -vz host port`).
3. Pull from a mirror if one upstream is unreachable.

**Prevent recurrence.** Gate health-checks behind a bounded readiness wait, not a single curl.

Retry external connections with backoff.

Use mirrors so one unreachable upstream is not fatal.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-curl-7-failed-to-connect

### CI "curl: (35) SSL connect error", TLS Negotiation Failed
<!-- slug: runner-curl-35-ssl-connect-error -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-curl-35-ssl-connect-error

**Symptom.** A `curl https://...` call fails with `curl: (35) SSL connect error` (sometimes `OpenSSL ... unexpected eof` or a handshake reset). The connection reached the server, so it is not DNS, securing it failed. A retry frequently succeeds when the cause was a transient blip.

CI log:
```
curl: (35) OpenSSL/3.0.2: error:0A000126:SSL routines::unexpected eof while reading
# or
curl: (35) SSL connect error
```

**Likely causes**
- **A transient handshake failure**: A briefly overloaded server or a congested path can drop or stall the TLS handshake mid-negotiation, surfacing as a (35) that clears on retry.
- **A proxy or TLS mismatch in the path**: A TLS-intercepting proxy, or a protocol/cipher mismatch, can break the handshake. Unlike a transient blip, this recurs until the trust/proxy config is fixed.

**Durable fix**

*Retry the request*

A one-off handshake stall usually clears on a clean retry.

Terminal:
```
curl --retry 5 --retry-delay 2 --retry-all-errors -fSL "$URL" -o out
```

*Rule out a proxy / TLS mismatch if it recurs*

1. Check for an intercepting proxy (`env | grep -i proxy`) and trust its CA rather than disabling verification.
2. Test verbosely (`curl -v https://host`) to see where the handshake fails.
3. Pull through a closer mirror/cache to cut handshake round trips.

**Prevent recurrence.** Retry TLS-dependent network steps with backoff.

Provide the proxy/corporate root CA to the trust store, not per-command flags.

Mirror or cache registries to reduce handshake round trips.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-curl-35-ssl-connect-error

### CI "apt-get update: Failed to fetch ... Connection timed out"
<!-- slug: runner-apt-get-update-failed-to-fetch-timeout -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-apt-get-update-failed-to-fetch-timeout

**Symptom.** `apt-get update` (or `install`) fails with `Failed to fetch <url> ... Connection timed out`, and often `Some index files failed to download`. A retry minutes later, or against a healthier mirror, completes.

CI log:
```
Err:1 http://archive.ubuntu.com/ubuntu jammy InRelease
  Could not connect to archive.ubuntu.com:80 ... Connection timed out
E: Failed to fetch http://archive.ubuntu.com/.../InRelease
E: Some index files failed to download.
```

**Likely causes**
- **A briefly slow or overloaded apt mirror**: Distribution mirrors are shared infrastructure. Under load a mirror responds slowly or not at all, so the fetch exceeds apt’s timeout, nothing to do with your build.
- **Transient network congestion from the runner**: A congested egress path or a momentary blip between the runner and the mirror makes the index download time out.

**Durable fix**

*Enable apt retries and re-run*

Tell apt to retry fetches automatically so a single blip is non-fatal.

Terminal:
```
apt-get -o Acquire::Retries=5 update
# persist:
echo 'Acquire::Retries "5";' > /etc/apt/apt.conf.d/80-retries
```

*Use a closer or pull-through mirror*

1. Point sources at a geographically closer mirror or an internal pull-through cache.
2. Retry the whole step with backoff for transient timeouts.
3. Cache the apt lists/packages between runs to reduce dependence on the mirror.

**Prevent recurrence.** Set `Acquire::Retries` in CI so apt fetches retry by default.

Use an internal apt mirror or pull-through cache for high-volume pipelines.

Cache downloaded packages to reduce mirror round trips.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-apt-get-update-failed-to-fetch-timeout

### CI apt "Hash Sum mismatch", Corrupted/Stale Index Download
<!-- slug: runner-apt-hash-sum-mismatch -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-apt-hash-sum-mismatch

**Symptom.** `apt-get update` fails with `Hash Sum mismatch`, listing the index file and the expected vs received hashes. Re-running after clearing the apt lists, or once the mirror finishes syncing, succeeds.

CI log:
```
E: Failed to fetch http://archive.ubuntu.com/.../Packages.gz  Hash Sum mismatch
   Hashes of expected file:
    - SHA256:...
   Hashes of received file:
    - SHA256:...
E: Some index files failed to download.
```

**Likely causes**
- **The mirror was mid-sync**: A mirror updating its repository can briefly serve a release file and package indexes that are out of step, so the downloaded index does not match the advertised hash.
- **A stale or partial cached index**: A proxy/CDN serving a stale `Packages` file, or a partially-downloaded index in `/var/lib/apt/lists`, produces a checksum that no longer matches the current release.

**Durable fix**

*Clear the apt lists and update again*

Drop the cached indexes so apt fetches a fresh, consistent set.

Terminal:
```
rm -rf /var/lib/apt/lists/*
apt-get -o Acquire::Retries=5 update
```

*Avoid a flapping mirror*

1. Retry the step, once the mirror finishes syncing, the hashes line up.
2. Point at a different or internal pull-through mirror that is not mid-sync.
3. If a CDN/proxy is caching stale indexes, bypass or invalidate it for apt.

**Prevent recurrence.** Use an internal/pull-through apt mirror for consistent indexes.

Clear `/var/lib/apt/lists` before update on reused runners with cached lists.

Enable apt retries so a transient mismatch self-corrects.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-apt-hash-sum-mismatch

### CI "502 Bad Gateway" / "503 Service Unavailable" from a Mirror
<!-- slug: runner-mirror-502-503-bad-gateway -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-mirror-502-503-bad-gateway

**Symptom.** A dependency download or index fetch from a mirror fails with `502 Bad Gateway` or `503 Service Unavailable`. The same request succeeds seconds to minutes later once the upstream recovers, the hallmark of a transient 5xx.

CI log:
```
Failed to fetch https://mirror.example.com/.../pkg.tar.gz  502  Bad Gateway
# or
The repository ... returned 503 Service Unavailable
```

**Likely causes**
- **An edge/gateway node could not reach its origin (502)**: A CDN or reverse proxy returns 502 when its upstream origin is momentarily unreachable or erroring. A retry routes to a healthy node and succeeds.
- **The mirror shed the request under load (503)**: Under heavy load a mirror returns 503 to protect itself. It is transient by definition and clears as load drops.

**Durable fix**

*Retry with backoff*

A transient 5xx is the ideal retry candidate.

Terminal:
```
for i in 1 2 3 4 5; do
  curl -fsSL "$URL" -o out && break
  sleep $((i*i))
done
```

*Reduce dependence on one mirror*

1. Enable the package manager’s built-in retries (apt `Acquire::Retries`, etc.).
2. Front the upstream with a pull-through cache so repeat fetches do not hit the flaky mirror.
3. Pull from an alternate/closer mirror when one is unhealthy.

**Prevent recurrence.** Enable package-manager retries by default in CI.

Front mirrors with a pull-through cache or internal mirror.

Pin and cache dependencies so a mirror blip is non-blocking.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-mirror-502-503-bad-gateway

### CI "Clock skew detected", Runner Time Drift Breaks Builds/Auth
<!-- slug: runner-clock-skew-detected -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-clock-skew-detected

**Symptom.** A build prints `Clock skew detected. Your build may be incomplete`, or a TLS/auth step fails with a certificate-not-yet-valid or expired-token error caused by the runner clock being wrong. It clears once the clock is corrected or the runner is replaced.

CI log:
```
make: Warning: File 'main.o' has modification time 812 s in the future
make: warning:  Clock skew detected.  Your build may be incomplete.
# or, from TLS/auth:
x509: certificate has expired or is not yet valid: current time ... is before ...
```

**Likely causes**
- **The runner clock drifted from real time**: A VM whose clock was not synced (NTP not running, a paused/resumed instance, or a freshly booted runner before time sync) can be seconds-to-minutes off, which breaks time-sensitive checks.
- **Timestamps from a different clock**: Files checked out or restored from a cache carry mtimes set by another machine. If those are ahead of the runner clock, `make` sees "future" files and warns about skew.

**Durable fix**

*Check and correct the clock*

Compare the runner time to a reference, and let it sync.

Terminal:
```
date -u
timedatectl 2>/dev/null | grep -i 'synchronized'
# normalize source mtimes if needed:
find . -newer . -print  # spot future-dated files
```

*Fix the cause*

1. Ensure NTP/chrony time sync is enabled on the runner image so the clock is correct at boot.
2. For `make` skew from cache restores, normalize timestamps (`touch` sources) so none are future-dated.
3. Retry on a freshly synced runner if a transient boot-time drift caused TLS/auth failures.

**Prevent recurrence.** Enable NTP/chrony on runner images so clocks are synced before jobs run.

Normalize file mtimes after cache restore to avoid future-dated sources.

Allow a small clock-skew tolerance where signed tokens are validated.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-clock-skew-detected

### GitHub Actions "runner has not been able to update telemetry"
<!-- slug: runner-telemetry-update-failed -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-telemetry-update-failed

**Symptom.** The log shows `The runner has not been able to update telemetry` (sometimes repeatedly). The job may continue, or it may be followed by a lost-communication failure if connectivity does not recover. A retry on a healthy runner completes.

CI log:
```
The runner has not been able to update telemetry.
# may be followed later by:
The runner has received a shutdown signal.
```

**Likely causes**
- **Degraded network between runner and control plane**: Packet loss or congestion on the runner’s egress path stops telemetry/heartbeat updates from reaching the service. It is an infrastructure symptom, not a problem with your build.
- **A transient control-plane or proxy hiccup**: A brief blip on the service side or an intermediary proxy can cause telemetry updates to fail momentarily, recovering on their own.

**Durable fix**

*Retry the job*

1. Re-run the workflow, if connectivity was transiently degraded, a fresh runner completes the job.
2. If it recurs on a self-hosted host, check that host’s network health and egress to the control plane.
3. Ensure the runner can reach the required service endpoints (no firewall/proxy blocking).

*Check runner network health*

When this repeats, look at connectivity from the runner outward.

Terminal:
```
curl -sS -o /dev/null -w '%{http_code}\n' https://api.github.com
ping -c 3 api.github.com
```

**Prevent recurrence.** Run jobs on stable network capacity for work that cannot tolerate a drop.

Monitor self-hosted runner egress and connectivity to the control plane.

Make jobs idempotent so a connectivity-driven retry is safe.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-telemetry-update-failed

### CI "Could not resolve host", Fix DNS Failures on Runners
<!-- slug: runner-could-not-resolve-host -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-could-not-resolve-host

**Symptom.** A clone, download, or API call fails immediately with `Could not resolve host`. Nothing connected because the name never resolved. The same workflow typically passes on a re-run with no change.

CI log:
```
curl: (6) Could not resolve host: github.com
# or
fatal: unable to access 'https://github.com/...': Could not resolve host: github.com
```

**Likely causes**
- **Transient DNS resolver blip**: The runner’s upstream resolver briefly failed or timed out. DNS is best-effort UDP, so a momentary blip yields a hard "could not resolve" that clears on retry.
- **Missing or broken resolver configuration**: A container with an empty or wrong `/etc/resolv.conf`, or a runner whose DNS settings were not propagated, cannot resolve any name.

**Durable fix**

*Confirm DNS is working*

Test resolution directly and check the resolver config.

Terminal:
```
getent hosts github.com || nslookup github.com
cat /etc/resolv.conf
```

*Retry, then fix config if it persists*

1. Re-run the step, a one-off resolver blip clears on retry.
2. If it persists, set a working nameserver in `/etc/resolv.conf` (e.g. `nameserver 1.1.1.1`).
3. For containers, pass an explicit DNS server (`--dns`) or fix the daemon DNS config.

**Prevent recurrence.** Wrap network steps in a bounded retry with backoff.

Ensure runners/containers ship a valid resolver config.

Cache or mirror dependencies to reduce external DNS lookups.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-could-not-resolve-host

### CI "Temporary failure in name resolution", Fix EAI_AGAIN
<!-- slug: runner-temporary-failure-name-resolution -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-temporary-failure-name-resolution

**Symptom.** A network call fails with `Temporary failure in name resolution` or `getaddrinfo EAI_AGAIN`. It is intermittent, re-running usually succeeds, which distinguishes it from a permanent `EAI_NONAME` / "host not found".

CI log:
```
ping: github.com: Temporary failure in name resolution
# or
Error: getaddrinfo EAI_AGAIN registry.npmjs.org
```

**Likely causes**
- **Upstream DNS timed out or was unreachable**: The resolver could not reach the upstream DNS server in time. EAI_AGAIN signals a soft, retryable failure rather than a definitive "no such host".
- **DNS service not ready at job start**: On a freshly booted runner or container, the resolver or network may not be fully up for the first few requests, producing transient EAI_AGAIN early in the job.

**Durable fix**

*Retry with backoff*

Because EAI_AGAIN is explicitly temporary, a short retry usually succeeds.

Terminal:
```
for i in 1 2 3; do
  curl -fsSL https://registry.npmjs.org/ && break
  sleep $((i*2))
done
```

*Stabilize resolution if it recurs*

1. Check `/etc/resolv.conf` has a reachable nameserver.
2. Add a brief warm-up/wait for the network before the first DNS-dependent step.
3. Point at a reliable resolver (e.g. `1.1.1.1`, `8.8.8.8`) if the default is flaky.

**Prevent recurrence.** Add bounded retries around DNS-dependent steps.

Ensure the network/resolver is ready before the first call.

Use a dependable resolver and cache/mirror where possible.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-temporary-failure-name-resolution

### CI "Connection timed out", Fix Network Timeouts on Runners
<!-- slug: runner-connection-timed-out -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-connection-timed-out

**Symptom.** A download, clone, or API call hangs and then fails with `Connection timed out`, `ETIMEDOUT`, or `curl: (28) Operation timed out`. Re-running the job usually succeeds with no change.

CI log:
```
curl: (28) Failed to connect to api.example.com port 443 after 30002 ms:
Connection timed out
# or
Error: connect ETIMEDOUT 140.82.112.3:443
```

**Likely causes**
- **Transient network congestion or upstream slowness**: A congested link or a briefly overloaded remote made the connection exceed its timeout. Nothing is wrong with the build, the network blipped.
- **A timeout that is too short for the transfer**: Large downloads over a slow link can exceed a default client timeout even when the connection is healthy, producing a timeout that is really a slowness problem.

**Durable fix**

*Retry with backoff*

Transient timeouts almost always clear on a clean retry.

Terminal:
```
curl --retry 5 --retry-delay 2 --retry-all-errors -fSL "$URL" -o out
# or wrap any command in a retry loop
```

*Raise timeouts and reduce external calls*

1. Increase the client connect/read timeout for large transfers.
2. Cache or mirror dependencies so fewer external connections are needed.
3. Pull from a geographically closer mirror to cut round-trip latency.

**Prevent recurrence.** Wrap network steps in bounded retry-with-backoff.

Cache/mirror dependencies to reduce external connections.

Set realistic timeouts for the size of the transfers.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-connection-timed-out

### CI "Connection reset by peer", Fix ECONNRESET on Runners
<!-- slug: runner-connection-reset-by-peer -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-connection-reset-by-peer

**Symptom.** A download or API call fails partway through with `Connection reset by peer`, `ECONNRESET`, or `curl: (56) Recv failure`. The connection had been established, so it is not a DNS or firewall problem, something dropped it mid-stream.

CI log:
```
curl: (56) Recv failure: Connection reset by peer
# or
Error: read ECONNRESET
    at TLSWrap.onStreamRead (node:internal/stream_base_commons)
```

**Likely causes**
- **The remote or a proxy dropped the connection**: An overloaded server, a load-balancer recycling backends, or a proxy idle-timeout sends a RST mid-transfer. None of it reflects a problem in your build.
- **Transient network instability**: A brief network glitch between the runner and the remote can break an in-flight connection, surfacing as a reset.

**Durable fix**

*Retry the transfer*

A reset is transient; a clean retry typically completes the transfer.

Terminal:
```
curl --retry 5 --retry-delay 2 --retry-all-errors -fSL "$URL" -o out
```

*Reduce strain on the connection*

1. Lower download concurrency so you are not hammering one endpoint.
2. Pull from a mirror or pull-through cache that is less loaded.
3. For package managers, set their built-in retry counts higher.

**Prevent recurrence.** Use bounded retry-with-backoff around network transfers.

Prefer mirrors/caches over a single hot upstream.

Tune client and package-manager retry settings for CI.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-connection-reset-by-peer

### CI "TLS handshake timeout", Fix Slow/Failed TLS on Runners
<!-- slug: runner-tls-handshake-timeout -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-tls-handshake-timeout

**Symptom.** A `go get`, `docker pull`, or HTTPS download fails with `TLS handshake timeout`. The connection reached the server (so it is not DNS), but securing it stalled. Re-running typically succeeds.

CI log:
```
net/http: TLS handshake timeout
# or
Get "https://registry.example.com/v2/": net/http: TLS handshake timeout
```

**Likely causes**
- **The remote was briefly overloaded or congested**: TLS negotiation is round-trip heavy. A momentarily slow server or a congested path makes the handshake exceed the client timeout, even though the endpoint is reachable.
- **A proxy or MITM inspecting TLS added latency**: A corporate proxy terminating and re-establishing TLS adds round trips. Under load that extra latency can push the handshake past its deadline.

**Durable fix**

*Retry and raise the handshake timeout*

1. Re-run the step, a one-off handshake stall clears on retry.
2. Increase the client TLS/connection timeout for tools that allow it.
3. Pull through a closer mirror or pull-through cache to cut latency.

*Rule out a slow proxy*

Check whether a proxy is in the path and adding round trips.

Terminal:
```
env | grep -i proxy
curl -v --connect-timeout 10 https://registry.example.com/v2/ 2>&1 | head
```

**Prevent recurrence.** Retry TLS-dependent steps with backoff.

Mirror or cache registries to reduce handshake round trips.

Account for proxy latency when setting connection timeouts.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-tls-handshake-timeout

### CI Proxy Errors, "Received HTTP code 403/407 from proxy"
<!-- slug: runner-proxy-connection-error -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-proxy-connection-error

**Symptom.** Network steps fail with `Received HTTP code 407 from proxy after CONNECT`, `403 Forbidden` from the proxy, or proxy connect timeouts. The remote host is fine, the proxy in the middle rejected or dropped the request.

CI log:
```
curl: (56) Received HTTP code 407 from proxy after CONNECT
# or
Unable to connect to proxy: Connection timed out
```

**Likely causes**
- **Missing or wrong proxy authentication**: A 407 means the proxy requires credentials. If `HTTPS_PROXY` lacks the `user:pass@` part, or the credentials are wrong, every CONNECT is rejected.
- **Proxy variables misconfigured or unreachable**: A wrong proxy host/port, a missing `NO_PROXY` exclusion for internal hosts, or a transiently unreachable proxy causes 403s and connect timeouts.

**Durable fix**

*Inspect the proxy environment*

See exactly what proxy settings the tools are using.

Terminal:
```
env | grep -i -E 'proxy'
# expected shape:
# HTTPS_PROXY=http://user:pass@proxy.internal:8080
# NO_PROXY=localhost,127.0.0.1,.internal
```

*Fix auth and exclusions*

1. Include credentials in the proxy URL or supply them where the tool expects.
2. Add internal/registry hosts to `NO_PROXY` so they bypass the proxy.
3. Confirm the proxy host/port is reachable; retry if it was a transient blip.

**Prevent recurrence.** Set proxy and `NO_PROXY` variables consistently for all tools.

Store proxy credentials as secrets, not inline in logs.

Bypass the proxy for internal mirrors and registries.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-proxy-connection-error

### CI Transient 5xx from Package Mirror, 502/503/504 on Install
<!-- slug: runner-transient-5xx-package-mirror -->
Area: runner-infra · class: network · Source: https://latchkey.dev/learn/runner-infra/runner-transient-5xx-package-mirror

**Symptom.** A dependency install or image pull fails with `502 Bad Gateway`, `503 Service Unavailable`, or `504 Gateway Timeout` from a mirror or registry. The same workflow passes minutes later once the upstream recovers.

CI log:
```
Failed to fetch https://deb.example.com/.../Packages  503  Service Unavailable
# or
received unexpected HTTP status: 502 Bad Gateway
```

**Likely causes**
- **The upstream mirror was briefly overloaded**: Mirrors and registries are shared infrastructure. Under load they shed requests with 502/503/504, nothing to do with your build, and it clears as load drops.
- **A CDN or gateway node was momentarily unhealthy**: A 502/504 often comes from an edge node failing to reach its origin. A retry routes to a healthy node and succeeds.

**Durable fix**

*Retry with backoff*

A transient 5xx is the ideal retry candidate, back off and try again.

Terminal:
```
for i in 1 2 3 4 5; do
  curl -fsSL "$URL" -o out && break
  sleep $((i*i))   # exponential-ish backoff
done
```

*Reduce dependence on a single mirror*

1. Configure the package manager’s built-in retries (e.g. apt `Acquire::Retries`, npm `fetch-retries`).
2. Use a pull-through cache so repeat fetches do not hit the flaky upstream.
3. Mirror critical dependencies into a registry you control.

**Prevent recurrence.** Enable package-manager retries by default in CI.

Front upstreams with a pull-through cache or internal mirror.

Pin and cache dependencies so a mirror blip is non-blocking.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-transient-5xx-package-mirror

### Cargo "failed to verify the checksum" of a Crate in CI
<!-- slug: cargo-verify-checksum-failed -->
Area: rust · class: network · Source: https://latchkey.dev/learn/rust/cargo-verify-checksum-failed

**Symptom.** cargo fails with `failed to verify the checksum of <crate>` during fetch or build. It often follows a flaky download or a restored cache, and clearing the cached crate and re-fetching usually clears it, the mark of a transient corruption.

cargo output:
```
error: failed to verify the checksum of `syn v2.0.48`

Caused by:
  checksum for `syn v2.0.48` changed between lock files

# or
error: checksum for `syn v2.0.48` does not match the checksum in the index
```

**Likely causes**
- **Corrupted or truncated download**: A download interrupted mid-transfer leaves a partial or corrupt `.crate` file in the cache. Its hash no longer matches, and verification fails.
- **Stale or poisoned registry cache**: A CI cache restored a `~/.cargo/registry` whose cached crate or index entry no longer matches the checksum in the current `Cargo.lock`.

**Durable fix**

*Clear the cached crate and re-fetch*

Remove the corrupted cache entries so Cargo downloads a clean copy and re-verifies.

Terminal:
```
rm -rf ~/.cargo/registry/cache ~/.cargo/registry/src
cargo fetch --locked
```

*Invalidate a stale CI cache*

Bump the cache key so a poisoned registry cache is rebuilt from a clean fetch.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cargo/registry
    key: cargo-v2-${{ hashFiles('Cargo.lock') }}
```

> If the message is "checksum changed between lock files", a merge produced conflicting Cargo.lock entries, regenerate the lockfile cleanly with `cargo update --workspace`.

**Prevent recurrence.** Cache `~/.cargo/registry` keyed on `Cargo.lock` so it tracks the resolved set.

Set `CARGO_NET_RETRY` so partial downloads retry instead of caching corruption.

Resolve `Cargo.lock` merge conflicts by regenerating, not hand-editing checksums.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-verify-checksum-failed

### Cargo "failed to download", SSL/TLS Errors from the Registry in CI
<!-- slug: cargo-registry-ssl-download -->
Area: rust · class: network · Source: https://latchkey.dev/learn/rust/cargo-registry-ssl-download

**Symptom.** cargo fails fetching the index or a crate with an SSL/TLS error, "SSL certificate problem", "self-signed certificate", or "could not find native root CA certificates". It happens on minimal images and behind TLS-intercepting proxies, before any crate is fully downloaded.

cargo output:
```
error: failed to download from `https://static.crates.io/crates/serde/serde-1.0.197.crate`

Caused by:
  [60] SSL peer certificate or SSH remote key was not OK
  (SSL certificate problem: unable to get local issuer certificate)
```

**Likely causes**
- **Missing CA certificates on the runner**: A minimal container may not ship `ca-certificates`, so Cargo’s TLS layer has no trust store to validate crates.io’s certificate against.
- **A proxy doing TLS interception**: A corporate proxy re-signs HTTPS with its own root CA. Unless that root is in the runner’s trust store, every TLS verification to the registry fails.

**Durable fix**

*Install CA certificates*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y ca-certificates
update-ca-certificates
# Alpine
apk add --no-cache ca-certificates
```

*Trust the proxy root CA*

When a proxy intercepts TLS, add its root to the system trust store rather than disabling verification.

Terminal:
```
cp corporate-root.crt /usr/local/share/ca-certificates/
update-ca-certificates
export CARGO_HTTP_CAINFO=/etc/ssl/certs/ca-certificates.crt
```

> Avoid `CARGO_HTTP_CHECK_REVOKE=false` or disabling TLS verification as a permanent fix, fix the trust store instead.

**Prevent recurrence.** Use a runner image with `ca-certificates` preinstalled.

Add the corporate proxy root to the trust store, not per-command overrides.

Point `CARGO_HTTP_CAINFO` at the correct CA bundle when a proxy is involved.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-registry-ssl-download

### Rustup "could not download file", Toolchain Install Fails in CI
<!-- slug: rustup-could-not-download-file -->
Area: rust · class: network · Source: https://latchkey.dev/learn/rust/rustup-could-not-download-file

**Symptom.** A `rustup toolchain install` / `rustup component add` step fails with `could not download file from <url> to <path>` and a transfer/timeout error. Re-running the job typically works unchanged -- the hallmark of a transient issue.

rustup:
```
info: downloading component 'rust-std'
error: could not download file from
'https://static.rust-lang.org/dist/.../rust-std-....tar.xz' to '...'
Caused by: error during download ... timed out
```

**Likely causes**
- **Transient network failure during the fetch**: A brief connectivity blip or a slow response from static.rust-lang.org (or its CDN) drops the download mid-transfer. Nothing is wrong with your setup.
- **Cold runner re-downloading the toolchain**: A fresh runner with no cached `~/.rustup` must download the full toolchain and components every run -- more exposure to a flaky link.

**Durable fix**

*Retry the install*

Wrap the rustup call in a small retry loop so a single transient failure does not fail the job.

Terminal:
```
for i in 1 2 3; do
  rustup toolchain install stable && break
  sleep 5
done
```

*Cache the rustup directory*

Caching `~/.rustup` between runs means the toolchain is already local, so a flaky network matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.rustup
    key: rustup-${{ runner.os }}-${{ hashFiles('rust-toolchain.toml') }}
```

**Prevent recurrence.** Cache `~/.rustup` so toolchains and components persist across runs.

Retry rustup installs to absorb transient download failures.

On Latchkey managed runners, transient toolchain-download failures are auto-retried and the toolchain is cached, so cold installs do not flake out a build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rustup-could-not-download-file

### Cargo "spurious network error" Fetching Crates in CI
<!-- slug: cargo-spurious-network-error-spurious -->
Area: rust · class: network · Source: https://latchkey.dev/learn/rust/cargo-spurious-network-error-spurious

**Symptom.** The log shows repeated `warning: spurious network error (N tries remaining)` lines, then a hard fetch/download failure. Re-running the job often succeeds, since the underlying issue is transient connectivity.

cargo:
```
warning: spurious network error (3 tries remaining): failed to receive ...
warning: spurious network error (2 tries remaining): ...
error: failed to download from `https://static.crates.io/...`
```

**Likely causes**
- **Repeated transient blips exhaust retries**: A flaky link, slow CDN, or congested runner network produces several transient errors in a row, using up cargo's default retry budget before one succeeds.
- **Cold runner with no cached crates**: A fresh runner must fetch everything over the network, maximizing exposure to a flaky connection during the download phase.

**Durable fix**

*Raise the retry budget and prefetch*

Terminal:
```
export CARGO_NET_RETRY=10
export CARGO_NET_TIMEOUT=60
cargo fetch --locked   # retried; isolates the network phase
cargo build --offline
```

*Cache the registry between runs*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.cargo/registry
      ~/.cargo/git
    key: cargo-${{ hashFiles('Cargo.lock') }}
```

**Prevent recurrence.** Set `CARGO_NET_RETRY` high enough to absorb a burst of transient errors.

Cache `~/.cargo/registry` keyed on `Cargo.lock`.

On Latchkey managed runners, transient fetch failures are auto-retried and the cargo registry is cached, so a flaky burst does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-spurious-network-error-spurious

### Cargo "failed to download from crates.io: SSL/TLS" in CI
<!-- slug: cargo-download-crates-io-tls-failed-in-ci -->
Area: rust · class: network · Source: https://latchkey.dev/learn/rust/cargo-download-crates-io-tls-failed-in-ci

**Symptom.** The build fails with `error: failed to download from `https://...crates.io...`` and a `Caused by:` TLS/SSL line. Transient cases pass on retry; missing-CA cases fail every run.

cargo:
```
error: failed to download from `https://static.crates.io/crates/serde/serde-1.0.0.crate`

Caused by:
  [35] SSL connect error (schannel: failed to receive handshake, SSL/TLS connection failed)
```

**Likely causes**
- **Transient TLS handshake failure**: A dropped connection or a brief crates.io/CDN hiccup interrupts the TLS handshake mid-download.
- **Missing or stale CA certificates**: A minimal runner image without `ca-certificates` cannot verify the TLS chain, so every download fails.

**Durable fix**

*Install CA certificates and raise retries*

Ensure the trust store is present and let cargo retry transient drops.

.github/workflows/ci.yml:
```
sudo apt-get update && sudo apt-get install -y ca-certificates
export CARGO_NET_RETRY=10
cargo fetch --locked
```

*Cache the registry between runs*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.cargo/registry
      ~/.cargo/git
    key: cargo-${{ hashFiles('Cargo.lock') }}
```

**Prevent recurrence.** Install `ca-certificates` on minimal runner images.

Set `CARGO_NET_RETRY` high enough to absorb a transient blip.

On self-healing managed runners (Latchkey), transient TLS download failures are auto-retried and the cargo registry is cached, so a flaky handshake does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-download-crates-io-tls-failed-in-ci

### Cargo "failed to authenticate" for a private git dependency in CI
<!-- slug: cargo-git-private-dep-auth-failed-in-ci -->
Area: rust · class: network · Source: https://latchkey.dev/learn/rust/cargo-git-private-dep-auth-failed-in-ci

**Symptom.** The build fails with `error: failed to authenticate when downloading repository` and a hint about SSH agent / credential helpers. Auth-config failures are deterministic; network drops pass on retry.

cargo:
```
error: failed to get `internal-lib` as a dependency of package `app`

Caused by:
  failed to authenticate when downloading repository: git@github.com:org/internal-lib.git
  if the git CLI succeeds then `net.git-fetch-with-cli` may help here
```

**Likely causes**
- **No credentials available to CI**: The runner has no deploy key, token, or git credential helper configured, so the private host rejects the fetch.
- **Transient git host network drop**: A momentary connectivity failure to the git host interrupts an otherwise-authenticated fetch.

**Durable fix**

*Provide credentials and use the git CLI*

Configure a token-based fetch and let cargo shell out to git.

.github/workflows/ci.yml:
```
git config --global url."https://x-access-token:${TOKEN}@github.com/".insteadOf "https://github.com/"
export CARGO_NET_GIT_FETCH_WITH_CLI=true
cargo fetch --locked
```

*Raise git retries for transient drops*

Terminal:
```
export CARGO_NET_RETRY=10
cargo build --locked
```

**Prevent recurrence.** Inject a least-privilege token or deploy key for private git deps.

Set `CARGO_NET_GIT_FETCH_WITH_CLI=true` so cargo reuses the configured git auth.

On self-healing managed runners (Latchkey), transient git-host network failures are auto-retried and the registry/git cache is preserved, so a flaky fetch does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-git-private-dep-auth-failed-in-ci

### Cargo "failed to update registry" / crates.io Index Failures
<!-- slug: cargo-index-fetch-failed -->
Area: rust · class: network · Source: https://latchkey.dev/learn/rust/cargo-index-fetch-failed

**Symptom.** cargo fails early with `failed to update registry `crates-io`` and a network error, a spurious failure during the index fetch or download. Re-running the job typically works with no change, the hallmark of a transient issue.

cargo output:
```
error: failed to get `serde` as a dependency of package `app v0.1.0`

Caused by:
  failed to update registry `crates-io`
Caused by:
  network failure seems to have happened ... timed out
```

**Likely causes**
- **Transient network failure reaching the index**: A brief connectivity blip or a slow response from the crates.io index (or its CDN) makes the fetch fail. Nothing is wrong with your project.
- **No cached registry on a cold runner**: A fresh runner has no `~/.cargo/registry`, so every build must fetch the full index over the network, more exposure to a flaky link.

**Durable fix**

*Retry and use the sparse protocol*

The sparse index fetches only what is needed and is far more robust than the old full-clone git index.

Terminal:
```
export CARGO_REGISTRIES_CRATES_IO_PROTOCOL=sparse
export CARGO_NET_RETRY=5
cargo build --locked
```

*Cache the cargo registry and git dirs*

Caching `~/.cargo` between runs means the index and downloaded crates are already local, so a flaky network matters far less.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.cargo/registry
      ~/.cargo/git
    key: cargo-${{ hashFiles('Cargo.lock') }}
```

**Prevent recurrence.** Use the sparse registry protocol (default since Rust 1.70) for resilient index fetches.

Cache `~/.cargo/registry` and `~/.cargo/git` keyed on `Cargo.lock`.

Set `CARGO_NET_RETRY` so transient fetches retry automatically.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-index-fetch-failed

### Cargo "failed to download", Fix Crate Download Failures in CI
<!-- slug: cargo-failed-to-download -->
Area: rust · class: network · Source: https://latchkey.dev/learn/rust/cargo-failed-to-download

**Symptom.** cargo fails while fetching `.crate` files with `failed to download` and a transfer/timeout error, often after listing several crates as "Downloading". Re-running the job usually works unchanged.

cargo output:
```
    Downloading crates ...
error: failed to download from `https://static.crates.io/crates/syn/syn-2.0.48.crate`

Caused by:
  [28] Timeout was reached (Operation timed out after 30000 ms)
```

**Likely causes**
- **Transient CDN or network slowness**: A brief connectivity blip or an overloaded static.crates.io CDN causes a download to time out or reset mid-transfer. Your manifest is fine.
- **Large dependency graphs over a slow link**: A big crate graph means many downloads; on a congested runner network one of them is more likely to exceed the transfer timeout.

**Durable fix**

*Raise net retries and prefetch*

Cargo retries transient network errors when `CARGO_NET_RETRY` is set; fetching first isolates the download step.

Terminal:
```
export CARGO_NET_RETRY=10
cargo fetch --locked   # downloads everything, retried
cargo build --offline
```

*Cache downloaded crates between runs*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.cargo/registry/cache
      ~/.cargo/registry/index
    key: cargo-${{ hashFiles('Cargo.lock') }}
```

**Prevent recurrence.** Set `CARGO_NET_RETRY` so dropped downloads retry automatically.

Cache `~/.cargo/registry` keyed on `Cargo.lock`.

Use `cargo fetch` once, then build with `--offline` for stability.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-failed-to-download

### Terraform "Failed to query available provider packages" in CI
<!-- slug: terraform-failed-to-query-provider-packages -->
Area: terraform · class: network · Source: https://latchkey.dev/learn/terraform/terraform-failed-to-query-provider-packages

**Symptom.** `terraform init` fails to query available provider packages, reporting a timeout or 5xx while retrieving the list of versions. A transient timeout clears on retry; a non-existent provider source fails every time.

terraform init output:
```
Error: Failed to query available provider packages

Could not retrieve the list of available versions for provider hashicorp/aws:
the request failed after 2 attempts, please try again later: Get
"https://registry.terraform.io/v1/providers/hashicorp/aws/versions":
net/http: request canceled (Client.Timeout exceeded while awaiting headers)
```

**Likely causes**
- **Transient registry timeout**: A slow or briefly overloaded registry.terraform.io makes the version-listing request exceed the client timeout. The failure is flaky and usually succeeds on a second init.
- **Provider source does not exist**: A wrong `source` (misspelled org or provider name) makes the version query return nothing, failing deterministically rather than transiently.

**Durable fix**

*Retry, then verify the source*

Re-run init for transient timeouts; if it persists, confirm the provider source and version exist.

Terminal:
```
for i in 1 2 3; do terraform init -input=false && break; sleep 10; done
terraform providers
```

> A retry only helps genuine timeouts. A consistent failure usually means a wrong `source` address that no retry will fix.

*Cache plugins or use a mirror*

Reduce registry round-trips so a flaky registry matters less.

Terminal:
```
export TF_PLUGIN_CACHE_DIR="$HOME/.terraform.d/plugin-cache"
terraform init
```

**Prevent recurrence.** Wrap init in a bounded retry for transient registry flakiness.

Use a plugin cache or provider mirror to cut registry dependence.

Verify provider `source` addresses with `terraform providers`.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-failed-to-query-provider-packages

### Terraform Provider Download Fails Transiently During init in CI
<!-- slug: terraform-provider-download-transient-failure -->
Area: terraform · class: network · Source: https://latchkey.dev/learn/terraform/terraform-provider-download-transient-failure

**Symptom.** `terraform init` fails partway through downloading a provider or module with a connection reset, EOF, or 5xx from the registry/object store. Re-running the job usually works unchanged, the hallmark of transient flakiness.

terraform init output:
```
Error: Failed to install provider

Error while installing hashicorp/aws v5.40.0: could not download package:
unexpected EOF
# or
read tcp: connection reset by peer
```

**Likely causes**
- **Transient network drop or registry 5xx**: A brief connectivity blip or a momentary 5xx from the registry/object store interrupts the download. Nothing is wrong with your configuration.
- **Congested runner network on a large provider**: Big provider archives over a congested runner link can reset mid-transfer, then complete cleanly on retry.

**Durable fix**

*Retry init*

Because the failure is transient, a bounded retry around init usually succeeds with no other change.

Terminal:
```
for i in 1 2 3; do terraform init -input=false && break; sleep 10; done
```

> A retry only helps genuine network flakiness. A consistent failure points at a wrong source, proxy, or air-gapped runner that no retry will fix.

*Cache plugins to reduce downloads*

A plugin cache means re-runs reuse already-downloaded providers, so a flaky registry matters far less.

Terminal:
```
export TF_PLUGIN_CACHE_DIR="$HOME/.terraform.d/plugin-cache"
terraform init -input=false
```

**Prevent recurrence.** Cache the plugin directory (`TF_PLUGIN_CACHE_DIR`) across runs.

Wrap init in a bounded retry for transient registry/network blips.

Use a provider mirror on flaky or restricted networks.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-provider-download-transient-failure

### Terraform "Failed to install provider", Fix Registry Errors
<!-- slug: terraform-failed-to-install-provider -->
Area: terraform · class: network · Source: https://latchkey.dev/learn/terraform/terraform-failed-to-install-provider

**Symptom.** `terraform init` aborts while installing providers, printing "Failed to install provider" with a registry error. A transient network blip clears on retry; a wrong source address fails every time.

terraform init output:
```
Error: Failed to install provider

Error while installing hashicorp/aws v5.40.0: could not query provider registry
for registry.terraform.io/hashicorp/aws: failed to retrieve authentication
checksums for provider: 504 Gateway Timeout
```

**Likely causes**
- **Transient registry or network failure**: A 5xx from registry.terraform.io or a brief network drop interrupts the plugin download. These are flaky and usually succeed on a second `init`.
- **Wrong provider source address**: A typo in `source` (e.g. `hashicorp/awss`) or an org that does not host the provider makes the registry lookup fail deterministically.
- **No network path to the registry**: On an air-gapped or proxied runner there may be no route to registry.terraform.io, so every plugin download fails until a mirror or proxy is configured.

**Durable fix**

*Retry, then verify the source address*

Re-run init; if it persists, confirm every `required_providers` source is spelled correctly and the version exists.

Terminal:
```
terraform init -upgrade
# confirm the source/version exists
terraform providers
```

*Use a provider mirror behind a proxy*

On restricted runners, mirror providers to a filesystem or network location and point Terraform at it.

.terraformrc:
```
terraform providers mirror ./vendor/providers
# .terraformrc or env CLI config
provider_installation {
  filesystem_mirror { path = "./vendor/providers" }
}
```

*Cache the plugin directory between runs*

Set a plugin cache so re-runs reuse already-downloaded providers and depend less on the registry.

Terminal:
```
export TF_PLUGIN_CACHE_DIR="$HOME/.terraform.d/plugin-cache"
terraform init
```

**Prevent recurrence.** Pin a plugin cache dir (`TF_PLUGIN_CACHE_DIR`) and cache it in CI.

Commit `.terraform.lock.hcl` so the exact provider versions are reproducible.

Use a provider mirror on air-gapped or proxied runners.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-failed-to-install-provider

### Terraform "could not connect to registry.terraform.io" in CI
<!-- slug: terraform-registry-service-unreachable -->
Area: terraform · class: network · Source: https://latchkey.dev/learn/terraform/terraform-registry-service-unreachable

**Symptom.** `terraform init` fails querying available provider packages with a connection, DNS, or TLS error before any download starts. Re-running usually works, which marks it as transient network flakiness.

terraform init output:
```
Error: Failed to query available provider packages

Could not retrieve the list of available versions for provider hashicorp/aws:
could not connect to registry.terraform.io: Failed to request discovery
document: Get "https://registry.terraform.io/.well-known/terraform.json":
dial tcp: lookup registry.terraform.io: no such host
```

**Likely causes**
- **Transient DNS or connection failure**: A brief DNS resolution or TCP failure on the runner network interrupts the registry discovery request. Nothing is wrong with your config.
- **Proxy or firewall blocking the registry**: A corporate proxy that is not configured for Terraform, or a firewall rule, can intermittently block access to registry.terraform.io.

**Durable fix**

*Retry the init step*

Because the failure is transient, a bounded retry around init often succeeds with no other change.

Terminal:
```
for i in 1 2 3; do terraform init -input=false && break; sleep 10; done
```

> A retry only helps for genuine network flakiness. A consistent "no such host" usually points at DNS or proxy misconfiguration that a retry will not fix.

*Configure the proxy or a mirror*

Behind a proxy, set the standard proxy env vars, or mirror providers so init does not depend on the public registry.

Terminal:
```
export HTTPS_PROXY=http://proxy.example.com:8080
# or use a filesystem/network mirror in .terraformrc
```

**Prevent recurrence.** Use a plugin cache and provider mirror to reduce registry round-trips.

Configure proxy settings for Terraform on restricted runners.

Wrap init in a bounded retry for transient network resilience.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-registry-service-unreachable

### Playwright Browser Download Fails Behind a Proxy in CI
<!-- slug: playwright-browsers-download-proxy -->
Area: test-runners · class: network · Source: https://latchkey.dev/learn/test-runners/playwright-browsers-download-proxy

**Symptom.** `npx playwright install` fails with "Failed to download" or a connection timeout to the Playwright CDN. Later, tests fail with "browserType.launch: Executable doesn’t exist" because the binaries were never fetched.

Playwright output:
```
Failed to download Chromium 123.0, caused by
Error: connect ETIMEDOUT 13.x.x.x:443

  at TLSSocket... (playwright-core/lib/server/registry/browserFetcher.js)
```

**Likely causes**
- **Proxy or firewall blocks the download CDN**: The runner cannot reach Playwright’s default download host directly. Without proxy settings the TLS connection times out or is refused.
- **No internal mirror configured**: In an air-gapped or proxied network with no `PLAYWRIGHT_DOWNLOAD_HOST` mirror, there is nowhere reachable to fetch binaries from.

**Durable fix**

*Point the installer at the proxy or a mirror*

Provide proxy env vars, or a reachable internal download host.

Terminal:
```
export HTTPS_PROXY=http://proxy.corp:8080
export PLAYWRIGHT_DOWNLOAD_HOST=https://npm-mirror.corp/playwright
npx playwright install --with-deps chromium
```

*Use the official Docker image to skip downloads*

Dockerfile:
```
# Dockerfile / CI container
FROM mcr.microsoft.com/playwright:v1.44.0-jammy
# browsers are preinstalled in the image
```

> A transient CDN/proxy blip that clears on retry is healable; a hard proxy block is not, set `HTTPS_PROXY`/a mirror or use the prebuilt image.

**Prevent recurrence.** Use the official `mcr.microsoft.com/playwright` image so binaries ship in the image.

Configure `HTTPS_PROXY` and `PLAYWRIGHT_DOWNLOAD_HOST` in CI.

Cache the Playwright browsers directory between runs.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-browsers-download-proxy
