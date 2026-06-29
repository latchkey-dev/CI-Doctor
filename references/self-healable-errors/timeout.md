# Timeouts & hangs: self-healable errors

Errors whose failure class is **timeout**: transient or mechanical, recoverable by a retry with the right remediation. Each entry has the durable fix and the canonical writeup.

> Generated from Latchkey Learn (https://latchkey.dev/learn). Do not edit by hand; run `node scripts/generate-skill.mjs` to regenerate.

## Timeouts & hangs

### Azure Pipelines "The agent did not connect within the allocated time"
<!-- slug: azure-agent-did-not-connect-in-ci -->
Area: azure-pipelines · class: timeout · Source: https://latchkey.dev/learn/azure-pipelines/azure-agent-did-not-connect-in-ci

**Symptom.** The job sits queued, then fails with "The agent did not connect within the allocated time." No steps ran. Re-running sometimes succeeds, which points at a transient cause rather than a config error.

azure-pipelines:
```
##[error]The agent did not connect within the allocated time.
The job has been abandoned.
```

**Likely causes**
- **Transient network or capacity blip**: A brief loss of connectivity between the agent and Azure DevOps, or a pool with no free agent at that moment, can starve the job until the timeout, and clear on retry.
- **Agent service stopped or pool saturated**: The self-hosted agent service is down, the host was reclaimed, or every agent in the pool is busy, so nothing connects in time.

**Durable fix**

*Retry, then check agent health and pool capacity*

Re-run the job; if it recurs, confirm the agent service is running and the pool has free capacity.

1. Re-run the failed job, a transient connect failure usually clears.
2. On the host, confirm the agent service is running and online in the pool.
3. Scale the pool or reduce concurrency if every agent is busy.

*Keep agents healthy and connected*

Run the agent as a service with auto-restart and stable egress to Azure DevOps.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient connection failures and can provision bigger runners, so a one-off connect blip does not fail the job.

**Prevent recurrence.** Run self-hosted agents as auto-restarting services with reliable egress.

Keep pool capacity ahead of peak concurrency.

Treat occasional connect timeouts as transient and rely on retry.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-agent-did-not-connect-in-ci

### Bitbucket "Your build exceeded the max time (120 min)"
<!-- slug: bitbucket-build-exceeded-max-time-in-ci -->
Area: bitbucket-pipelines · class: timeout · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-build-exceeded-max-time-in-ci

**Symptom.** The build is stopped mid-run noting it exceeded the maximum build time. No single step necessarily failed; the cumulative run simply ran out of time.

bitbucket-pipelines:
```
Your build exceeded the max time (120 min) and was stopped.
```

**Likely causes**
- **A step hung or waited indefinitely**: A command waiting on input, a stuck network call, or a service that never becomes ready can stall the build until the overall cap.
- **Cumulative work too slow without caching**: Cold dependency installs, no caching, and long serial steps add up past the limit even when nothing is technically broken.

**Durable fix**

*Cache and parallelize to cut total time*

Cache dependencies and split independent work into parallel steps.

bitbucket-pipelines.yml:
```
- parallel:
    - step: { caches: [ node ], script: [ npm ci, npm test ] }
    - step: { caches: [ node ], script: [ npm ci, npm run lint ] }
```

*Bound slow or hang-prone steps*

Add a per-step `max-time` and timeouts so a hang fails fast instead of eating the whole budget.

> If you run on GitHub Actions, Latchkey's self-healing managed runners auto-retry transient timeouts and offer bigger runners, so a one-off slow run is rescheduled rather than lost.

**Prevent recurrence.** Cache dependencies and parallelize independent steps.

Add per-step `max-time` and command timeouts to catch hangs.

Add readiness waits so services do not stall the build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-build-exceeded-max-time-in-ci

### Azure Pipelines "No hosted parallelism has been purchased or granted"
<!-- slug: azure-no-hosted-parallelism -->
Area: azure-pipelines · class: timeout · Source: https://latchkey.dev/learn/azure-pipelines/azure-no-hosted-parallelism

**Symptom.** The run queues but never starts on a Microsoft-hosted agent, failing with `No hosted parallelism has been purchased or granted`. It blocks every hosted run in the org until parallelism is available.

Azure DevOps:
```
##[error]No hosted parallelism has been purchased or granted. To request
a free parallelism grant, please fill out the form at
https://aka.ms/azpipelines-parallelism-request
```

**Likely causes**
- **New org with no free grant yet**: Microsoft now requires new organizations to request the free hosted parallelism grant. Until it is approved, the org has zero hosted parallel jobs and runs cannot start.
- **No paid parallel jobs configured**: If the free grant is exhausted or unavailable, the org needs at least one purchased Microsoft-hosted parallel job in the billing settings.

**Durable fix**

*Request the free parallelism grant*

1. Submit the form at https://aka.ms/azpipelines-parallelism-request for your organization.
2. Approval typically takes 2-3 business days; the run can be re-queued once granted.
3. Until then, the job will stay queued, this is a billing/grant gate, not a YAML error.

*Use a self-hosted agent or buy parallelism*

A self-hosted agent pool runs without hosted parallelism, or purchase a Microsoft-hosted parallel job in Organization settings → Parallel jobs.

azure-pipelines.yml:
```
pool:
  name: Default        # self-hosted pool — no hosted parallelism needed
```

> While the grant is pending, the run waits in the queue. Once parallelism is granted or a self-hosted agent is online, re-queuing picks it up, no code change required.

**Prevent recurrence.** Request the free parallelism grant when creating a new org.

Provision a self-hosted pool as a fallback for hosted-parallelism gaps.

Monitor parallel-job usage so you do not exhaust the grant unexpectedly.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-no-hosted-parallelism

### Azure Pipelines Self-Hosted Agent Offline, Job Stuck Queued
<!-- slug: azure-agent-offline -->
Area: azure-pipelines · class: timeout · Source: https://latchkey.dev/learn/azure-pipelines/azure-agent-offline

**Symptom.** The job stays in the queue indefinitely. In Project Settings → Agent pools the agent shows Offline (grey). Microsoft-hosted runs are unaffected; only the self-hosted pool is starved.

Azure DevOps:
```
The job is waiting for an available agent in pool 'Default'.
Agent 'BUILD-AGENT-01' is offline.
```

**Likely causes**
- **Agent service stopped or host rebooted**: The agent runs as a service; if the host rebooted without the service set to auto-start, or the process was killed, the agent goes offline and stops polling.
- **Lost connectivity or expired credentials**: A network outage between the agent and dev.azure.com, or an expired/ revoked PAT used at registration, drops the agent’s connection.

**Durable fix**

*Restart the agent service*

Bring the agent process back online on the host.

Agent host:
```
# Linux (systemd)
sudo ./svc.sh status
sudo ./svc.sh start
# Windows: restart the "Azure Pipelines Agent" service
```

*Re-check connectivity and re-register if needed*

1. Confirm the host can reach https://dev.azure.com over outbound 443.
2. If the PAT expired, reconfigure the agent with a fresh token (`./config.sh`).
3. Set the service to start on boot so a reboot does not leave it offline.

**Prevent recurrence.** Run agents as auto-start services and monitor their online status.

Use a long-lived registration method and rotate PATs before expiry.

Alert on agents going offline so queued jobs do not pile up.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-agent-offline

### Azure Pipelines Job Stuck Queued, No Agent Available Timeout
<!-- slug: azure-demands-timeout-no-agent -->
Area: azure-pipelines · class: timeout · Source: https://latchkey.dev/learn/azure-pipelines/azure-demands-timeout-no-agent

**Symptom.** The job shows `The agent request is not running because all available agents are in use` (or similar) and stays queued for a long time, sometimes until it is cancelled. Capacity, not configuration, is the bottleneck.

Azure DevOps:
```
The job is waiting for an available agent in pool 'Linux-SelfHosted'.
All available agents are in use. Waiting for an agent to become available.
```

**Likely causes**
- **All agents busy, pool at capacity**: A burst of concurrent jobs exceeds the number of online agents, so later jobs queue until one frees up. This is transient and clears as running jobs finish.
- **Agents disabled or below expected count**: Agents set to disabled, or fewer agents online than expected, shrink effective capacity so the queue drains slowly or stalls.

**Durable fix**

*Wait out the queue or add capacity*

1. If it is a transient burst, the job starts when a running one finishes, re-queuing is unnecessary.
2. For chronic queuing, add more agents to the pool or scale a self-hosted agent VM scale set.
3. Re-enable any agents that were left disabled in the pool.

*Reduce contention with concurrency controls*

Limit how many jobs compete for the pool so the queue stays short.

azure-pipelines.yml:
```
# cancel superseded runs on the same ref so they stop holding agents
trigger:
  batch: true
```

> A short queue wait during a burst is expected and clears on its own, only treat persistent multi-minute starvation as a capacity problem to fix.

**Prevent recurrence.** Size the agent pool for peak concurrency, not the average.

Use agent VM scale sets to add capacity elastically.

Monitor queue wait times and alert when they grow.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-demands-timeout-no-agent

### Bitbucket Service Container Failed to Start in a Step
<!-- slug: bitbucket-service-startup-healthcheck-failed -->
Area: bitbucket-pipelines · class: timeout · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-service-startup-healthcheck-failed

**Symptom.** The script fails connecting to a service (`connection refused` on the service host/port) even though the service is declared. Sometimes it passes on retry, which points at a startup race rather than a config error.

Bitbucket log:
```
psql: error: connection to server at "localhost" (127.0.0.1),
port 5432 failed: Connection refused
Is the server running on that host and accepting connections?
```

**Likely causes**
- **Script connects before the service is ready**: Bitbucket starts the service alongside your script. A database can take a few seconds to accept connections; a script that connects immediately races the startup and gets refused.
- **Service crashes on bad configuration**: Missing required env vars (e.g. no `MYSQL_ROOT_PASSWORD`), an unsupported image tag, or too little memory makes the service container exit before it ever listens.

**Durable fix**

*Wait for the service before using it*

Poll the service until it accepts connections instead of connecting blindly.

bitbucket-pipelines.yml:
```
script:
  - until pg_isready -h localhost -p 5432; do sleep 1; done
  - ./run-db-tests.sh
```

*Give the service its required config and memory*

Provide the env vars the image needs and enough memory so it does not crash.

bitbucket-pipelines.yml:
```
definitions:
  services:
    postgres:
      image: postgres:16
      memory: 1024
      variables:
        POSTGRES_PASSWORD: test
```

> A genuine crash repeats every run; a startup race clears on retry. Check the service logs to tell them apart.

**Prevent recurrence.** Add a readiness wait before the first connection to a service.

Supply every required env var for the service image.

Allocate enough `memory:` so the service does not OOM at boot.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-service-startup-healthcheck-failed

### Bitbucket Step "max-time" Too Low, Step Stopped Early
<!-- slug: bitbucket-step-max-time-too-low -->
Area: bitbucket-pipelines · class: timeout · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-step-max-time-too-low

**Symptom.** A step is stopped at exactly the `max-time` you set, with the log cutting off mid-command. Removing or raising `max-time` lets it finish, confirming the cap, not the code, was the limit.

Bitbucket log:
```
Step exceeded its configured max-time of 10 minutes and was stopped.
```

**Likely causes**
- **max-time set below the real runtime**: A `max-time: 10` on a step that legitimately takes 14 minutes will always be killed at 10. The cap is a safety limit, not a target.
- **Occasional slow runs exceed a tight cap**: A step that usually finishes in 8 minutes but sometimes takes 12 (cold cache, slow network) intermittently trips a 10-minute cap.

**Durable fix**

*Raise max-time to cover the work*

Set `max-time` comfortably above the step’s typical worst case, within your plan’s maximum.

bitbucket-pipelines.yml:
```
- step:
    name: Integration tests
    max-time: 30
    script: [ ./integration.sh ]
```

*Speed the step up if the cap is intentional*

1. Cache dependencies so cold runs are not far slower.
2. Parallelize the slow part so each step finishes well under the cap.
3. Only keep a tight `max-time` if you truly want to fail slow runs fast.

**Prevent recurrence.** Set `max-time` above the step’s realistic worst case.

Cache to keep run times consistent under the cap.

Reserve tight caps for steps where a slow run is itself a failure signal.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-step-max-time-too-low

### Bitbucket "Your build exceeded the maximum build time"
<!-- slug: bitbucket-max-build-time-exceeded -->
Area: bitbucket-pipelines · class: timeout · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-max-build-time-exceeded

**Symptom.** A step is terminated with "Your build exceeded the maximum build time and was stopped." The logs simply cut off where the limit hit, there is no error from your own command.

Bitbucket log:
```
Your build exceeded the maximum build time and was stopped.
```

**Likely causes**
- **The step genuinely takes too long**: A slow test suite, large build, or heavy install can exceed the default 120-minute cap (or a lower `max-time` you set).
- **A hang or deadlock**: A command waiting on input, a deadlocked test, or a process that never exits will run until the limit and then be killed.

**Durable fix**

*Raise the step max-time*

Set `max-time` (in minutes) on the step or globally. The cap depends on your plan; you cannot exceed the plan maximum.

bitbucket-pipelines.yml:
```
pipelines:
  default:
    - step:
        name: Slow tests
        max-time: 120
        script:
          - ./run-tests.sh
```

*Split and parallelize the work*

Break one long step into parallel steps so each finishes well under the limit.

bitbucket-pipelines.yml:
```
- parallel:
    - step: { script: [ ./test.sh unit ] }
    - step: { script: [ ./test.sh integration ] }
```

*Find and fix the hang*

1. Add timeouts to network calls and test runners so a hang fails fast.
2. Ensure no command waits on stdin in CI.
3. Cache dependencies so install time does not eat the budget.

**Prevent recurrence.** Cache dependencies and build outputs to cut step duration.

Parallelize long test suites across steps.

Add per-command timeouts so hangs surface quickly.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-max-build-time-exceeded

### CircleCI Step Timed Out vs No-Output, Fix Long-Running Steps
<!-- slug: circleci-step-timed-out-runtime -->
Area: circleci · class: timeout · Source: https://latchkey.dev/learn/circleci/circleci-step-timed-out-runtime

**Symptom.** A step that is actively producing output still gets terminated for exceeding a time budget, often after a slow network call or a heavy external dependency. Re-running frequently passes because the slowness was transient.

job log:
```
Step exceeded the configured time limit and was terminated.
# emitting output the whole time, but ran past the budget
```

**Likely causes**
- **Transient slowness in a dependency or service**: A slow package mirror, a backed-up external API, or contended CI capacity makes a normally-fast step run long enough to hit the limit. It is intermittent, not a code bug.
- **A time budget that is too tight for the step**: A `no_output_timeout` or overall budget set lower than the step’s real worst-case runtime trips on slow runs even though the step is healthy.
- **A real long-tail or hang**: Occasionally the step is genuinely stuck (a retry storm, a lock). Then the timeout is correct and the underlying wait must be fixed.

**Durable fix**

*Give slow-but-healthy steps a realistic budget*

.circleci/config.yml:
```
- run:
    name: Integration suite
    command: ./run-integration.sh
    no_output_timeout: 30m
```

> This is the no_output budget; for steps that emit output but simply run long, raise the budget and add retries around flaky external calls.

*Retry transient slowness and harden externals*

1. Re-run the workflow first, a one-off slow run usually passes.
2. Wrap flaky external calls in a bounded retry with backoff.
3. Cache heavy downloads so a slow mirror cannot dominate the step.

**Prevent recurrence.** Set time budgets from real worst-case runtime, with margin.

Add bounded retries/backoff around flaky external dependencies.

Cache slow downloads so transient mirror slowness does not trip limits.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-step-timed-out-runtime

### CircleCI Flaky Tests Failing Intermittently, Fix Test Flakiness
<!-- slug: circleci-flaky-test-rerun -->
Area: circleci · class: timeout · Source: https://latchkey.dev/learn/circleci/circleci-flaky-test-rerun

**Symptom.** A red job turns green on "Rerun failed jobs" without any commit. The failing test differs run to run, or only fails on certain parallel containers, the hallmark of flakiness rather than a real regression.

job log:
```
FAIL src/cart.test.ts
  ● checkout applies discount
    expected 90 but received 100
# passes cleanly on rerun, no code change
```

**Likely causes**
- **Timing / race conditions**: Tests depending on timeouts, async ordering, clocks, or network latency pass or fail by chance. CI’s variable speed exposes races a fast local machine hides.
- **Shared or leaked state between tests**: Tests that share a database row, global, or temp file pass alone but fail when another test runs first, and test-splitting changes which run together per container.
- **Order dependence across parallel containers**: When `circleci tests split` distributes tests differently each run, an order-dependent test lands in a different group and intermittently fails.

**Durable fix**

*Identify flakes with CircleCI test insights*

1. Store JUnit results (`store_test_results`) so CircleCI flags flaky tests over time.
2. Re-run only failed jobs to confirm it passes without a code change (a flake signal).
3. Quarantine or skip the known-flaky test while you fix the root cause.

*Make tests deterministic and isolated*

.circleci/config.yml:
```
- run:
    name: Run tests deterministically
    command: |
      TESTS=$(circleci tests glob "test/**/*.spec.js" | circleci tests split --split-by=timings)
      npx jest --runInBand $TESTS   # avoid intra-file races while debugging
```

> Fix the underlying nondeterminism (fake clocks, isolate state, seed RNG). Re-running to green hides flakes; it does not fix them.

**Prevent recurrence.** Store JUnit results so CircleCI surfaces flaky tests automatically.

Isolate per-test state (db, temp files, globals) and seed randomness.

Make order independence a test-suite invariant, since splitting reorders tests.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-flaky-test-rerun

### CircleCI "Too long with no output (exceeded 10m0s)", Fix
<!-- slug: circleci-too-long-no-output -->
Area: circleci · class: timeout · Source: https://latchkey.dev/learn/circleci/circleci-too-long-no-output

**Symptom.** A long step (a big download, a slow test, a quiet build) is cut off with "Too long with no output (exceeded 10m0s): context canceled", even though it was making progress. Re-running sometimes passes if timing shifts.

job log:
```
Too long with no output (exceeded 10m0s): context canceled
```

**Likely causes**
- **A genuinely slow but silent step**: A large dependency install, dataset download, or compile runs longer than 10 minutes without printing, so CircleCI’s default `no_output_timeout` cancels it.
- **Buffered output that never flushes**: A tool buffers its logs and emits nothing until the end. CircleCI sees no output and assumes the step hung.
- **A real hang or deadlock**: The step is actually stuck, waiting on a lock, a prompt, or a network call that never returns, and the timeout correctly fires.

**Durable fix**

*Raise no_output_timeout for legitimately slow steps*

.circleci/config.yml:
```
- run:
    name: Integration tests
    command: ./run-slow-tests.sh
    no_output_timeout: 30m
```

*Emit periodic progress*

Make the step write something regularly so CircleCI sees it is alive.

.circleci/config.yml:
```
- run: |
    long-task &
    pid=$!
    while kill -0 $pid 2>/dev/null; do echo "still running..."; sleep 60; done
```

*Unbuffer or add verbose flags*

1. Enable the tool’s progress/verbose output so it prints periodically.
2. Wrap chatty-but-buffered commands with `stdbuf -oL` / `unbuffer`.
3. If it is a true hang, fix the underlying lock or network wait.

**Prevent recurrence.** Set a realistic `no_output_timeout` on known-slow steps.

Keep long steps emitting progress so the timeout never trips.

Investigate repeated timeouts as possible deadlocks, not just slowness.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-too-long-no-output

### SQLite "database is locked" in CI
<!-- slug: sqlite-database-is-locked-in-ci -->
Area: db-migrations · class: timeout · Source: https://latchkey.dev/learn/db-migrations/sqlite-database-is-locked-in-ci

**Symptom.** Tests or migrations fail intermittently with "database is locked", especially when run in parallel. The failure tracks concurrency, not database readiness.

psql:
```
sqlite3.OperationalError: database is locked
# or
Error: SQLITE_BUSY: database is locked
```

**Likely causes**
- **Concurrent writers on one file**: Parallel test workers (or a writer plus a long read) contend for SQLite's single write lock, and the loser fails immediately by default.
- **No busy timeout configured**: Without a busy timeout, SQLite returns SQLITE_BUSY instantly instead of waiting briefly for the lock to free.
- **Default rollback journal mode**: The default journal mode serializes readers and writers more aggressively than WAL, increasing contention under parallelism.

**Durable fix**

*Enable WAL and a busy timeout*

WAL lets readers and a writer coexist; a busy timeout makes writers wait for the lock instead of failing instantly.

SQL:
```
PRAGMA journal_mode=WAL;
PRAGMA busy_timeout=5000;
```

*Reduce write concurrency*

1. Give each parallel worker its own database file when tests allow.
2. Or serialize write-heavy tests so they do not contend for one file.
3. Keep transactions short so the write lock is held briefly.

**Prevent recurrence.** Use WAL mode and a busy timeout for any concurrent SQLite access.

Isolate per-worker database files in parallel test runs.

On managed runners (Latchkey), self-healing auto-retries transient lock-contention failures, which buys time for a brief SQLITE_BUSY to clear.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/sqlite-database-is-locked-in-ci

### Knex "Migration table is already locked" in CI
<!-- slug: knex-migration-already-locked-in-ci -->
Area: db-migrations · class: timeout · Source: https://latchkey.dev/learn/db-migrations/knex-migration-already-locked-in-ci

**Symptom.** `knex migrate:latest` fails with "Migration table is already locked", often after a cancelled or OOM-killed CI job, or when two jobs migrate the same database concurrently.

psql:
```
Knex: Error
Migration table is already locked
MigrationLocked: Migration table is already locked
```

**Likely causes**
- **Stale lock from a killed run**: A cancelled, timed-out, or OOM-killed run never released the lock, so `knex_migrations_lock` stays locked and blocks the next run.
- **Concurrent migration runs**: Two pipelines migrating the same database at once legitimately contend for the lock.

**Durable fix**

*Release a stale lock*

When no other migration is running, unlock so the next run can proceed.

Terminal:
```
npx knex migrate:unlock
npx knex migrate:latest
```

> Only unlock when no other Knex migration is genuinely active - unlocking a live lock allows two concurrent migrations.

*Serialize migrations*

1. Use a CI concurrency group so only one migration job runs against a database at a time.
2. Avoid two pipelines targeting the same database concurrently.
3. Set a step timeout so a stuck lock surfaces fast.

**Prevent recurrence.** Constrain migration jobs with a concurrency group so they cannot overlap.

Clear stale locks at the start of a controlled, single-writer migration.

On managed runners (Latchkey), self-healing auto-retries transient lock-contention failures so a briefly-held lock can clear.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/knex-migration-already-locked-in-ci

### Liquibase "Could not acquire change log lock" in CI
<!-- slug: liquibase-could-not-acquire-change-log-lock-in-ci -->
Area: db-migrations · class: timeout · Source: https://latchkey.dev/learn/db-migrations/liquibase-could-not-acquire-change-log-lock-in-ci

**Symptom.** A Liquibase step fails (or hangs printing "Waiting for changelog lock....") with "Could not acquire change log lock", naming who holds it and since when. It commonly follows a cancelled or OOM-killed job.

flyway:
```
Liquibase Community ... could not acquire change log lock.
Currently locked by runner-7 (10.0.0.7) since 2026-06-25 09:14
liquibase.exception.LockException: Could not acquire change log lock.
```

**Likely causes**
- **Stale lock from a killed run**: A cancelled, timed-out, or OOM-killed run never released the lock, so the `DATABASECHANGELOGLOCK` row stays locked and blocks the next run.
- **Concurrent migrations**: Two pipelines migrating the same database at once legitimately contend for the lock.

**Durable fix**

*Release a stale lock*

When no other migration is active, release the lock so the next run can acquire it.

Terminal:
```
liquibase releaseLocks
liquibase update
```

> The "locked by ... since" line tells you whether the holder is plausibly a dead run. Never release a lock held by an active migration.

*Serialize migrations*

1. Put migration jobs in a CI concurrency group so only one runs at a time.
2. Avoid two pipelines targeting the same database concurrently.
3. Set a step timeout so a stuck lock surfaces fast.

**Prevent recurrence.** Constrain migration jobs with a concurrency group so they cannot overlap.

Clear stale locks at the start of a controlled, single-writer deploy.

On managed runners (Latchkey), self-healing auto-retries transient lock-contention failures so a briefly-held lock can clear.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/liquibase-could-not-acquire-change-log-lock-in-ci

### Prisma "P2024: Timed out fetching a connection from the pool"
<!-- slug: prisma-pool-timeout-migrate -->
Area: db-migrations · class: timeout · Source: https://latchkey.dev/learn/db-migrations/prisma-pool-timeout-migrate

**Symptom.** `prisma migrate deploy` or a seed/connection step fails with `P2024`, reporting it timed out fetching a connection and showing the pool size. It frequently clears on retry once load or a slow database recovers.

prisma output:
```
Error: P2024

Timed out fetching a new connection from the connection pool. (More info:
http://pris.ly/d/connection-pool) (Current connection pool timeout: 10,
connection limit: 5)
```

**Likely causes**
- **Pool exhausted under concurrency**: More concurrent queries than `connection_limit` means callers wait for a connection; if none frees within `pool_timeout`, P2024 fires.
- **Database briefly slow or unresponsive**: A transient stall, a busy server, a failover, or a slow query holding connections, can make the pool wait time out even when nothing is misconfigured.
- **A pooler in front capping connections**: PgBouncer/RDS Proxy limits can leave Prisma waiting for an upstream slot, surfacing as a pool timeout.

**Durable fix**

*Retry the transient timeout*

When the cause is a brief stall, a bounded retry usually succeeds with no change.

Terminal:
```
for i in 1 2 3; do
  npx prisma migrate deploy && break
  echo "pool timeout retry $i"; sleep 5
done
```

*Tune pool size and timeout*

Raise the connection limit and pool timeout for a contended pipeline via the connection URL.

.env / CI env:
```
DATABASE_URL="postgresql://user:pass@db:5432/app?connection_limit=10&pool_timeout=30"
```

> Keep `connection_limit` within what the server (and any pooler) can actually serve, or you trade one limit for another.

*Reduce contention during migrations*

1. Run migrations without competing application load on the same database.
2. Use a direct connection for DDL rather than a saturated pooled URL.
3. Avoid spawning many parallel Prisma processes against one small pool.

**Prevent recurrence.** Size `connection_limit`/`pool_timeout` to the workload and server capacity.

Wrap migration steps in a bounded retry for transient stalls.

Run migrations away from peak concurrent load.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/prisma-pool-timeout-migrate

### Ecto Migration Lock Timeout in CI
<!-- slug: ecto-migration-lock-timeout -->
Area: db-migrations · class: timeout · Source: https://latchkey.dev/learn/db-migrations/ecto-migration-lock-timeout

**Symptom.** `mix ecto.migrate` stalls while acquiring the migration lock and then fails with a connection/lock timeout. It commonly follows a cancelled or OOM-killed CI job that held the advisory lock when it died.

Elixir output:
```
** (DBConnection.ConnectionError) tcp recv: closed / timed out while
waiting for the Ecto migration advisory lock to be released
```

**Likely causes**
- **Stale advisory lock from a killed run**: A prior migrator was cancelled or OOM-killed before releasing the advisory lock. The next run waits on it. Advisory locks are session-scoped, so a truly dead session’s lock clears once that connection is gone.
- **Concurrent migrations**: Two pipelines migrating the same database at once contend for the lock; one waits while the other runs.

**Durable fix**

*Retry once the stale session clears*

A bounded retry usually succeeds once the dead migrator’s connection is reaped and its advisory lock releases.

Terminal:
```
for i in 1 2 3; do
  mix ecto.migrate && break
  echo "migration lock retry $i"; sleep 5
done
```

*Serialize migrations to avoid real contention*

1. Use a CI concurrency group so only one migration job runs against a database at a time.
2. Avoid two pipelines targeting the same database concurrently.
3. Set a step timeout so a stuck lock surfaces fast instead of hanging.

*Disable the lock only when safe*

For a single-writer ephemeral CI database you can opt out of the migration lock, but never on a shared database.

config/test.exs:
```
# config/test.exs
config :my_app, MyApp.Repo, migration_lock: false
```

> Only disable the lock when you can guarantee a single migrator, it exists to prevent concurrent migrations corrupting state.

**Prevent recurrence.** Serialize migration jobs with a CI concurrency group.

Set step timeouts so a stuck lock fails fast.

Keep one migrator per database; rely on the advisory lock for safety.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/ecto-migration-lock-timeout

### Liquibase "Waiting for changelog lock" in CI
<!-- slug: liquibase-changelog-lock -->
Area: db-migrations · class: timeout · Source: https://latchkey.dev/learn/db-migrations/liquibase-changelog-lock

**Symptom.** A Liquibase step prints "Waiting for changelog lock...." repeatedly and then hangs or times out. It commonly follows a cancelled or OOM-killed CI job that held the lock when it died.

liquibase output:
```
Waiting for changelog lock....
Waiting for changelog lock....
Liquibase Community ... could not acquire change log lock.
Currently locked by runner-7 (10.0.0.7) since 2026-06-25 09:14
```

**Likely causes**
- **Stale lock from a killed run**: A prior Liquibase run was cancelled, timed out, or OOM-killed before it could release the lock. The `DATABASECHANGELOGLOCK` row stays "locked" and blocks every subsequent run.
- **Genuinely concurrent migrations**: Two pipelines migrating the same database at once will legitimately contend for the lock; one waits while the other runs.

**Durable fix**

*Release a stale lock*

When you are sure no other migration is running, release the lock so the next run can acquire it.

Terminal:
```
liquibase releaseLocks
liquibase update
```

> Only release the lock when no other Liquibase process is genuinely active, releasing a live lock allows two concurrent migrations.

*Serialize migrations to avoid real contention*

1. Use CI concurrency controls so only one migration job runs against a database at a time.
2. Avoid two pipelines targeting the same database concurrently.
3. Give the migration step a sensible timeout so a stuck lock surfaces fast instead of hanging.

**Prevent recurrence.** Constrain migration jobs with a concurrency group so they cannot overlap.

Ensure jobs release the lock on cancellation; clear stale locks at the start of a controlled deploy.

Set a step timeout so a held lock fails fast rather than hanging the pipeline.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/liquibase-changelog-lock

### Liquibase "liquibase.exception.LockException" in CI
<!-- slug: liquibase-lock-exception -->
Area: db-migrations · class: timeout · Source: https://latchkey.dev/learn/db-migrations/liquibase-lock-exception

**Symptom.** The Liquibase step fails with `LockException: Could not acquire change log lock`, naming who holds it and since when. Unlike the silent "waiting" hang, this raises and fails the job.

liquibase output:
```
Unexpected error running Liquibase: Could not acquire change log lock.
Currently locked by runner-3 (10.0.0.3) since 2026-06-25 08:02
liquibase.exception.LockException: Could not acquire change log lock.
```

**Likely causes**
- **Stale lock left by a killed run**: A cancelled, timed-out, or OOM-killed run never released the lock, so the `DATABASECHANGELOGLOCK` row stays locked and the next attempt cannot acquire it.
- **Concurrent migration in progress**: Another pipeline or process is actively migrating the same database and currently holds the lock.

**Durable fix**

*Confirm no live run, then release the lock*

Check the lock owner/timestamp; if it is from a dead job, release it and retry.

Terminal:
```
liquibase releaseLocks   # only when no other migration is active
liquibase update
```

> The "locked by ... since" line tells you whether the holder is plausibly a dead run or a live one. Never release a lock held by an active migration.

*Prevent overlap with concurrency control*

1. Put migration jobs in a CI concurrency group so only one runs at a time.
2. Make jobs idempotent and able to release the lock on cancellation.
3. Set a step timeout so a stuck acquisition fails fast and surfaces the stale lock.

**Prevent recurrence.** Serialize migrations with a concurrency group.

Clear stale locks at the start of a controlled, single-writer deploy.

Use timeouts so a stuck lock acquisition fails fast instead of hanging.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/db-migrations/liquibase-lock-exception

### Job Timeout / Exceeded Maximum Time on GitLab CI, Causes and Fixes
<!-- slug: gitlab-job-timeout -->
Area: gitlab-ci · class: timeout · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-job-timeout

**Symptom.** The job is cancelled for exceeding its time limit (a hard cap or a no-output timeout). Sometimes the work was nearly done; sometimes it hung.

GitLab CI log:
```
ERROR: Job failed: execution took longer than the maximum allowed time
```

**Likely causes**
- **A genuinely slow job**: Uncached installs, serial tests, or big builds push past the limit.
- **A transient hang**: A network call or process hangs and the timeout fires; a clean retry often passes.

**Durable fix**

*Raise the limit on GitLab CI*

Raise the job `timeout:` (and the runner/project timeout), and split long stages.

*Speed up the job*

Cache dependencies, parallelize tests, and fail fast so the job finishes inside the budget.

*Retry transient hangs*

If the timeout is a one-off hang, a clean retry usually passes, bounded retries handle it.

**Prevent recurrence.** Right-size GitLab CI runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-job-timeout

### Job Timeout / Exceeded Maximum Time on CircleCI, Causes and Fixes
<!-- slug: circleci-job-timeout -->
Area: circleci · class: timeout · Source: https://latchkey.dev/learn/circleci/circleci-job-timeout

**Symptom.** The job is cancelled for exceeding its time limit (a hard cap or a no-output timeout). Sometimes the work was nearly done; sometimes it hung.

CircleCI log:
```
ERROR: Job failed: execution took longer than the maximum allowed time
```

**Likely causes**
- **A genuinely slow job**: Uncached installs, serial tests, or big builds push past the limit.
- **A transient hang**: A network call or process hangs and the timeout fires; a clean retry often passes.

**Durable fix**

*Raise the limit on CircleCI*

Raise `no_output_timeout` on the step and split slow steps; the default is 10 minutes of silence.

*Speed up the job*

Cache dependencies, parallelize tests, and fail fast so the job finishes inside the budget.

*Retry transient hangs*

If the timeout is a one-off hang, a clean retry usually passes, bounded retries handle it.

**Prevent recurrence.** Right-size CircleCI runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-job-timeout

### Job Timeout / Exceeded Maximum Time on Jenkins, Causes and Fixes
<!-- slug: jenkins-job-timeout -->
Area: jenkins · class: timeout · Source: https://latchkey.dev/learn/jenkins/jenkins-job-timeout

**Symptom.** The job is cancelled for exceeding its time limit (a hard cap or a no-output timeout). Sometimes the work was nearly done; sometimes it hung.

Jenkins log:
```
ERROR: Job failed: execution took longer than the maximum allowed time
```

**Likely causes**
- **A genuinely slow job**: Uncached installs, serial tests, or big builds push past the limit.
- **A transient hang**: A network call or process hangs and the timeout fires; a clean retry often passes.

**Durable fix**

*Raise the limit on Jenkins*

Increase the `timeout` step value and the agent connection timeout; speed up the slow stage.

*Speed up the job*

Cache dependencies, parallelize tests, and fail fast so the job finishes inside the budget.

*Retry transient hangs*

If the timeout is a one-off hang, a clean retry usually passes, bounded retries handle it.

**Prevent recurrence.** Right-size Jenkins runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/jenkins/jenkins-job-timeout

### Job Timeout / Exceeded Maximum Time on Azure Pipelines, Causes and Fixes
<!-- slug: azure-job-timeout -->
Area: azure-pipelines · class: timeout · Source: https://latchkey.dev/learn/azure-pipelines/azure-job-timeout

**Symptom.** The job is cancelled for exceeding its time limit (a hard cap or a no-output timeout). Sometimes the work was nearly done; sometimes it hung.

Azure Pipelines log:
```
ERROR: Job failed: execution took longer than the maximum allowed time
```

**Likely causes**
- **A genuinely slow job**: Uncached installs, serial tests, or big builds push past the limit.
- **A transient hang**: A network call or process hangs and the timeout fires; a clean retry often passes.

**Durable fix**

*Raise the limit on Azure Pipelines*

Raise `timeoutInMinutes` on the job and split long tasks; the default job timeout can cut you off.

*Speed up the job*

Cache dependencies, parallelize tests, and fail fast so the job finishes inside the budget.

*Retry transient hangs*

If the timeout is a one-off hang, a clean retry usually passes, bounded retries handle it.

**Prevent recurrence.** Right-size Azure Pipelines runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/azure-pipelines/azure-job-timeout

### Job Timeout / Exceeded Maximum Time on Bitbucket Pipelines, Causes and Fixes
<!-- slug: bitbucket-job-timeout -->
Area: bitbucket-pipelines · class: timeout · Source: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-job-timeout

**Symptom.** The job is cancelled for exceeding its time limit (a hard cap or a no-output timeout). Sometimes the work was nearly done; sometimes it hung.

Bitbucket Pipelines log:
```
ERROR: Job failed: execution took longer than the maximum allowed time
```

**Likely causes**
- **A genuinely slow job**: Uncached installs, serial tests, or big builds push past the limit.
- **A transient hang**: A network call or process hangs and the timeout fires; a clean retry often passes.

**Durable fix**

*Raise the limit on Bitbucket Pipelines*

Reduce build time or raise the max build time in plan settings; steps have a hard time cap.

*Speed up the job*

Cache dependencies, parallelize tests, and fail fast so the job finishes inside the budget.

*Retry transient hangs*

If the timeout is a one-off hang, a clean retry usually passes, bounded retries handle it.

**Prevent recurrence.** Right-size Bitbucket Pipelines runners/agents for the job.

Cache dependencies to cut time, memory pressure, and network calls.

Use self-healing runners that retry transient and mechanical failures automatically.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/bitbucket-pipelines/bitbucket-job-timeout

### GitHub Actions "The hosted runner lost communication with the server"
<!-- slug: gha-runner-lost-server-communication -->
Area: github-actions · class: timeout · Source: https://latchkey.dev/learn/github-actions/gha-runner-lost-server-communication

**Symptom.** A running job stops abruptly with "The hosted runner lost communication with the server", often after a stretch of no log output. Re-running the same commit succeeds.

Actions log:
```
Error: The hosted runner: GitHub Actions 12 lost communication with the server.
Anything in your workflow that terminates the runner process, starves it for
resources, or blocks its network access can cause this error.
```

**Likely causes**
- **Network or service-side disconnect**: A transient loss of the runner-to-GitHub connection drops the heartbeat. GitHub ends the job once it has not heard from the runner for too long.
- **A step starved or killed the runner process**: A step that exhausts memory/CPU, blocks the runner network, or kills the agent process can sever communication and trigger this error.

**Durable fix**

*Re-run and right-size the job*

1. Re-run the failed job; a transient disconnect passes on retry.
2. If it recurs, reduce memory/CPU pressure or move the job to a larger runner.
3. Avoid steps that block the runner network or kill background agent processes.

*Treat it as infrastructure, not a workflow bug*

Lost communication is a runner-side failure. A clean retry on a healthy runner is the right first response before changing the workflow.

> If every retry on a fresh runner fails at the same step, look for a resource-starving or network-blocking command in that step rather than blaming the network.

**Prevent recurrence.** Right-size runners so heavy jobs do not starve the agent.

Add automatic retries for jobs prone to transient disconnects.

Avoid commands that block the runner network or kill its processes.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-runner-lost-server-communication

### GitHub Actions "The runner has received a shutdown signal" (Spot Reclaim)
<!-- slug: gha-spot-runner-shutdown-signal -->
Area: github-actions · class: timeout · Source: https://latchkey.dev/learn/github-actions/gha-spot-runner-shutdown-signal

**Symptom.** A running job ends with "The runner has received a shutdown signal" and "The operation was canceled", typically with no clean error. Re-running on fresh capacity passes.

Actions log:
```
The runner has received a shutdown signal. This can happen when the runner
service is stopped, or a manually started runner is canceled.
The operation was canceled.
```

**Likely causes**
- **Spot/preemptible instance reclaimed**: Cloud providers reclaim spot/preemptible VMs on short notice. The OS sends a shutdown signal, the runner agent stops, and the job is canceled.
- **Host stopped or scaled down mid-job**: An autoscaler scaling in, a manual stop, or a host reboot signals the runner to shut down before the job finishes.

**Durable fix**

*Re-queue the job on fresh capacity*

1. Re-run the job; reclaim is transient and the retry lands on a new instance.
2. Configure the autoscaler to re-queue interrupted jobs automatically.
3. Drain runners gracefully (finish the current job) before scale-in where possible.

*Use stable capacity for critical jobs*

Run release/deploy jobs on on-demand runners and reserve spot for retryable CI to avoid mid-job reclaim of important work.

> A shutdown signal is host-side, not a workflow bug. Retry first; only investigate the workflow if it fails repeatedly on healthy on-demand runners.

**Prevent recurrence.** Run critical jobs on on-demand runners, spot for retryable CI.

Make the autoscaler re-queue jobs interrupted by reclaim.

Drain runners before scaling in to avoid mid-job shutdowns.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-spot-runner-shutdown-signal

### GitHub Actions Per-Step timeout-minutes Not Cancelling a Hung Step
<!-- slug: gha-timeout-minutes-step-vs-job -->
Area: github-actions · class: timeout · Source: https://latchkey.dev/learn/github-actions/gha-timeout-minutes-step-vs-job

**Symptom.** A single command hangs for the full job timeout (or the 6-hour ceiling) instead of being cancelled quickly, because no step-level timeout-minutes applied to it.

.github/workflows/ci.yml:
```
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 30      # whole-job cap
    steps:
      - run: ./flaky.sh      # no per-step cap — can run the full 30m
```

**Likely causes**
- **timeout-minutes at the job, not the step**: A job-level timeout-minutes only cancels the entire job after the limit. To bound a single step, set timeout-minutes on that step.
- **No timeout at all on a hang-prone step**: Without any timeout, a step blocked on a lock, prompt, or dead network waits until the job ceiling, wasting minutes.

**Durable fix**

*Set timeout-minutes on the step*

Add a tight per-step timeout so a hang fails that step in minutes.

.github/workflows/ci.yml:
```
steps:
  - name: Integration tests
    run: ./integration.sh
    timeout-minutes: 10     # cancels just this step
```

*Layer step and job timeouts*

1. Use step timeouts for individual hang-prone commands.
2. Keep a job timeout as a safety ceiling for the whole job.
3. Add non-interactive flags so steps do not block on input.

**Prevent recurrence.** Put timeout-minutes on hang-prone steps, not only on the job.

Keep a job-level timeout as an overall ceiling.

Run commands non-interactively so they never wait on a prompt.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-timeout-minutes-step-vs-job

### GitHub Actions "The job running on runner has exceeded the maximum execution time"
<!-- slug: gha-job-timeout-exceeded -->
Area: github-actions · class: timeout · Source: https://latchkey.dev/learn/github-actions/gha-job-timeout-exceeded

**Symptom.** The job is canceled mid-run with a message that it exceeded the maximum execution time. The last visible step often shows no progress for a long stretch before the cancellation.

Actions log:
```
Error: The job running on runner GitHub Actions 5 has exceeded the maximum
execution time of 360 minutes.
```

**Likely causes**
- **A step hung or waited on input**: A command that blocks on a prompt, a lock, or a network resource that never responds runs until the timeout kills the whole job.
- **Genuinely slow work near the cap**: A large test suite or build legitimately approaching the 360-minute hosted-runner limit gets cut off before it finishes.

**Durable fix**

*Set a sensible timeout and fail fast*

Add timeout-minutes at the job or step level so a hang fails quickly instead of burning the full ceiling.

.github/workflows/ci.yml:
```
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - run: ./run-tests.sh
        timeout-minutes: 20
```

*Find and unblock the hanging step*

1. Add non-interactive flags (for example apt-get -y, CI=true) so nothing waits on a prompt.
2. Parallelize or shard long suites to fit comfortably under the limit.
3. Set explicit network timeouts on calls so a dead endpoint fails instead of hanging.

**Prevent recurrence.** Always set timeout-minutes so a hang fails in minutes, not hours.

Run commands non-interactively in CI to avoid silent input waits.

Shard slow test suites across matrix jobs.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-job-timeout-exceeded

### GitLab "Job exceeded the maximum time limit" (Timeout)
<!-- slug: gitlab-ci-job-exceeded-maximum-time-limit -->
Area: gitlab-ci · class: timeout · Source: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-job-exceeded-maximum-time-limit

**Symptom.** The job is killed mid-run with "execution took longer than Ns seconds" (or the timeout shows in the job header). It is not a script error - the runner stopped the job at the limit.

gitlab-ci:
```
ERROR: Job failed: execution took longer than 1h0m0s seconds
```

**Likely causes**
- **Job genuinely too slow**: A large test suite, a slow build, or a hung step outgrew the configured ceiling.
- **Runner timeout below the job timeout**: A runner can cap maximum job time. If its limit is lower than the job or project timeout, the runner value enforces.
- **A step hangs waiting on input**: An interactive prompt or a process waiting on stdin never returns, so the job idles until the timeout fires.

**Durable fix**

*Raise the timeout where appropriate*

Set a realistic per-job timeout; the project setting bounds it and a runner cap can override downward.

.gitlab-ci.yml:
```
build:
  timeout: 2h
  script: make release
```

*Speed up or unblock the job*

1. Cache dependencies and split long suites with `parallel` to cut wall time.
2. Make commands non-interactive (`-y`, `CI=true`) so nothing waits on stdin.
3. Add per-command timeouts to surface a hung step instead of idling to the limit.

> If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry jobs killed by transient infrastructure stalls, so a one-off slow-provision timeout does not require a manual re-run.

**Prevent recurrence.** Set per-job timeouts that reflect realistic runtimes.

Keep runner and project timeout ceilings consistent with job needs.

Cache and parallelize to keep jobs well under the limit.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/gitlab-ci/gitlab-ci-job-exceeded-maximum-time-limit

### CircleCI "Too long with no output (exceeded 10m): context deadline"
<!-- slug: circleci-too-long-with-no-output-in-ci -->
Area: circleci · class: timeout · Source: https://latchkey.dev/learn/circleci/circleci-too-long-with-no-output-in-ci

**Symptom.** A long, quiet step (a big download, a slow test, a buffered build) is cut off with "Too long with no output (exceeded 10m0s): context deadline exceeded", even while making progress.

circleci:
```
Too long with no output (exceeded 10m0s): context deadline exceeded
```

**Likely causes**
- **A genuinely slow but silent step**: A large install, dataset download, or compile runs longer than 10 minutes without printing, so the default `no_output_timeout` cancels it.
- **Buffered output that never flushes**: A tool buffers logs and emits nothing until the end, so CircleCI sees no output and assumes a hang.
- **A real hang or deadlock**: The step is actually stuck - a lock, a prompt, or a network call that never returns - and the timeout correctly fires.

**Durable fix**

*Raise no_output_timeout for slow steps*

.circleci/config.yml:
```
- run:
    name: Integration tests
    command: ./run-slow-tests.sh
    no_output_timeout: 30m
```

*Emit progress or unbuffer output*

1. Enable the tool's verbose/progress output so it prints periodically.
2. Wrap chatty-but-buffered commands with `stdbuf -oL` or `unbuffer`.
3. If it is a true hang, fix the underlying lock or network wait.

> A one-off stall from slow infrastructure is transient. If you run on GitHub Actions, self-healing managed runners such as Latchkey auto-retry jobs aborted by transient timeouts.

**Prevent recurrence.** Set a realistic `no_output_timeout` on known-slow steps.

Keep long steps emitting progress so the timeout never trips.

Investigate repeated timeouts as possible deadlocks.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/circleci/circleci-too-long-with-no-output-in-ci

### golangci-lint Timeout, Fix "deadline exceeded" Lint Runs in CI
<!-- slug: go-golangci-lint-timeout -->
Area: go · class: timeout · Source: https://latchkey.dev/learn/go/go-golangci-lint-timeout

**Symptom.** The lint step fails with `level=error msg="Timeout exceeded: try increasing it by passing --timeout option"` or a context-deadline error, rather than reporting findings. Re-running with more time, a warm cache, or a faster runner lets it complete.

golangci-lint output:
```
level=error msg="Timeout exceeded: try increasing it by passing
	--timeout option"
ERRO Running error: context deadline exceeded
```

**Likely causes**
- **Default timeout too short for the repo**: A large codebase with many enabled linters can take longer than golangci-lint’s default timeout, so the run is killed before it finishes.
- **A cold lint/build cache**: With no cached analysis, the first run does far more work; on a slow runner that can blow past the timeout even though the code is fine.

**Durable fix**

*Raise the timeout*

Give the run enough time for the full linter set to complete.

Terminal:
```
golangci-lint run --timeout 5m ./...
```

> A timeout bump is the right fix when the run is simply slow. If it keeps growing, trim the enabled linters or cache the analysis instead.

*Cache the lint and build caches*

A warm `golangci-lint` cache and Go build cache cut subsequent runs dramatically.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.cache/golangci-lint
      ~/.cache/go-build
    key: lint-${{ hashFiles('go.sum') }}
```

*Reduce the work per run*

1. Enable only the linters you act on, not the full set.
2. Lint changed packages on PRs and the whole repo on a schedule.
3. Run on a runner with enough CPU to finish in budget.

**Prevent recurrence.** Set an explicit `--timeout` sized to your repo.

Cache `~/.cache/golangci-lint` and the Go build cache.

Keep the enabled linter set focused to bound runtime.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-golangci-lint-timeout

### Go "go test -fuzz" Failures, Fix Fuzzing Errors in CI
<!-- slug: go-test-fuzz-target-failure -->
Area: go · class: timeout · Source: https://latchkey.dev/learn/go/go-test-fuzz-target-failure

**Symptom.** A fuzz step fails with `will not fuzz, -fuzz matches more than one fuzz test`, reports a failing input written to `testdata/fuzz/`, or hangs until the CI job is killed because fuzzing has no built-in stopping point without `-fuzztime`.

go test output:
```
go: will not fuzz, -fuzz matches more than one fuzz test: [FuzzParse FuzzDecode]
# or a discovered failure:
--- FAIL: FuzzParse (0.30s)
    failing input written to testdata/fuzz/FuzzParse/abc123
```

**Likely causes**
- **-fuzz matches multiple targets**: `-fuzz` must select exactly one fuzz function. A broad pattern that matches several is rejected.
- **A seed-corpus or discovered input fails**: A seed in `testdata/fuzz/` (or a newly found input) triggers the target’s failure, which is a real bug the fuzzer surfaced.
- **No fuzz time limit set**: Without `-fuzztime`, `-fuzz` runs until interrupted, so a CI job fuzzes until it hits the runner timeout.

**Durable fix**

*Fuzz one target with a bounded time*

Select a single target and cap the run so CI does not hang.

Terminal:
```
go test -run '^$' -fuzz '^FuzzParse$' -fuzztime 60s ./parser
```

> `-run ^$` skips unit tests so only the fuzz target runs; `-fuzztime` bounds the search.

*Run the seed corpus as regression tests by default*

Without `-fuzz`, `go test` still runs the seed corpus, catching known failing inputs cheaply on every CI run.

Terminal:
```
go test ./parser          # runs seed corpus, no open-ended fuzzing
go test -fuzz=Fuzz -fuzztime 60s ./parser   # dedicated fuzz stage
```

*Fix and commit the failing input*

1. Reproduce with the written `testdata/fuzz/...` input (Go re-runs it automatically).
2. Fix the bug the fuzzer found.
3. Commit the failing input so it becomes a permanent regression seed.

**Prevent recurrence.** Always pass `-fuzztime` in CI so fuzzing has a stopping point.

Target one fuzz function per `-fuzz` invocation.

Run the seed corpus on every build; reserve open-ended fuzzing for a dedicated stage.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-test-fuzz-target-failure

### Go "panic: test timed out", Fix Test Timeouts in CI
<!-- slug: go-test-timed-out-panic -->
Area: go · class: timeout · Source: https://latchkey.dev/learn/go/go-test-timed-out-panic

**Symptom.** A test run aborts with `panic: test timed out after 10m0s` followed by a full goroutine stack dump. The job exceeds the timeout and fails. It can be a hard hang (deterministic) or an occasional slow run near the limit (intermittent).

go test output:
```
panic: test timed out after 10m0s
running tests:
	TestWorkerDrain (10m0s)

goroutine 34 [chan receive]:
github.com/yourorg/app.(*Worker).Drain(...)
	worker.go:88 +0x...
```

**Likely causes**
- **A deadlock or blocked goroutine**: A test waits on a channel send/receive, a mutex, or a WaitGroup that never completes, so it blocks until the timeout fires. The stack dump shows the goroutine parked on the blocking operation.
- **A genuinely slow test near the limit**: Integration tests, large fixtures, or a slow external dependency can push a run past the default timeout, especially on a loaded CI runner.
- **A missing context deadline**: A call with no timeout (network, subprocess) hangs indefinitely when the dependency is slow or unreachable in CI.

**Durable fix**

*Find the blocked goroutine in the dump*

1. Read the `running tests:` line, it names which test hung.
2. Find that test’s goroutine in the dump; its top frame shows where it is blocked (chan receive, sync.Mutex, etc.).
3. Fix the deadlock, close the channel, signal the WaitGroup, or add a context timeout.

*Raise the timeout for legitimately slow suites*

If the test is correct but slow, give it more time explicitly.

Terminal:
```
go test -timeout 20m ./...
```

> Raising the timeout only helps a genuinely slow test. A deadlocked test will still hang forever, fix the synchronization instead.

*Bound the operation under test*

worker_test.go:
```
ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
defer cancel()
result, err := svc.Call(ctx)
```

**Prevent recurrence.** Give every blocking call a context deadline so it can never hang forever.

Set an explicit `-timeout` matching your suite’s real runtime.

Run `-race` to surface the synchronization bugs that cause deadlocks.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-test-timed-out-panic

### Pulumi "the stack is currently locked", Fix in CI
<!-- slug: pulumi-stack-currently-locked -->
Area: iac-deploy · class: timeout · Source: https://latchkey.dev/learn/iac-deploy/pulumi-stack-currently-locked

**Symptom.** `pulumi up` (or `preview`/`destroy`) refuses to start, reporting the stack is locked and pointing at a lock file in the backend with the host and time that acquired it. If no update is actually running, the lock is stale from a cancelled or OOM-killed job.

pulumi output:
```
error: the stack is currently locked by 1 lock(s). Either wait for the other
process(es) to end or delete the lock file with `pulumi cancel`.
  s3://my-pulumi-state/.pulumi/locks/organization/proj/dev/<id>.json: created by
  runner@fv-az123 (pid 4210) at 2026-06-25T10:14:02Z
```

**Likely causes**
- **A concurrent update holds the lock**: Two pipelines (or a manual run plus CI) target the same stack at once. Pulumi serializes updates with a lock, so the second one is blocked until the first finishes.
- **A stale lock from a killed job**: If a previous `pulumi up` was cancelled, timed out, or the runner was OOM-killed, the lock file in the state backend is never cleaned up and lingers, blocking the next run.

**Durable fix**

*Confirm nothing is actually running, then cancel*

Only cancel once you are sure no real update is in flight, cancelling a live update can corrupt state. When the lock is stale from a dead job, `pulumi cancel` clears it.

Terminal:
```
pulumi stack select org/proj/dev
pulumi cancel --yes   # releases the stale lock for this stack
```

> Never run `pulumi cancel` while a legitimate update is mid-flight, it removes the lock, not the running operation, and a concurrent writer can corrupt the checkpoint.

*Serialize deployments to one stack*

Prevent two jobs from racing the same stack by gating on a concurrency group so only one update runs at a time.

.github/workflows/deploy.yml:
```
concurrency:
  group: pulumi-${{ github.workflow }}-dev
  cancel-in-progress: false
```

**Prevent recurrence.** Use a CI concurrency group keyed on the stack so updates never overlap.

Give Pulumi steps a generous timeout so the runner is not killed mid-update, leaving a stale lock.

Reserve `pulumi cancel` for confirmed-dead jobs, not as a routine pre-step.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/iac-deploy/pulumi-stack-currently-locked

### Pulumi "Conflict: another update is in progress" (Pulumi Cloud)
<!-- slug: pulumi-conflict-another-update-in-progress -->
Area: iac-deploy · class: timeout · Source: https://latchkey.dev/learn/iac-deploy/pulumi-conflict-another-update-in-progress

**Symptom.** `pulumi up` against the Pulumi Cloud backend fails immediately with a `[409] Conflict` saying another update is in progress. Unlike the file-lock case, this is enforced server-side, so `pulumi cancel` must reach the service to clear it.

pulumi output:
```
error: [409] Conflict: Another update is currently in progress.
To learn more about possible reasons and resolution, visit
https://www.pulumi.com/docs/troubleshooting/#conflict
```

**Likely causes**
- **A genuinely concurrent update**: Two CI runs or a CI run plus a local `pulumi up` hit the same Pulumi Cloud stack. The service permits only one update at a time and rejects the second with 409.
- **An orphaned update from a crashed run**: A previous update process died (runner cancelled, network dropped) without telling the service it finished, so Pulumi Cloud still believes an update is in progress.

**Durable fix**

*Cancel the orphaned update on the service*

Once you have confirmed no real update is running, cancel so the service clears its in-progress record.

Terminal:
```
pulumi stack select myorg/proj/prod
pulumi cancel --yes
```

> Cancelling tells Pulumi Cloud to stop tracking the update; it does not roll back changes already applied. Re-run `pulumi up` afterwards and review the diff.

*Prevent overlap with single-flight CI*

Gate deploys to each stack so the service never sees two updates at once.

.github/workflows/deploy.yml:
```
concurrency:
  group: pulumi-cloud-prod
  cancel-in-progress: false
```

**Prevent recurrence.** Never run local and CI `pulumi up` against the same stack simultaneously.

Use a per-stack concurrency group in CI.

Set step timeouts so a stalled update is killed cleanly rather than left orphaned.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/iac-deploy/pulumi-conflict-another-update-in-progress

### Vercel "Build exceeded maximum duration", Fix Slow Builds in CI
<!-- slug: vercel-build-exceeded-maximum-duration -->
Area: iac-deploy · class: timeout · Source: https://latchkey.dev/learn/iac-deploy/vercel-build-exceeded-maximum-duration

**Symptom.** The build is killed after a fixed window with `The build exceeded the maximum allowed duration`. A build that hung on a stuck step often passes on retry; a build that is simply too slow needs real optimization.

Vercel build log:
```
Error: The build exceeded the maximum allowed duration. Your build was
automatically canceled.
```

**Likely causes**
- **A hung or stuck build step**: A `dev`/watch command left in the build, a process waiting on input, or a stalled network call can hang the build until it is force-cancelled. These are transient and often clear on retry.
- **Genuinely too-slow build**: Large dependency installs with no cache, heavy asset processing, or building everything in a big monorepo can legitimately exceed the limit.

**Durable fix**

*Ensure the build is non-interactive and exits*

1. Make sure the Build Command is the production build (`vite build`), not a watch/dev server.
2. Run installs and tools in CI/non-interactive mode so nothing waits on input.
3. If a step hangs on a flaky fetch, retry the deploy, a hung fetch usually clears.

*Speed the build up*

Cut the work the build does: cache dependencies, build only what changed, and skip non-essential steps.

vercel.json:
```
{
  "buildCommand": "turbo run build --filter=web",
  "installCommand": "npm ci"
}
```

**Prevent recurrence.** Keep the Build Command to the production build only; never a watch task.

Cache dependencies and use affected-only builds in monorepos.

Move heavy one-off processing out of the per-deploy build path.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/iac-deploy/vercel-build-exceeded-maximum-duration

### CI "The job exceeded the maximum execution time"
<!-- slug: job-exceeded-maximum-execution-time-ci -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/job-exceeded-maximum-execution-time-ci

**Symptom.** The job ends with `The job exceeded the maximum execution time and was terminated`. If a transient slowdown caused it, a re-run finishes in time; if the work is genuinely too long, you must split or speed it up.

github-actions:
```
##[error] The job running on runner GitHub Actions 2 has exceeded the maximum execution time of 360 minutes.
```

**Likely causes**
- **A transient slowdown ate the time budget**: A slow download, throttled registry, or a stalled service made an otherwise normal job run long.
- **The work genuinely exceeds the limit**: A large build/test matrix simply needs more time than the configured ceiling.

**Durable fix**

*Speed up or split the job*

1. Cache dependencies and build outputs to cut runtime.
2. Split a monolithic job into parallel jobs.
3. Raise `timeout-minutes` if the work legitimately needs longer.

*Find what consumed the time*

Time the steps to see whether infra or work dominated.

shell:
```
# wrap slow steps to measure them
/usr/bin/time -v ./run-tests.sh
```

**Prevent recurrence.** Cache aggressively to keep jobs fast.

Set realistic `timeout-minutes` per job.

When a transient infra slowdown causes the overrun, managed runners detect the mechanical blip and automatically retry, so a one-off slow run does not fail the build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/job-exceeded-maximum-execution-time-ci

### CI Step Timed Out (timeout-minutes Exceeded)
<!-- slug: step-timeout-minutes-exceeded-ci -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/step-timeout-minutes-exceeded-ci

**Symptom.** A step ends with a cancellation noting the timeout was reached. If a transient slowdown caused it, a re-run completes; a true hang reproduces every time.

github-actions:
```
##[error] The action 'Run tests' has timed out after 15 minutes.
```

**Likely causes**
- **A transient slowdown exceeded the limit**: A slow download or a service that took longer than usual to respond pushed the step past its timeout.
- **The step actually hangs**: A deadlock, interactive prompt, or waiting on something that never arrives runs until the timeout fires.

**Durable fix**

*Diagnose hang vs slow*

1. Add verbose logging to see where the step stalls.
2. Ensure no command waits on interactive input (use non-interactive flags).
3. Add an internal timeout to the slow command so it fails fast with context.

*Speed up or raise the limit*

Cache to cut runtime, or bump the timeout if the work is legitimately longer.

shell:
```
timeout 600 ./long-task.sh   # fail fast with context
# or raise timeout-minutes in the step
```

**Prevent recurrence.** Set `timeout-minutes` to a realistic ceiling per step.

Make commands non-interactive in CI.

For a transient infra slowdown, managed runners detect the mechanical blip and automatically retry, so a one-off slow step does not fail the build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/step-timeout-minutes-exceeded-ci

### CI "context deadline exceeded"
<!-- slug: context-deadline-exceeded-ci -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/context-deadline-exceeded-ci

**Symptom.** An operation fails with `context deadline exceeded`, often pulling an image, calling an API, or waiting on a resource. A re-run usually succeeds when the slowness was transient.

shell:
```
Error: context deadline exceeded
failed to pull image "registry/app:latest": context deadline exceeded
```

**Likely causes**
- **A slow remote call exceeded the deadline**: A transiently slow registry, API, or network made the call run past the client timeout.
- **The deadline is too tight**: A short configured timeout cannot cover a legitimately slow operation.

**Durable fix**

*Retry, and raise the deadline if needed*

Retry the operation and give it a longer timeout where the client allows.

shell:
```
for i in 1 2 3; do
  kubectl --request-timeout=60s get pods && break
  sleep 5
done
```

*Reduce the slow path*

1. Use a closer mirror/cache for pulls.
2. Reduce concurrent calls hitting the same endpoint.
3. Authenticate to avoid throttling-induced slowness.

**Prevent recurrence.** Set deadlines that cover realistic latency.

Retry deadline-prone operations in CI.

When a transient infra slowdown trips the deadline, managed runners detect the mechanical blip and automatically retry, so a one-off failure does not break the build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/context-deadline-exceeded-ci

### CI "command timed out after Nm"
<!-- slug: command-timed-out-after-n-minutes -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/command-timed-out-after-n-minutes

**Symptom.** A step reports `command timed out after 5m` (or similar) and exits non-zero. A re-run completes when the slowness was a one-off; a real hang times out every run.

shell:
```
command timed out after 5m0s
##[error] Process completed with exit code 124.
```

**Likely causes**
- **A transient slowdown exceeded the timeout**: A slow network fetch or a briefly busy service pushed a normal command past its deadline.
- **A genuine hang or deadlock**: A command waiting on something that never arrives runs until the timeout kills it (exit 124).

**Durable fix**

*Retry transient timeouts*

A bounded retry covers a one-off slowdown.

shell:
```
for i in 1 2 3; do
  timeout 300 ./flaky-step.sh && break
  sleep $((i*5))
done
```

*Fix or accommodate slow work*

1. If it hangs every time, debug the deadlock or missing input.
2. Raise the timeout if the work is legitimately longer.
3. Speed up the command (cache, parallelism) to fit the budget.

**Prevent recurrence.** Choose timeouts that cover realistic runtime.

Distinguish hang (always) from slow (sometimes).

For transient infra slowdowns, managed runners detect the mechanical blip and automatically retry, so a one-off timeout does not fail the build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/command-timed-out-after-n-minutes

### CI Waiting for Service/Healthcheck Timed Out
<!-- slug: service-healthcheck-timed-out-ci -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/service-healthcheck-timed-out-ci

**Symptom.** A wait/healthcheck step fails with `timed out waiting for ...` or a connection refused on a service port. A re-run usually passes once the service starts in time.

shell:
```
wait-for-it.sh: timeout occurred after waiting 30 seconds for postgres:5432
##[error] Service container 'db' failed to become healthy.
```

**Likely causes**
- **The service started slower than the wait allowed**: A database or app container can take longer than the fixed wait on a cold or busy runner.
- **A too-short or missing readiness wait**: Connecting before the service is ready (or with too short a timeout) fails intermittently.

**Durable fix**

*Wait for actual readiness with a generous timeout*

Poll the real health endpoint/port instead of a fixed sleep.

shell:
```
for i in $(seq 1 60); do
  pg_isready -h localhost -p 5432 && break
  sleep 2
done
```

*Use built-in healthchecks*

1. Define a service `health-cmd`/healthcheck so CI waits on real readiness.
2. Increase the readiness timeout for slow-starting services.
3. Start the service early so it is warm by the time tests run.

**Prevent recurrence.** Poll readiness, never a fixed sleep.

Give slow services a generous readiness window.

Service-not-ready is mechanical and transient: managed runners detect it, automatically retry, and offer warm capacity so the dependency is more likely ready, so a one-off blip does not fail the build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/service-healthcheck-timed-out-ci

### CI Test Suite Hangs and Is Killed
<!-- slug: test-suite-hangs-and-is-killed -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/test-suite-hangs-and-is-killed

**Symptom.** Tests print output, then stop, and the step is eventually cancelled for timing out. A deterministic hang reproduces every run; a transient stall (slow service, blip) clears on re-run.

shell:
```
PASS  src/a.test.ts
Jest did not exit one second after the test run completed.
##[error] The action has timed out.
```

**Likely causes**
- **Open handles keep the process alive**: Unclosed servers, DB connections, timers, or watchers prevent the runner from exiting, so it hangs until killed.
- **A test waits on something that never arrives**: A missing mock, an unfulfilled promise, or a dependency that never becomes ready blocks forever.

**Durable fix**

*Find the stuck test and open handles*

Surface what keeps the process alive.

shell:
```
jest --detectOpenHandles --runInBand --testTimeout=30000
```

*Close resources and bound waits*

1. Close servers, DB pools, and timers in teardown.
2. Add per-test timeouts so a stuck test fails fast.
3. Ensure mocks/fixtures resolve so nothing waits forever.

**Prevent recurrence.** Run with `--detectOpenHandles` periodically.

Always tear down external resources.

When the hang is caused by a transient infra stall (e.g. a service slow to respond), managed runners detect the mechanical blip and automatically retry, so a one-off stall does not fail the build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/test-suite-hangs-and-is-killed

### Jest "Exceeded timeout of 5000 ms for a test" in CI
<!-- slug: jest-exceeded-timeout-5000ms-for-a-test -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/jest-exceeded-timeout-5000ms-for-a-test

**Symptom.** A specific test fails with "Exceeded timeout of 5000 ms for a test. Add a timeout value to this test..." It often passes locally but trips on slower CI, pointing at an unresolved async operation or a too-tight limit.

jest:
```
thrown: "Exceeded timeout of 5000 ms for a test.
Add a timeout value to this test to increase the timeout, if this is a
long-running test. See https://jestjs.io/docs/api#testname-fn-timeout."
```

**Likely causes**
- **A promise that never settles**: An awaited promise, a mocked fetch never resolved, a pending event, never settles, so the test hangs until the timeout fires.
- **Async not returned or awaited**: The test does async work but neither returns the promise nor awaits it (nor calls `done`), so Jest cannot tell when it finished.
- **Genuinely slow work in CI**: A real network/DB call or heavy computation legitimately exceeds 5s, especially on a loaded shared runner.

**Durable fix**

*Await the work and resolve mocks*

Make completion observable and ensure every mocked promise resolves or rejects.

data.test.ts:
```
it('loads data', async () => {
  fetchMock.mockResolvedValueOnce({ ok: true });
  await expect(loadData()).resolves.toEqual({ ok: true });
});
```

*Raise the timeout only for truly slow tests*

Terminal:
```
// per test (third argument, ms)
it('slow integration', async () => { /* ... */ }, 20000);
// or globally
jest.setTimeout(20000);
```

> On managed runners that auto-retry transient failures, a one-off CI slowdown often clears on the retry; a test that hangs forever will not, fix the unresolved promise.

**Prevent recurrence.** Always return or await async work; prefer async/await over `done`.

Use fake timers for time-based logic instead of real waits.

Set a sensible global timeout and override only where justified.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/jest-exceeded-timeout-5000ms-for-a-test

### Mocha "Timeout of 2000ms exceeded ... ensure done() is called"
<!-- slug: mocha-timeout-2000ms-done-callback -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/mocha-timeout-2000ms-done-callback

**Symptom.** A test fails with "Error: Timeout of 2000ms exceeded. For async tests and hooks, ensure \"done()\" is called; if returning a Promise, ensure it resolves." It often surfaces only in slower CI.

mocha:
```
  1) GET /users
       returns 200:
     Error: Timeout of 2000ms exceeded. For async tests and hooks, ensure
     "done()" is called; if returning a Promise, ensure it resolves.
```

**Likely causes**
- **done() never called or promise not returned**: A test takes the `done` callback but never calls it (an error path skips it), or it does async work without returning the promise, so Mocha waits to the timeout.
- **Work slower than 2000 ms**: A real HTTP or DB round-trip legitimately exceeds the default 2s, especially under CI load.

**Durable fix**

*Return the promise (drop done)*

Returning a promise, or using async/await, lets Mocha track completion without a callback you might forget.

users.test.js:
```
it('returns 200', async () => {
  const res = await request(app).get('/users');
  expect(res.status).to.equal(200);
});
```

*Raise the timeout where work is truly slow*

Terminal:
```
it('slow', async function () {
  this.timeout(10000);
  /* ... */
});
// or via CLI: mocha --timeout 10000
```

> On managed runners that auto-retry transient failures, a one-off CI slowdown can clear on the retry; a missing `done()` will not, fix the completion signal.

**Prevent recurrence.** Prefer async/await or returned promises over `done`.

Set a realistic `--timeout` for integration suites.

Avoid arrow functions when you need `this.timeout()`.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/mocha-timeout-2000ms-done-callback

### Playwright "Test timeout of 30000ms exceeded" in CI
<!-- slug: playwright-test-timeout-30000ms -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/playwright-test-timeout-30000ms

**Symptom.** A test fails with "Test timeout of 30000ms exceeded" plus a "waiting for locator(...)" call log showing what it was stuck on. It commonly passes locally and times out on a slower CI runner.

playwright:
```
Test timeout of 30000ms exceeded.

Error: locator.click: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('button[name="submit"]')
```

**Likely causes**
- **App slower in CI than locally**: Navigation or rendering takes longer on a loaded runner, so the auto-waiting action exceeds the timeout even though the app is correct.
- **Locator never resolves**: The selector matches nothing (markup changed, element in another frame, or behind an unmet condition), so the wait runs to the full timeout.

**Durable fix**

*Use web-first assertions and set sane timeouts*

Let Playwright auto-wait on expectations, and raise the per-test/expect timeout for slow CI in config.

playwright.config.ts:
```
// playwright.config.ts
export default defineConfig({
  timeout: 60_000,
  expect: { timeout: 10_000 },
});
```

*Wait on the real signal, fix the locator*

1. Use `await expect(locator).toBeVisible()` instead of bare clicks that hang.
2. Run with `--trace on` and open the trace to see where it stalled.
3. If the locator matches nothing, fix the selector, a longer timeout will not help.

> Self-healing managed runners (Latchkey) auto-retry transient timeouts that are pure CI slowness; a locator that never matches is a real bug and recurs.

**Prevent recurrence.** Tune `timeout`/`expect.timeout` per CI tier in config.

Use role/test-id locators and web-first `expect` assertions.

Capture traces on first retry to debug timeouts fast.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-test-timeout-30000ms

### Playwright "page.goto: net::ERR_CONNECTION_REFUSED" (server not up)
<!-- slug: playwright-page-goto-connection-refused -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/playwright-page-goto-connection-refused

**Symptom.** A test fails at `page.goto(...)` with "net::ERR_CONNECTION_REFUSED at http://localhost:3000". Re-running sometimes passes when the server has finished compiling, a startup race.

playwright:
```
page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:3000/

  at HomePage.open (tests/home.spec.ts:8:14)
```

**Likely causes**
- **Server not started before tests**: The CI step ran the tests without first starting (and waiting for) the app server, so nothing answers at the URL.
- **Server still booting (race)**: The app was launched in the background but Playwright navigated before it finished compiling/listening, a timing race that often clears on retry.
- **Wrong URL or port**: The base URL points to a port or host where the app does not listen (e.g. `127.0.0.1` vs `localhost`, or a container hostname).

**Durable fix**

*Let Playwright manage the server with webServer*

Use the `webServer` config so Playwright starts the app and waits for the URL before any test runs.

playwright.config.ts:
```
// playwright.config.ts
export default defineConfig({
  webServer: {
    command: 'npm run start',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
```

*Or wait on the URL before the test step*

Terminal:
```
npx wait-on http://localhost:3000 && npx playwright test
```

> Self-healing managed runners (Latchkey) auto-retry transient connection failures from a boot race; a permanently wrong URL or a server that never starts is not transient, fix the command.

**Prevent recurrence.** Use Playwright `webServer` (or `wait-on`) so tests start only when the app is ready.

Keep the app port and Playwright `baseURL` in one shared value.

Give the server a generous readiness timeout on slow CI.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-page-goto-connection-refused

### Playwright "Timed out waiting ... from config.webServer" in CI
<!-- slug: playwright-webserver-timed-out-config -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/playwright-webserver-timed-out-config

**Symptom.** The run aborts before tests with "Timed out waiting 60000ms from config.webServer." No specs run because Playwright never confirmed the app was ready.

playwright:
```
Error: Timed out waiting 60000ms from config.webServer.

  at WebServer._waitForProcess
```

**Likely causes**
- **App boots slower than the timeout in CI**: A cold production build on a loaded runner takes longer than the default 60s readiness window, a timing race that often clears on retry.
- **Wrong url/port or a crashed server**: The `webServer.url` does not match where the app listens, or the start `command` exits immediately, so the url never becomes reachable.

**Durable fix**

*Raise the readiness timeout and match the url*

playwright.config.ts:
```
// playwright.config.ts
export default defineConfig({
  webServer: {
    command: 'npm run start',
    url: 'http://localhost:3000',
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
```

*Diagnose a server that never starts*

1. Run the `command` manually in CI to confirm it boots and listens on the expected port.
2. Check the server logs Playwright prints for a startup crash.
3. Build the app in a prior step so `webServer` only serves, not compiles.

> A pure slow-boot race that passes when a self-healing managed runner (Latchkey) auto-retries is transient; a wrong url or a crashing command is not, fix the command.

**Prevent recurrence.** Set a generous `webServer.timeout` for the slowest CI tier.

Pre-build the app before the E2E step so boot is fast.

Keep `webServer.url` and the app port in one shared value.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-webserver-timed-out-config

### Cypress "Timed out retrying after 4000ms", Element Not Found
<!-- slug: cypress-timed-out-retrying-4000ms -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/cypress-timed-out-retrying-4000ms

**Symptom.** A command fails with "Timed out retrying after 4000ms: Expected to find element: 'X', but never found it." It often passes locally but flakes on a slower CI runner.

cypress:
```
Timed out retrying after 4000ms: Expected to find element:
`[data-testid="submit"]`, but never found it.
```

**Likely causes**
- **Element renders slower than the timeout in CI**: On a loaded runner the app paints later than locally, so the 4s retry window expires before the element appears, a timing-only flake.
- **Selector no longer matches**: A markup or `data-testid` change means the selector matches nothing. That is deterministic, not flaky, and a longer timeout will not help.

**Durable fix**

*Assert on the actual readiness signal*

Wait on the network or a visible state change rather than a fixed sleep.

cart.cy.js:
```
cy.intercept('GET', '/api/cart').as('cart');
cy.visit('/cart');
cy.wait('@cart');
cy.get('[data-testid="submit"]').should('be.visible');
```

*Raise the timeout for genuinely slow steps*

spec.cy.js:
```
cy.get('[data-testid="submit"]', { timeout: 15000 }).should('exist');
```

> Self-healing managed runners (Latchkey) auto-retry transient render-speed flakes; a stale selector is a real bug, verify the element still exists before bumping timeouts.

**Prevent recurrence.** Wait on intercepted requests, never `cy.wait(<ms>)`.

Use stable `data-testid` selectors decoupled from styling.

Tune `defaultCommandTimeout` for the slowest CI tier.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/cypress-timed-out-retrying-4000ms

### Cypress baseUrl "ECONNREFUSED", Server Not Running in CI
<!-- slug: cypress-baseurl-econnrefused -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/cypress-baseurl-econnrefused

**Symptom.** Cypress aborts at startup with "Cypress could not verify that this server is running" and retries the URL before giving up with ECONNREFUSED. Specs never run because the app is unreachable.

cypress:
```
Cypress could not verify that this server is running:

  > http://localhost:3000

We are verifying this server because it has been configured as your
baseUrl. ... connect ECONNREFUSED 127.0.0.1:3000
```

**Likely causes**
- **App server not started before Cypress**: The CI step ran `cypress run` without first starting (and waiting for) the dev/preview server, so nothing answers at `baseUrl`.
- **Server still booting (race)**: The app was launched in the background but Cypress probed before it finished compiling/listening, a timing race that often clears on retry.
- **Wrong baseUrl or port**: `baseUrl` does not match where the app listens (wrong port, `127.0.0.1` vs `localhost`, or a container hostname).

**Durable fix**

*Start the server and wait for it*

Use `start-server-and-test` (or `wait-on`) so Cypress runs only once the URL responds.

Terminal:
```
npx start-server-and-test 'npm start' http://localhost:3000 'cypress run'
```

*Verify baseUrl matches the server*

cypress.config.js:
```
// cypress.config.js
module.exports = { e2e: { baseUrl: 'http://localhost:3000' } };
```

> A short boot race that clears when a self-healing managed runner (Latchkey) auto-retries is transient; a permanently wrong baseUrl or a server that never starts is not, fix the command.

**Prevent recurrence.** Always gate `cypress run` behind `start-server-and-test`/`wait-on`.

Keep `baseUrl` and the server port in one shared config value.

Give the server a generous readiness timeout on slow CI.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/cypress-baseurl-econnrefused

### Selenium "WebDriverException: ... Connection refused" in CI
<!-- slug: selenium-webdriverexception-connection-refused -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/selenium-webdriverexception-connection-refused

**Symptom.** The client fails with "WebDriverException: ... Connection refused" or urllib3 "Max retries exceeded with url: /wd/hub/session." No session is created because the driver endpoint is unreachable.

selenium:
```
urllib3.exceptions.MaxRetryError: HTTPConnectionPool(host='localhost',
port=4444): Max retries exceeded with url: /wd/hub/session
(Caused by NewConnectionError(...: Connection refused))
```

**Likely causes**
- **Grid/Standalone container not ready**: The remote Selenium container was started as a CI service but the client connected before it finished booting, or it never came up.
- **Wrong hub URL or port**: The `command_executor` URL points to the wrong host/port for the CI network (service name vs `localhost`, missing `/wd/hub`).

**Durable fix**

*Wait for the hub before connecting*

Poll the Grid status endpoint until it is ready, then create the session.

Terminal:
```
npx wait-on http://localhost:4444/wd/hub/status
# then run the tests
```

*Point the client at the right endpoint*

test_app.py:
```
from selenium import webdriver
driver = webdriver.Remote(
    command_executor='http://localhost:4444/wd/hub',
    options=webdriver.ChromeOptions())
```

> A short startup race that clears when a self-healing managed runner (Latchkey) auto-retries is transient; a wrong hub URL is not, fix the endpoint.

**Prevent recurrence.** Gate tests on the Grid `/status` endpoint being ready.

Keep the hub host/port in one shared config value.

Give the Grid container a generous readiness window on slow CI.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/selenium-webdriverexception-connection-refused

### Helm "timed out waiting for the condition", Fix --wait Timeouts
<!-- slug: helm-timed-out-waiting-for-condition -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/helm-timed-out-waiting-for-condition

**Symptom.** `helm install`/`upgrade --wait` fails with `Error: ... timed out waiting for the condition` (with `--atomic`, it then rolls back). The chart rendered and applied fine; readiness is what stalled.

helm output:
```
Error: UPGRADE FAILED: timed out waiting for the condition
```

**Likely causes**
- **Pods never become Ready**: New pods CrashLoopBackOff, fail their readiness probe, or stay Pending (no capacity/unbound PVC), so the Deployment never reaches its Ready replica count within the timeout.
- **Timeout shorter than real startup**: A slow-but-healthy app (large image, long migration) legitimately needs more than the default 5-minute `--timeout`, so the wait expires before it finishes.

**Durable fix**

*Inspect the resources Helm waited on*

The timeout is downstream, find which pods are not Ready and why.

Terminal:
```
kubectl get pods -n <ns> -l app.kubernetes.io/instance=<release>
kubectl describe deploy -n <ns> -l app.kubernetes.io/instance=<release>
kubectl logs -n <ns> -l app.kubernetes.io/instance=<release> --tail=50
```

*Fix readiness, or raise the timeout for slow apps*

1. Crash/probe/scheduling failure → fix it (see CrashLoopBackOff, readiness probe, FailedScheduling guides) and re-run.
2. Genuinely slow startup → raise `--timeout` and/or add a startup probe.
3. Keep `--atomic` so a real failure rolls back instead of leaving a half-applied release.

Terminal:
```
helm upgrade --install <release> ./chart -n <ns> --atomic --timeout 10m
```

**Prevent recurrence.** Set `--timeout` to the app’s real worst-case startup and use a startup probe.

Fix crashing/Pending pods so `--wait` can actually succeed.

Use `--atomic` so timed-out upgrades roll back cleanly.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/helm-timed-out-waiting-for-condition

### kubectl "Operation cannot be fulfilled ... object has been modified" in CI
<!-- slug: kubectl-error-from-server-conflict-modified -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubectl-error-from-server-conflict-modified

**Symptom.** `kubectl edit`/`apply`/`patch` fails with `Error from server (Conflict): Operation cannot be fulfilled on <resource> "<name>": the object has been modified; please apply your changes to the latest version and try again`. A re-run usually succeeds, which is the signature of a transient version race.

kubectl output:
```
Error from server (Conflict): Operation cannot be fulfilled on deployments.apps
"api": the object has been modified; please apply your changes to the latest
version and try again
```

**Likely causes**
- **A controller updated the object concurrently**: Deployments, HPAs, and operators write status/spec constantly. If one touches the object between your read and write, your `resourceVersion` is stale and the write conflicts.
- **Two pipelines or a tight read-modify-write loop**: Parallel CI jobs (or a script that reads then patches) race on the same object, and one loses the optimistic-lock check.

**Durable fix**

*Re-fetch the latest version and retry*

The conflict means your copy is stale. Re-read and re-apply; a bounded retry clears the vast majority of these.

Terminal:
```
for i in 1 2 3; do
  kubectl apply -f deploy.yaml && break
  sleep 2
done
```

*Avoid read-modify-write races*

1. Prefer `kubectl apply` (declarative) or a strategic-merge/JSON patch over `get`-then-`replace`.
2. Use server-side apply so the API server merges your fields instead of replacing the whole object.
3. Serialize pipelines that mutate the same object instead of running them in parallel.

**Prevent recurrence.** Use declarative `apply` or targeted patches, not full-object `replace`.

Wrap mutating kubectl calls in a small retry to absorb the race.

Do not run two pipelines that write the same object concurrently.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-error-from-server-conflict-modified

### Kubernetes "Unable to attach or mount volumes: timed out" in CI
<!-- slug: k8s-unable-to-mount-volumes-timeout -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/k8s-unable-to-mount-volumes-timeout

**Symptom.** A pod is stuck in `ContainerCreating` with `Warning FailedAttachVolume`/`FailedMount: Unable to attach or mount volumes: unmounted volumes=[...], timed out waiting for the condition`. It commonly clears once the prior attachment releases or the CSI catches up.

kubectl describe pod:
```
Warning  FailedMount  2m  kubelet  Unable to attach or mount volumes:
unmounted volumes=[data], unattached volumes=[data]: timed out waiting for the
condition
```

**Likely causes**
- **Volume still attached to the old node**: A ReadWriteOnce volume from a rescheduled pod has not finished detaching from the previous node, so the new node’s attach times out (multi-attach).
- **Slow CSI attach/provision**: The cloud CSI driver is slow to attach or the volume is being provisioned, exceeding the kubelet’s attach/mount timeout. It usually succeeds on the next reconcile.

**Durable fix**

*Check for a lingering attachment, then let it retry*

See whether the volume is still attached elsewhere; the kubelet retries attach/mount on a loop and typically succeeds once it frees up.

Terminal:
```
kubectl get volumeattachment | grep <pv-name>
kubectl describe pod <pod> | grep -A2 -i 'attach or mount'
```

> A multi-attach on a ReadWriteOnce volume only clears after the old pod fully terminates and the volume detaches. Make sure the previous pod is gone; do not force-detach a volume that may still be in use.

*Reduce attach contention*

1. For RWO volumes, use `Recreate` strategy (or pod anti-affinity) so the old pod releases before the new one attaches.
2. Confirm the CSI driver and node plugins are healthy.
3. For genuinely shared access, use a ReadWriteMany-capable backend instead of RWO.

**Prevent recurrence.** Use `Recreate` for stateful RWO workloads so volumes detach before re-attach.

Keep CSI driver/node plugins healthy and up to date.

Let the kubelet retry transient attach timeouts rather than force-detaching.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-unable-to-mount-volumes-timeout

### kubectl "Error from server (ServiceUnavailable)", Fix in CI
<!-- slug: kubectl-error-from-server-serviceunavailable -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubectl-error-from-server-serviceunavailable

**Symptom.** A command fails with `Error from server (ServiceUnavailable): the server is currently unable to handle the request`. For `kubectl top` it often names the aggregated API (`metrics.k8s.io`). A retry frequently succeeds.

kubectl output:
```
Error from server (ServiceUnavailable): the server is currently unable to
handle the request (get pods.metrics.k8s.io)
```

**Likely causes**
- **Overloaded or restarting control plane**: A spike in requests, an upgrade, or a cold control plane makes the API server shed load with 503 for a short window.
- **Aggregated API service unavailable**: An extension API (metrics-server, a custom APIService) is down or unready, so requests routed to it return ServiceUnavailable until it recovers.

**Durable fix**

*Retry transient 503s*

Because it is usually momentary, a bounded retry clears most occurrences.

Terminal:
```
for i in 1 2 3; do
  kubectl get pods && break
  sleep $((i*3))
done
```

*Check the aggregated API if it is named*

1. For `metrics.k8s.io`, confirm metrics-server is Available: `kubectl get apiservices | grep metrics`.
2. Inspect its pods: `kubectl -n kube-system get pods -l k8s-app=metrics-server`.
3. For the core API, check control-plane health/throttling; back off and retry if it is just busy.

**Prevent recurrence.** Wrap critical kubectl calls in a bounded retry to absorb transient 503s.

Keep aggregated API services (metrics-server, custom APIs) healthy.

Avoid hammering the API server with high-concurrency calls from CI.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-error-from-server-serviceunavailable

### kubectl wait "timed out waiting for the condition", Fix in CI
<!-- slug: kubectl-wait-timed-out-condition -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubectl-wait-timed-out-condition

**Symptom.** `kubectl wait --for=condition=... <resource> --timeout=Ns` exits non-zero with `error: timed out waiting for the condition on <resource>/<name>`. A re-run with the object already healthy, or a longer timeout, often succeeds.

kubectl output:
```
error: timed out waiting for the condition on deployments/api
# or
error: timed out waiting for the condition on pods/db-0
```

**Likely causes**
- **Timeout shorter than real readiness time**: A slow image pull, a long migration, or a heavy app boot makes the object reach its condition later than the `--timeout` allows, a transient timing miss that clears with a longer budget or a retry.
- **The object never reaches the condition**: A crashing pod, a failing probe, an unschedulable workload, or a CRD that never becomes Established will never satisfy the wait, no matter how long.

**Durable fix**

*Distinguish slow from stuck*

While the wait is failing, look at the object’s real state. If it is progressing, give it more time; if it is crashing/Pending, fix the root cause.

Terminal:
```
kubectl wait --for=condition=Available deploy/api --timeout=180s
kubectl get pods -l app=api
kubectl describe deploy/api | sed -n '/Conditions/,/Events/p'
```

*Raise the timeout for legitimately slow resources*

When the resource is healthy but slow, a longer `--timeout` (and a bounded retry) absorbs the transient delay.

Terminal:
```
for i in 1 2 3; do
  kubectl wait --for=condition=Established crd/widgets.example.com --timeout=120s && break
  sleep 5
done
```

> More time only helps a slow-but-healthy object. If the pod crashes or stays Pending, fix that, a longer wait will still time out.

**Prevent recurrence.** Set `--timeout` to the resource’s realistic worst-case readiness time.

Wait on the right condition (Available for Deployments, Established for CRDs, Ready for pods).

Wrap waits in a bounded retry so a transient slow start does not fail the pipeline.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-wait-timed-out-condition

### Kubernetes "FailedAttachVolume: Multi-Attach error", Fix RWO Volume Stuck in CI
<!-- slug: k8s-failedattachvolume-multi-attach -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/k8s-failedattachvolume-multi-attach

**Symptom.** A rescheduled pod is stuck in `ContainerCreating` with `Warning FailedAttachVolume ... Multi-Attach error for volume "pvc-..." Volume is already exclusively attached to one node and can't be attached to another`. It commonly clears once the old node detaches the volume.

kubectl describe pod:
```
Warning  FailedAttachVolume  attachdetach-controller  Multi-Attach error for
volume "pvc-9f2c..." Volume is already exclusively attached to one node and can't
be attached to another
```

**Likely causes**
- **Old pod/node has not released the RWO volume**: The previous pod is still terminating (or its node is unreachable), so the attach/detach controller has not detached the ReadWriteOnce volume. The new node cannot attach it concurrently.
- **Node went unreachable without clean detach**: If the old node crashed or lost network, the volume stays "attached" to it from the control plane’s view until the node is confirmed gone, blocking re-attach for up to the detach grace period.

**Durable fix**

*Check where the volume is still attached, then let it detach*

See the VolumeAttachment and the old pod; the controller re-attaches once the old reference clears.

Terminal:
```
kubectl get volumeattachment | grep <pv-name>
kubectl get pods -A -o wide | grep <pvc-or-app>
kubectl describe pod <new-pod> | grep -A2 -i multi-attach
```

> Let the old pod fully terminate so the volume detaches cleanly. Do not force-delete a VolumeAttachment or the old pod while it may still be writing, that risks data corruption on the RWO volume.

*Avoid concurrent attach on rollout*

1. Use the `Recreate` strategy for stateful RWO workloads so the old pod releases the volume before the new one attaches.
2. For a dead node, allow the detach grace period (or remediate the node) before expecting re-attach.
3. If genuine shared access is needed, use a ReadWriteMany-capable backend instead of RWO.

**Prevent recurrence.** Use `Recreate` (not `RollingUpdate`) for single-RWO-volume stateful pods.

Run one replica per RWO volume; never expect two pods to share it.

Keep node health monitored so unreachable nodes are detected and volumes detach promptly.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/k8s-failedattachvolume-multi-attach

### Helm "--wait" "timed out waiting for the condition", Fix Readiness Hangs in CI
<!-- slug: helm-wait-timed-out-waiting-for-condition -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/helm-wait-timed-out-waiting-for-condition

**Symptom.** `helm upgrade --install --wait` exits non-zero with `Error: ... timed out waiting for the condition`. The resources exist (`helm status` shows them), but one or more never became Ready before `--timeout`.

helm output:
```
Error: UPGRADE FAILED: timed out waiting for the condition
# helm waited for e.g. deployment/api to reach its ready replicas and it did not
```

**Likely causes**
- **A workload never became Ready**: A crashing pod, a failing readiness probe, an unschedulable workload, or an unbound PVC keeps a resource out of Ready, so `--wait` times out no matter the budget.
- **Timeout shorter than real startup**: A legitimately slow rollout (large image pull, long migration, heavy boot) exceeds the default 5m `--timeout`, a transient timing miss that passes with more time or a retry.

**Durable fix**

*Inspect the workloads Helm is waiting on*

Helm waits on the release’s resources; check them directly to see slow vs stuck.

Terminal:
```
helm status <release>
kubectl get pods -l app.kubernetes.io/instance=<release>
kubectl describe deploy -l app.kubernetes.io/instance=<release> | sed -n '/Conditions/,/Events/p'
```

*Fix readiness, or raise the timeout for slow releases*

1. If a pod crashes / a probe fails / a PVC is unbound, fix that root cause, more time will not help.
2. If the release is healthy but slow, raise `--timeout` and wrap the upgrade in a bounded retry.
3. Wait on the right thing: ensure probes accurately reflect readiness so `--wait` is meaningful.

Terminal:
```
helm upgrade --install <release> ./chart --wait --timeout 10m
```

> More time only helps a slow-but-healthy release. A crashing or unschedulable workload times out regardless, address the workload.

**Prevent recurrence.** Set `--timeout` to the release’s realistic worst-case readiness time.

Keep readiness probes accurate so `--wait` reflects true health.

Gate CI on `helm --wait` so a non-ready release fails the deploy, and retry transient slow starts.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/helm-wait-timed-out-waiting-for-condition

### Kubernetes "Liveness probe failed" restarting the pod in CI, Fix it
<!-- slug: kubernetes-liveness-probe-failed-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-liveness-probe-failed-in-ci

**Symptom.** `kubectl describe pod` Events show `Liveness probe failed: HTTP probe failed with statuscode: 503` (or connection refused) and `Killing container ... failed liveness probe`. The pod restarts repeatedly during the rollout.

kubectl:
```
Warning  Unhealthy  kubelet  Liveness probe failed: Get "http://10.1.2.3:8080/healthz":
dial tcp 10.1.2.3:8080: connect: connection refused
Normal   Killing    kubelet  Container api failed liveness probe, will be restarted
```

**Likely causes**
- **Probe fires before the app is up**: initialDelaySeconds/timeoutSeconds are too tight for the app boot time, so the probe fails during normal slow startup and the kubelet restarts it before it can serve.
- **The health endpoint is genuinely failing**: The /healthz path is wrong, the port is misconfigured, or the app is actually unhealthy (deadlock, dependency down).

**Durable fix**

*Separate startup from liveness*

Use a startupProbe to cover slow boot, and keep the liveness probe lenient for steady state.

YAML:
```
startupProbe:
  httpGet: { path: /healthz, port: 8080 }
  failureThreshold: 30
  periodSeconds: 5
livenessProbe:
  httpGet: { path: /healthz, port: 8080 }
  initialDelaySeconds: 0
  periodSeconds: 10
```

*Verify the endpoint and port*

1. Confirm the probe path/port match what the app actually serves.
2. Curl the health endpoint from inside the pod (`kubectl exec`) to confirm it responds.
3. Loosen timeoutSeconds/failureThreshold if the check is slow but valid.

**Prevent recurrence.** Always pair a startupProbe with liveness for apps that take more than a few seconds to boot.

Make the health endpoint cheap and dependency-light.

Tune probe timings against measured boot time, not defaults.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-liveness-probe-failed-in-ci

### Kubernetes "Readiness probe failed", pod not serving traffic in CI
<!-- slug: kubernetes-readiness-probe-failed-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-readiness-probe-failed-in-ci

**Symptom.** `kubectl get pods` shows `0/1` Ready though Running; `describe` shows `Readiness probe failed`; `kubectl get endpoints <svc>` is empty. The deploy step waits and eventually times out.

kubectl:
```
NAME                  READY   STATUS    RESTARTS   AGE
api-6b4c9d-xyz        0/1     Running   0          2m
Warning  Unhealthy  kubelet  Readiness probe failed: HTTP probe failed with statuscode: 503
```

**Likely causes**
- **App not finished warming up**: The readiness check fires before caches/connections are ready, so during a slow rollout the pod stays NotReady longer than the probe/deadline allows.
- **Wrong readiness endpoint or a real dependency outage**: The probe path/port is wrong, or a downstream the readiness check depends on (DB, queue) is unavailable.

**Durable fix**

*Check readiness state and endpoints*

Confirm whether it is timing (slow warmup) or a genuine failure.

Terminal:
```
kubectl get pod <pod> -o jsonpath='{.status.conditions}'
kubectl get endpoints <svc>
kubectl describe pod <pod> | grep -i readiness
```

*Fix the probe or the dependency*

1. Make the readiness endpoint reflect real serving capability, not just process-up.
2. Loosen initialDelay/period/failureThreshold if warmup legitimately takes longer.
3. If a dependency is down, the readiness probe is doing its job, fix the dependency.

**Prevent recurrence.** Keep readiness checks fast and tied to actual serving readiness.

Tune timings to measured warmup, and add a startupProbe for long boots.

Set a sane progressDeadlineSeconds so a stuck rollout fails clearly.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-readiness-probe-failed-in-ci

### Kubernetes "deployment exceeded its progress deadline" in CI, Fix it
<!-- slug: kubernetes-deployment-progress-deadline-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-deployment-progress-deadline-in-ci

**Symptom.** `kubectl rollout status deploy/<name>` fails in CI with `error: deployment "<name>" exceeded its progress deadline`. New pods are typically stuck NotReady, Pending, or crash-looping.

kubectl:
```
error: deployment "api" exceeded its progress deadline
```

**Likely causes**
- **New pods never reach Ready**: Readiness probes failing, slow image pulls, OOMKills, or crashes keep the new ReplicaSet from reaching the available threshold before the deadline.
- **Scheduling or quota blocks the new pods**: Insufficient CPU/memory, taints, or a quota cap leaves new pods Pending so the rollout makes no progress.

**Durable fix**

*Find why the new pods are not progressing*

The rollout failure is downstream of a pod problem; inspect the newest ReplicaSet pods.

Terminal:
```
kubectl rollout status deploy/api
kubectl get pods -l app=api
kubectl describe deploy api | grep -A5 Conditions
```

*Fix the pod issue, then re-roll*

1. Resolve the root cause (probe, image pull, resources, crash) found above.
2. Re-run the deploy; if the underlying cause was transient (slow pull/rollout), a re-run often succeeds.
3. If genuinely failed, `kubectl rollout undo deploy/api` to revert while you fix forward.

**Prevent recurrence.** Set progressDeadlineSeconds to a realistic value for your boot time.

Gate deploys on a healthy readiness signal so failures surface fast.

Pre-pull large images or use a registry cache to keep rollouts under the deadline.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-deployment-progress-deadline-in-ci

### Kubernetes "kubectl wait: timed out waiting for condition" in CI, Fix it
<!-- slug: kubernetes-kubectl-wait-timed-out-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-kubectl-wait-timed-out-in-ci

**Symptom.** `kubectl wait --for=condition=Ready ... --timeout=120s` exits non-zero with `error: timed out waiting for the condition`, failing the deploy step.

kubectl:
```
error: timed out waiting for the condition on pods/api-6b4c9d-xyz
```

**Likely causes**
- **Timeout shorter than real readiness time**: A slow rollout (image pull, warmup) legitimately exceeds the --timeout, so wait gives up even though the resource would have become Ready.
- **Resource genuinely stuck**: The pod is crash-looping, Pending, or the deployment is failing, so the condition will never be met.

**Durable fix**

*Check the resource state at timeout*

Distinguish "slow" from "stuck" by inspecting the resource the wait targeted.

Terminal:
```
kubectl get pods -l app=api
kubectl describe deploy api | grep -A5 Conditions
```

*Raise the timeout or fix the stall*

1. If it is merely slow, increase `--timeout` to cover measured readiness time.
2. If stuck, fix the underlying pod/rollout issue (probe, resources, crash).
3. Re-run; transient slow rollouts often pass on retry.

**Prevent recurrence.** Set --timeout from measured rollout time plus margin.

Prefer `kubectl rollout status` for Deployments; reserve wait for specific conditions.

Surface pod state in the job logs on timeout for fast triage.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-kubectl-wait-timed-out-in-ci

### Kubernetes pod stuck in "ContainerCreating" in CI, Fix it
<!-- slug: kubernetes-pod-stuck-containercreating-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-pod-stuck-containercreating-in-ci

**Symptom.** `kubectl get pods` shows `ContainerCreating` for minutes. `kubectl describe pod` Events point at the blocker, FailedMount, sandbox creation, secret not found, or image pull in progress.

kubectl:
```
NAME              READY   STATUS              RESTARTS   AGE
api-6b4c9d-xyz    0/1     ContainerCreating   0          4m
Warning  FailedCreatePodSandBox  kubelet  Failed to create pod sandbox: ... CNI ...
```

**Likely causes**
- **Volume or secret not ready**: A PVC not bound, a CSI attach pending, or a referenced Secret/ConfigMap missing keeps setup blocked.
- **CNI / sandbox or slow image pull**: Pod sandbox (network) creation is failing/retrying, or a large image is still pulling.

**Durable fix**

*Find the blocking event*

The describe Events name the exact stage that is stuck.

Terminal:
```
kubectl describe pod <pod> | sed -n '/Events/,$p'
```

*Resolve the named blocker*

1. Volume: bind the PVC / fix the StorageClass / wait for CSI attach.
2. Secret/ConfigMap: create the missing object in the namespace.
3. CNI/sandbox: check CNI plugin health; retry once if it is a transient network error.

**Prevent recurrence.** Ensure PVCs and secrets exist before the pod is applied.

Pre-pull or cache large images to shorten this window.

Monitor CNI and CSI health on the nodes.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-pod-stuck-containercreating-in-ci

### Kubernetes "FailedMount: Unable to attach or mount volumes" in CI
<!-- slug: kubernetes-failedmount-attach-volumes-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-failedmount-attach-volumes-in-ci

**Symptom.** `kubectl describe pod` Events show `Unable to attach or mount volumes: unmounted volumes=[data], unattached volumes=[data]: timed out waiting for the condition`. The pod stays in ContainerCreating.

kubectl:
```
Warning  FailedMount  kubelet  Unable to attach or mount volumes:
unmounted volumes=[data], unattached volumes=[data]: timed out waiting for the condition
```

**Likely causes**
- **Slow or failed CSI attach**: The cloud volume (EBS/PD/Disk) is slow to attach, or a Multi-Attach error blocks it because it is still attached elsewhere.
- **PVC unbound or access-mode mismatch**: The PVC is not Bound, the StorageClass is wrong, or a ReadWriteOnce volume is being scheduled across nodes.

**Durable fix**

*Inspect the PVC and attach state*

Confirm whether it is timing (slow attach) or a real binding/access issue.

Terminal:
```
kubectl get pvc
kubectl describe pod <pod> | grep -i -A3 mount
kubectl get volumeattachments | grep <pv>
```

*Fix binding or wait out the attach*

1. Ensure the PVC is Bound and the StorageClass exists.
2. For ReadWriteOnce, keep the consumer pinned to one node (or use RWX storage).
3. For a transient slow attach, retry the deploy once the volume detaches/attaches.

**Prevent recurrence.** Match access modes to topology (RWO single-node, RWX for shared).

Pre-provision PVCs and confirm Bound before deploying consumers.

Monitor CSI driver health and attach latency.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-failedmount-attach-volumes-in-ci

### Kubernetes "failed calling webhook (timeout)" on apply in CI, Fix it
<!-- slug: kubernetes-admission-webhook-failed-calling-timeout-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-admission-webhook-failed-calling-timeout-in-ci

**Symptom.** `kubectl apply` fails with `Internal error occurred: failed calling webhook "<name>": ... context deadline exceeded` or `connection refused`. It often clears on retry once the backend is healthy.

kubectl:
```
Error from server (InternalError): Internal error occurred: failed calling
webhook "validate.kyverno.svc": failed to call webhook: Post ... context
deadline exceeded
```

**Likely causes**
- **Webhook backend down or starting**: The controller pod behind the webhook is not ready (just deployed, crash-looping, scaled to zero), so the API server cannot reach it.
- **Network/TLS to the webhook fails**: A NetworkPolicy, expired webhook cert, or service misconfig blocks the API-server-to-webhook call.

**Durable fix**

*Check the webhook backend health*

Confirm the controller pods and service are up.

Terminal:
```
kubectl get pods -n <webhook-ns>
kubectl get svc -n <webhook-ns>
kubectl get validatingwebhookconfigurations <name> -o yaml | grep -A3 clientConfig
```

*Restore the backend, then retry*

1. Bring the webhook controller back to Ready (fix the crash, scale up, renew its cert).
2. Loosen failurePolicy or timeoutSeconds only if appropriate for that webhook.
3. Retry the apply once the backend is healthy.

**Prevent recurrence.** Run webhook controllers HA with a PodDisruptionBudget.

Order deploys so webhook backends are Ready before dependent applies.

Monitor webhook cert expiry and backend availability.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-admission-webhook-failed-calling-timeout-in-ci

### Kubernetes "Error from server (Conflict): operation cannot be fulfilled" in CI
<!-- slug: kubernetes-error-from-server-conflict-operation-cannot-be-fulfilled-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-error-from-server-conflict-operation-cannot-be-fulfilled-in-ci

**Symptom.** `kubectl edit`/`apply`/`patch` fails with `Error from server (Conflict): Operation cannot be fulfilled on <resource> "<name>": the object has been modified; please apply your changes to the latest version and try again`. A re-run usually succeeds.

kubectl:
```
Error from server (Conflict): Operation cannot be fulfilled on deployments.apps
"api": the object has been modified; please apply your changes to the latest
version and try again
```

**Likely causes**
- **A controller updated the object concurrently**: Deployments, HPAs, and operators write status/spec constantly; if one touches the object between your read and write, your resourceVersion is stale.
- **Parallel pipelines or read-modify-write race**: Two CI jobs (or a get-then-replace script) race on the same object and one loses the optimistic-lock check.

**Durable fix**

*Re-fetch the latest version and retry*

A bounded retry clears the vast majority of these conflicts.

Terminal:
```
for i in 1 2 3; do
  kubectl apply -f deploy.yaml && break
  sleep 2
done
```

*Avoid read-modify-write races*

1. Prefer declarative `apply` or a strategic-merge/JSON patch over get-then-replace.
2. Use server-side apply so the API server merges fields instead of replacing the whole object.
3. Serialize pipelines that mutate the same object.

**Prevent recurrence.** Use declarative apply or targeted patches, not full-object replace.

Wrap mutating kubectl calls in a small retry to absorb the race.

Do not run two pipelines that write the same object concurrently.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-error-from-server-conflict-operation-cannot-be-fulfilled-in-ci

### Helm "timed out waiting for the condition" with --wait in CI, Fix it
<!-- slug: kubernetes-helm-wait-timed-out-condition-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-helm-wait-timed-out-condition-in-ci

**Symptom.** `helm upgrade --install --wait` fails with `Error: UPGRADE FAILED: timed out waiting for the condition`. With `--atomic` the release is rolled back after the timeout.

helm:
```
Error: UPGRADE FAILED: timed out waiting for the condition
```

**Likely causes**
- **Rollout slower than --timeout**: Image pulls, warmup, or readiness gates take longer than the configured timeout even though the release would have become healthy.
- **Resources genuinely not becoming ready**: Failing probes, crash loops, OOMKills, or unschedulable pods prevent readiness entirely.

**Durable fix**

*Inspect what is not ready*

Find the resource Helm is waiting on.

Terminal:
```
kubectl get pods -l app.kubernetes.io/instance=api
kubectl describe deploy api | grep -A5 Conditions
helm status api
```

*Raise the timeout or fix readiness*

1. If merely slow, increase `--timeout` (e.g. `--timeout 10m`).
2. If stuck, fix the underlying probe/resource/crash issue.
3. Re-run; a transient slow rollout often passes on retry.

**Prevent recurrence.** Set --timeout from measured rollout duration plus margin.

Keep readiness probes accurate so --wait reflects real health.

Pre-pull large images to keep rollouts under the timeout.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-helm-wait-timed-out-condition-in-ci

### Helm "failed post-install hook" in CI, Fix it
<!-- slug: kubernetes-helm-post-install-hook-failed-in-ci -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubernetes-helm-post-install-hook-failed-in-ci

**Symptom.** `helm upgrade` fails with `Error: failed post-install: warning: Hook post-install <name> failed: job failed: BackoffLimitExceeded` (or a timeout). The hook Job shows failed pods.

helm:
```
Error: UPGRADE FAILED: failed post-install: warning: Hook post-install
api/templates/migrate-job.yaml failed: job failed: BackoffLimitExceeded
```

**Likely causes**
- **Hook Job logic failed**: A migration/seed/init Job inside the hook errored (bad command, DB unreachable, missing secret) and exhausted its backoffLimit.
- **Hook timed out or dependency not ready**: The hook ran before its dependency (DB, service) was reachable, or the hook deletion policy left a stale Job.

**Durable fix**

*Read the hook Job logs*

The hook Job pod logs carry the real failure.

Terminal:
```
kubectl get jobs -l app.kubernetes.io/instance=api
kubectl logs job/<hook-job>
kubectl describe job <hook-job>
```

*Fix the hook and re-run*

1. Resolve the Job error (command, credentials, dependency reachability).
2. Set a sensible `hook-delete-policy` (e.g. before-hook-creation) so stale Jobs do not block re-runs.
3. Re-run; if the failure was a transient dependency hiccup, a retry may clear it.

**Prevent recurrence.** Make hook Jobs idempotent and dependency-aware (wait/retry inside the Job).

Use hook-delete-policy to avoid stale hook Jobs.

Keep migrations safe to re-run.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubernetes-helm-post-install-hook-failed-in-ci

### kubectl "context deadline exceeded", Fix API Timeouts in CI
<!-- slug: kubectl-context-deadline-exceeded -->
Area: kubernetes · class: timeout · Source: https://latchkey.dev/learn/kubernetes/kubectl-context-deadline-exceeded

**Symptom.** A kubectl command fails with `Unable to connect to the server: context deadline exceeded` or `net/http: request canceled ... context deadline exceeded`. Re-running often succeeds, which points at a transient network/control-plane condition.

kubectl output:
```
Unable to connect to the server: net/http: request canceled while waiting for
connection (Client.Timeout exceeded while awaiting headers) (context deadline exceeded)
```

**Likely causes**
- **Transient network or control-plane slowness**: A brief connectivity blip, a cold/overloaded API server, or a momentarily unreachable endpoint makes the request exceed its deadline. It typically passes on retry.
- **Wrong or stale API server endpoint**: A kubeconfig pointing at an old load-balancer IP, a paused cluster, or a VPN/firewall blocking the API port makes every request hang until the deadline.

**Durable fix**

*Retry with a sane timeout and backoff*

Because the failure is usually transient, a bounded retry with an explicit request timeout often clears it.

Terminal:
```
for i in 1 2 3; do
  kubectl get nodes --request-timeout=30s && break
  sleep $((i*5))
done
```

*Confirm the endpoint is reachable*

1. Run `kubectl cluster-info` to see the API server URL kubectl is using.
2. Check the kubeconfig `server:` is current and the cluster is running, not paused.
3. Verify the CI runner can reach the API port (no VPN/firewall/SG blocking 443/6443).

**Prevent recurrence.** Set an explicit `--request-timeout` and wrap critical kubectl calls in a bounded retry.

Keep kubeconfig endpoints current; regenerate after cluster changes.

Ensure CI runners have stable network access to the API server.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/kubernetes/kubectl-context-deadline-exceeded

### GitHub Actions "The runner has received a shutdown signal" in CI
<!-- slug: runner-received-shutdown-signal -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-received-shutdown-signal

**Symptom.** A job ends with `The runner has received a shutdown signal`, often alongside `The operation was canceled` and an exit code of 143 (SIGTERM). The work was progressing normally and was stopped from outside. A retry on fresh capacity completes it.

CI log:
```
The runner has received a shutdown signal. This indicates the runner
service or host machine is being stopped.
##[error] The operation was canceled.
```

**Likely causes**
- **The host was preempted or scaled down**: A spot/preemptible instance reclaim, or an autoscaler removing idle-looking capacity, sends the runner a shutdown signal mid-job. It is an infrastructure event, not a build failure.
- **Maintenance or a fleet rotation**: A deploy rotating the runner fleet, or planned host maintenance, stops the runner service gracefully, ending the in-flight job.

**Durable fix**

*Retry on stable capacity*

1. Re-run the job, a shutdown signal is transient and a fresh runner usually finishes it.
2. For jobs that must not be interrupted, use on-demand (non-preemptible) capacity.
3. Keep jobs short and checkpointable so a mid-job stop costs little to redo.

*Handle the signal gracefully*

Trap SIGTERM so the job flushes logs/artifacts before exiting, making the retry cleaner.

Terminal:
```
trap 'echo "shutdown signal received; cleaning up"; cleanup; exit 143' TERM
```

**Prevent recurrence.** Use on-demand capacity for jobs that cannot tolerate preemption.

Make jobs idempotent and checkpointable so retries are cheap.

Schedule fleet rotations/maintenance to avoid interrupting long jobs.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-received-shutdown-signal

### CI "##[error]The operation was canceled" After a Timeout
<!-- slug: runner-error-operation-canceled-timeout -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-error-operation-canceled-timeout

**Symptom.** A job ends with `##[error]The operation was canceled`, and just above it is a line about exceeding the maximum execution time. The job was still doing work, it was cut off at the limit, sometimes because a transient slowdown pushed an otherwise-fast job over.

CI log:
```
The job running on runner ... has exceeded the maximum execution time of 60 minutes.
##[error]The operation was canceled.
```

**Likely causes**
- **A transient slowdown pushed the job over the limit**: Slow downloads, a congested runner, or a flaky dependency made a normally-fast job exceed its timeout. On a retry it finishes in time, the mechanical/transient case.
- **The timeout is genuinely too low**: If the job legitimately needs more time than `timeout-minutes` allows, it hits the limit every run. That is a real config issue, raise the bound or speed the job up.

**Durable fix**

*Set a realistic, explicit timeout*

Bound the job so a hang fails fast but real work has headroom.

.github/workflows/ci.yml:
```
jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 30
```

*Make the job finish faster*

1. Cache dependencies so installs do not dominate runtime.
2. Parallelize or shard long build/test steps.
3. Add per-step `timeout-minutes` so one slow step fails fast instead of consuming the whole budget.

**Prevent recurrence.** Set explicit job and step timeouts rather than relying on the default.

Cache and parallelize to keep runtimes well under the limit.

Track job duration trends so a creeping slowdown is caught early.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-error-operation-canceled-timeout

### CI "The job has exceeded the maximum execution time of N minutes"
<!-- slug: runner-job-exceeded-n-minutes -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-job-exceeded-n-minutes

**Symptom.** A job is cancelled with `The job has exceeded the maximum execution time of N minutes`, where `N` is your `timeout-minutes`. It was still doing work at the limit. A transient slowdown sometimes tips an otherwise-in-budget job over; other times the limit is simply too low.

CI log:
```
The job has exceeded the maximum execution time of 45 minutes.
##[error]The operation was canceled.
```

**Likely causes**
- **A transient slowdown exceeded an otherwise-adequate limit**: A slow dependency fetch or a congested runner pushed a job that normally fits within `N` minutes just over the line. A retry usually lands back in budget.
- **The configured limit is too tight for the work**: If the job consistently needs more than `N` minutes, it hits the limit every run. Either raise `timeout-minutes` or cut the runtime down.

**Durable fix**

*Right-size the timeout*

Pick an `N` with headroom over the real p95 runtime, not the average.

.github/workflows/ci.yml:
```
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 45   # headroom over the real worst-case
```

*Reduce the runtime*

1. Cache dependencies and build outputs to cut repeated work.
2. Shard tests/builds across parallel jobs.
3. Add per-step timeouts so one slow step fails fast rather than eating the whole budget.

**Prevent recurrence.** Set `timeout-minutes` based on p95 runtime with headroom.

Cache and parallelize to keep runtimes under the bound.

Alert on duration trending toward the limit so you adjust before it fails.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-job-exceeded-n-minutes

### GitHub Actions "Error: The action has timed out" in CI
<!-- slug: runner-action-has-timed-out -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-action-has-timed-out

**Symptom.** A step fails with `Error: The action has timed out`. The action was mid-operation (a fetch, a wait-for-service, an upload) when its timeout fired. Re-running typically succeeds when the underlying slowness was transient.

CI log:
```
Error: The action 'Deploy' has timed out after 10 minutes.
##[error]The operation was canceled.
```

**Likely causes**
- **A slow or unresponsive dependency**: The action waited on a download, an API, or a service that responded slowly or not at all within its timeout. Often a transient upstream blip.
- **The action timeout is shorter than the real work**: If the operation legitimately takes longer than the configured timeout (large transfer, cold cache), the action times out every run until the limit is raised or the work is sped up.

**Durable fix**

*Retry transient timeouts*

Wrap the slow operation or step in a bounded retry so a one-off slowdown is non-fatal.

Terminal:
```
for i in 1 2 3; do
  ./deploy.sh && break
  sleep $((i*5))
done
```

*Raise the limit or speed the action up*

1. Increase the action/step timeout if the work genuinely needs longer.
2. Cache or mirror dependencies so the action waits on fewer external calls.
3. Point at a closer/faster endpoint to cut latency.

**Prevent recurrence.** Set action/step timeouts with headroom for realistic latency.

Retry transient, idempotent operations with backoff.

Reduce reliance on slow external endpoints inside actions.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-action-has-timed-out

### CI "wait-for-it.sh: timeout occurred", Service Never Became Ready
<!-- slug: runner-wait-for-it-timed-out-service -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-wait-for-it-timed-out-service

**Symptom.** A step fails with `wait-for-it.sh: timeout occurred after waiting N seconds for host:port` (or an equivalent "service did not become ready" message). A database, cache, or app container had not finished booting within the wait window. Re-running, or lengthening the wait, succeeds.

CI log:
```
wait-for-it.sh: waiting 15 seconds for postgres:5432
wait-for-it.sh: timeout occurred after waiting 15 seconds for postgres:5432
```

**Likely causes**
- **The service was still starting when the wait expired**: A database or app container can take longer than a short wait window on a busy runner. The port is not listening yet, so the readiness check times out before the service is up.
- **The wait timeout is too short for a cold start**: A fixed, short timeout that works on a fast machine fails on a slower or loaded runner where the service’s cold start takes longer.

**Durable fix**

*Give the readiness wait enough headroom*

Raise the wait timeout to cover a realistic cold start, and poll rather than waiting a fixed time.

Terminal:
```
./wait-for-it.sh postgres:5432 -t 60 -- echo "db ready"
# or a bounded poll loop:
for i in $(seq 1 30); do nc -z postgres 5432 && break; sleep 2; done
```

*Retry and verify the service actually starts*

1. Re-run the step, a transient slow start usually succeeds on retry.
2. Check the service container’s own logs to confirm it boots (vs. crash-looping).
3. Use a real health endpoint instead of just a port check where the service has one.

**Prevent recurrence.** Set readiness timeouts to cover the service’s realistic cold start, not the average.

Poll a health endpoint rather than sleeping a fixed amount.

Surface dependent-service logs so a genuine startup failure is distinguishable from slowness.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-wait-for-it-timed-out-service

### GitHub Actions "exceeded the maximum execution time", Job Timeout
<!-- slug: runner-job-exceeded-maximum-execution-time -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-job-exceeded-maximum-execution-time

**Symptom.** A job is cancelled with `The job running on runner ... has exceeded the maximum execution time of N minutes`. It was still doing work when the limit hit. Sometimes a transient slowdown pushed an otherwise-fast job over; sometimes the timeout is genuinely too low.

CI log:
```
The job running on runner GitHub Actions 12 has exceeded the maximum
execution time of 360 minutes.
##[error] The operation was canceled.
```

**Likely causes**
- **A transient slowdown pushed the job over the limit**: Slow downloads, a congested runner, or a flaky dependency made a normally-fast job exceed its timeout. On a retry it finishes in time, the mechanical/transient case.
- **The timeout is set too low for the work**: If the job legitimately needs more time than `timeout-minutes` allows, it will hit the limit every run. This is a real config issue, not a blip, raise the bound or speed up the job.

**Durable fix**

*Set an explicit, realistic timeout*

Bound the job so a hang fails fast, but leave enough headroom for the real work.

.github/workflows/ci.yml:
```
jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 30   # was hitting the default 360 only on hangs
```

*Make the job finish faster*

1. Cache dependencies so installs do not dominate the runtime.
2. Parallelize or shard long test/build steps.
3. Add per-step `timeout-minutes` so one slow step fails fast instead of consuming the whole job budget.

**Prevent recurrence.** Set explicit job and step timeouts rather than relying on the default.

Cache and parallelize to keep runtimes well under the limit.

Track job duration trends so a creeping slowdown is caught early.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-job-exceeded-maximum-execution-time

### GitHub Actions "The operation was canceled", Why Jobs Get Cancelled
<!-- slug: runner-operation-was-canceled -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-operation-was-canceled

**Symptom.** A job or step ends with `The operation was canceled` and no application error. The work was interrupted externally rather than failing on its own. Identifying the trigger is the whole job.

CI log:
```
##[error] The operation was canceled.
```

**Likely causes**
- **A timeout cancelled the job**: When `timeout-minutes` (or the default limit) is reached, the runner cancels the operation. Look for a preceding "exceeded the maximum execution time" message.
- **Concurrency cancelled an older run**: A `concurrency` group with `cancel-in-progress: true` cancels superseded runs when a newer commit arrives. The cancel is intentional, not a failure.
- **The runner was lost or preempted**: If a runner crashes, loses network, or a spot/preemptible instance is reclaimed, the orchestrator marks the job canceled. A retry on a healthy runner succeeds.

**Durable fix**

*Identify the trigger*

1. Check for an "exceeded the maximum execution time" line just before the cancel, that means a timeout.
2. Check whether a newer run for the same `concurrency` group started, that means intentional cancellation.
3. Check whether the runner went offline (lost/preempted), that is transient and retry-recoverable.

*Act on the real cause*

1. Timeout: speed up the job or raise the bounded timeout.
2. Concurrency: this is expected; no fix needed unless the policy is wrong.
3. Lost/preempted runner: retry the job, ideally on more stable capacity.

**Prevent recurrence.** Set explicit timeouts so the cancel reason is unambiguous.

Use `concurrency` deliberately and document the cancel-in-progress intent.

Prefer stable capacity for jobs that must not be preempted.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-operation-was-canceled

### CI Step Hangs Until Timeout, Diagnose Stuck Processes
<!-- slug: runner-step-timeout-hung-process -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-step-timeout-hung-process

**Symptom.** The log goes quiet mid-step. No progress, no error, just silence until the job hits its timeout and is cancelled. Often the last line is a command that waits: a prompt, a network read, or a long-running watcher started in the foreground.

CI log:
```
Run ./scripts/deploy.sh
Waiting for service to become healthy...
# (no further output for 30 minutes)
##[error] The operation was canceled.
```

**Likely causes**
- **A process is waiting on input or a TTY**: A command expecting interactive input (a confirmation prompt, a password, a pager) blocks forever in CI where there is no TTY to answer it.
- **A blocking network call with no timeout**: A request to a service that never responds, with no client timeout, hangs the step indefinitely until the job-level timeout intervenes.
- **A foreground long-running process**: Starting a dev server, watcher, or `tail -f` in the foreground without backgrounding it means the step never returns.

**Durable fix**

*Add per-step and per-command timeouts*

Bound the wait so a hang fails fast instead of consuming the whole job.

Terminal:
```
timeout 300 ./scripts/deploy.sh    # fail after 5 min instead of hanging
# and at the job level:
# timeout-minutes: 15
```

*Make commands non-interactive*

1. Pass non-interactive flags (`-y`, `--no-input`, `CI=true`, `DEBIAN_FRONTEND=noninteractive`).
2. Background long-running processes and poll for readiness with a bounded loop.
3. Set explicit client timeouts on every network call in scripts.

**Prevent recurrence.** Always set per-step timeouts in addition to a job timeout.

Run commands non-interactively in CI.

Give every network/health-check call a bounded timeout.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-step-timeout-hung-process

### CI Deadlock, Tests or Build Stuck With No Progress
<!-- slug: runner-deadlock-no-progress -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-deadlock-no-progress

**Symptom.** A test suite or build freezes with no output and never finishes, hitting the job timeout. Unlike a flaky network hang, it reproduces, the deadlock is in the code or in resource ordering, not in the network. Some runtimes detect it outright (Go’s "all goroutines are asleep - deadlock!").

CI log:
```
fatal error: all goroutines are asleep - deadlock!
# or (no detector — just a hang):
PASS test_a
PASS test_b
# (frozen, then job timeout)
```

**Likely causes**
- **Circular lock / resource acquisition**: Thread A holds lock 1 and waits for lock 2 while thread B holds lock 2 and waits for lock 1. Neither can proceed, a classic deadlock that reproduces deterministically.
- **Waiting on a result that is never produced**: A consumer blocks on a channel/queue/future that nothing ever fulfills (e.g. the producer exited early or a barrier was never reached), so it waits forever.

**Durable fix**

*Capture a stack dump at the hang*

Get thread/goroutine stacks so you can see what each party is waiting on. This is real debugging, not a retry.

Terminal:
```
# Java: thread dump
jstack <pid>
# Go: send SIGQUIT to dump all goroutine stacks
kill -QUIT <pid>
# Python: py-spy dump --pid <pid>
```

> A deadlock is genuine, fix the lock ordering or the missing signal. A bounded job timeout still frees the runner, but it does not fix the bug.

*Bound the wait so it fails fast*

1. Add per-test and per-step timeouts so a deadlock surfaces quickly instead of burning the full job budget.
2. Fix the root cause: consistent lock ordering, or guaranteeing the awaited result is always produced.
3. Add timeouts to blocking primitives (channel receives, `Future.get`, lock acquisition).

**Prevent recurrence.** Enforce a consistent lock-acquisition order across the codebase.

Put timeouts on every blocking wait so a deadlock fails fast.

Run tests with a per-test timeout to catch hangs in CI.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-deadlock-no-progress

### CI "context deadline exceeded", Fix Go/Client Deadline Timeouts
<!-- slug: runner-context-deadline-exceeded -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-context-deadline-exceeded

**Symptom.** A command fails with `context deadline exceeded`, often from a `go test`, a `kubectl`/Helm call, or a gRPC client. The operation was bounded by a deadline and the downstream call did not complete in time. Frequently transient, a retry succeeds.

CI log:
```
Error: context deadline exceeded
# or
rpc error: code = DeadlineExceeded desc = context deadline exceeded
```

**Likely causes**
- **A downstream dependency was slow or unreachable**: The call waited on a service, registry, or API that responded slowly or not at all within the context deadline. Often a transient upstream blip.
- **The deadline is too short for the operation**: A context timeout set tighter than the real work needs will fire every time the work is legitimately slow (large transfer, cold cache).

**Durable fix**

*Retry transient deadline failures*

If the dependency was briefly slow, a bounded retry usually succeeds.

Terminal:
```
for i in 1 2 3; do
  kubectl get pods && break
  sleep $((i*2))
done
```

*Raise the deadline or speed up the call*

1. Increase the client/context timeout if the operation legitimately needs longer.
2. Reduce the work per call (smaller batches, pagination) so it fits the deadline.
3. Point at a closer/faster endpoint or a cache to cut latency.

**Prevent recurrence.** Set context deadlines with headroom for realistic latency.

Retry deadline-exceeded errors with backoff for idempotent calls.

Reduce dependence on slow external endpoints in CI.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-context-deadline-exceeded

### CI Exit Code 143 (SIGTERM), Spot/Preemption Runner Termination
<!-- slug: runner-sigterm-143-spot-preemption -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-sigterm-143-spot-preemption

**Symptom.** A job ends with exit code 143, frequently after a `Received SIGTERM` or `The runner has received a shutdown signal` line. The work was progressing normally and was then asked to terminate from outside. A retry on fresh capacity usually completes.

CI log:
```
The runner has received a shutdown signal.
##[error] The operation was canceled.
# process exit code: 143
```

**Likely causes**
- **A spot / preemptible instance was reclaimed**: Spot/preemptible runners can be taken back by the cloud provider on short notice. The orchestrator sends SIGTERM for a graceful stop, and the in-flight job dies with 143.
- **An orchestrator or scale-down sent SIGTERM**: Autoscaling scale-in, a deploy rotating the runner fleet, or a manual stop sends SIGTERM. Unlike SIGKILL/137, the process is asked to exit gracefully first.

**Durable fix**

*Retry on stable capacity*

1. Re-run the job, preemption is transient and a fresh runner usually finishes it.
2. For jobs that must not be interrupted, run them on on-demand (non-spot) capacity.
3. Keep jobs short and checkpointable so a preemption costs little to redo.

*Handle SIGTERM gracefully*

Trap SIGTERM so the job can flush logs/artifacts before it exits, making a retry cleaner.

Terminal:
```
trap 'echo "got SIGTERM, cleaning up"; cleanup; exit 143' TERM
```

**Prevent recurrence.** Use on-demand capacity for jobs that cannot tolerate preemption.

Make jobs idempotent and checkpointable so retries are cheap.

Distinguish 143 (SIGTERM) from 137 (SIGKILL/OOM) before changing resources.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-sigterm-143-spot-preemption

### GitHub Actions "lost communication with the server", Runner Dropped
<!-- slug: runner-lost-communication -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-lost-communication

**Symptom.** A job fails with `The runner has received a shutdown signal` or `lost communication with the server`, often abruptly with no application error. The runner went away while the job was still running. Re-running on a healthy runner succeeds.

CI log:
```
The self-hosted runner: build-runner-7 lost communication with the server.
Verify the machine is running and has a healthy network connection.
```

**Likely causes**
- **The runner host crashed or was reclaimed**: An OOM at the host level, a kernel panic, or a spot/preemptible reclaim takes the runner offline mid-job, so the control plane loses its heartbeat.
- **Network partition between runner and control plane**: A transient network drop between the runner and the orchestrator stops the heartbeats. The control plane cannot tell a partition from a dead host, so it fails the job.

**Durable fix**

*Retry the job*

1. Re-run the workflow, a lost runner is transient and a fresh runner usually completes the job.
2. If it recurs on the same host, check that host’s memory, disk, and network health.
3. For self-hosted fleets, ensure runners auto-recover and rejoin after a drop.

*Stabilize the runner host*

When this repeats, look for host-level resource exhaustion or flaky networking.

Terminal:
```
dmesg -T | tail -50          # kernel panics / OOM at host level
df -h && free -m             # disk/memory pressure on the host
```

**Prevent recurrence.** Run on stable capacity for jobs that cannot tolerate interruption.

Monitor self-hosted runner host health (memory, disk, network).

Make jobs idempotent so a lost-runner retry is safe.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-lost-communication

### CI Watchdog Kill, Job Stopped for "No Output" Timeout
<!-- slug: runner-watchdog-killed-no-output -->
Area: runner-infra · class: timeout · Source: https://latchkey.dev/learn/runner-infra/runner-watchdog-killed-no-output

**Symptom.** A job is terminated with a message about no output for N minutes (or simply silent then killed) while a legitimately long, low-output step was running. Adding periodic output, or raising the idle/no-output timeout, fixes it.

CI log:
```
No output has been received in the last 10m0s, this potentially indicates
a stalled build or something wrong with the build itself.
Terminating the job.
```

**Likely causes**
- **A long step emits no output**: A heavy compile, a quiet test run, or a long upload can run for many minutes with no log lines. A no-output watchdog interprets the silence as a hang and kills the job.
- **Buffered output never flushes**: A process buffering stdout may produce nothing until it finishes. To the watchdog that looks identical to a stall, so it terminates the still-working job.

**Durable fix**

*Emit periodic progress (keep-alive)*

Print a heartbeat alongside the quiet command so the watchdog sees activity.

Terminal:
```
( while true; do echo "still building... $(date +%T)"; sleep 60; done ) &
KEEPALIVE=$!
./long-build.sh
kill "$KEEPALIVE"
```

*Unbuffer output or raise the idle timeout*

1. Force line-buffered/unbuffered output (`stdbuf -oL`, `PYTHONUNBUFFERED=1`, tool verbosity flags).
2. Increase the no-output/idle timeout where the CI system allows it.
3. Make the long step report progress natively (e.g. periodic test or build progress).

**Prevent recurrence.** Have long steps emit periodic progress output.

Run tools unbuffered so progress reaches the log promptly.

Tune the idle/no-output timeout for legitimately quiet steps.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/runner-infra/runner-watchdog-killed-no-output

### Terraform "Local state cannot be unlocked by another process" / force-unlock fails in CI
<!-- slug: terraform-force-unlock-failed -->
Area: terraform · class: timeout · Source: https://latchkey.dev/learn/terraform/terraform-force-unlock-failed

**Symptom.** `terraform force-unlock <ID>` errors that the ID does not match the existing lock, or that it could not delete the lock. It often follows a killed run when you guess the wrong lock ID or lack DynamoDB/S3 delete permission.

terraform output:
```
Failed to unlock state: failed to retrieve lock info: lock id
"00000000-0000-0000-0000-000000000000" does not match existing lock id
"9b1c0e2a-1234-5678-9abc-def012345678"
```

**Likely causes**
- **Wrong lock ID**: force-unlock requires the exact lock ID the backend currently holds. A guessed or stale ID does not match and the unlock is refused.
- **Missing permission to delete the lock**: Clearing the lock needs `dynamodb:DeleteItem` (DynamoDB locking) or `s3:DeleteObject` (S3 native lockfile). Without it, the unlock cannot remove the lock.
- **Lock already released**: If the holding run finished (or another unlock ran) between reading the ID and unlocking, there is no longer a lock to clear.

**Durable fix**

*Use the exact lock ID from the error*

Copy the lock ID Terraform printed when the lock was contended, and force-unlock with it after confirming the holder is dead.

Terminal:
```
terraform force-unlock 9b1c0e2a-1234-5678-9abc-def012345678
```

> Only force-unlock after confirming no apply is running. Unlocking a live run can corrupt state.

*Grant lock-delete permission*

Ensure the CI role can delete the lock item for your backend type.

IAM policy:
```
# DynamoDB locking: dynamodb:DeleteItem on the lock table
# S3 native lockfile: s3:DeleteObject on <state-key>.tflock
```

**Prevent recurrence.** Capture the exact lock ID from the contention error before unlocking.

Grant the CI role delete permission on the lock store.

Prefer letting the holding run finish over force-unlocking.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-force-unlock-failed

### Terraform "timeout while waiting for state to become ..." in CI
<!-- slug: terraform-apply-timeout-waiting-for-state -->
Area: terraform · class: timeout · Source: https://latchkey.dev/learn/terraform/terraform-apply-timeout-waiting-for-state

**Symptom.** `terraform apply` fails with "timeout while waiting for state to become 'available'" for a resource that takes a while to provision. Re-running often succeeds because the resource finishes and is then adopted, marking this as transient slowness.

terraform apply output:
```
Error: timeout while waiting for state to become 'available' (last state:
'creating', timeout: 20m0s)

  with aws_db_instance.main,
  on rds.tf line 1, in resource "aws_db_instance" "main":
```

**Likely causes**
- **Resource provisioning slower than the timeout**: Big RDS instances, EKS clusters, or CloudFront distributions can take longer than the default wait. The create may still succeed in the background, Terraform just stopped waiting.
- **Transient provider/API slowness**: A briefly slow cloud API or a backend operation that stalls can push the wait past the timeout even when nothing is wrong with the config.

**Durable fix**

*Retry, then raise the resource timeout*

Re-run apply first; if a resource is reliably slow, increase its `timeouts` block.

rds.tf:
```
resource "aws_db_instance" "main" {
  # ...
  timeouts {
    create = "40m"
    update = "40m"
  }
}
```

> Raising `timeouts` only helps when provisioning is genuinely slow. If a resource never becomes healthy, the timeout is a symptom, fix the underlying config or quota instead.

*Confirm the resource really provisions*

1. Check the cloud console/API to see whether the resource eventually reaches the target state.
2. If it does, raise the `timeouts` and let the next run adopt it.
3. If it never becomes healthy, investigate quotas, subnet/SG config, or the resource’s own errors.

**Prevent recurrence.** Set generous `timeouts` blocks on resources known to provision slowly.

Wrap apply in a bounded retry so transient slowness self-recovers.

Watch service quotas that can stall provisioning.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-apply-timeout-waiting-for-state

### Terraform State Lock Timeout After a Killed Run, Retry Clears It in CI
<!-- slug: terraform-stale-lock-retry-timeout-v3 -->
Area: terraform · class: timeout · Source: https://latchkey.dev/learn/terraform/terraform-stale-lock-retry-timeout-v3

**Symptom.** `plan`/`apply` fails acquiring the state lock right after a cancelled job, but the holder is already terminated. Re-running shortly after, or waiting out a `-lock-timeout`, succeeds because the lock is no longer truly held.

terraform output:
```
Error: Error acquiring the state lock

Lock Info:
  Who:       runner@ci-88 (terminated)
  Created:   2026-06-25 10:15:02

Terraform acquires a state lock to protect the state from being written by
multiple users at the same time.
```

**Likely causes**
- **Lock briefly held by a just-killed run**: A cancelled job’s lock can linger for a short window. The next run races it and times out, even though no live process holds it.
- **Backend consistency delay clearing the lock**: A brief delay in the lock store reflecting the release makes the immediate next attempt time out, then succeed moments later.

**Durable fix**

*Retry with a short lock-timeout*

Let Terraform wait briefly for the stale lock to clear instead of failing instantly.

Terminal:
```
terraform apply -input=false -lock-timeout=120s
```

> A `-lock-timeout` retry only resolves a genuinely transient/stale lock. If the lock persists, confirm no run is active and force-unlock with the exact lock ID, do not blindly unlock.

*Confirm the holder is dead before unlocking*

1. Check the lock metadata, a terminated runner means the lock is stale.
2. Prefer a retry or `-lock-timeout` once the killed job is fully gone.
3. Only force-unlock with the exact lock ID after confirming no apply is running.

**Prevent recurrence.** Add a small `-lock-timeout` to CI plan/apply so brief stale locks self-clear.

Avoid cancelling apply jobs so locks release cleanly.

Use `cancel-in-progress: false` on Terraform concurrency groups.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-stale-lock-retry-timeout-v3

### Terraform "Error acquiring the state lock", Fix Lock Contention
<!-- slug: terraform-error-acquiring-state-lock -->
Area: terraform · class: timeout · Source: https://latchkey.dev/learn/terraform/terraform-error-acquiring-state-lock

**Symptom.** `plan` or `apply` aborts with "Error acquiring the state lock", printing the lock ID, who holds it, and when it was created. A stale lock from a cancelled CI job clears on retry once the killed run is gone; a genuinely concurrent run resolves when it finishes.

terraform output:
```
Error: Error acquiring the state lock

Error message: operation error DynamoDB: PutItem, ConditionalCheckFailedException:
The conditional request failed
Lock Info:
  ID:        9b1c...
  Operation: OperationTypeApply
  Who:       runner@ci
  Created:   2026-06-25 14:02:11
```

**Likely causes**
- **A concurrent run holds the lock**: Two pipelines (or a developer and CI) target the same state at once. The lock is doing its job, only one writer is allowed at a time.
- **A killed run left a stale lock**: If a previous apply was cancelled or the runner was terminated mid-run, the lock row was never released. No one is actually running, but the lock persists.

**Durable fix**

*Wait or serialize concurrent runs*

If another run truly holds the lock, let it finish. In CI, serialize Terraform jobs so two never run against the same state.

.github/workflows/ci.yml:
```
concurrency:
  group: terraform-${{ github.ref }}
  cancel-in-progress: false
```

*Force-unlock a confirmed-stale lock*

Only after confirming no run is active, release the stale lock with its ID from the error.

Terminal:
```
terraform force-unlock 9b1c0e2a-1234-5678-9abc-def012345678
```

> Never force-unlock while another apply might be running, it can corrupt state. Confirm the holding run is truly dead first.

**Prevent recurrence.** Serialize Terraform jobs with a CI concurrency group.

Use a backend with locking (S3 + DynamoDB, or native S3 lockfile) so writes are safe.

Avoid cancelling apply jobs mid-run; let them finish to release the lock cleanly.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-error-acquiring-state-lock

### Terraform Stale State Lock in DynamoDB, Clear After a Killed Run
<!-- slug: terraform-state-lock-stale-dynamodb -->
Area: terraform · class: timeout · Source: https://latchkey.dev/learn/terraform/terraform-state-lock-stale-dynamodb

**Symptom.** Every `plan`/`apply` fails with "Error acquiring the state lock", and the lock metadata names a job that has long since ended. The lock is stale, it persists only because the run that held it was terminated before releasing it.

terraform output:
```
Error: Error acquiring the state lock

Lock Info:
  Operation: OperationTypeApply
  Who:       runner@ci-43 (terminated)
  Created:   2026-06-25 09:12:44
  Info:      job cancelled
```

**Likely causes**
- **CI job cancelled mid-apply**: Cancelling a workflow, hitting a step timeout, or terminating the runner during apply kills Terraform before it deletes the DynamoDB lock item.
- **Spot/preemptible runner reclaimed**: A spot instance reclaimed mid-run leaves the lock entry orphaned because the process had no chance to unlock.

**Durable fix**

*Confirm the lock is truly stale, then force-unlock*

Verify no apply is running, then release the lock with the ID Terraform prints.

Terminal:
```
terraform force-unlock <LOCK_ID>
```

> Confirm the named run is actually dead before unlocking. A retry after the killed job is gone is the cleanest path; force-unlock is the manual fallback.

*Inspect or remove the lock item directly*

As a last resort, read and delete the orphaned item from the DynamoDB lock table.

Terminal:
```
aws dynamodb get-item --table-name terraform-locks \
  --key '{"LockID":{"S":"my-tf-state/app/terraform.tfstate"}}'
# then delete only after confirming it is stale
```

**Prevent recurrence.** Avoid cancelling apply jobs; let them complete to release the lock.

Use `cancel-in-progress: false` for Terraform concurrency groups.

Prefer on-demand runners for apply so reclamation does not orphan locks.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-state-lock-stale-dynamodb

### Terraform S3 Native Lockfile Errors, use_lockfile in CI
<!-- slug: terraform-backend-s3-lockfile-error -->
Area: terraform · class: timeout · Source: https://latchkey.dev/learn/terraform/terraform-backend-s3-lockfile-error

**Symptom.** `plan`/`apply` fails acquiring the state lock when using S3 native locking, either because a stale `.tflock` object remains from a cancelled run or because the role cannot write/delete it. A stale lock clears once the killed run is gone or after force-unlock.

terraform output:
```
Error: Error acquiring the state lock

Error message: operation error S3: PutObject, the lock file
"app/terraform.tfstate.tflock" already exists
```

**Likely causes**
- **Stale .tflock object from a killed run**: A cancelled apply using `use_lockfile` may not delete its `.tflock` object, so the next run sees the lock as still held.
- **Missing S3 permissions for the lock object**: Native locking needs `s3:PutObject` and `s3:DeleteObject` on the lock object path. Without delete, the lock cannot be released.

**Durable fix**

*Force-unlock or remove the stale lock object*

After confirming no apply is running, force-unlock; if needed, delete the lock object directly.

Terminal:
```
terraform force-unlock <LOCK_ID>
# or, only if confirmed stale:
aws s3 rm s3://my-tf-state/app/terraform.tfstate.tflock
```

> Only remove the lock object after confirming the holding run is dead. Deleting it during a live apply can corrupt state.

*Grant delete permission on the lock object*

Ensure the CI role can create and delete the lock object so locks release cleanly.

IAM policy:
```
{
  "Effect": "Allow",
  "Action": ["s3:PutObject","s3:DeleteObject"],
  "Resource": "arn:aws:s3:::my-tf-state/app/terraform.tfstate.tflock"
}
```

**Prevent recurrence.** Grant `s3:DeleteObject` on the lock path when using `use_lockfile`.

Serialize Terraform jobs so the lock is rarely contended.

Avoid cancelling applies mid-run to prevent stale lock objects.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-backend-s3-lockfile-error

### Terraform "timeout while waiting for state to become" in CI
<!-- slug: terraform-apply-timeout-creating-resource -->
Area: terraform · class: timeout · Source: https://latchkey.dev/learn/terraform/terraform-apply-timeout-creating-resource

**Symptom.** `apply` fails with "timeout while waiting for state to become 'available'" or a context-deadline error on a resource that is genuinely still provisioning. A re-apply frequently succeeds because the resource has since become ready.

terraform apply output:
```
Error: timeout while waiting for state to become 'available' (last state:
'pending', timeout: 10m0s)

  with aws_db_instance.main,
  on rds.tf line 1, in resource "aws_db_instance" "main":
```

**Likely causes**
- **Resource is slow to provision**: Some resources (RDS, NAT gateways, large clusters) can take many minutes. A default timeout shorter than the real provisioning time trips before the resource is ready.
- **Transient cloud slowness**: Occasional provider-side slowness pushes a normally-fast create past the timeout. These often pass on a clean retry once the resource finishes.

**Durable fix**

*Increase the resource timeout*

Raise the operation timeout for resources that legitimately take longer.

rds.tf:
```
resource "aws_db_instance" "main" {
  # ...
  timeouts {
    create = "40m"
    update = "40m"
  }
}
```

*Re-apply to converge*

Because the create usually succeeded server-side, a second apply often finds the resource ready and converges cleanly.

> Re-apply helps when the underlying create actually completed and only the wait timed out. If creation truly fails every time, raise the timeout or fix the resource config instead.

**Prevent recurrence.** Set realistic `timeouts` blocks for slow resources.

Allow generous step timeouts in CI for apply jobs that create slow infra.

Split very large applies so a single slow resource does not stall everything.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/terraform/terraform-apply-timeout-creating-resource

### Cypress "Timed out waiting for the browser to connect" / Verify
<!-- slug: cypress-verification-timed-out -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/cypress-verification-timed-out

**Symptom.** Cypress fails at startup with "Cypress verification timed out" or "Timed out waiting for the browser to connect after 60000 ms." Re-running frequently succeeds, pointing at a slow launch rather than a broken install.

Cypress output:
```
Timed out waiting for the browser to connect. Retrying...
Timed out waiting for the browser to connect. Retrying again...

The browser never connected. Something is wrong. The tests cannot run.
```

**Likely causes**
- **Slow binary verification on a contended runner**: The first-run verify launches the bundled Electron/Chromium. On an overloaded or cold runner this can crawl and exceed the verify timeout, a timing issue, not a corrupt binary.
- **Browser launch races a busy runner**: Even after verification, a heavily loaded runner can take longer than 60s to bring the browser process up and connect, so Cypress gives up.

**Durable fix**

*Verify ahead of time and raise the connect timeout*

Run `cypress verify` as its own cached step, and give the browser more time to connect on slow CI.

Terminal:
```
npx cypress verify
# raise the browser connect timeout (ms)
CYPRESS_INTERNAL_BROWSER_CONNECT_TIMEOUT=120000 npx cypress run
```

*Cache the Cypress binary between runs*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cache/Cypress
    key: cypress-${{ runner.os }}-${{ hashFiles('package-lock.json') }}
```

> A slow-launch verify that clears on retry is healable; a genuinely missing/corrupt binary is not, confirm `cypress verify` passes once.

**Prevent recurrence.** Run and cache `cypress verify` as a discrete CI step.

Cache `~/.cache/Cypress` keyed on the lockfile.

Raise the connect timeout on slow runner tiers.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/cypress-verification-timed-out

### Playwright "expect(locator).toBeVisible() timeout" in CI
<!-- slug: playwright-tobevisible-timeout -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/playwright-tobevisible-timeout

**Symptom.** A web-first assertion fails with "Timed out 5000ms waiting for expect(locator).toBeVisible()." It often passes locally and headed but flakes on a slower CI runner where the element paints late.

Playwright output:
```
Error: Timed out 5000ms waiting for expect(locator).toBeVisible()

Locator: getByRole('button', { name: 'Submit' })
Expected: visible
Received: hidden
```

**Likely causes**
- **Element renders slower than the expect timeout in CI**: On a loaded runner the UI paints later than locally. The default 5s expect window expires before the element is visible, a timing-only flake.
- **Element exists but is hidden or covered**: The node is in the DOM but `display:none`, zero-size, or behind an overlay/cookie banner. Playwright correctly reports it as not visible.
- **Selector does not match the rendered element**: A wrong role/name or a markup change means the locator resolves to nothing. This is deterministic, and a longer timeout will not help.

**Durable fix**

*Assert on a real readiness signal*

Wait for the network/state that gates the element, and use a resilient role/test-id locator.

cart.spec.ts:
```
await page.goto('/cart');
await page.waitForResponse('**/api/cart');
await expect(page.getByTestId('submit')).toBeVisible();
```

*Raise the timeout for genuinely slow steps*

playwright.config.ts:
```
await expect(page.getByTestId('submit')).toBeVisible({ timeout: 15000 });
// or globally in playwright.config.ts: expect: { timeout: 15000 }
```

> A pure render-speed flake that clears on retry is healable; a covering overlay or stale selector is a real bug, dismiss the overlay or fix the locator instead of bumping timeouts.

**Prevent recurrence.** Wait on responses/state, never fixed `waitForTimeout` sleeps.

Use role- or test-id-based locators decoupled from styling.

Tune the global expect timeout for the slowest CI tier.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-tobevisible-timeout

### Selenium Grid "Could not start a new session" in CI
<!-- slug: selenium-grid-session-not-created -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/selenium-grid-session-not-created

**Symptom.** Session creation fails with "Could not start a new session", sometimes "no node supports the required capabilities," sometimes a queue timeout. The test never gets a driver, so nothing runs.

Selenium output:
```
org.openqa.selenium.SessionNotCreatedException: Could not start a new
session. Response code 500.
Message: Could not start a new session. No node supports the required
capabilities: Capabilities {browserName: firefox, ...}
```

**Likely causes**
- **No node matches the capabilities**: The requested `browserName`/version/platform has no registered node on the grid (e.g. asking for Firefox on a Chrome-only grid).
- **Session queue saturated**: All node slots are in use and the new request waits past the session-request timeout, so the hub rejects it, a capacity/timing problem under load.
- **Wrong hub URL or grid not ready**: Pointing at a hub that is not up yet (a race in CI startup) or a wrong `/wd/hub` URL fails session creation.

**Durable fix**

*Match capabilities to a registered node*

1. Open the grid console and confirm a node offers the requested browser/version/platform.
2. Align the test capabilities to what the grid actually registers.
3. Wait for the hub to report ready before launching tests.

*Add capacity or wait for a slot*

Terminal:
```
# scale grid nodes or raise the queue timeout
docker compose up --scale chrome=4
# wait for the hub to be ready before tests
until curl -sf http://hub:4444/wd/hub/status; do sleep 2; done
```

> A saturated-queue or not-yet-ready hub that clears on retry is healable; a missing-capability mismatch is deterministic, fix the capabilities or add the node.

**Prevent recurrence.** Gate tests on the hub `/status` readiness endpoint.

Size grid node capacity for peak concurrency.

Keep test capabilities aligned with the registered nodes.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/selenium-grid-session-not-created

### Karma "Cannot start Chrome / No binary", Headless in CI
<!-- slug: karma-cannot-start-browser -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/karma-cannot-start-browser

**Symptom.** Karma fails to launch with "Cannot start Chrome," "No binary for Chrome browser on your platform," or a captured-browser timeout. The browser process either is not found or cannot start headless in CI.

Karma output:
```
ERROR [launcher]: No binary for Chrome browser on your platform.
  Please, set "CHROME_BIN" env variable.
ERROR [launcher]: Cannot start Chrome
  Timed out waiting for the browser to be captured.
```

**Likely causes**
- **No headless/no-sandbox launcher configured**: The default `Chrome` launcher expects a display and a sandbox. In a container neither exists, so the browser cannot be captured.
- **CHROME_BIN not set or browser not installed**: Karma cannot find the Chrome binary because it is not installed or `CHROME_BIN` does not point at it.

**Durable fix**

*Use a custom ChromeHeadless launcher*

karma.conf.js:
```
// karma.conf.js
browsers: ['ChromeHeadlessCI'],
customLaunchers: {
  ChromeHeadlessCI: {
    base: 'ChromeHeadless',
    flags: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  },
},
```

*Install Chrome and set CHROME_BIN*

Terminal:
```
export CHROME_BIN=$(which google-chrome || which chromium)
# or in the workflow, install a known browser before testing
```

> A capture timeout that clears on retry is timing-related; a missing binary or absent no-sandbox flag is deterministic, fix the launcher/env.

**Prevent recurrence.** Use a `ChromeHeadless` custom launcher with `--no-sandbox` in CI.

Install a known browser and set `CHROME_BIN` explicitly.

Add `--disable-dev-shm-usage` to avoid small `/dev/shm` crashes.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/karma-cannot-start-browser

### Playwright "expect.poll" Timeout, Polling Assertion Never Passes
<!-- slug: playwright-expect-poll-timeout -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/playwright-expect-poll-timeout

**Symptom.** A polling assertion fails with "Timeout exceeded while waiting for expect.poll." It frequently passes locally and flakes in CI where the API or job it polls takes longer to reach the expected value.

Playwright output:
```
Error: expect.poll(received).toBe(expected)

  Timeout 5000ms exceeded while waiting on the predicate
  Last received value: "pending"  (expected: "done")
```

**Likely causes**
- **Polled state reaches the value slower in CI**: A background job or API the test polls finishes later on a loaded runner than locally. The default poll timeout expires before the value flips, a timing-only flake.
- **Polling a stale or wrong source**: The poll function reads a cached response, a different record, or never re-fetches, so it can never observe the change. This is deterministic, and a longer timeout will not help.

**Durable fix**

*Give the poll realistic timing and re-fetch each time*

Raise the timeout for genuinely slow backends and ensure the predicate fetches fresh state every poll.

job.spec.ts:
```
await expect
  .poll(async () => (await api.getJob(id)).status, {
    timeout: 30000,
    intervals: [500, 1000, 2000],
  })
  .toBe('done');
```

*Verify the source actually changes*

1. Log the last received value, confirm it is moving toward the expected state.
2. Make sure the predicate re-requests data and bypasses any client cache.
3. If the value is genuinely stuck, fix the backend/seed rather than extending the timeout.

> A backend that is merely slow in CI is healable on retry; polling the wrong source is a real bug, fix the predicate.

**Prevent recurrence.** Set poll timeouts/intervals sized for the slowest CI tier.

Ensure poll predicates fetch fresh state, not cached values.

Prefer event/response waits over polling when an explicit signal exists.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-expect-poll-timeout

### Cypress "could not verify that this server is running"
<!-- slug: cypress-could-not-verify-server-running -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/cypress-could-not-verify-server-running

**Symptom.** Cypress aborts at startup with "Cypress could not verify that this server is running" and retries the URL a few times before giving up. The specs never run because the app is unreachable.

Cypress output:
```
Cypress could not verify that this server is running:

  > http://localhost:3000

We are verifying this server because it has been configured as your
baseUrl. Cypress automatically waits until your server is accessible
before running your tests.
```

**Likely causes**
- **App server not started before Cypress**: The CI step ran `cypress run` without first starting (and waiting for) the dev/preview server, so nothing answers at `baseUrl`.
- **Server still booting (race)**: The app was started in the background but Cypress probed before it finished compiling/listening. Re-running often passes, a timing race.
- **Wrong baseUrl or port**: `baseUrl` does not match where the app actually listens (wrong port, `127.0.0.1` vs `localhost`, or a container hostname).

**Durable fix**

*Start the server and wait for it*

Use `start-server-and-test` (or `wait-on`) so Cypress only runs once the URL responds.

Terminal:
```
npx start-server-and-test 'npm start' http://localhost:3000 'cypress run'
# or
npx wait-on http://localhost:3000 && cypress run
```

*Verify baseUrl matches the server*

cypress.config.js:
```
// cypress.config.js
module.exports = { e2e: { baseUrl: 'http://localhost:3000' } };
```

> A short boot race that clears on retry is healable; a permanently wrong baseUrl or a server that never starts is not, fix the command.

**Prevent recurrence.** Always gate `cypress run` behind `start-server-and-test`/`wait-on`.

Keep `baseUrl` and the server port in one shared config value.

Give the server a generous readiness timeout on slow CI.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/cypress-could-not-verify-server-running

### Cypress "Timed out retrying after 4000ms", Fix Flaky Assertions
<!-- slug: cypress-timed-out-retrying -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/cypress-timed-out-retrying

**Symptom.** A command fails with "Timed out retrying after 4000ms: Expected to find element: 'X', but never found it." It often passes locally and on the headed app but flakes on a slower CI runner.

Cypress output:
```
Timed out retrying after 4000ms: Expected to find element:
`[data-testid="submit"]`, but never found it.
```

**Likely causes**
- **Element renders slower than the timeout in CI**: On a loaded runner the app paints later than locally. The default 4s retry window expires before the element appears, a timing-only flake.
- **Selector no longer matches**: A markup or `data-testid` change means the selector matches nothing. This is deterministic, not flaky, and a longer timeout will not help.
- **Asserting before the app settles**: Asserting immediately after an action that triggers async work (XHR, animation) races the UI; without retry-able assertions it can miss the final state.

**Durable fix**

*Assert on the actual readiness signal*

Wait on the network or a visible state change rather than a fixed sleep, so the test is fast when possible and patient when needed.

cart.cy.js:
```
cy.intercept('GET', '/api/cart').as('cart');
cy.visit('/cart');
cy.wait('@cart');
cy.get('[data-testid="submit"]').should('be.visible');
```

*Raise the timeout for genuinely slow steps*

spec.cy.js:
```
cy.get('[data-testid="submit"]', { timeout: 15000 }).should('exist');
// or globally in cypress.config.js: defaultCommandTimeout
```

> A pure render-speed flake that clears on retry is healable; a stale selector is a real bug, verify the element still exists before bumping timeouts.

**Prevent recurrence.** Wait on intercepted requests, never `cy.wait(<ms>)`.

Use stable `data-testid` selectors decoupled from styling.

Tune `defaultCommandTimeout` for the slowest CI tier.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/cypress-timed-out-retrying

### Playwright "Test timeout of 30000ms exceeded" in CI
<!-- slug: playwright-timeout-30000ms-exceeded -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/playwright-timeout-30000ms-exceeded

**Symptom.** A test fails with "Test timeout of 30000ms exceeded" plus a "waiting for locator(...)" call log showing what it was stuck on. It commonly passes locally and times out on a slower CI runner.

Playwright output:
```
Test timeout of 30000ms exceeded.

Error: locator.click: Timeout 30000ms exceeded.
Call log:
  - waiting for locator('button[name="submit"]')
```

**Likely causes**
- **App slower in CI than locally**: Navigation or rendering takes longer on a loaded runner, so the auto-waiting action exceeds the timeout even though the app is correct.
- **Locator never resolves**: The selector matches nothing (markup changed, element in another frame, or behind an unmet condition), so the wait runs to the full timeout.

**Durable fix**

*Use web-first assertions and set sane timeouts*

Let Playwright auto-wait on expectations, and raise the per-test/expect timeout for slow CI in config.

playwright.config.ts:
```
// playwright.config.ts
export default defineConfig({
  timeout: 60_000,
  expect: { timeout: 10_000 },
});
```

*Wait on the real signal, fix the locator*

1. Use `await expect(locator).toBeVisible()` instead of bare clicks that hang.
2. Run with `--trace on` and open the trace to see exactly where it stalled.
3. If the locator matches nothing, fix the selector, a longer timeout will not help.

> A pure slowness timeout that clears on retry is healable; a locator that never matches is a real bug.

**Prevent recurrence.** Tune `timeout`/`expect.timeout` per CI tier in config.

Use role/test-id locators and web-first `expect` assertions.

Capture traces on first retry to debug timeouts fast.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-timeout-30000ms-exceeded

### Playwright "Timed out waiting ... from config.webServer"
<!-- slug: playwright-webserver-timeout -->
Area: test-runners · class: timeout · Source: https://latchkey.dev/learn/test-runners/playwright-webserver-timeout

**Symptom.** The run aborts before tests with "Timed out waiting 60000ms from config.webServer." No specs run because Playwright never confirmed the app was ready.

Playwright output:
```
Error: Timed out waiting 60000ms from config.webServer.

  at WebServer._waitForProcess
```

**Likely causes**
- **App boots slower than the timeout in CI**: A cold build (Next/Vite production build, asset compilation) on a loaded runner takes longer than the default 60s readiness window, a timing race that often clears on retry.
- **Wrong url/port or a crashed server**: The `webServer.url` does not match where the app listens, or the start `command` exits/crashes immediately, so the url never becomes reachable.

**Durable fix**

*Raise the readiness timeout and match the url*

playwright.config.ts:
```
// playwright.config.ts
export default defineConfig({
  webServer: {
    command: 'npm run start',
    url: 'http://localhost:3000',
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
```

*Diagnose a server that never starts*

1. Run the `command` manually in CI to confirm it boots and listens on the expected port.
2. Check the server logs Playwright prints for a crash on startup.
3. Build the app in a prior step so `webServer` only has to serve, not compile.

> A pure slow-boot race that passes on retry is healable; a wrong url or a crashing command is not, fix the command.

**Prevent recurrence.** Set a generous `webServer.timeout` for the slowest CI tier.

Pre-build the app before the E2E step so boot is fast.

Keep `webServer.url` and the app port in one shared value.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-webserver-timeout
