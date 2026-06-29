# Self-healing CI playbooks

Transient and mechanical failures that should never reach a human: what they look like, the manual fix, and how a self-healing runner automates them. Grouped by failure class.

> Generated from Latchkey Learn (https://latchkey.dev/learn). Do not edit by hand; run `node scripts/generate-skill.mjs` to regenerate.

## Network & registry flakes

### Self-Healing CI: Auto-Retrying Docker Hub Pull Rate Limits (429)
<!-- slug: self-heal-dockerhub-rate-limit-429 -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-dockerhub-rate-limit-429

**The problem.** An image pull fails with `toomanyrequests` / HTTP 429 because Docker Hub enforces an anonymous pull-rate limit that the shared CI egress already exhausted. The Dockerfile and the tag are fine; a human re-runs the job a few minutes later, or adds login credentials, and it pulls cleanly.

Typical symptom:
```
Error response from daemon: toomanyrequests: You have reached your pull rate limit.
You may increase the limit by authenticating and upgrading: https://www.docker.com/...
```

**Why it happens.** Docker Hub caps anonymous pulls per source IP over a rolling window. CI providers share egress IPs across many tenants, so the limit is often already consumed before your job starts.

The limit resets on a time window and is far higher for authenticated pulls, so the same image that 429s now will pull successfully once the window rolls over or once the request carries credentials.

**The manual fix**

The manual recovery is to wait out the window, authenticate, or pull from a mirror:

1. Re-run the job after the rate-limit window resets.
2. Authenticate the pull with a Docker Hub account to get the higher, per-account limit.
3. Pull the image through a registry mirror or a pull-through cache so repeat pulls do not hit Hub.

**How it gets automated.** A 429 carries an unmistakable transient signature and a safe default response: back off and retry, ideally with authentication or a cached copy. A self-healing CI pipeline recognizes the rate-limit condition, waits an appropriate interval, retries the pull, and only escalates if the image is genuinely unavailable rather than throttled, so the developer never sees the red build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-dockerhub-rate-limit-429

### Self-Healing CI: Recovering from apt/yum Mirror Failures
<!-- slug: self-heal-apt-mirror-failure -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-apt-mirror-failure

**The problem.** An `apt-get update`/`apt-get install` or `yum`/`dnf` step fails because a distribution mirror returned a 404, a connection error, or stale metadata. The package list is fine; a human re-runs the job, which often resolves to a different, healthy mirror, and it installs cleanly.

Typical symptom:
```
Err:5 http://archive.ubuntu.com/ubuntu jammy/main amd64 Packages
  404  Not Found [IP: ...]
E: Failed to fetch ... Unable to connect to mirror
```

**Why it happens.** Distribution archives are served by a pool of community and regional mirrors. Any individual mirror can be briefly unreachable, mid-sync, or serving stale index files, which surfaces as a fetch error even though the package is available elsewhere.

Mirror selection is often round-robin or geo-based, so a retry frequently lands on a different, healthy mirror with no change to your build.

**The manual fix**

The manual fix is to retry, ideally after refreshing metadata or pinning a known-good mirror:

1. Re-run the job so package resolution can pick a healthy mirror.
2. Refresh package metadata (e.g. `apt-get update`) before retrying the install.
3. Point at a reliable mirror or an internal package cache to reduce dependence on the public pool.

Manual retry:
```
apt-get update && apt-get install -y --no-install-recommends <package>
# or for RHEL-family
dnf clean all && dnf install -y <package>
```

**How it gets automated.** A failed mirror fetch has a recognizable transient signature, and the safe response is to refresh metadata and retry, typically onto a different mirror. A self-healing CI pipeline detects the mirror failure, retries the package operation with backoff, and only surfaces the step if the package is genuinely missing rather than the mirror being briefly down.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-apt-mirror-failure

### Self-Healing CI: Recovering npm / pip / cargo Registry Timeouts
<!-- slug: self-heal-pkg-registry-timeout -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-pkg-registry-timeout

**The problem.** A dependency install (`npm install`, `pip install`, `cargo build`/`fetch`, and friends) fails because the package registry timed out or reset the connection mid-download. The lockfile is valid and the versions exist; a human re-runs the job and the install completes unchanged.

Typical symptom:
```
npm error network request to https://registry.npmjs.org/... failed, reason: ETIMEDOUT
# or
pip ... ReadTimeoutError: HTTPSConnectionPool(host='files.pythonhosted.org', ...): Read timed out.
# or
error: failed to get successful HTTP response from crates.io ... operation timed out
```

**Why it happens.** Package registries serve enormous request volumes and occasionally respond slowly or drop a connection mid-transfer. A default client timeout turns that brief slowness into a hard failure, even though nothing about your dependencies changed.

Large dependency trees mean many sequential fetches, so the probability that at least one request hits a slow moment grows with the size of the install, making a one-shot, no-retry install fragile.

**The manual fix**

Manual mitigations for package-manager timeouts:

1. Re-run the install, the most common resolution.
2. Raise the package manager’s network timeout and retry counts (e.g. npm `fetch-timeout`/`fetch-retries`, pip `--timeout`, cargo `net.retry`).
3. Install from a private mirror or proxy cache to cut round-trips to the public registry.

Manual hardening:
```
npm config set fetch-retries 5 && npm config set fetch-timeout 120000
pip install --timeout 120 --retries 5 -r requirements.txt
```

**How it gets automated.** A registry read timeout during a package install is a textbook transient failure: detect it, back off, and retry the install. A self-healing CI pipeline recognizes the timeout, retries the package operation with exponential backoff, and only fails if the registry is genuinely unreachable across retries, distinguishing a slow moment from a real outage so it never masks a broken dependency.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-pkg-registry-timeout

### Self-Healing CI: Handling DNS Resolution Failures
<!-- slug: self-heal-dns-resolution-blip -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-dns-resolution-blip

**The problem.** A step that reaches a hostname fails with `could not resolve host` or `Temporary failure in name resolution`. The URL is correct and the service is up; a human re-runs the job and the lookup succeeds with no change.

Typical symptom:
```
curl: (6) Could not resolve host: registry.example.com
# or
getaddrinfo EAI_AGAIN registry.example.com ... Temporary failure in name resolution
```

**Why it happens.** DNS lookups depend on a resolver that can be briefly overloaded, rate-limited, or slow to respond. A single failed query surfaces as an unresolvable host even though the record is valid and the next query succeeds.

Fresh CI runners start with cold DNS caches and may hammer the resolver early in a job, making transient `EAI_AGAIN`/`SERVFAIL` responses more likely at startup than anything in your code suggests.

**The manual fix**

Manual handling for DNS blips:

1. Re-run the job so the lookup is retried against a warmed resolver.
2. Wrap network calls in retry-with-backoff so a single failed lookup does not fail the step.
3. Configure a reliable resolver or local DNS cache on the runner to reduce repeat lookups.

**How it gets automated.** A name-resolution failure has a clear, detectable signature and a safe default response: wait briefly and retry the lookup. A self-healing CI pipeline detects the DNS error, retries the step with backoff, and only escalates if the name stays unresolvable across attempts, which is the real signal of a misconfiguration rather than a blip.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-dns-resolution-blip

### Self-Healing CI: Recovering from TLS Handshake Timeouts
<!-- slug: self-heal-tls-handshake-timeout -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-tls-handshake-timeout

**The problem.** A step that opens an HTTPS connection fails with `TLS handshake timeout` (or similar) before any data transfers. The certificate chain is valid and the endpoint is up; a human re-runs the job and the handshake completes unchanged.

Typical symptom:
```
net/http: TLS handshake timeout
# or
OpenSSL SSL_connect: Connection reset by peer ... during TLS handshake
```

**Why it happens.** The TLS handshake is a multi-round-trip negotiation at connection setup. Under congestion or a brief upstream slowdown, those round trips exceed the client’s handshake deadline and the connection is abandoned before the certificate is even validated.

Because the failure happens before any payload moves, it reflects transient network conditions rather than anything about the request, the endpoint, or your code.

**The manual fix**

Manual mitigations for handshake timeouts:

1. Re-run the job so the connection can be re-established.
2. Add retry-with-backoff around the connecting command so one stalled handshake does not fail the step.
3. Raise client handshake/connect timeouts and reduce concurrent new connections that contend for the network at startup.

**How it gets automated.** A handshake timeout is transient by definition, it occurs before any meaningful work, so the safe response is to retry the connection. A self-healing CI pipeline detects the handshake-timeout signature, retries with backoff, and only surfaces a persistent failure, which is the real signal of an endpoint or certificate problem rather than congestion.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-tls-handshake-timeout

### Self-Healing CI: Auto-Retrying Git Clone and Fetch Failures
<!-- slug: self-heal-git-clone-network -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-git-clone-network

**The problem.** A `git clone` or `git fetch` fails partway through with an early EOF, a reset connection, or a remote hang-up. The repository, ref, and credentials are all valid; a human re-runs the job and the clone completes with no change.

Typical symptom:
```
fatal: the remote end hung up unexpectedly
fatal: early EOF
fatal: unexpected disconnect while reading sideband packet
```

**Why it happens.** Cloning a large repository moves a lot of data over a single connection. A brief network blip, a server-side timeout, or memory pressure on the remote during pack generation can drop that connection before the transfer finishes.

Deep histories and large objects amplify the exposure: the longer the transfer, the more likely it crosses a transient bad moment, none of which reflects anything wrong with the repo or your pipeline.

**The manual fix**

Manual mitigations for clone/fetch flakiness:

1. Re-run the job to retry the clone.
2. Shallow-clone (`--depth`) or fetch fewer refs to shrink the transfer and its failure window.
3. Wrap the clone/fetch in a bounded retry loop so a single dropped connection does not fail the step.

Manual retry:
```
git clone --depth=1 <url> || (sleep 5 && git clone --depth=1 <url>)
```

**How it gets automated.** A dropped clone or fetch has a recognizable transient signature, and the safe response is to retry the transfer. A self-healing CI pipeline detects the transport failure, retries the clone with backoff, and only surfaces the step if the repository is genuinely unreachable or the credentials are wrong, so a flaky transfer never fails the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-git-clone-network

### Self-Healing CI: Recovering from apt "Hash Sum mismatch"
<!-- slug: self-heal-apt-hash-sum-mismatch -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-apt-hash-sum-mismatch

**The problem.** An `apt-get update`/install fails with `Hash Sum mismatch` because the downloaded package index did not match its expected checksum. The package itself is fine; a stale local cache or a mirror caught mid-sync served an inconsistent index. A human clears the apt cache and retries, and it succeeds unchanged.

Typical symptom:
```
E: Failed to fetch http://.../Packages  Hash Sum mismatch
E: Some index files failed to download. They have been ignored, or old ones used instead.
```

**Why it happens.** apt verifies each index against a signed checksum. If a mirror is partway through publishing new metadata, or a cached index is stale relative to the signed manifest, the downloaded bytes do not match the expected hash and apt refuses them.

It is transient and self-correcting: clearing the stale local lists and re-fetching from a now-consistent mirror produces a matching index, with no change to the packages you want.

**The manual fix**

The manual fix is to clear the stale index and re-fetch:

1. Remove the cached package lists (`/var/lib/apt/lists/*`).
2. Run `apt-get update` again to fetch fresh, consistent indexes.
3. Retry the install.

Manual fix:
```
sudo rm -rf /var/lib/apt/lists/*
sudo apt-get update
sudo apt-get install -y <package>
```

**How it gets automated.** A Hash Sum mismatch has a clear, detectable signature, and the remedy is deterministic: clear the stale index and re-fetch before retrying. A self-healing CI pipeline detects the mismatch, refreshes package metadata, retries the operation, and only escalates if the mismatch persists against fresh indexes, which would indicate a genuine mirror problem rather than a transient sync.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-apt-hash-sum-mismatch

### Self-Healing CI: Recovering Flaky External-Service Integration Tests
<!-- slug: self-heal-flaky-integration-external -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-flaky-integration-external

**The problem.** An integration test that exercises a real external service (an API, a sandbox endpoint, a third-party dependency) fails intermittently with a timeout, a 5xx, or a rate-limit from that service. Your code and the test are correct; a human re-runs the suite and it goes green with no change.

Typical symptom:
```
AssertionError: expected 200 but got 503 from https://sandbox.payments.example/charge
# or
TimeoutError: external service did not respond within 5000ms
```

**Why it happens.** Integration tests deliberately depend on systems you do not control. Those services have their own load, rate limits, and brief outages, so a test can fail on the dependency’s condition rather than on a regression in your code.

Blindly retrying every failure is risky, it can hide a real contract break, so the goal is to retry only the failures whose signature matches a transient upstream problem, not an assertion that consistently fails.

**The manual fix**

Manual handling for externally-driven flakiness:

1. Re-run the suite and confirm the failure does not reproduce.
2. Add a bounded retry around calls to the external dependency, with backoff.
3. Where feasible, stub or mock the external service so the test does not depend on its live availability.

**How it gets automated.** Self-healing CI treats external-dependency flakiness conservatively: it identifies failures that match a transient upstream signature (timeout, 5xx, rate-limit from the service) and retries those specifically, while leaving consistent, reproducible assertion failures to surface as real. The aim is to remove upstream noise without ever masking a genuine contract or logic regression.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-flaky-integration-external

### Self-Healing CI: Recovering Clock-Skew TLS / Certificate Failures
<!-- slug: self-heal-clock-skew-tls -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-clock-skew-tls

**The problem.** A TLS connection fails with `certificate is not yet valid` or `certificate has expired` against a certificate that is perfectly valid. The real cause is clock skew: the runner’s system time drifted, so a valid cert appears outside its validity window. A human re-syncs the clock or re-runs on a freshly-timed runner and it connects unchanged.

Typical symptom:
```
x509: certificate has expired or is not yet valid: current time ... is before ...
# or
SSL certificate problem: certificate is not yet valid
```

**Why it happens.** Certificate validation compares the cert’s validity window against the local system clock. If the runner’s clock is skewed, drifted, unsynced after a fresh boot, or wrong by hours, a valid certificate falls outside the perceived window and TLS is rejected.

The certificate is fine; the clock is wrong. Once the runner’s time is corrected (NTP sync), the same connection validates with no change to the cert or the endpoint.

**The manual fix**

The manual fix is to correct the runner clock, then retry:

1. Check the system time against a trusted source and confirm the skew.
2. Force a time sync (NTP) so the clock is accurate.
3. Re-run the job, TLS validation now sees the correct current time.

Manual fix:
```
date -u
sudo chronyc makestep || sudo ntpdate -u pool.ntp.org
date -u
```

**How it gets automated.** A clock-skew TLS failure has a recognizable signature, a validity-window error against a known-good cert, and a well-defined remedy: correct the time and retry. A self-healing CI pipeline detects the skew-driven failure, corrects the runner’s clock, retries the step, and only escalates if the certificate is genuinely outside its window after the clock is right.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-clock-skew-tls

### Self-Healing CI: Auto-Retrying Transient Registry and 5xx Failures
<!-- slug: self-heal-transient-registry-5xx -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-transient-registry-5xx

**The problem.** A dependency install or image pull fails because a registry returned a rate-limit (429) or server error (5xx), or the connection timed out. The pipeline goes red, someone clicks "re-run", and it passes with no change.

Typical symptom:
```
npm error code E429
npm error 429 Too Many Requests - GET https://registry.npmjs.org/...

# or
Error response from daemon: received unexpected HTTP status: 503 Service Unavailable
```

**Why it happens.** Registries are shared infrastructure. Under load they shed requests with 429/503 responses or simply time out, none of which reflect anything wrong with your build.

Shared CI egress IPs make rate limits more likely, and brief network blips between the runner and the registry are common.

**The manual fix**

Manually, teams handle this with:

1. Re-running the failed job (the most common "fix").
2. Authenticating to raise rate limits, or pulling through a cache/mirror.
3. Adding a bounded retry-with-backoff around the network step.

**How it gets automated.** Transient network and registry failures are the easiest class to automate: detect the transient signature, retry with exponential backoff, and only fail the build if the error persists across retries. A self-healing pipeline does exactly this without anyone clicking "re-run", and distinguishes a true outage from a one-off blip so it never masks a real, persistent problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-transient-registry-5xx

### Self-Healing CI: Handling Network Timeouts and Flaky Connections
<!-- slug: self-heal-network-timeout-flaky -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-network-timeout-flaky

**The problem.** A step that fetches dependencies, pulls an image, or calls an external service fails with a connection timeout or reset. Re-running the job resolves it with no code change.

Typical symptom:
```
curl: (28) Operation timed out after 30002 milliseconds
# or
ETIMEDOUT  request to https://... failed, reason: connect ETIMEDOUT
```

**Why it happens.** CI runners depend on external networks for nearly every step. Transient DNS hiccups, congested links, and brief upstream slowdowns cause occasional timeouts that have nothing to do with your build.

A single fixed timeout with no retry turns a momentary blip into a failed pipeline.

**The manual fix**

Typical manual mitigations:

1. Re-run the job.
2. Add retry-with-backoff around network commands.
3. Increase client timeouts and pin/mirror dependencies to reduce external calls.

**How it gets automated.** Timeouts and connection resets carry a recognizable signature and a safe default response, retry with backoff. A self-healing pipeline detects the transient failure and retries automatically, surfacing the step only if it keeps failing, which is the signal that the problem is real rather than a blip.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-network-timeout-flaky

### Self-Healing CI: Auto-Retrying a Flaky Network Download
<!-- slug: self-healing-flaky-network-download -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-flaky-network-download

**The problem.** A step that downloads an installer, binary, or asset over HTTP fails with a partial transfer, a reset connection, or a non-zero curl/wget exit. The URL and the file are fine; the transfer hit a brief network blip. A human re-runs the job and the download completes unchanged.

Typical symptom:
```
curl: (18) transfer closed with outstanding read data remaining
# or
wget: ... Read error (Connection reset by peer) in headers.
```

**Why it happens.** A single download moves bytes over one connection that can be interrupted by congestion, an upstream hiccup, or a server-side timeout, leaving a truncated file or a hard error even though the asset is intact at the source.

A bare download with no retry turns one unlucky moment into a failed pipeline, because the step has no second chance to complete the transfer.

**The manual fix**

Manual mitigations for a flaky download:

1. Re-run the job to retry the download.
2. Use the client’s built-in retry flags (e.g. curl --retry, wget --tries) with backoff.
3. Verify the file with a checksum and re-download if it does not match.

Manual retry:
```
curl --retry 5 --retry-delay 2 --retry-all-errors -fL -o tool.tgz "${URL}"
echo "${EXPECTED_SHA}  tool.tgz" | sha256sum -c -
```

**How it gets automated.** A failed download has a recognizable transient signature -- a partial or reset transfer -- and the safe response is to retry with backoff. A self-healing CI pipeline detects the download failure, retries the fetch, and only escalates if the asset is genuinely unreachable across retries, distinguishing a momentary blip from a real missing or moved file.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-flaky-network-download

### Self-Healing CI: Recovering a Transient apt Mirror 404
<!-- slug: self-healing-apt-mirror-404-transient -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-apt-mirror-404-transient

**The problem.** An `apt-get install` fails because a mirror returned a 404 for a package file the local index still references. The package exists; the chosen mirror was mid-sync or the local index was stale. A human refreshes metadata and retries -- often landing on a healthy mirror -- and it installs cleanly.

Typical symptom:
```
Err:7 http://archive.ubuntu.com/ubuntu jammy-updates/main amd64 libfoo amd64 1.2.3
  404  Not Found [IP: ...]
E: Failed to fetch ... 404  Not Found
```

**Why it happens.** A mirror publishes its package index and the package files it points to at slightly different moments. If the local index references a version a mirror has not finished mirroring -- or has just rotated out -- the file fetch returns 404 even though the package is available once metadata is refreshed.

It is transient and self-correcting: re-running `apt-get update` to pull a consistent index, ideally from a healthy mirror, makes the same install succeed with no change to the package you want.

**The manual fix**

The manual fix is to refresh the index and retry:

1. Re-run `apt-get update` to fetch a fresh, consistent index.
2. Clear stale package lists if the 404 persists, then update again.
3. Point at a reliable mirror or internal cache to reduce dependence on the public pool.

Manual retry:
```
apt-get update
apt-get install -y --no-install-recommends <package>
```

**How it gets automated.** A transient apt 404 has a recognizable mid-sync signature, and the remedy is well-defined: refresh metadata and retry, typically onto a consistent mirror. A self-healing CI pipeline detects the fetch failure, refreshes the package index, retries the install, and only surfaces the step if the package is genuinely missing rather than a mirror being briefly out of sync.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-apt-mirror-404-transient

### Self-Healing CI: Auto-Retrying a Submodule Fetch Timeout
<!-- slug: self-healing-submodule-fetch-timeout -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-submodule-fetch-timeout

**The problem.** A `git submodule update --init` fails because one submodule’s fetch timed out or dropped its connection. The submodule, its ref, and credentials are all valid; the extra clone hit a transient transport problem. A human re-runs the job and the submodules initialize with no change.

Typical symptom:
```
fatal: clone of 'https://...' into submodule path '...' failed
fatal: unable to access '...': Failed to connect ... Operation timed out
```

**Why it happens.** Initializing submodules triggers a separate clone per submodule, each over its own connection, so the more submodules a repo has, the more independent transfers can hit a brief network blip and fail.

It is transport flakiness, not a repository problem: nothing about the submodule changed, and the same fetch completes once the connection is retried.

**The manual fix**

Manual mitigations for submodule fetch flakiness:

1. Re-run the job to retry the submodule fetch.
2. Use shallow submodules (`--depth`) or parallel-but-bounded fetching to shrink the transfer window.
3. Wrap `git submodule update` in a bounded retry loop.

Manual retry:
```
git submodule update --init --recursive --depth=1   || (sleep 5 && git submodule update --init --recursive --depth=1)
```

**How it gets automated.** A failed submodule fetch has the same recognizable transient signature as any dropped clone, and the safe response is to retry the transfer. A self-healing CI pipeline detects the submodule transport failure, retries with backoff, and only surfaces the step if the submodule is genuinely unreachable or its credentials are wrong, so a flaky fetch never fails the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-submodule-fetch-timeout

### Self-Healing CI: Auto-Retrying a Rate-Limited Cloud Deploy API
<!-- slug: self-healing-cloud-api-deploy-rate-limit -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-cloud-api-deploy-rate-limit

**The problem.** A deploy step fails because a cloud provider API returned a rate-limit / throttling error (HTTP 429 or a `ThrottlingException`). The deploy config is correct; the account or region briefly exceeded the API’s request rate. A human re-runs the deploy a moment later and it succeeds unchanged.

Typical symptom:
```
An error occurred (ThrottlingException) when calling the ... operation: Rate exceeded
# or
Error: 429 Too Many Requests from provider API
```

**Why it happens.** Cloud control-plane APIs enforce per-account, per-region request-rate limits. A deploy that fans out many API calls -- or runs while other automation is also calling the API -- can briefly exceed the rate and get throttled, even though every individual call is valid.

The limit resets on a short rolling window, so a throttled call that 429s now succeeds once the rate falls back under the cap, with no change to the deploy.

**The manual fix**

The manual fix is to back off and retry:

1. Re-run the deploy after a short wait so the rate window resets.
2. Add exponential backoff with jitter around the throttled API calls.
3. Reduce call volume (batch operations, lower concurrency) so the deploy stays under the limit.

**How it gets automated.** A throttling response carries an unmistakable transient signature and a safe default action: back off and retry. A self-healing CI pipeline recognizes the rate-limit condition, waits an appropriate interval with backoff, retries the API call, and only escalates if the operation keeps failing after the limit should have cleared, distinguishing a throttle from a genuine deploy error.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-cloud-api-deploy-rate-limit

### Self-Healing CI: Recovering a Failed Browser Binary Download (Playwright/Cypress)
<!-- slug: self-healing-browser-binary-download -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-browser-binary-download

**The problem.** A test setup step fails while downloading a browser binary -- Playwright’s `install` or Cypress’s binary fetch -- with a timeout, reset, or partial download. The versions are valid and the CDN is up; the large fetch hit a transient network problem. A human re-runs the job and the browser installs cleanly.

Typical symptom:
```
Error: Failed to download Chromium ... Download failed: server returned code 503
# or
Cypress failed to download the binary: read ECONNRESET
```

**Why it happens.** Browser binaries are large downloads from a CDN, and a single big transfer is more exposed to a brief network blip, a momentary CDN 5xx, or a reset connection than a small request would be.

It is a transient fetch failure, not a setup problem: nothing about the test config changed, and the same download completes once the fetch is retried or pulled from a warmed cache.

**The manual fix**

Manual mitigations for browser binary downloads:

1. Re-run the job to retry the browser install.
2. Cache the browser binaries between runs so they are not re-downloaded each time.
3. Wrap the install in a bounded retry, or use the tool’s own download-retry setting.

Manual retry:
```
npx playwright install --with-deps   || (sleep 5 && npx playwright install --with-deps)
```

**How it gets automated.** A failed browser download has a recognizable transient signature -- a timeout, reset, or 5xx on a large fetch -- and the safe response is to retry, ideally from a cache. A self-healing CI pipeline detects the download failure, retries the install, and only escalates if the binary is genuinely unavailable across retries, distinguishing a blip from a real version or availability problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-browser-binary-download

### Self-Healing CI: Recovering Flaky DNS Inside a Service Container
<!-- slug: self-healing-service-container-dns-flaky -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-service-container-dns-flaky

**The problem.** A job that talks to a service container by hostname fails with `could not resolve host` for the service name. The container network and aliases are configured correctly; the embedded DNS that resolves service names had a brief hiccup. A human re-runs the job and the name resolves with no change.

Typical symptom:
```
getaddrinfo EAI_AGAIN db ... Temporary failure in name resolution
# resolving the service container alias "db"
```

**Why it happens.** Container networks resolve service names through an embedded DNS resolver. Early in a job, or under brief load, that resolver can return a temporary failure for a name that is valid and resolves correctly on the next query.

It is a transient internal-DNS blip, not a networking misconfiguration: the alias is correct, the service is up, and the same lookup succeeds moments later.

**The manual fix**

Manual handling for flaky internal DNS:

1. Re-run the job so the lookup is retried.
2. Add retry-with-backoff around the first calls that resolve service names.
3. Wait for the service to be reachable by name before the dependent step starts.

**How it gets automated.** An internal name-resolution failure has the same recognizable transient signature as any DNS blip, and the safe response is to wait briefly and retry the lookup. A self-healing CI pipeline detects the resolution failure, retries the step with backoff, and only escalates if the name stays unresolvable, which is the real signal of a misconfigured network rather than a blip.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-service-container-dns-flaky

### Self-Healing CI: Recovering a Cache Service 503
<!-- slug: self-healing-cache-service-503 -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-cache-service-503

**The problem.** A cache restore or save step fails because the cache service returned a 503 (or timed out). The build itself is fine; the cache backend was briefly unavailable. A human re-runs the job and the cache step succeeds, or the build simply proceeds without the cache.

Typical symptom:
```
Failed to restore cache: 503 Service Unavailable
# or
Warning: cache service responded with 503, continuing without cache
```

**Why it happens.** A cache service is shared infrastructure that can shed requests with a 503 or time out under load. A restore or save that hits that brief window fails even though nothing is wrong with the build or the cache key.

A cache is an acceleration layer, not a correctness requirement, so a transient cache failure should at worst slow a build (a cold run), never break it.

**The manual fix**

Manual handling for a cache-service blip:

1. Re-run the job to retry the cache restore/save.
2. Make the cache step non-fatal so the build proceeds (cold) when the cache is briefly unavailable.
3. Add retry-with-backoff around the cache operation.

**How it gets automated.** A cache-service 503 has a recognizable transient signature, and the safe response is to retry the cache operation and, failing that, proceed without the cache rather than fail the build. A self-healing CI pipeline detects the cache failure, retries with backoff, falls back to a cold path when appropriate, and only surfaces a problem if the cache backend is persistently down.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-cache-service-503

### Self-Healing CI: Auto-Retrying an Artifact Upload Timeout
<!-- slug: self-healing-artifact-upload-timeout -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-artifact-upload-timeout

**The problem.** An artifact upload step fails with a timeout or reset while transferring build output to the artifact store. The build succeeded and the files are valid; the upload hit a transient network or backend slowdown. A human re-runs the job and the upload completes unchanged.

Typical symptom:
```
Error: Artifact upload failed: connection timed out after 30000ms
# or
Warning: aborting upload, retrying... (attempt 1)
```

**Why it happens.** Uploading large or numerous artifacts moves a lot of data to a shared store, and a brief network blip, backend slowdown, or 5xx during that transfer can time out the upload even though the artifacts themselves are complete and valid.

It is a transient transfer failure at the end of the job, not a build problem: the same artifacts upload successfully once the transfer is retried.

**The manual fix**

Manual mitigations for upload timeouts:

1. Re-run the job to retry the upload.
2. Reduce artifact size or count (compress, exclude unneeded files) to shrink the transfer.
3. Raise the upload timeout and rely on the action’s built-in retry where available.

**How it gets automated.** An artifact upload timeout has a recognizable transient signature, and the safe response is to retry the transfer. A self-healing CI pipeline detects the upload failure, retries with backoff, and only escalates if the upload keeps failing, distinguishing a momentary transfer problem from a genuinely unreachable artifact store.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-artifact-upload-timeout

### Self-Healing CI: Recovering a Transient SSH Connection Drop
<!-- slug: self-healing-ssh-connection-drop -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-ssh-connection-drop

**The problem.** A step that runs commands over SSH (a deploy, a remote build, an rsync) fails with a dropped connection -- `broken pipe`, `Connection reset by peer`, or `Connection closed by remote host`. The host, key, and command are all valid; the session was cut by a transient network problem. A human re-runs the job and the SSH step completes unchanged.

Typical symptom:
```
client_loop: send disconnect: Broken pipe
# or
Connection closed by remote host
kex_exchange_identification: Connection reset by peer
```

**Why it happens.** An SSH session holds a single long-lived connection, and a brief network interruption, an idle-timeout, or upstream congestion can sever it mid-command even though authentication succeeded and the remote host is healthy.

It is transport flakiness, not an auth or host problem: the key still works and the host is up, so reconnecting and re-running the command succeeds.

**The manual fix**

Manual mitigations for SSH drops:

1. Re-run the job to re-establish the connection.
2. Enable SSH keepalives (`ServerAliveInterval`) so idle sessions are not dropped.
3. Wrap the SSH command in a bounded retry, and make remote operations idempotent.

Manual retry:
```
ssh -o ServerAliveInterval=15 -o ServerAliveCountMax=4 host './deploy.sh'   || (sleep 5 && ssh -o ServerAliveInterval=15 host './deploy.sh')
```

**How it gets automated.** A dropped SSH connection has a recognizable transient signature -- a reset or closed session rather than an auth rejection -- and the safe response is to reconnect and retry. A self-healing CI pipeline detects the connection drop, retries with backoff, and only escalates if the host is genuinely unreachable or authentication fails, so a flaky session does not fail the build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-ssh-connection-drop

### Self-Healing CI: Recovering a Briefly-Expired Registry Auth Token
<!-- slug: self-healing-registry-auth-token-expired -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-registry-auth-token-expired

**The problem.** A registry push or pull fails with `401 Unauthorized` because a short-lived auth token expired between login and use -- common on long jobs that authenticate early and push late. The underlying credentials are valid; the token simply aged out. A human re-authenticates and re-runs the step and it succeeds unchanged.

Typical symptom:
```
unauthorized: authentication required
# or
denied: token has expired; please re-authenticate
```

**Why it happens.** Many registries issue short-lived tokens from a login step. On a long job, the token can expire between when the job authenticated and when it actually pushes or pulls, so a valid credential produces a transient 401 purely because of timing.

It is a token-lifetime issue, not a permissions problem: the credentials still grant access, and refreshing the token before the operation makes the same push or pull succeed.

**The manual fix**

The manual fix is to refresh the token and retry:

1. Re-authenticate to the registry immediately before the push/pull.
2. Move the login step closer to the operation that uses it on long jobs.
3. Re-run the job so a fresh token is issued.

**How it gets automated.** A briefly-expired token has a recognizable signature -- a 401 on credentials that are valid -- and a well-defined remedy: refresh the token and retry. A self-healing CI pipeline detects the auth-expiry condition, re-authenticates, retries the operation, and only escalates if the credentials are genuinely rejected, distinguishing an expired token from a real permissions problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-registry-auth-token-expired

### Self-Healing CI: Recovering a Third-Party Status Blip During Deploy
<!-- slug: self-healing-third-party-status-blip-deploy -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-third-party-status-blip-deploy

**The problem.** A deploy step fails because a third-party service it depends on (an identity provider, a feature-flag API, a secrets backend, a status-gated endpoint) had a brief outage or returned errors mid-deploy. Your config is correct; the provider blipped. A human re-runs the deploy after the provider recovers and it succeeds unchanged.

Typical symptom:
```
Error: provider API returned 502 Bad Gateway during deploy
# the provider's status page showed a brief incident, now resolved
```

**Why it happens.** A deploy often depends on several external services you do not control. Any one of them can have a brief incident -- 5xx responses, timeouts, degraded latency -- that fails the deploy even though your configuration and code are correct.

These blips are short-lived and upstream: once the provider recovers, the same deploy succeeds with no change, so the failure reflects the dependency’s health, not your pipeline.

**The manual fix**

Manual handling for a third-party blip:

1. Re-run the deploy once the provider has recovered (check its status page).
2. Add retry-with-backoff around calls to the external dependency.
3. Add graceful degradation or a fallback where the deploy can proceed without the optional dependency.

**How it gets automated.** A third-party blip during deploy has a recognizable upstream signature -- transient 5xx or timeouts from an external service -- and the safe response is to back off and retry. A self-healing CI pipeline detects the transient provider failure, retries with backoff, and only escalates if the dependency stays unhealthy, distinguishing a brief incident from a persistent outage or a real config error.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-third-party-status-blip-deploy

### Self-Healing CI: Recovering a Transient 429 from an API in Tests
<!-- slug: self-healing-test-api-429 -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-test-api-429

**The problem.** A test that calls a real API fails because the API returned a 429 (rate limited). The test logic and assertions are correct; the suite briefly exceeded the API’s request rate. A human re-runs the suite and it goes green with no code change.

Typical symptom:
```
AssertionError: expected 200 but got 429 Too Many Requests
# from the API the test exercises
```

**Why it happens.** Tests that hit a real API share its rate limit. A burst of test requests -- or other suites and tenants calling the same API -- can briefly exceed the cap, so a valid test fails on a 429 that has nothing to do with the behavior under test.

The limit resets on a short window, so blindly retrying every failure is risky -- a genuine 4xx contract break must still surface -- but a 429 specifically has a transient signature that can be retried with backoff.

**The manual fix**

Manual handling for a rate-limited test:

1. Re-run the suite after the rate window resets.
2. Add retry-with-backoff around the API call for 429 responses specifically.
3. Reduce request volume in tests, or stub/mock the API so the suite does not depend on its live quota.

**How it gets automated.** Self-healing CI treats a test 429 conservatively: it retries failures whose signature matches a transient rate limit while leaving consistent, reproducible assertion failures to surface as real. The aim is to remove rate-limit noise with backoff without ever masking a genuine contract or logic regression.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-test-api-429

### Self-Healing CI: Recovering a Clock-Skew TLS Validation Failure
<!-- slug: self-healing-clock-skew-tls-validation -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-clock-skew-tls-validation

**The problem.** A TLS connection fails validation against a certificate that is actually valid, because the runner’s clock is skewed -- so the cert appears to fall outside its validity window. The certificate and endpoint are fine; the system time is wrong. A human re-syncs the clock or re-runs on a correctly-timed runner and validation succeeds unchanged.

Typical symptom:
```
x509: certificate has expired or is not yet valid: current time ... is outside validity period
# the runner clock was skewed; the certificate itself is valid
```

**Why it happens.** TLS validation checks a certificate’s validity window against the local system clock. If the runner’s time has drifted or was not synced after a fresh boot, a valid certificate can appear expired or not-yet-valid purely because the clock is wrong.

The certificate is correct; the time is not. Once the runner’s clock is corrected via a time sync, the same validation passes with no change to the cert or the endpoint.

**The manual fix**

The manual fix is to correct the clock and retry:

1. Compare the runner’s time to a trusted source to confirm the skew.
2. Force a time sync (NTP) so the clock is accurate.
3. Re-run the step -- validation now uses the correct current time.

Manual fix:
```
date -u
sudo chronyc makestep || sudo ntpdate -u pool.ntp.org
date -u
```

**How it gets automated.** A clock-skew validation failure has a recognizable signature -- a validity-window error against a known-good cert -- and a well-defined remedy: correct the time and retry. A self-healing CI pipeline detects the skew-driven failure, corrects the runner’s clock, retries the step, and only escalates if the certificate is genuinely outside its window after the clock is right.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-clock-skew-tls-validation

### Self-Healing CI: Recovering a 5xx Mid-Pull from an Image Registry
<!-- slug: self-healing-registry-5xx-mid-pull -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-registry-5xx-mid-pull

**The problem.** An image pull fails because the registry returned a 5xx (500/502/503) while streaming a layer -- the pull started fine and then a backend error interrupted it mid-transfer. The image and tag are valid; the registry blipped. A human re-runs the job and the pull completes unchanged.

Typical symptom:
```
failed to copy: httpReadSeeker: failed open: unexpected status code ... 502 Bad Gateway
# or
error pulling image: received unexpected HTTP status: 500 Internal Server Error
```

**Why it happens.** Pulling an image streams several layers from a registry backend over the course of the transfer. A momentary backend error or overload partway through returns a 5xx on one layer, interrupting the pull even though the image is intact and most layers came down fine.

It is a transient backend error, not a bad image: the same pull resumes or restarts cleanly on a retry, often reusing the layers already fetched, with no change to the image.

**The manual fix**

Manual mitigations for a 5xx mid-pull:

1. Re-run the job to retry the pull (already-fetched layers are typically reused).
2. Add retry-with-backoff around the pull command.
3. Pull through a registry mirror or pull-through cache to reduce direct dependence on the backend.

**How it gets automated.** A 5xx mid-pull has a recognizable transient signature -- a server error on one layer of an otherwise-healthy transfer -- and the safe response is to retry the pull with backoff. A self-healing CI pipeline detects the interrupted pull, retries it (resuming cached layers where possible), and only escalates if the image stays unpullable across retries, distinguishing a backend blip from a genuinely missing or broken image.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-registry-5xx-mid-pull

### Self-Healing CI: Recovering When a Package Mirror Is Briefly Unavailable
<!-- slug: self-healing-package-mirror-unavailable -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-package-mirror-unavailable

**The problem.** A dependency install fails because the package mirror it reached was briefly unavailable -- a connection error or a 5xx from the mirror host. The package exists and other mirrors serve it; this one had a momentary outage. A human re-runs the job -- often resolving to a healthy mirror -- and the install completes unchanged.

Typical symptom:
```
Could not connect to mirror.example.org:443 (Connection refused)
# or
Error: mirror returned 503 Service Unavailable for package index
```

**Why it happens.** Package ecosystems are served by a pool of mirrors, any of which can be briefly unreachable, overloaded, or mid-maintenance. A request that lands on that mirror fails even though the package is available from the pool.

Mirror selection is often round-robin or geo-based, so a retry frequently lands on a different, healthy mirror, making the failure transient and self-correcting with no change to the package you want.

**The manual fix**

Manual handling for an unavailable mirror:

1. Re-run the job so resolution can pick a healthy mirror.
2. Configure a reliable mirror or an internal package cache to reduce dependence on the public pool.
3. Add retry-with-backoff around the install so one bad mirror does not fail the step.

**How it gets automated.** A briefly-unavailable mirror has a recognizable transient signature -- a connection error or 5xx from one host in a pool -- and the safe response is to retry, often onto a different mirror. A self-healing CI pipeline detects the mirror failure, retries the install with backoff, and only escalates if the package is genuinely unavailable across mirrors, distinguishing a momentary outage from a real missing dependency.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-package-mirror-unavailable

### Self-Healing CI: Recovering a Git Clone That Hangs on a Large Repo
<!-- slug: self-healing-git-clone-hang-large-repo -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-git-clone-hang-large-repo

**The problem.** A `git clone` of a large repository hangs and is eventually killed by a timeout, or stalls at a fixed percentage and drops. The repository and ref are valid; the long transfer stalled under a brief network or server-side condition. A human re-runs the job -- often with a shallow clone -- and it completes unchanged.

Typical symptom:
```
Cloning into 'big-repo'...
remote: Compressing objects: 100% ...
# stalls here, then: fatal: early EOF / the step times out
```

**Why it happens.** Cloning a large repo moves a great deal of data over one long-lived connection, and the longer the transfer, the more exposed it is to a brief network stall, a server-side pack-generation slowdown, or memory pressure on the remote that causes it to hang or drop mid-stream.

The stall reflects the size of the transfer meeting a transient condition, not a problem with the repository: a retry, especially a shallow or filtered clone, shrinks the transfer window and completes.

**The manual fix**

Manual mitigations for a stalled large clone:

1. Re-run the job to retry the clone.
2. Shallow-clone (`--depth=1`) or use a partial clone (`--filter=blob:none`) to shrink the transfer.
3. Wrap the clone in a bounded retry so one stall does not fail the step.

Manual retry:
```
git clone --depth=1 --filter=blob:none <url>   || (sleep 5 && git clone --depth=1 --filter=blob:none <url>)
```

**How it gets automated.** A stalled clone has a recognizable signature -- a long transfer that hangs or drops -- and the safe response is to retry, ideally with a smaller transfer. A self-healing CI pipeline detects the stalled or timed-out clone, retries with backoff, and only escalates if the repository is genuinely unreachable, distinguishing a transient stall from a real access problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-git-clone-hang-large-repo

### Self-Healing CI: Recovering a Proxy / Egress Connection Reset
<!-- slug: self-healing-proxy-connection-reset -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-proxy-connection-reset

**The problem.** An outbound request fails with a connection reset (`ECONNRESET`) as it passes through an egress proxy or NAT gateway. The proxy config and the destination are fine; the connection was reset by a transient condition on the path. A human re-runs the job and the request completes unchanged.

Typical symptom:
```
Error: read ECONNRESET
# or
curl: (56) Recv failure: Connection reset by peer (via proxy)
```

**Why it happens.** Outbound traffic in CI often flows through a shared egress proxy or gateway. A brief overload, an idle-connection reset, or upstream congestion on that path can reset a connection mid-request even though the proxy is configured correctly and the destination is up.

It is transport flakiness on the egress path, not a configuration error: nothing about the request changed, and the same call succeeds once the connection is retried.

**The manual fix**

Manual mitigations for an egress reset:

1. Re-run the job to retry the request.
2. Add retry-with-backoff around outbound calls so one reset does not fail the step.
3. Enable keepalives or connection reuse to reduce new-connection churn through the proxy.

**How it gets automated.** A connection reset on the egress path has a recognizable transient signature, and the safe response is to retry with backoff. A self-healing CI pipeline detects the reset, retries the request, and only escalates if the destination stays unreachable, distinguishing a momentary egress blip from a real proxy or destination problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-proxy-connection-reset

### Self-Healing CI: Recovering When the Runner Briefly Loses Communication
<!-- slug: self-healing-runner-lost-communication -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-runner-lost-communication

**The problem.** A job is failed because the runner momentarily lost its connection to the CI control server -- a brief network partition or heartbeat miss -- even though the work itself was healthy. The code is fine; the runner just dropped contact for a moment. A human re-runs the job and it completes unchanged.

Typical symptom:
```
##[error] The runner has lost communication with the server. Verify the machine is running and has a healthy network connection.
```

**Why it happens.** A runner stays in contact with the control server through periodic heartbeats over the network. A brief partition, a momentary DNS or routing hiccup, or transient congestion can cause a missed heartbeat that marks the job failed even though the runner and the build were healthy.

It is an infrastructure-level connectivity blip, not a build error: nothing your code did caused it, and a rerun on a healthy connection completes the same work.

**The manual fix**

Manual handling for a lost-communication failure:

1. Re-run the job -- the connection is almost always healthy on the retry.
2. Make long steps idempotent/resumable so an interruption does not leave corrupt state.
3. Investigate only if disconnections are frequent, which points to a real network problem rather than a blip.

**How it gets automated.** A lost-communication failure has an unmistakable infrastructure signature -- a connectivity drop, not an application error -- and the safe response is to rerun on a healthy runner. A self-healing CI pipeline recognizes the communication loss, reruns the job, and only counts a failure that reproduces with healthy connectivity, so a momentary partition never shows up as a red build.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-runner-lost-communication

### Self-Healing CI: Auto-Retrying a Maven Central Timeout
<!-- slug: self-healing-maven-central-timeout -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-maven-central-timeout

**The problem.** A Maven build fails because resolving a dependency from Maven Central timed out or reset mid-download. The coordinate is valid and the artifact exists; the request hit a congested repository or a brief network blip. A human re-runs the build and the same dependency resolves cleanly.

Typical symptom:
```
[ERROR] Failed to read artifact descriptor for com.example:lib:jar:1.4.2
Could not transfer artifact ... from/to central: Connection timed out
```

**Why it happens.** Each missing dependency is fetched over its own HTTP request to the repository, so a single congested moment or a momentary 5xx on one of many transfers can time out a resolve even though the artifact is present and intact at the source.

It is transport flakiness, not a dependency error: the coordinate is correct and the same jar downloads cleanly once the request is retried or served from a warm mirror.

**The manual fix**

Manual mitigations for a Maven Central timeout:

1. Re-run the build to retry the resolve.
2. Configure a repository manager or mirror to front Maven Central and absorb blips.
3. Tune Maven connection/read timeouts and rely on the resolver’s retry where available.

Manual retry:
```
mvn -B -Dmaven.wagon.http.retryHandler.count=3   -Dmaven.wagon.httpconnectionManager.ttlSeconds=60 install
```

**How it gets automated.** A Maven Central timeout carries a recognizable transient signature -- a timeout or reset on a transfer, not a 404 -- and the safe response is to retry the resolve, ideally onto a mirror. A self-healing CI pipeline detects the download failure, retries dependency resolution, and only escalates if the coordinate is genuinely missing, distinguishing a slow repository moment from a real dependency problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-maven-central-timeout

### Self-Healing CI: Auto-Retrying a pip Index SSL Error
<!-- slug: self-healing-pip-index-ssl-error -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-pip-index-ssl-error

**The problem.** A `pip install` fails with an SSL error while contacting the package index -- a handshake failure or a reset during the TLS exchange. The package exists and the index is up; a momentary TLS or proxy hiccup interrupted the connection. A human re-runs the job and the install completes unchanged.

Typical symptom:
```
Could not fetch URL https://pypi.org/simple/requests/: There was a problem
confirming the ssl certificate: HTTPSConnectionPool(... Read timed out)
```

**Why it happens.** Every index request rides a TLS handshake, and a brief network interruption, a momentary proxy hiccup, or transient congestion during that exchange can surface as an SSL error even though the certificate chain and the package are perfectly valid.

It is transport flakiness, not a certificate or package problem: the index is reachable and the same install succeeds once the connection is retried.

**The manual fix**

Manual mitigations for a pip index SSL blip:

1. Re-run the job to retry the install.
2. Use pip’s built-in retry and a higher timeout (`--retries`, `--timeout`).
3. Point at a reliable internal index mirror to reduce dependence on the public index.

Manual retry:
```
pip install --retries 5 --timeout 60 -r requirements.txt
```

**How it gets automated.** A transient index SSL error has a recognizable handshake-blip signature, and the safe response is to retry the request. A self-healing CI pipeline detects the SSL/transport failure, retries the install with backoff, and only escalates if the error persists across retries, which is the real signal of a genuine certificate or index problem rather than a momentary hiccup.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-pip-index-ssl-error

### Self-Healing CI: Auto-Retrying a Cargo Registry Timeout
<!-- slug: self-healing-cargo-registry-timeout -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-cargo-registry-timeout

**The problem.** A Rust build fails because `cargo` timed out fetching a crate or the registry index. The crate and version are valid and present; the request hit a congested registry or a brief network blip. A human re-runs the build and the crate downloads cleanly.

Typical symptom:
```
error: failed to download from `https://crates.io/api/v1/crates/...`
Caused by: [28] Timeout was reached
```

**Why it happens.** Cargo fetches the registry index and each crate over HTTP, so a momentary registry slowdown or a brief network interruption on one of many transfers can time out a fetch even though the crate is intact at the source.

It is transport flakiness, not a dependency error: the crate version is correct and the same download completes once the request is retried.

**The manual fix**

Manual mitigations for a cargo registry timeout:

1. Re-run the build to retry the fetch.
2. Cache `~/.cargo/registry` between runs so resolved crates are not re-downloaded.
3. Use a registry mirror or vendored dependencies to reduce live registry calls.

Manual retry:
```
cargo fetch --locked   || (sleep 5 && cargo fetch --locked)
```

**How it gets automated.** A cargo registry timeout carries a recognizable transient signature -- a timeout on a transfer, not a missing-crate error -- and the safe response is to retry the fetch. A self-healing CI pipeline detects the download failure, retries crate resolution, and only escalates if the crate is genuinely unavailable, distinguishing a slow registry moment from a real dependency problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-cargo-registry-timeout

### Self-Healing CI: Auto-Retrying a Go Module Proxy 5xx
<!-- slug: self-healing-go-proxy-5xx -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-go-proxy-5xx

**The problem.** A Go build fails because the module proxy returned a 5xx (or timed out) while downloading a module. The module path and version are valid; the proxy backend had a brief hiccup. A human re-runs the build and the module downloads cleanly.

Typical symptom:
```
go: example.com/lib@v1.3.0: reading https://proxy.golang.org/...: 503 Service Unavailable
verifying module: ... unexpected status (502)
```

**Why it happens.** The module proxy is shared infrastructure that can shed requests with a 5xx or time out under load, so a download that hits that brief window fails even though the module and its checksum are valid.

It is a backend availability blip, not a module problem: the version is correct and the same download succeeds once the proxy recovers and the request is retried.

**The manual fix**

Manual mitigations for a Go proxy 5xx:

1. Re-run the build to retry the module download.
2. Cache the Go module cache (`$GOPATH/pkg/mod`) between runs.
3. Configure a fallback proxy or a private proxy mirror via `GOPROXY`.

Manual retry:
```
go mod download   || (sleep 5 && go mod download)
```

**How it gets automated.** A module-proxy 5xx has a recognizable transient signature, and the safe response is to retry the download, potentially via a fallback proxy. A self-healing CI pipeline detects the proxy failure, retries module resolution with backoff, and only escalates if the module is genuinely unavailable, distinguishing a momentary backend blip from a real missing-module error.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-go-proxy-5xx

### Self-Healing CI: Auto-Retrying a NuGet Restore Network Blip
<!-- slug: self-healing-nuget-restore-network-blip -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-nuget-restore-network-blip

**The problem.** A `dotnet restore` / `nuget restore` fails because a request to the package feed timed out or reset mid-download. The package and version exist; one of many feed requests hit a transient network problem. A human re-runs the build and the restore completes cleanly.

Typical symptom:
```
error NU1301: Unable to load the service index for source https://api.nuget.org/v3/index.json
The operation was canceled (request timed out)
```

**Why it happens.** A restore makes many independent requests to the feed -- the service index plus each package -- so the more packages a project has, the more transfers can hit a brief network blip and fail even though every package is present at the source.

It is transport flakiness, not a package problem: the versions are correct and the same restore completes once the failed requests are retried.

**The manual fix**

Manual mitigations for a NuGet restore blip:

1. Re-run the build to retry the restore.
2. Cache the NuGet packages folder between runs so packages are not re-fetched each time.
3. Use a private feed or upstream proxy to absorb public-feed blips.

Manual retry:
```
dotnet restore   || (sleep 5 && dotnet restore)
```

**How it gets automated.** A NuGet restore blip carries a recognizable transient signature -- a timeout or reset on a feed request, not a missing-package error -- and the safe response is to retry the restore. A self-healing CI pipeline detects the failure, retries package resolution, and only escalates if a package is genuinely unavailable, distinguishing a momentary blip from a real feed problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-nuget-restore-network-blip

### Self-Healing CI: Auto-Retrying a Composer GitHub Rate-Limit
<!-- slug: self-healing-composer-github-rate-limit -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-composer-github-rate-limit

**The problem.** A `composer install` fails because GitHub API calls (used to resolve package metadata or source archives) were rate-limited. The packages exist and the lock is valid; the unauthenticated or shared rate window was briefly exceeded. A human waits or adds a token and re-runs, and the install completes unchanged.

Typical symptom:
```
Could not fetch https://api.github.com/repos/...: rate limit exceeded.
Create a GitHub OAuth token to go over the API rate limit.
```

**Why it happens.** Composer resolves some packages through the GitHub API, which enforces per-identity request-rate limits. A build that fans out many metadata calls -- especially unauthenticated -- can briefly exceed the limit even though every package is valid and available.

The limit resets on a rolling window, so a throttled call that fails now succeeds once the rate falls back under the cap, with no change to the dependencies.

**The manual fix**

Manual mitigations for a Composer rate-limit:

1. Re-run after a short wait so the rate window resets.
2. Provide a GitHub token so requests count against a higher authenticated limit.
3. Prefer dist (zip) downloads and cache Composer’s files to reduce API calls.

Manual fix:
```
composer config -g github-oauth.github.com "${GH_TOKEN}"
composer install --prefer-dist --no-progress
```

**How it gets automated.** A rate-limit response carries an unmistakable transient signature and a safe default action: back off and retry. A self-healing CI pipeline recognizes the throttle, waits an appropriate interval, retries resolution, and only escalates if the failure persists after the window should have cleared, distinguishing a temporary quota from a genuine package or auth problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-composer-github-rate-limit

### Self-Healing CI: Recovering a Docker Layer Pull That Resets
<!-- slug: self-healing-docker-layer-pull-reset -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-docker-layer-pull-reset

**The problem.** A `docker pull` fails because the connection reset while downloading an image layer. The image, tag, and digest are valid; a large layer blob transfer was interrupted by a transient network problem. A human re-runs the job and the pull completes, resuming or re-fetching the layer.

Typical symptom:
```
failed to register layer: error pulling image ... unexpected EOF
read tcp ... connection reset by peer (downloading layer sha256:...)
```

**Why it happens.** Each image layer is a separate blob download, and large layers are more exposed to a brief network blip or a reset connection than small requests, so one interrupted layer can fail the whole pull even though the image is intact in the registry.

It is transport flakiness, not a bad image: the digest is valid and the same layer downloads cleanly once the transfer is retried.

**The manual fix**

Manual mitigations for a layer pull reset:

1. Re-run the job to retry the pull -- already-pulled layers are reused.
2. Use a registry pull-through cache or mirror closer to the runner.
3. Wrap the pull in a bounded retry loop.

Manual retry:
```
docker pull "${IMAGE}"   || (sleep 5 && docker pull "${IMAGE}")
```

**How it gets automated.** A reset layer pull has a recognizable transient signature -- a reset or EOF on a blob transfer, not an auth or manifest error -- and the safe response is to retry, resuming completed layers. A self-healing CI pipeline detects the pull failure, retries the layer download, and only escalates if the image is genuinely unreachable, distinguishing a blip from a real registry or image problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-docker-layer-pull-reset

### Self-Healing CI: Auto-Retrying an npm Registry 503
<!-- slug: self-healing-npm-registry-503 -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-npm-registry-503

**The problem.** An `npm install`/`npm ci` fails because the registry returned a 503 (or timed out) for a package or metadata request. The package and version exist and the lockfile is valid; the registry backend had a brief hiccup. A human re-runs the job and the install completes cleanly.

Typical symptom:
```
npm error code E503
npm error 503 Service Unavailable - GET https://registry.npmjs.org/...
```

**Why it happens.** The registry is shared infrastructure that can shed requests with a 503 or time out under load, so an install that hits that brief window fails even though the package and its integrity hash are valid.

It is a backend availability blip, not a dependency problem: the lockfile is correct and the same install succeeds once the request is retried.

**The manual fix**

Manual mitigations for an npm registry 503:

1. Re-run the job to retry the install.
2. Raise npm’s fetch retry settings (`--fetch-retries`, `--fetch-retry-factor`).
3. Use a registry proxy/mirror to absorb upstream blips.

Manual retry:
```
npm ci --fetch-retries 5 --fetch-retry-mintimeout 2000   || (sleep 5 && npm ci)
```

**How it gets automated.** A registry 503 has a recognizable transient signature, and the safe response is to retry the request with backoff. A self-healing CI pipeline detects the registry failure, retries package resolution, and only escalates if the package is genuinely unavailable, distinguishing a momentary backend blip from a real missing-package error.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-npm-registry-503

### Self-Healing CI: Auto-Retrying a Yarn Network Timeout
<!-- slug: self-healing-yarn-network-timeout -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-yarn-network-timeout

**The problem.** A `yarn install` fails with a network timeout while fetching a package tarball or metadata. The package and version exist and the lockfile is valid; one of many fetches hit a transient network problem. A human re-runs the job and the install completes cleanly.

Typical symptom:
```
error An unexpected error occurred: "https://registry.yarnpkg.com/... ESOCKETTIMEDOUT".
info Visit https://yarnpkg.com/en/docs/cli/install for documentation.
```

**Why it happens.** Yarn fetches each package over its own request, so the more dependencies a project has, the more transfers can hit a brief network blip and time out even though every package is present and intact at the source.

It is transport flakiness, not a dependency error: the lockfile is correct and the same install completes once the failed fetches are retried.

**The manual fix**

Manual mitigations for a Yarn network timeout:

1. Re-run the job to retry the install.
2. Raise Yarn’s network timeout (`--network-timeout`) and rely on its retry behavior.
3. Cache Yarn’s cache folder between runs and consider a registry mirror.

Manual retry:
```
yarn install --frozen-lockfile --network-timeout 120000   || (sleep 5 && yarn install --frozen-lockfile)
```

**How it gets automated.** A Yarn network timeout carries a recognizable transient signature -- a timeout on a fetch, not a missing-package error -- and the safe response is to retry the install. A self-healing CI pipeline detects the failure, retries package resolution, and only escalates if a package is genuinely unavailable, distinguishing a slow registry moment from a real dependency problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-yarn-network-timeout

### Self-Healing CI: Recovering a Failed Homebrew Bottle Download
<!-- slug: self-healing-brew-bottle-download -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-brew-bottle-download

**The problem.** A `brew install` fails while downloading a precompiled bottle -- a timeout, reset, or partial transfer. The formula and version are valid; the bottle fetch hit a transient network problem. A human re-runs the job and the bottle installs cleanly.

Typical symptom:
```
Error: Failed to download resource "foo"
curl: (56) Recv failure: Connection reset by peer (downloading bottle)
```

**Why it happens.** Homebrew installs precompiled bottles by downloading binary archives over HTTP, and a single binary transfer is more exposed to a brief network blip or a momentary 5xx than a small request would be.

It is a transient fetch failure, not a formula problem: the formula is valid and the same bottle downloads once the fetch is retried.

**The manual fix**

Manual mitigations for a brew bottle download:

1. Re-run the job to retry the install.
2. Cache the Homebrew downloads/cache directory between runs.
3. Set `HOMEBREW_NO_AUTO_UPDATE` to avoid unrelated update fetches during install.

Manual retry:
```
brew install foo   || (sleep 5 && brew install foo)
```

**How it gets automated.** A failed bottle download has a recognizable transient signature -- a timeout, reset, or 5xx on a binary fetch -- and the safe response is to retry, ideally from a cache. A self-healing CI pipeline detects the download failure, retries the install, and only escalates if the bottle is genuinely unavailable, distinguishing a blip from a real formula or availability problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-brew-bottle-download

### Self-Healing CI: Auto-Retrying a Failed apk Fetch
<!-- slug: self-healing-apk-fetch-fails -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-apk-fetch-fails

**The problem.** An `apk add` fails because fetching a package or the index from an Alpine mirror timed out or returned an error. The package exists; the chosen mirror was briefly slow, out of sync, or unreachable. A human re-runs (often after `apk update`) and the package installs cleanly.

Typical symptom:
```
fetch https://dl-cdn.alpinelinux.org/alpine/v3.20/main/x86_64/APKINDEX.tar.gz
ERROR: ... temporary error (try again later)
```

**Why it happens.** apk fetches its index and packages from mirror infrastructure that can be briefly slow, out of sync, or unreachable, so a fetch can fail even though the package is available once a consistent index is pulled.

It is transient and self-correcting: refreshing the index and retrying, ideally onto a healthy mirror, makes the same install succeed with no change to the package.

**The manual fix**

Manual mitigations for an apk fetch failure:

1. Re-run `apk update` to refresh the index, then retry the install.
2. Point at a reliable mirror or internal cache to reduce dependence on the public CDN.
3. Wrap the install in a bounded retry loop.

Manual retry:
```
apk update && apk add --no-cache foo   || (sleep 5 && apk update && apk add --no-cache foo)
```

**How it gets automated.** An apk fetch failure has a recognizable transient signature -- a timeout or temporary error on a mirror request -- and the remedy is well-defined: refresh the index and retry. A self-healing CI pipeline detects the fetch failure, refreshes metadata, retries the install, and only escalates if the package is genuinely missing rather than a mirror being briefly out of sync.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-apk-fetch-fails

### Self-Healing CI: Recovering a conda Solve Network Blip
<!-- slug: self-healing-conda-solve-network-blip -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-conda-solve-network-blip

**The problem.** A `conda env create` / `conda install` fails because fetching channel metadata (repodata) or a package timed out or reset during the solve. The environment spec is valid; the metadata fetch hit a transient network problem. A human re-runs and the solve completes cleanly.

Typical symptom:
```
CondaHTTPError: HTTP 000 CONNECTION FAILED for url <https://conda.anaconda.org/.../repodata.json>
Elapsed: - An HTTP error occurred when trying to retrieve this URL.
```

**Why it happens.** Solving an environment downloads channel metadata and packages over the network, and these fetches -- repodata especially -- can be sizeable, so a brief network blip during the solve fails it even though the environment is solvable and the packages exist.

It is transport flakiness, not an unsolvable spec: the same environment solves once the metadata fetch is retried or served from a warm cache.

**The manual fix**

Manual mitigations for a conda solve blip:

1. Re-run the job to retry the solve.
2. Cache the conda package cache and `pkgs` directory between runs.
3. Use a faster solver and a reliable channel mirror to shrink and stabilize the fetch.

Manual retry:
```
conda env create -f environment.yml   || (sleep 5 && conda env create -f environment.yml)
```

**How it gets automated.** A conda solve network failure has a recognizable transient signature -- a connection error on a metadata or package fetch, not an unsatisfiable-dependencies error -- and the safe response is to retry the solve. A self-healing CI pipeline detects the fetch failure, retries environment resolution, and only escalates if the channel is genuinely unreachable or the spec is truly unsolvable.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-conda-solve-network-blip

### Self-Healing CI: Recovering When Homebrew Analytics Calls Are Blocked
<!-- slug: self-healing-brew-analytics-blocked -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-brew-analytics-blocked

**The problem.** A `brew` step stalls or errors because a non-essential analytics/telemetry network call was blocked or timed out in a restricted CI network. The formula and install are fine; only the optional analytics request failed. A human disables analytics or re-runs and the install completes unchanged.

Typical symptom:
```
# brew stalls reaching the analytics endpoint, or:
curl: (28) Failed to connect ... Timeout was reached (analytics ping)
```

**Why it happens.** Some tools make optional telemetry/analytics calls during normal operation, and in a restricted CI network those calls can be blocked or time out, stalling or erroring a step even though the actual install work needs none of them.

It is a non-essential network blip, not a build dependency: the install does not need the analytics call, so disabling it or letting it fail fast lets the real work proceed unchanged.

**The manual fix**

Manual mitigations for blocked analytics calls:

1. Disable analytics/telemetry for the tool (e.g. `HOMEBREW_NO_ANALYTICS=1`).
2. Re-run the job so the optional call does not block the real install.
3. Allowlist or stub the endpoint if the tool insists on contacting it.

Manual fix:
```
export HOMEBREW_NO_ANALYTICS=1
export HOMEBREW_NO_AUTO_UPDATE=1
brew install foo
```

**How it gets automated.** A blocked optional-analytics call has a recognizable signature -- a stalled or failed non-essential request rather than a failure of the install itself -- and the safe response is to skip it and proceed. A self-healing CI pipeline distinguishes a non-essential telemetry blip from a real install failure, lets the build proceed past the optional call, and only surfaces a problem if the actual install work fails.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-brew-analytics-blocked

### Self-Healing CI: Recovering a Failed geckodriver Download
<!-- slug: self-healing-geckodriver-download -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-geckodriver-download

**The problem.** A Firefox-test setup step fails while downloading geckodriver -- a timeout, reset, or 5xx fetching the release asset. The version is valid and the asset exists; the download hit a transient network problem. A human re-runs the setup and geckodriver installs cleanly.

Typical symptom:
```
Error: failed to download geckodriver: server returned 503
read ECONNRESET (downloading geckodriver release asset)
```

**Why it happens.** geckodriver is downloaded as a release asset over HTTP, and a single binary transfer is exposed to a brief network blip or a momentary 5xx more than a small request would be.

It is a transient fetch failure, not a setup problem: the version is valid and the same asset downloads once the fetch is retried or pulled from a cache.

**The manual fix**

Manual mitigations for a geckodriver download:

1. Re-run the job to retry the download.
2. Cache the resolved geckodriver between runs so it is not re-fetched each time.
3. Use a driver manager that retries downloads, or mirror the asset internally.

Manual retry:
```
npx @puppeteer/browsers install geckodriver   || (sleep 5 && npx @puppeteer/browsers install geckodriver)
```

**How it gets automated.** A failed geckodriver download has a recognizable transient signature -- a timeout, reset, or 5xx on an asset fetch -- and the safe response is to retry, ideally from a cache. A self-healing CI pipeline detects the download failure, retries the install, and only escalates if the asset is genuinely unavailable, distinguishing a blip from a real version or availability problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-geckodriver-download

### Self-Healing CI: Recovering a Failed Node Prebuilt Binary Download
<!-- slug: self-healing-node-prebuilt-binary-download -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-node-prebuilt-binary-download

**The problem.** An `npm install` fails because a native module could not download its prebuilt binary (e.g. via node-pre-gyp/prebuild) -- a timeout, reset, or 5xx fetching the platform asset. The module and version are valid; the binary fetch hit a transient network problem. A human re-runs and the binary downloads cleanly.

Typical symptom:
```
node-pre-gyp WARN Tried to download(503): https://.../binding.node
prebuild-install warn install Request timed out
```

**Why it happens.** Native modules download a precompiled binary for the platform during install rather than compiling from source, and that binary fetch is a network transfer exposed to a brief blip or a momentary 5xx like any other download.

It is a transient fetch failure, not a module problem: the version is valid and the same binary downloads once the fetch is retried (or the module falls back to building from source).

**The manual fix**

Manual mitigations for a prebuilt binary download:

1. Re-run the install to retry the binary download.
2. Cache node_modules / the prebuild cache between runs.
3. Allow a source-build fallback by ensuring a compiler toolchain is present.

Manual retry:
```
npm ci   || (sleep 5 && npm ci)
```

**How it gets automated.** A failed prebuilt-binary download has a recognizable transient signature -- a timeout or 5xx on an asset fetch -- and the safe response is to retry, with a source build as a fallback. A self-healing CI pipeline detects the download failure, retries the install, and only escalates if the binary is genuinely unavailable and cannot be built, distinguishing a blip from a real availability problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-node-prebuilt-binary-download

### Self-Healing CI: Auto-Retrying an Electron Download Timeout
<!-- slug: self-healing-electron-download-timeout -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-electron-download-timeout

**The problem.** An `npm install` fails because Electron timed out downloading its prebuilt binary archive. The version is valid and the asset exists; the large fetch hit a transient network problem. A human re-runs and Electron installs cleanly.

Typical symptom:
```
RequestError: Error: read ECONNRESET (downloading electron-v.../electron-...zip)
Electron failed to install correctly, please delete node_modules/electron and try installing again
```

**Why it happens.** Electron downloads a large prebuilt binary archive during install, and a single big transfer is more exposed to a brief network blip or a momentary 5xx than a small request would be.

It is a transient fetch failure, not an install problem: the version is valid and the same archive downloads once the fetch is retried or served from a warmed cache.

**The manual fix**

Manual mitigations for an Electron download timeout:

1. Re-run the install to retry the download.
2. Cache the Electron download cache (`ELECTRON_CACHE`) between runs.
3. Point `ELECTRON_MIRROR` at an internal mirror to stabilize the fetch.

Manual retry:
```
npm ci   || (rm -rf node_modules/electron && sleep 5 && npm ci)
```

**How it gets automated.** An Electron download timeout has a recognizable transient signature -- a timeout or reset on a large fetch -- and the safe response is to retry, ideally from a cache. A self-healing CI pipeline detects the download failure, retries the install, and only escalates if the binary is genuinely unavailable across retries, distinguishing a blip from a real version or availability problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-electron-download-timeout

### Self-Healing CI: Recovering When a TLS Cert Chain Is Temporarily Unavailable
<!-- slug: self-healing-tls-cert-chain-unavailable -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-tls-cert-chain-unavailable

**The problem.** A request fails TLS verification because part of the certificate chain (an intermediate fetched via AIA) or a revocation responder (OCSP/CRL) was temporarily unreachable. The certificate is valid and not revoked; a momentary blip prevented the chain or revocation check from completing. A human re-runs and the handshake verifies cleanly.

Typical symptom:
```
SSL certificate problem: unable to get local issuer certificate
OCSP responder timed out; revocation status unknown
```

**Why it happens.** Completing a TLS verification can require fetching an intermediate certificate or contacting a revocation responder over the network, so if that responder or intermediate source is briefly unreachable, verification can fail even though the certificate itself is valid and unrevoked.

It is a transient availability blip in the verification path, not an invalid certificate: the same handshake verifies once the chain/revocation fetch is retried and succeeds.

**The manual fix**

Manual mitigations for a temporarily-unavailable chain:

1. Re-run the job to retry the request and verification.
2. Bundle the full chain (include intermediates) so AIA fetching is not required.
3. Add retry-with-backoff around requests sensitive to revocation/intermediate fetches.

**How it gets automated.** A temporarily-unavailable chain or responder has a recognizable transient signature -- a fetch/timeout failure in the verification path rather than an explicitly invalid or revoked certificate -- and the safe response is to retry. A self-healing CI pipeline detects the verification failure, retries with backoff, and only escalates if verification keeps failing, which is the real signal of a genuinely invalid certificate rather than a momentary chain blip.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-tls-cert-chain-unavailable

### Self-Healing CI: Auto-Retrying an S3 Artifact 503
<!-- slug: self-healing-s3-artifact-503 -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-s3-artifact-503

**The problem.** An artifact upload or download fails because S3 returned a 503 (often `SlowDown`) under a burst of requests. The build and the object are fine; the request was briefly throttled. A human re-runs and the transfer completes unchanged.

Typical symptom:
```
An error occurred (503) when calling the PutObject operation (reached max retries: 4): SlowDown
Please reduce your request rate.
```

**Why it happens.** Object storage throttles bursts of requests to a prefix with a 503/SlowDown, so a job that transfers many objects quickly -- or shares a prefix with other automation -- can briefly exceed the rate even though every request is valid.

The throttle clears as the request rate falls, so a 503 now succeeds once the call is retried with backoff, with no change to the artifact.

**The manual fix**

Manual mitigations for an S3 503:

1. Re-run the job to retry the transfer.
2. Add exponential backoff with jitter and rely on the SDK’s adaptive retry mode.
3. Spread objects across prefixes and reduce concurrency to stay under the throttle.

**How it gets automated.** An S3 503/SlowDown carries an unmistakable transient signature and a safe default action: back off and retry. A self-healing CI pipeline recognizes the throttle, waits with backoff, retries the transfer, and only escalates if the operation keeps failing after the rate should have eased, distinguishing a throttle from a genuine storage or permissions error.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-s3-artifact-503

### Self-Healing CI: Recovering a Retracted GCS Resumable Upload
<!-- slug: self-healing-gcs-upload-retraction -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-gcs-upload-retraction

**The problem.** An upload to Google Cloud Storage fails because a resumable session was retracted or had to restart -- a 503/5xx or a connection reset asked the client to re-initiate. The object data is fine; the transfer hit a transient backend or network problem. A human re-runs and the upload completes unchanged.

Typical symptom:
```
ServiceException: 503 Backend Error (resumable upload); upload must be restarted
ResumableUploadAbortException: Upload complete with ... but server reported a different state
```

**Why it happens.** A resumable upload negotiates a session and streams data, and a backend 5xx or a dropped connection can force that session to be retracted and re-initiated, so a single transfer can fail mid-flight even though the data and destination are valid.

It is a transient backend/transport blip, not a build problem: re-initiating or resuming the session uploads the same object successfully.

**The manual fix**

Manual mitigations for a GCS upload retraction:

1. Re-run the job to re-initiate the upload.
2. Rely on the client library’s resumable-upload retry/backoff for large objects.
3. Reduce concurrency and add jitter when uploading many objects at once.

**How it gets automated.** A retracted resumable upload has a recognizable transient signature -- a 5xx or session restart rather than a permissions or data error -- and the safe response is to re-initiate or resume and retry. A self-healing CI pipeline detects the upload failure, retries the transfer with backoff, and only escalates if the upload keeps failing, distinguishing a backend blip from a genuine storage problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-gcs-upload-retraction

### Self-Healing CI: Auto-Retrying an Azure Blob Storage Throttle
<!-- slug: self-healing-azure-blob-throttle -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-azure-blob-throttle

**The problem.** An artifact transfer to/from Azure Blob Storage fails because the service returned a 503 `ServerBusy` (or timed out) under load. The build and the blob are fine; the request was briefly throttled. A human re-runs and the transfer completes unchanged.

Typical symptom:
```
Status 503: The server is busy. ErrorCode: ServerBusy
RequestId: ... (retry the request after a short delay)
```

**Why it happens.** Azure Storage throttles requests with a 503 ServerBusy when a partition or account briefly exceeds its target request rate, so a burst of artifact transfers can be throttled even though every request is valid.

The throttle clears as the request rate falls back under target, so a ServerBusy now succeeds once the call is retried with backoff, with no change to the blob.

**The manual fix**

Manual mitigations for an Azure Blob throttle:

1. Re-run the job to retry the transfer.
2. Add exponential backoff with jitter and rely on the SDK’s built-in retry policy.
3. Reduce concurrency and spread load to stay under the request-rate target.

**How it gets automated.** An Azure ServerBusy throttle carries an unmistakable transient signature and a safe default action: back off and retry. A self-healing CI pipeline recognizes the throttle, waits with backoff, retries the transfer, and only escalates if the operation keeps failing after the rate should have eased, distinguishing a throttle from a genuine storage or permissions error.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-azure-blob-throttle

### Self-Healing CI: Recovering an ECR Token Expiry Mid-Push
<!-- slug: self-healing-ecr-token-expiry-mid-push -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-ecr-token-expiry-mid-push

**The problem.** A `docker push` to ECR fails with `unauthorized` partway through because the ECR auth token expired during a long push of large layers. The IAM credentials are valid; the short-lived token aged out mid-transfer. A human re-authenticates to ECR and re-runs the push and it completes unchanged.

Typical symptom:
```
denied: Your authorization token has expired. Reauthenticate and try again.
error parsing HTTP 401 response body (pushing layer sha256:...)
```

**Why it happens.** ECR issues a short-lived authorization token from a login step, and a push of large layers can take long enough that the token expires before the transfer finishes, producing a 401 mid-push purely because of timing.

It is a token-lifetime issue, not a permissions problem: the IAM credentials still grant access, and re-authenticating to get a fresh token lets the same push complete (resuming already-pushed layers).

**The manual fix**

The manual fix is to re-authenticate and retry:

1. Re-run `aws ecr get-login-password | docker login` immediately before (or again during) the push.
2. Move the ECR login as close as possible to the push step on long jobs.
3. Re-run the push so a fresh token is issued -- already-pushed layers are reused.

Manual fix:
```
aws ecr get-login-password --region "${REGION}"   | docker login --username AWS --password-stdin "${ECR_HOST}"
docker push "${IMAGE}"
```

**How it gets automated.** A token expiry mid-push has a recognizable signature -- a 401 on credentials that are valid -- and a well-defined remedy: refresh the token and retry. A self-healing CI pipeline detects the auth-expiry condition, re-authenticates, retries the push (resuming completed layers), and only escalates if the credentials are genuinely rejected, distinguishing an expired token from a real permissions problem.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-ecr-token-expiry-mid-push

### Self-Healing CI: Recovering a DNS Rebind During Deploy
<!-- slug: self-healing-dns-rebind-during-deploy -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-dns-rebind-during-deploy

**The problem.** A deploy step fails because a hostname resolved to a stale or changing address during a cutover -- a record was being updated, or a cached entry pointed at an endpoint that was draining. The intended target is correct; DNS was briefly in flux. A human re-runs after propagation and the deploy reaches the right endpoint unchanged.

Typical symptom:
```
dial tcp: lookup api.example.com: no such host
connect to old endpoint failed (record was being updated mid-deploy)
```

**Why it happens.** During a deploy that changes a DNS record, resolvers and caches converge on the new value over a short window, so a lookup in that window can return a stale address or briefly fail even though the intended target is correct.

It is a propagation/caching blip, not a wrong target: once DNS settles, re-resolving the name reaches the correct endpoint, so a retry succeeds.

**The manual fix**

Manual mitigations for a DNS rebind during deploy:

1. Re-run the step after a short wait so DNS converges.
2. Use low TTLs during cutovers and add retry-with-re-resolution around the affected calls.
3. Drain old endpoints gracefully so in-flight traffic to the old address still succeeds.

**How it gets automated.** A DNS rebind during deploy has a recognizable transient signature -- a resolution failure or a stale address during a cutover rather than a permanently wrong target -- and the safe response is to re-resolve and retry. A self-healing CI pipeline detects the resolution/connect failure, retries after DNS converges, and only escalates if the name stays unresolvable or wrong, distinguishing a propagation blip from a real misconfiguration.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-dns-rebind-during-deploy

### Self-Healing CI: Recovering a CDN Cold Cache 504
<!-- slug: self-healing-cdn-cold-cache-504 -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-cdn-cold-cache-504

**The problem.** A post-deploy check fails with a 504 Gateway Timeout from the CDN because the requested path was not cached and the edge’s origin fetch was slow on the first hit. The asset and origin are fine; the cold-cache fetch took too long once. A human re-runs and, with the object now warm at the edge, the request returns 200 unchanged.

Typical symptom:
```
HTTP/1.1 504 Gateway Timeout
# first request to an uncached path; edge origin-fetch timed out, then warms the cache
```

**Why it happens.** On a cache miss the CDN edge fetches the object from origin before serving it, and that first cold fetch can be slow enough to time out as a 504, even though the asset and origin are healthy and every subsequent request is served fast from the warm edge.

It is a cold-cache origin-fetch blip, not a broken asset: once the edge has the object cached, the same request succeeds, so a retry returns 200.

**The manual fix**

Manual mitigations for a cold-cache 504:

1. Re-run the check after the edge has warmed the object.
2. Pre-warm critical paths after deploy so the first real request is not a cold miss.
3. Add retry-with-backoff around post-deploy checks that hit the CDN.

**How it gets automated.** A cold-cache 504 is distinguishable from a real origin outage by whether the request recovers once the edge warms the object. A self-healing CI pipeline detects the gateway-timeout-on-cold-cache condition, retries after the edge warms, and only escalates if the request keeps timing out, which is the real signal of a genuine origin problem rather than a cold fetch.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-cdn-cold-cache-504

### Self-Healing CI: Recovering a Message Queue Connection Drop
<!-- slug: self-healing-message-queue-connection-drop -->
Area: self-healing-ci · class: network · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-message-queue-connection-drop

**The problem.** A step that publishes to or consumes from a message queue (AMQP, Kafka, etc.) fails because the broker connection dropped -- a reset, a heartbeat miss, or a brief rebalance. The broker and credentials are fine; the connection was severed transiently. A human re-runs and the step reconnects and completes unchanged.

Typical symptom:
```
Connection reset by peer (broker heartbeat missed)
kafka: client has run out of available brokers to talk to (rebalance in progress)
```

**Why it happens.** A message-queue client holds a long-lived connection to the broker, and a brief network interruption, a heartbeat miss, or a broker rebalance/restart can sever it mid-operation even though the broker is healthy and the credentials are valid.

It is transport flakiness, not a broker outage: the broker is up and the same publish/consume succeeds once the client reconnects and retries.

**The manual fix**

Manual mitigations for a queue connection drop:

1. Re-run the step to re-establish the connection.
2. Enable automatic reconnection and retry-with-backoff in the client.
3. Make publishes idempotent and consumers resumable so a reconnect is safe.

**How it gets automated.** A dropped broker connection has a recognizable transient signature -- a reset or rebalance rather than an auth or routing error -- and the safe response is to reconnect and retry. A self-healing CI pipeline detects the connection drop, retries with backoff after reconnecting, and only escalates if the broker is genuinely unreachable, distinguishing a momentary drop from a real broker outage.

> **Self-healable (network).** This failure is a momentary network/registry blip, not a build bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-message-queue-connection-drop

## Missing tools & setup gaps

### Self-Healing CI: Auto-Installing a Missing Compiler / Build Tool
<!-- slug: self-heal-missing-compiler-toolchain -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-missing-compiler-toolchain

**The problem.** A step that compiles a native extension fails with `gcc: command not found`, `error: command "cc" failed`, or a missing C/C++ toolchain. The source is fine; the runner simply lacks a compiler. A human installs the build toolchain and the build passes unchanged.

Typical symptom:
```
error: command 'gcc' failed: No such file or directory
# or
error: linker `cc` not found ... is a compiler installed?
```

**Why it happens.** Many packages ship source that must be compiled on install (native Python/Ruby/Node extensions, Rust crates linking C). That step needs a C/C++ compiler and linker, which a minimal runner image does not include by default.

The gap is deterministic, it fails every run until a compiler is present, but it is a mechanical setup gap, not a defect in your code.

**The manual fix**

The manual fix is to install the toolchain, then make it permanent:

1. Install a C/C++ build toolchain (e.g. `build-essential` on Debian/Ubuntu, `gcc`/`make` on RHEL-family).
2. Re-run the step so the native build can compile.
3. Add the toolchain to your workflow or runner image so future runs already have it.

Manual fix:
```
sudo apt-get update && sudo apt-get install -y build-essential
# RHEL-family: sudo dnf groupinstall -y "Development Tools"
```

**How it gets automated.** Because the missing tool is named in the error and the remedy is a well-scoped install from a known-safe set, this can be automated safely. A self-healing CI pipeline installs the missing compiler/toolchain, retries the step, and can propose a durable change to your setup so the gap is closed for good, turning a recurring native-build failure into a one-time, permanent fix.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-missing-compiler-toolchain

### Self-Healing CI: Recovering a Docker Daemon Not Ready at Start
<!-- slug: self-heal-docker-daemon-not-ready -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-docker-daemon-not-ready

**The problem.** The first `docker` command in a job fails with `Cannot connect to the Docker daemon`. Docker is installed and configured; the job simply started talking to the daemon before it finished coming up. A human re-runs the job, or adds a short readiness wait, and it connects cleanly.

Typical symptom:
```
Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?
```

**Why it happens.** On a freshly started runner, the Docker daemon takes a moment to initialize its socket and become ready to accept connections. A job that issues a docker command in that first instant races the daemon’s startup and gets a connection error.

It is a pure timing race, not a misconfiguration: the same command succeeds a second later once the daemon is listening, with no change to the job.

**The manual fix**

The manual fix is to wait for the daemon to be ready before the first command:

1. Re-run the job (by the retry, the daemon is usually up).
2. Add a short readiness loop that polls `docker info` until it succeeds before the first real docker command.
3. Ensure the runner image starts the Docker service early in boot.

Manual readiness wait:
```
for i in $(seq 1 30); do docker info >/dev/null 2>&1 && break; sleep 1; done
docker build .
```

**How it gets automated.** A "daemon not ready" error at job start has a clear startup-race signature, and the safe response is to wait briefly and retry. A self-healing CI pipeline detects the daemon-unavailable condition, waits for readiness, retries the step, and only escalates if the daemon never comes up, which is the real signal of a broken runner rather than a startup race.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-docker-daemon-not-ready

### Self-Healing CI: Missing System Packages and Setup Gaps
<!-- slug: self-heal-missing-system-package -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-missing-system-package

**The problem.** A step fails with `command not found` or a missing shared library. The code is fine; the runner just does not have a required tool or `-dev` package installed. A human adds an install step and the build passes.

Typical symptom:
```
./build.sh: line 12: cmake: command not found
# or
error while loading shared libraries: libGL.so.1: cannot open shared object file
```

**Why it happens.** Builds often assume tools that are present locally but absent on a clean runner. Native extensions in particular need `-dev` headers and shared libraries that are not installed by default.

The gap is deterministic, it fails every time until the dependency is provided, but it is mechanical, not a bug in your code.

**The manual fix**

The manual fix is to install the missing dependency, then make it permanent:

1. Identify the missing command or library from the error.
2. Install it (e.g. `apt-get install -y <package>`).
3. Add the install to your workflow or runner image so future runs have it.

Manual fix:
```
sudo apt-get update && sudo apt-get install -y cmake libgl1
```

**How it gets automated.** Because the missing piece is named in the error and the remedy is a well-scoped install, this can be automated safely from a curated allowlist of known-safe packages. A self-healing pipeline installs the missing dependency, retries the step, and can propose a durable change to your setup so the gap is closed for good, turning a recurring red build into a one-time, permanent fix.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-missing-system-package

### Self-Healing CI: Recovering When a Database Service Container Is Slow to Accept Connections
<!-- slug: self-healing-db-service-container-slow -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-db-service-container-slow

**The problem.** A job that uses a database service container fails with `connection refused` because the test step started before the database finished initializing and opened its port. The credentials and config are correct; the job simply raced the container’s startup. A human adds a readiness wait or re-runs and it connects cleanly.

Typical symptom:
```
psql: error: connection to server at "localhost", port 5432 failed: Connection refused
# or
Error: connect ECONNREFUSED 127.0.0.1:3306
```

**Why it happens.** A database container reports "started" when its process launches, but it needs additional time to initialize storage, run migrations, and begin listening. A test that connects in that window gets a connection refused even though the service comes up moments later.

It is a pure startup race, not a misconfiguration: the same connection succeeds once the database is actually accepting connections, with no change to the job.

**The manual fix**

The manual fix is to wait for readiness before the first query:

1. Add a healthcheck/readiness loop that polls the database until it accepts connections.
2. Use the service’s wait-for-ready tooling (e.g. pg_isready, mysqladmin ping) before running tests.
3. Re-run the job -- by the retry the container is usually ready.

Manual readiness wait:
```
for i in $(seq 1 30); do pg_isready -h localhost -p 5432 && break; sleep 1; done
```

**How it gets automated.** A "service not ready" failure at job start has a clear readiness-race signature, and the safe response is to wait for the dependency to come up and retry. A self-healing CI pipeline detects the connection-refused-at-startup condition, waits for the service to become ready, retries the step, and only escalates if the service never comes up, which is the real signal of a broken container rather than a slow start.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-db-service-container-slow

### Self-Healing CI: Recovering "Address Already in Use" Port Races
<!-- slug: self-healing-port-briefly-in-use -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-port-briefly-in-use

**The problem.** A step that starts a server or test harness fails with `EADDRINUSE` / `address already in use`. No other service truly wants that port; a prior process from the same job was still releasing it, or two steps raced to bind. A human re-runs the job, or waits a moment, and the bind succeeds unchanged.

Typical symptom:
```
Error: listen EADDRINUSE: address already in use :::3000
# or
bind: address already in use
```

**Why it happens.** A socket can linger briefly in a closing state after the previous owner exits, so a new process binding the same port a moment later is transiently refused even though the port is about to be free.

It is a timing race, not a real conflict: a short wait or a retry lets the previous socket fully release, and the same bind then succeeds with no change to the job.

**The manual fix**

Manual handling for a port race:

1. Re-run the job so the port has time to release.
2. Add a short retry loop around the bind, or wait for the port to be free before starting.
3. Use an ephemeral/dynamic port instead of a fixed one where possible.

**How it gets automated.** An "address already in use" at startup has a recognizable transient signature, and the safe response is to wait briefly and retry the bind. A self-healing CI pipeline detects the port-race condition, retries once the socket releases, and only escalates if the port stays occupied, which is the real signal of a genuine conflict rather than a release lag.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-port-briefly-in-use

### Self-Healing CI: Recovering a Kubernetes Rollout That Is Briefly Not Ready
<!-- slug: self-healing-k8s-rollout-not-ready -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-k8s-rollout-not-ready

**The problem.** A deploy step fails because `kubectl rollout status` (or an equivalent readiness check) timed out before the new pods became ready. The manifests are valid and the image is fine; image pulls, readiness probes, or scheduling simply took longer than the deadline on this run. A human re-runs the deploy or extends the wait and the rollout completes unchanged.

Typical symptom:
```
error: deployment "api" exceeded its progress deadline
# or
Waiting for deployment rollout to finish: 2 of 3 updated replicas are available...
```

**Why it happens.** A rollout becomes ready only after new pods are scheduled, images are pulled, and readiness probes pass. Slow image pulls, brief node pressure, or a probe that needs a few extra seconds can push readiness just past the deploy step’s deadline even though the rollout is healthy and converging.

The same rollout reaches ready shortly after, so a deadline crossed by a small margin is a transient timing miss, not a failed deployment.

**The manual fix**

Manual handling for a not-yet-ready rollout:

1. Re-run the deploy or re-check rollout status -- it has usually converged.
2. Increase the readiness/progress-deadline timeout to absorb normal variance.
3. Tune readiness probes and resource requests so pods become ready faster and more predictably.

Manual wait:
```
kubectl rollout status deploy/api --timeout=300s
```

**How it gets automated.** A "rollout not ready in time" failure is distinguishable from a real rollout failure by whether the deployment converges shortly after the deadline. A self-healing CI pipeline detects the readiness timeout, waits for the rollout to finish converging and re-checks, and only escalates if the rollout genuinely fails to progress, which is the real signal of a bad deploy rather than a slow one.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-k8s-rollout-not-ready

### Self-Healing CI: Recovering a Failed Gradle Distribution Download
<!-- slug: self-healing-gradle-distribution-download -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-gradle-distribution-download

**The problem.** A Gradle build fails before any task runs because the wrapper could not download the Gradle distribution -- a timeout, reset, or partial transfer. The distribution URL is valid and the version exists; the large fetch hit a transient network problem. A human re-runs the job and the wrapper provisions cleanly.

Typical symptom:
```
Exception in thread "main" java.net.SocketTimeoutException: Read timed out
  while downloading https://services.gradle.org/distributions/gradle-8.7-bin.zip
```

**Why it happens.** The Gradle wrapper provisions the toolchain by downloading a sizeable distribution archive on first use, and a single large transfer is more exposed to a brief network blip or a momentary 5xx than a small request would be.

It is a setup-time fetch failure, not a build problem: the wrapper config and version are correct, and the same distribution provisions once the download is retried or served from a cache.

**The manual fix**

Manual mitigations for a Gradle distribution download:

1. Re-run the job to retry the wrapper download.
2. Cache the Gradle distribution and `~/.gradle` between runs so it is not re-downloaded each time.
3. Point the wrapper at an internal mirror of the distribution to reduce dependence on the public host.

Manual retry:
```
./gradlew --no-daemon build   || (sleep 5 && ./gradlew --no-daemon build)
```

**How it gets automated.** A failed distribution download has a recognizable transient signature -- a timeout or partial transfer on a large fetch at setup -- and the safe response is to retry, ideally from a cache. A self-healing CI pipeline detects the provisioning failure, retries the download, and only escalates if the distribution is genuinely unreachable across retries, distinguishing a blip from a real version or availability problem.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-gradle-distribution-download

### Self-Healing CI: Recovering an apt GPG Keyserver Timeout
<!-- slug: self-healing-apt-gpg-keyserver-timeout -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-apt-gpg-keyserver-timeout

**The problem.** A repository setup step fails because importing a GPG signing key from a keyserver timed out. The key and the repository are valid; the keyserver was briefly slow or unreachable. A human re-runs the import -- often against a different keyserver -- and it succeeds, after which apt can verify the repo.

Typical symptom:
```
gpg: keyserver receive failed: Connection timed out
gpg: keyserver receive failed: No data (recv-keys ...)
```

**Why it happens.** Importing a signing key contacts a public keyserver over the network, and keyservers are frequently slow or briefly unreachable, so a single import can time out even though the key exists and the repository is correctly configured.

It is a keyserver reachability blip, not a configuration error: the same key imports once the request is retried or directed at a healthier keyserver.

**The manual fix**

Manual mitigations for a keyserver timeout:

1. Re-run the import, optionally against a different keyserver.
2. Pin the key to a local file fetched over HTTPS instead of relying on a keyserver.
3. Wrap the key import in a bounded retry loop.

Manual retry:
```
for ks in keyserver.ubuntu.com keys.openpgp.org; do   gpg --keyserver "$ks" --recv-keys "${KEYID}" && break; sleep 3; done
```

**How it gets automated.** A keyserver timeout has a recognizable reachability-blip signature, and the safe response is to retry, potentially against an alternate keyserver. A self-healing CI pipeline detects the import failure, retries the key fetch, and only escalates if the key is genuinely unobtainable, distinguishing a slow keyserver from a real configuration problem.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-apt-gpg-keyserver-timeout

### Self-Healing CI: Recovering a ChromeDriver Download Version Mismatch
<!-- slug: self-healing-chromedriver-version-mismatch -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-chromedriver-version-mismatch

**The problem.** A browser-test setup step fails because ChromeDriver could not download a build matching the installed Chrome, or the download itself failed. Compatible versions exist; the resolution/download hit a transient blip. A human re-runs the setup -- re-resolving the matching driver -- and it installs cleanly.

Typical symptom:
```
Error: Could not download ChromeDriver for Chrome version 126.0...
This version of ChromeDriver only supports Chrome version XXX (download failed)
```

**Why it happens.** ChromeDriver setup resolves the matching driver build for the installed Chrome and downloads it over the network, so a momentary resolution blip or a failed download can surface as a mismatch even though a compatible driver is available.

It is a setup-time download/resolution race, not a permanent incompatibility: re-resolving and re-downloading the matching driver makes the same setup succeed.

**The manual fix**

Manual mitigations for a ChromeDriver mismatch:

1. Re-run the setup so it re-resolves and re-downloads the matching driver.
2. Use an auto-matching driver manager and cache the resolved driver between runs.
3. Pin Chrome and ChromeDriver to known-compatible versions to remove resolution variance.

Manual retry:
```
npx @puppeteer/browsers install chromedriver@stable   || (sleep 5 && npx @puppeteer/browsers install chromedriver@stable)
```

**How it gets automated.** A failed driver resolution/download has a recognizable transient signature when a compatible driver does exist, and the safe response is to re-resolve and retry. A self-healing CI pipeline detects the setup failure, retries driver resolution and download, and only escalates if no compatible driver is genuinely available, distinguishing a download blip from a real version incompatibility.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-chromedriver-version-mismatch

### Self-Healing CI: Recovering a Playwright Host Validation Failure
<!-- slug: self-healing-playwright-host-validation -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-playwright-host-validation

**The problem.** A Playwright setup step fails during host validation / `install-deps` because installing required system libraries (or fetching their package metadata) hit a transient error. The host is supported and the libraries exist; a package-fetch blip interrupted the install. A human re-runs and the dependencies install cleanly.

Typical symptom:
```
Host system is missing dependencies to run browsers.
Failed to install browser dependencies (apt-get returned a transient error)
```

**Why it happens.** Playwright validates and installs the system libraries its browsers need, which fetches OS packages over the network, so a transient mirror or metadata blip during that install can fail validation even though the host is supported and the libraries are available.

It is a setup-time package-fetch blip, not an unsupported host: refreshing metadata and retrying the dependency install makes validation pass.

**The manual fix**

Manual mitigations for host validation:

1. Re-run the job so the dependency install is retried.
2. Refresh package metadata before `install-deps`, then retry.
3. Use a base image with the browser dependencies preinstalled to avoid the fetch.

Manual retry:
```
npx playwright install-deps   || (sleep 5 && npx playwright install-deps)
```

**How it gets automated.** A host-validation failure caused by a transient package fetch has a recognizable signature -- a fetch/install error on system libraries, not a genuine unsupported-host error -- and the safe response is to refresh metadata and retry. A self-healing CI pipeline detects the dependency-install failure, retries the setup, and only escalates if the host is genuinely unsupported or the libraries are truly unavailable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-playwright-host-validation

### Self-Healing CI: Recovering When the Kubernetes API Server Is Briefly Unreachable
<!-- slug: self-healing-k8s-apiserver-unreachable -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-k8s-apiserver-unreachable

**The problem.** A deploy step fails because a `kubectl` call could not reach the Kubernetes API server -- a connection timeout, reset, or a brief 5xx from the control plane. The cluster and credentials are fine; the API endpoint had a momentary connectivity or availability blip. A human re-runs and the call succeeds unchanged.

Typical symptom:
```
Unable to connect to the server: dial tcp ...:443: i/o timeout
The connection to the server ... was refused - did you specify the right host or port?
```

**Why it happens.** kubectl talks to the API server over the network, and the control plane can be briefly unreachable during a leader election, a load-balancer reconfiguration, or a momentary network blip, so a single call can fail even though the cluster is healthy.

It is a transient connectivity/availability blip, not a broken cluster: the same call succeeds once the API endpoint is reachable again on a retry.

**The manual fix**

Manual mitigations for an unreachable API server:

1. Re-run the step to retry the API call.
2. Add retry-with-backoff around `kubectl` calls in deploy scripts.
3. Make deploy operations idempotent so a retried call is safe.

Manual retry:
```
kubectl apply -f manifests/   || (sleep 5 && kubectl apply -f manifests/)
```

**How it gets automated.** A briefly-unreachable API server has a recognizable transient signature -- a connection timeout/refusal or a momentary 5xx rather than an auth or validation error -- and the safe response is to retry with backoff. A self-healing CI pipeline detects the connectivity failure, retries the call, and only escalates if the API server stays unreachable, which is the real signal of a broken cluster rather than a blip.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-k8s-apiserver-unreachable

### Self-Healing CI: Recovering a Failed Helm Repo Index Download
<!-- slug: self-healing-helm-repo-index-download -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-helm-repo-index-download

**The problem.** A deploy step fails because `helm repo update` (or a chart pull) could not download a repository index -- a timeout, reset, or 5xx fetching `index.yaml`. The repo and chart exist; the index fetch hit a transient network problem. A human re-runs and the index downloads cleanly.

Typical symptom:
```
Error: looks like "https://charts.example.com" is not a valid chart repository or cannot be reached:
failed to fetch https://charts.example.com/index.yaml : 503 Service Unavailable
```

**Why it happens.** Helm refreshes a repository by downloading its index over HTTP, and that fetch is exposed to a brief network blip or a momentary 5xx like any other download, so a single refresh can fail even though the repo and charts are available.

It is a transient fetch failure, not a missing repo: the same index downloads once the request is retried.

**The manual fix**

Manual mitigations for a Helm index download:

1. Re-run `helm repo update` to retry the index fetch.
2. Use an OCI registry or internal chart mirror to stabilize the fetch.
3. Wrap the repo update in a bounded retry loop.

Manual retry:
```
helm repo update   || (sleep 5 && helm repo update)
```

**How it gets automated.** A failed index download has a recognizable transient signature -- a timeout or 5xx on the index fetch, not a missing-chart error -- and the safe response is to refresh and retry. A self-healing CI pipeline detects the fetch failure, retries the repo update, and only escalates if the repository is genuinely unreachable, distinguishing a blip from a real availability problem.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-helm-repo-index-download

### Self-Healing CI: Recovering a Flapping Service Container Healthcheck
<!-- slug: self-healing-service-container-healthcheck-flap -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-service-container-healthcheck-flap

**The problem.** A job fails because a service container was marked unhealthy at the moment the dependent step started, even though its healthcheck flaps and settles healthy moments later. The service is fine; its healthcheck oscillated during startup stabilization. A human re-runs or waits for the healthcheck to settle and the step passes unchanged.

Typical symptom:
```
service container "db" is unhealthy (healthcheck failing)
# healthcheck oscillates unhealthy -> healthy during startup, then stays healthy
```

**Why it happens.** During startup a service can briefly fail its healthcheck -- still loading data, warming connections, or running migrations -- so the healthcheck oscillates between unhealthy and healthy before settling, and a step that samples it at the wrong instant sees unhealthy.

It is a startup-stabilization flap, not a broken service: the healthcheck settles healthy shortly after, so waiting for it to stabilize lets the same step succeed.

**The manual fix**

Manual mitigations for a flapping healthcheck:

1. Add a start-period/grace window so early failures during startup do not count.
2. Poll for a stable healthy state (several consecutive passes) before the dependent step.
3. Re-run the job -- the healthcheck has usually settled by the retry.

**How it gets automated.** A flapping healthcheck during startup is distinguishable from a persistently failing one by whether it settles healthy shortly after. A self-healing CI pipeline detects the unhealthy-at-start condition, waits for the healthcheck to stabilize and re-checks, and only escalates if the service stays unhealthy, which is the real signal of a broken dependency rather than startup flapping.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-service-container-healthcheck-flap

### Self-Healing CI: Recovering a Load Balancer Warmup 502
<!-- slug: self-healing-load-balancer-warmup-502 -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-load-balancer-warmup-502

**The problem.** A post-deploy smoke check fails with a 502 Bad Gateway because the load balancer had no healthy targets yet -- new instances were still registering and passing health checks. The deploy is fine; the check raced target warmup. A human re-runs after warmup and the endpoint returns 200 unchanged.

Typical symptom:
```
HTTP/1.1 502 Bad Gateway
# load balancer has no healthy targets yet; new targets still registering / health-checking
```

**Why it happens.** After a deploy, new targets must register with the load balancer and pass health checks before they receive traffic, and during that brief window the LB can have no healthy target and return a 502, even though the new instances are coming up fine.

It is a warmup/readiness race, not a broken deploy: once targets pass their health checks, the same request succeeds, so a retry after warmup returns 200.

**The manual fix**

Manual mitigations for a warmup 502:

1. Re-run the smoke check after the targets are healthy, or poll for a healthy target group first.
2. Wait for the deployment’s health checks to pass before asserting on the endpoint.
3. Tune health-check thresholds so targets become healthy promptly and predictably.

**How it gets automated.** A warmup 502 is distinguishable from a real outage by whether the endpoint recovers once targets become healthy. A self-healing CI pipeline detects the 502-during-warmup condition, waits for healthy targets and re-checks, and only escalates if the endpoint stays unhealthy, which is the real signal of a broken deploy rather than a slow target registration.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-load-balancer-warmup-502

### Self-Healing CI: Recovering a Database Failover During Migration
<!-- slug: self-healing-db-failover-during-migration -->
Area: self-healing-ci · class: setup · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-db-failover-during-migration

**The problem.** A migration step fails because the managed database failed over to a new primary mid-run, dropping the connection or briefly going read-only. The migration itself is valid; a failover event interrupted it. A human re-runs after the new primary is promoted and an idempotent migration completes unchanged.

Typical symptom:
```
server closed the connection unexpectedly (failover in progress)
ERROR: cannot execute ... in a read-only transaction (replica promoted)
```

**Why it happens.** Managed databases fail over to a standby for maintenance or recovery, briefly dropping connections and promoting a replica, so a migration running across that window can lose its connection or hit a momentary read-only state even though the migration is correct.

It is a transient infrastructure event, not a bad migration: once the new primary is promoted, reconnecting and re-running an idempotent migration completes the same work.

**The manual fix**

Manual mitigations for a failover during migration:

1. Re-run the migration once the new primary is promoted -- ensure migrations are idempotent/resumable.
2. Use a connection string that follows the writer endpoint and reconnects on failover.
3. Wrap migration runs in retry-with-backoff that reconnects before retrying.

**How it gets automated.** A failover during migration has a recognizable transient signature -- a dropped connection or a momentary read-only state during a promotion, not a SQL/logic error in the migration -- and the safe response is to reconnect to the new primary and retry an idempotent migration. A self-healing CI pipeline detects the failover-driven failure, retries after reconnecting, and only escalates if the migration itself genuinely fails, distinguishing an infrastructure event from a bad migration.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-db-failover-during-migration

## Out-of-memory failures

### Self-Healing CI: Recovering "fork: Cannot Allocate Memory"
<!-- slug: self-heal-fork-cannot-allocate-memory -->
Area: self-healing-ci · class: memory · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-fork-cannot-allocate-memory

**The problem.** A step fails with `fork: Cannot allocate memory` or `Resource temporarily unavailable` while spawning a process. The build is fine; the runner hit a memory ceiling or a process/PID limit. A human re-runs on a bigger machine or lowers parallelism and it passes unchanged.

Typical symptom:
```
sh: fork: Cannot allocate memory
# or
java.lang.OutOfMemoryError: unable to create native thread: possibly out of memory or process/resource limits reached
```

**Why it happens.** Creating a process requires available memory and a free process slot. When a build forks many workers, or memory is already tight, the kernel refuses the next fork even though no single process is huge, the ceiling is on the aggregate, not on your code.

Per-user process/PID limits and overcommit settings cap how many processes a job can spawn, so a highly parallel step can exhaust slots and fail to fork while leaving plenty of CPU idle.

**The manual fix**

The manual fix is to lower process pressure or add resources, then retry:

1. Reduce build/test parallelism so fewer processes are spawned at once.
2. Re-run on a runner with more memory and a higher process/PID allowance.
3. Cap per-tool worker counts (e.g. job/thread limits) so the step stays under the ceiling.

**How it gets automated.** A failed fork has a clear resource-exhaustion signature, and the right response is well-defined: retry with adequate memory and process headroom rather than masking a bug. A self-healing CI pipeline recognizes the allocation/PID-limit condition, retries the step with the resources it needs, and only escalates if the failure is not resource-driven, so the developer never sees the red build.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-fork-cannot-allocate-memory

### Self-Healing CI: Recovering "Too Many Open Files" (ulimit)
<!-- slug: self-heal-too-many-open-files -->
Area: self-healing-ci · class: memory · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-too-many-open-files

**The problem.** A step fails with `EMFILE: too many open files` or `Too many open files` while opening files, sockets, or watchers. The code is fine; the process exceeded the file-descriptor (`ulimit -n`) ceiling. A human raises the limit or reduces concurrency and the step passes unchanged.

Typical symptom:
```
Error: EMFILE: too many open files, open '...'
# or
accept: too many open files
```

**Why it happens.** Every open file, socket, and file watcher consumes a file descriptor, and the OS caps how many a process may hold. Tools that watch large trees or open many connections in parallel can exceed a low default `ulimit -n` even though no resource is genuinely scarce.

CI runners often ship with a conservative default descriptor limit, so a step that works locally on a higher limit fails on the runner, a mechanical ceiling, not a bug in your build.

**The manual fix**

The manual fix is to raise the descriptor limit or reduce open handles, then retry:

1. Raise the soft file-descriptor limit (e.g. `ulimit -n`) for the step.
2. Reduce concurrency so fewer files/sockets are open simultaneously.
3. Ensure tooling closes handles and uses efficient file watching.

Manual fix:
```
ulimit -n 65535
# then run the step
```

**How it gets automated.** An EMFILE has a clear descriptor-exhaustion signature, and the safe response is to provide headroom and retry. A self-healing CI pipeline detects the open-files limit condition, retries the step with an adequate descriptor limit, and only escalates if the exhaustion recurs, which would indicate a genuine descriptor leak rather than a low default.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-too-many-open-files

### Self-Healing CI: Recovering Metaspace / Native-Thread OOM
<!-- slug: self-heal-metaspace-thread-oom -->
Area: self-healing-ci · class: memory · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-metaspace-thread-oom

**The problem.** A JVM-based build or test run fails with `OutOfMemoryError: Metaspace` or `unable to create new native thread`. The heap may be fine; the job ran out of metaspace or native-memory/thread budget. A human raises the limit or runs on a bigger machine and it passes unchanged.

Typical symptom:
```
java.lang.OutOfMemoryError: Metaspace
# or
java.lang.OutOfMemoryError: unable to create new native thread
```

**Why it happens.** The JVM has several memory regions beyond the heap. Metaspace holds class metadata and grows as more classes load; native threads each consume their own stack outside the heap. Either can exhaust before the heap does, producing an OOM that a bigger heap would not fix.

CI loads a lot of classes and spawns many worker threads (parallel tests, build daemons), so metaspace and native-thread pressure are common on default limits, a mechanical ceiling, not necessarily a leak.

**The manual fix**

The manual fix is to give the right region more headroom or lower thread pressure, then retry:

1. Raise metaspace and reduce thread fan-out (e.g. `-XX:MaxMetaspaceSize`, lower test/build worker counts).
2. Re-run on a runner with more memory and a higher process/thread allowance.
3. Confirm which region ran out from the error before changing heap settings that will not help.

**How it gets automated.** A metaspace or native-thread OOM has a distinct signature separate from a heap OOM, and the right response is to retry with appropriate headroom for that region. A self-healing CI pipeline recognizes the non-heap OOM condition, retries the step with adequate resources, and only escalates if the failure is a genuine, repeating leak rather than a mechanical ceiling.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-metaspace-thread-oom

### Self-Healing CI: Recovering from OOM-Killed Jobs (Exit 137)
<!-- slug: self-heal-oom-killed-exit-137 -->
Area: self-healing-ci · class: memory · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-oom-killed-exit-137

**The problem.** A job dies with exit code 137, the process was SIGKILL’d, almost always by the out-of-memory killer. The build was working; it just briefly needed more memory than the runner had. A human then re-runs the job, often on a bigger machine, and it passes.

Typical symptom:
```
Killed
##[error] Process completed with exit code 137.
```

**Why it happens.** CI runners enforce a memory ceiling. When a build, bundler, compiler, or test suite spikes past it, the kernel’s OOM killer terminates the heaviest process with an uncatchable SIGKILL.

Because SIGKILL cannot be trapped, the job has no chance to clean up or report a useful error, you just see `Killed` and exit 137. The signal says nothing about *why*, which is what makes it look scary even though it is mechanical.

**The manual fix**

The manual recovery is almost always one of these, applied by hand after the failure:

1. Re-run the job on a runner with more memory.
2. Lower peak memory: reduce build/test parallelism, cap language heaps (e.g. Node’s `--max-old-space-size`), or split the heavy step.
3. Confirm it was memory (not a watchdog) by checking the runner’s memory metrics around the failure.

**How it gets automated.** An OOM kill has a clear, detectable signature, and the right response is well-defined: retry with adequate resources rather than masking a code bug. A self-healing CI pipeline recognizes the out-of-memory condition automatically, retries the step with the resources it needs, and only escalates to a human if the failure is genuinely not transient. The developer never sees the red build, the job simply completes.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-oom-killed-exit-137

### Self-Healing CI: Recovering When a GPU Is Briefly Unavailable
<!-- slug: self-healing-gpu-briefly-unavailable -->
Area: self-healing-ci · class: memory · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-gpu-briefly-unavailable

**The problem.** A GPU workload fails with `no CUDA-capable device is detected` or a device-initialization error. The code and drivers are fine; the GPU was briefly unavailable -- the device was not initialized yet, or the job landed on capacity without an accessible GPU. A human re-runs on a GPU runner and it passes unchanged.

Typical symptom:
```
RuntimeError: No CUDA-capable device is detected
# or
nvidia-smi: couldn't communicate with the NVIDIA driver
```

**Why it happens.** GPU devices must be initialized and exposed to the job before the workload starts. A job that begins before the driver/device is fully ready -- or that is scheduled onto capacity that does not currently have an accessible GPU -- sees no device even though correct GPU capacity is available moments later.

It is a device-readiness or scheduling race, not a code bug: the same workload succeeds once it runs against an initialized GPU, with no change to the job.

**The manual fix**

Manual handling for a briefly-unavailable GPU:

1. Re-run the job so it lands on ready GPU capacity.
2. Add a readiness check (e.g. `nvidia-smi`) before the workload and wait for the device.
3. Ensure the job targets a GPU runner class and that drivers are initialized at boot.

Manual readiness check:
```
for i in $(seq 1 20); do nvidia-smi >/dev/null 2>&1 && break; sleep 2; done
nvidia-smi
```

**How it gets automated.** A "no device" failure at job start has a clear device-readiness signature, and the safe response is to wait for the GPU and retry, or retry onto proper GPU capacity. A self-healing CI pipeline detects the device-unavailable condition, retries against a ready GPU, and only escalates if no GPU is genuinely available, which is the real signal of a capacity or configuration problem rather than a startup race.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-gpu-briefly-unavailable

### Self-Healing CI: Containing an Intermittent Segfault in a Native Test
<!-- slug: self-healing-native-test-segfault -->
Area: self-healing-ci · class: memory · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-native-test-segfault

**The problem.** A test exercising native code dies with a segfault (SIGSEGV) on one run and passes on the next with no code change. A race, an uninitialized resource under load, or a transient memory condition triggered the crash intermittently. A human re-runs the suite and it goes green.

Typical symptom:
```
Segmentation fault (core dumped)
##[error] Process completed with exit code 139.
```

**Why it happens.** Native code can crash on conditions that only sometimes occur -- a data race, a use-after-free that is timing-dependent, or memory pressure that varies with load -- so the same test can pass or segfault depending on conditions unrelated to a single, deterministic defect.

Intermittence is the key signal but also the trap: a segfault that reproduces consistently is a real bug that must surface, while one that vanishes on a clean retry behaves like a transient flake. Blindly retrying every crash would hide genuine defects.

**The manual fix**

Manual handling for an intermittent native crash:

1. Re-run the suite and check whether the segfault reproduces.
2. If it does not reproduce, quarantine the test and file a ticket to fix the underlying race or memory issue.
3. Run under sanitizers/valgrind to find the root cause; add a bounded retry only for known-flaky native tests.

**How it gets automated.** Self-healing CI treats an intermittent segfault conservatively: it retries a crash whose signature matches a transient, non-reproducing flake while surfacing a segfault that reproduces consistently as the real bug it is. The point is not to retry every crash -- it is to separate genuine native defects from one-off, condition-dependent flakes so a red build still means something.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-native-test-segfault

### Self-Healing CI: Recovering a Job OOM-Killed Mid-Run
<!-- slug: self-healing-oom-killed-job-exit-137 -->
Area: self-healing-ci · class: memory · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-oom-killed-job-exit-137

**The problem.** A job is killed mid-run by the out-of-memory killer after a step’s memory use spiked past the runner’s ceiling. The build was progressing fine; it briefly needed more memory than the runner had. A human re-runs on a larger runner, or lowers peak memory, and the job completes unchanged.

Typical symptom:
```
[12345.678] Out of memory: Killed process 6789 (node)
##[error] The runner has lost communication with the server.
```

**Why it happens.** A runner enforces a memory ceiling, and when a build, compiler, bundler, or test step spikes past it the kernel’s OOM killer terminates the heaviest process mid-run, cutting the job off even though it was healthy until the spike.

It is mechanical, not a code defect, when the memory growth is a legitimate peak rather than a leak: the same commit completes once it has adequate memory headroom.

**The manual fix**

The manual recovery is to add headroom or lower peak memory, then retry:

1. Re-run on a runner with more memory.
2. Lower peak memory: reduce parallelism, cap language heaps, or split the heavy step.
3. Confirm it was the OOM killer from the runner’s memory metrics around the failure.

**How it gets automated.** An OOM kill has a clear, detectable signature, and the right response is well-defined: retry with adequate resources rather than masking a code bug. A self-healing CI pipeline recognizes the out-of-memory condition, retries the step with the memory it needs, and only escalates if the failure is a genuine leak rather than a mechanical peak, so the developer never sees the red build.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-oom-killed-job-exit-137

### Self-Healing CI: Recovering Exhausted /dev/shm Shared Memory
<!-- slug: self-healing-tmpfs-shared-memory-exhausted -->
Area: self-healing-ci · class: memory · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-tmpfs-shared-memory-exhausted

**The problem.** A step crashes because the shared-memory filesystem (`/dev/shm`) ran out of space -- common with headless browsers and some databases that default to using it. The code is fine; the runner’s `/dev/shm` was too small for the workload. A human raises the shared-memory size or sets a fallback flag and the step passes unchanged.

Typical symptom:
```
[crash] Failed to allocate shared memory: /dev/shm is full
# headless Chrome commonly hits this without --disable-dev-shm-usage
```

**Why it happens.** Some tools use the shared-memory tmpfs at `/dev/shm` for scratch space, and containers often mount it small by default. A workload that needs more shared memory than the small default provides exhausts it and crashes, even though plenty of regular memory is free.

It is a mechanical ceiling on one specific resource, not a code bug: giving the workload adequate `/dev/shm` (or pointing it at regular temp space) makes the same step succeed.

**The manual fix**

The manual fix is to provide adequate shared memory or a fallback, then retry:

1. Increase the shared-memory size for the container/step.
2. Use the tool’s fallback flag where it exists (e.g. headless Chrome’s `--disable-dev-shm-usage`).
3. Re-run the step once shared memory is adequate.

**How it gets automated.** A `/dev/shm` exhaustion has a distinct shared-memory signature separate from a general OOM, and the right response is to provide adequate shared memory and retry. A self-healing CI pipeline detects the shared-memory exhaustion condition, retries the step with the resources it needs, and only escalates if the failure recurs with adequate shared memory, which would indicate a genuine leak rather than a small default.

> **Self-healable (memory).** This failure is a resource ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-tmpfs-shared-memory-exhausted

## Timeouts & hangs

### Self-Healing CI: Recovering from Spot-Instance Preemption (Exit 143)
<!-- slug: self-heal-spot-preemption-sigterm-143 -->
Area: self-healing-ci · class: timeout · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-spot-preemption-sigterm-143

**The problem.** A job dies with exit code 143 (SIGTERM) partway through because the underlying spot/preemptible instance was reclaimed by the cloud provider. Nothing is wrong with the code; a human re-runs the job on a new instance and it completes unchanged.

Typical symptom:
```
Received SIGTERM, terminating...
##[error] The runner has received a shutdown signal.
Process completed with exit code 143.
```

**Why it happens.** Spot and preemptible instances trade a lower price for the provider’s right to reclaim them on short notice. When capacity is needed elsewhere, the instance gets a termination signal (SIGTERM) and the job is cut off mid-flight.

Exit 143 is `128 + 15`, the process exiting on signal 15 (SIGTERM). It reflects the host going away, not anything your build did, which is why a plain re-run on fresh capacity succeeds.

**The manual fix**

The manual recovery is to re-run on fresh capacity:

1. Re-run the job so it lands on a new instance.
2. Make long steps idempotent/resumable so a reclaim mid-step does not corrupt state.
3. For critical jobs, run on on-demand capacity to avoid reclamation entirely.

**How it gets automated.** A preemption has an unmistakable signature, a termination signal from the host, not an application error, and the safe response is to retry on new capacity. A self-healing CI pipeline recognizes the preemption, retries the job on a fresh instance, and only counts a failure that reproduces without a reclaim, so an interrupted spot job never shows up as a red build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-spot-preemption-sigterm-143

### Self-Healing CI: Auto-Retrying a Transiently Timed-Out Step
<!-- slug: self-heal-step-timeout-transient -->
Area: self-healing-ci · class: timeout · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-step-timeout-transient

**The problem.** A step is cancelled for exceeding its timeout, but the very next run completes well within the limit. Nothing changed in the code; a transient slowdown (a slow download, a busy dependency, a cold cache) pushed that one run over the edge. A human re-runs the job and it passes.

Typical symptom:
```
##[error] The action has timed out.
# or
Error: Step exceeded the timeout of 600 seconds and was cancelled.
```

**Why it happens.** A timeout is a single threshold against wall-clock time, so any transient slowdown, a slow registry, a cold cache, brief CPU contention on a shared host, can push an otherwise-healthy step past the line on one run and not the next.

When the next run finishes comfortably under the same limit, the timeout was the symptom of a one-off slow moment, not a genuine deadlock or infinite loop.

**The manual fix**

Manual handling for a transient timeout:

1. Re-run the job and confirm it completes within the limit.
2. Warm caches and pin/mirror dependencies so the slow path is faster and steadier.
3. Raise the timeout only enough to absorb normal variance, not so high that a real hang goes unnoticed.

**How it gets automated.** A transient timeout is distinguishable from a genuine hang by whether a retry completes in budget, so the safe response is a bounded retry. A self-healing CI pipeline retries a step that timed out transiently, and surfaces it only if it times out repeatedly, which is the real signal of a deadlock or runaway loop rather than a slow moment.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-step-timeout-transient

### Self-Healing CI: Containing Flaky Tests Without Hiding Real Bugs
<!-- slug: self-heal-flaky-test-retry -->
Area: self-healing-ci · class: timeout · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-flaky-test-retry

**The problem.** A test suite fails on a test that passes when re-run, with no code change. Timing, ordering, shared state, or an external dependency made it nondeterministic. Teams re-run the job and it goes green.

**Why it happens.** Flaky tests depend on something nondeterministic: a race, a clock, test-execution order, or a network call. The same commit can pass or fail depending on conditions unrelated to correctness.

Blindly retrying every failure is dangerous, it can mask a real, intermittent bug. The goal is to contain known flakiness, not to paper over regressions.

**The manual fix**

Manual handling usually looks like:

1. Re-run the job and confirm the failure does not reproduce.
2. Quarantine or mark the test as flaky and file a ticket to fix the nondeterminism.
3. Add a bounded, test-level retry only for tests known to be flaky.

**How it gets automated.** Self-healing CI treats flakiness conservatively: it identifies failures that match a transient, non-deterministic signature and retries those specifically, while leaving consistent, reproducible failures to surface as real. The point is not to retry everything, it is to remove the noise of known-transient failures so a red build reliably means something is actually wrong.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-flaky-test-retry

### Self-Healing CI: Containing Tests That Fail Only Under Parallel Load
<!-- slug: self-healing-test-fails-under-parallel-load -->
Area: self-healing-ci · class: timeout · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-test-fails-under-parallel-load

**The problem.** A test fails intermittently only when the suite runs at high parallelism -- it passes in isolation or on re-run. Contention for CPU, I/O, or a shared fixture made it slow or out of order on one crowded run. A human re-runs the suite and it goes green with no code change.

Typical symptom:
```
TimeoutError: test exceeded 5000ms (suite running with --maxWorkers=16)
# passes when run alone or with --runInBand
```

**Why it happens.** Running many tests at once multiplies pressure on shared resources -- CPU schedulers, disk, sockets, ephemeral ports, and shared fixtures -- so a test that is fine alone can time out or interleave badly under load even though its logic is correct.

The contention is conditional and transient, but blindly retrying everything is risky: a test that fails because of a genuine ordering bug must still surface rather than be papered over.

**The manual fix**

Manual handling for parallel-load flakiness:

1. Re-run the suite and confirm the failure does not reproduce.
2. Lower worker count or isolate the contended test so it does not share state under load.
3. Add a bounded retry only for tests known to be load-sensitive, and fix the underlying contention.

**How it gets automated.** Self-healing CI treats load-driven flakiness conservatively: it retries failures whose signature matches transient contention (a timeout or resource error only under high parallelism) while leaving consistent, reproducible failures to surface as real. The aim is to remove load noise without ever masking a genuine concurrency or ordering bug.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-test-fails-under-parallel-load

### Self-Healing CI: Recovering from a Spot Instance Interruption
<!-- slug: self-healing-spot-instance-interrupted -->
Area: self-healing-ci · class: timeout · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-spot-instance-interrupted

**The problem.** A job stops abruptly mid-run because the cloud provider reclaimed the underlying spot instance with little warning. The code is fine; the runner disappeared. A human re-runs the job on new capacity and it completes unchanged.

Typical symptom:
```
The runner has lost communication with the server.
# the spot instance received an interruption notice and was reclaimed
```

**Why it happens.** Spot/interruptible capacity is offered cheaply in exchange for the provider’s right to reclaim it when it needs the capacity elsewhere. When that happens, the instance is interrupted on short notice and any job on it is cut off mid-flight.

The interruption reflects the host going away, not anything your build did, which is why a plain re-run on fresh capacity succeeds with no change.

**The manual fix**

The manual recovery is to re-run on fresh capacity:

1. Re-run the job so it lands on a new instance.
2. Make long steps idempotent/resumable so an interruption does not leave corrupt state.
3. Run critical jobs on on-demand capacity to avoid interruptions entirely.

**How it gets automated.** A spot interruption has an unmistakable signature -- the host is reclaimed, not an application error -- and the safe response is to retry on new capacity. A self-healing CI pipeline recognizes the interruption, reruns the job on a fresh instance, and only counts a failure that reproduces without an interruption, so a reclaimed instance never shows up as a red build.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-spot-instance-interrupted

### Self-Healing CI: Recovering a Slow Cold Start That Times Out a Step
<!-- slug: self-healing-cold-start-step-timeout -->
Area: self-healing-ci · class: timeout · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-cold-start-step-timeout

**The problem.** A step times out waiting for a service, function, or container to become responsive on its first invocation -- a cold start. The thing being waited on is healthy; it just needed longer to initialize on the first hit. A human re-runs the job (now warm) or extends the wait and it passes unchanged.

Typical symptom:
```
Error: timed out waiting for service to become healthy (cold start)
# the next invocation responds immediately once warm
```

**Why it happens.** A cold start pays one-time costs the first time something runs -- spinning up a container, loading code, establishing connections, JIT warmup -- so the first invocation can be far slower than every one after it.

A fixed wait sized for warm latency can be crossed by that one-time warmup, producing a timeout even though the service is healthy and responds instantly once warm.

**The manual fix**

Manual handling for cold-start timeouts:

1. Re-run the job once the dependency is warm, or pre-warm it before the dependent step.
2. Increase the readiness/wait timeout enough to absorb the first-invocation warmup.
3. Add a readiness poll that waits for a healthy response instead of a fixed sleep.

**How it gets automated.** A cold-start timeout is distinguishable from a genuine hang by whether a retry (now warm) completes promptly. A self-healing CI pipeline detects the warmup-driven timeout, waits for readiness and retries, and only escalates if the dependency stays unresponsive, which is the real signal of a broken service rather than a slow first start.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-cold-start-step-timeout

### Self-Healing CI: Recovering a Delayed Webhook Delivery
<!-- slug: self-healing-webhook-delivery-delayed -->
Area: self-healing-ci · class: timeout · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-webhook-delivery-delayed

**The problem.** A step that waits for an inbound webhook/callback (a deploy confirmation, a build-trigger ack, an external job-complete signal) times out because the delivery was delayed. The event was sent and is valid; the upstream simply delivered it late. A human re-runs the step or extends the wait and the callback is there.

Typical symptom:
```
Error: timed out after 120s waiting for deploy webhook
# the webhook arrived shortly after the wait window closed
```

**Why it happens.** Webhook senders queue and retry deliveries, so a callback can arrive seconds to minutes after the triggering event under load or upstream backpressure. A fixed wait window sized for the common case can close just before a delayed delivery lands.

The delivery is delayed, not lost: re-checking or waiting a bit longer finds the event, which is why the same flow succeeds on a retry with no change.

**The manual fix**

Manual handling for a delayed webhook:

1. Re-run the step or re-check for the event after a short wait.
2. Increase the wait window to absorb normal delivery variance.
3. Poll the source of truth (status API) as a fallback instead of relying solely on the push.

**How it gets automated.** A delayed webhook is distinguishable from a missing one by whether the event eventually arrives. A self-healing CI pipeline detects the wait-timeout, extends the wait or re-checks for the delivery, and only escalates if the event never arrives, which is the real signal of a dropped delivery rather than a slow one.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-webhook-delivery-delayed

### Self-Healing CI: Recovering a Slow CDN Purge
<!-- slug: self-healing-cdn-purge-slow -->
Area: self-healing-ci · class: timeout · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-cdn-purge-slow

**The problem.** A post-deploy verification fails because a CDN cache purge or invalidation had not finished propagating, so the check still saw stale content. The deploy and the purge request both succeeded; propagation across edge nodes simply lagged. A human re-runs the check after a short wait and it passes unchanged.

Typical symptom:
```
AssertionError: expected new asset hash but got cached/old response
# the CDN invalidation had not fully propagated yet
```

**Why it happens.** A CDN purge is acknowledged immediately but propagates across many edge nodes asynchronously, so for a short window some edges still serve cached content even though the deploy and the purge both succeeded.

The lag is propagation timing, not a deploy failure: once the invalidation completes everywhere, the same check sees fresh content with no change to the deploy.

**The manual fix**

Manual handling for slow purge propagation:

1. Re-run the post-deploy check after a short wait for propagation.
2. Poll until the expected content is served instead of checking once immediately.
3. Use cache-busting (versioned URLs) so verification does not depend on purge timing.

**How it gets automated.** A propagation lag is distinguishable from a failed deploy by whether the fresh content appears shortly after. A self-healing CI pipeline detects the stale-content condition, waits for the purge to propagate and re-checks, and only escalates if the content never updates, which is the real signal of a deploy problem rather than slow propagation.

> **Self-healable (timeout).** This failure is a transient hang that usually passes on a clean retry. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-cdn-purge-slow

## Disk exhaustion

### Self-Healing CI: Recovering from Inode / Disk-Pressure Exhaustion
<!-- slug: self-heal-inode-exhaustion -->
Area: self-healing-ci · class: disk · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-inode-exhaustion

**The problem.** A build fails with `no space left on device` even though `df -h` shows free space, because the filesystem ran out of inodes after a job created huge numbers of tiny files (node_modules trees, caches, temp files). A human prunes those files or re-runs on a fresh runner and the build passes unchanged.

Typical symptom:
```
OSError: [Errno 28] No space left on device
$ df -i
Filesystem      Inodes  IUsed IFree IUse% Mounted on
/dev/root      1310720 1310720    0  100% /
```

**Why it happens.** A filesystem has a finite number of inodes, one per file or directory entry, set at format time. Workloads that generate millions of tiny files can exhaust inodes long before they exhaust raw bytes, so the disk reports space but refuses new files.

The failure is mechanical, not a code bug: the same commit succeeds once the tiny-file clutter is cleared and inodes are available again.

**The manual fix**

The manual fix is to reclaim inodes by deleting small-file clutter, then retry:

1. Confirm it is inodes, not bytes, with `df -i`.
2. Delete dense small-file directories the job no longer needs (stale caches, old dependency trees, temp dirs).
3. Re-run the job once inodes are free.

Manual cleanup:
```
df -i
rm -rf ~/.cache/* /tmp/* node_modules/.cache
df -i
```

**How it gets automated.** Inode exhaustion has a distinct, detectable signature separate from byte-level disk-full, and the remedy is well-defined: reclaim inodes by clearing small-file clutter, then retry. A self-healing CI pipeline detects the disk-pressure condition, frees inodes with safe cleanup, retries the step, and can suggest a durable change so it stops recurring.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-inode-exhaustion

### Self-Healing CI: Clearing a Corrupted Dependency Cache and Retrying
<!-- slug: self-heal-dependency-cache-corrupt -->
Area: self-healing-ci · class: disk · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-dependency-cache-corrupt

**The problem.** A build fails with a checksum mismatch, an unexpected-EOF on an archive, or a "cache entry is corrupt" error. The dependencies are fine; a cache entry was written partially or got corrupted. A human clears the cache and re-runs, and the build passes unchanged.

Typical symptom:
```
error: failed to extract ... unexpected end of archive
# or
warning: checksum mismatch for cached artifact; cache may be corrupt
```

**Why it happens.** Caches are restored from archives that can be truncated or corrupted if a previous job was interrupted mid-write, or if storage returned a partial object. Restoring a damaged entry then fails extraction or integrity checks downstream.

The failure is mechanical and self-correcting: discarding the bad entry and rebuilding the cache from the source of truth resolves it without touching your code.

**The manual fix**

The manual fix is to evict the bad cache and rebuild it:

1. Delete or invalidate the corrupted cache entry (e.g. bump the cache key).
2. Re-run the job so the cache is repopulated from a clean install.
3. Verify the next run restores a valid cache before relying on it again.

**How it gets automated.** A corrupt-cache failure has a recognizable integrity-error signature, and the remedy is deterministic: discard the bad entry and rebuild from source. A self-healing CI pipeline detects the corruption, evicts the affected cache, retries the step so the cache is rebuilt cleanly, and only escalates if the failure recurs against a fresh cache, which would point to a real upstream problem.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-dependency-cache-corrupt

### Self-Healing CI: Automatic Recovery from "No Space Left on Device"
<!-- slug: self-heal-disk-full-no-space -->
Area: self-healing-ci · class: disk · Source: https://latchkey.dev/learn/self-healing-ci/self-heal-disk-full-no-space

**The problem.** A build fails with `no space left on device`. The runner filled up with image layers, caches, and temporary files. Someone adds a cleanup step or re-runs on a fresh runner, and the build passes unchanged.

Typical symptom:
```
write /var/lib/.../blob: no space left on device
##[error] Process completed with exit code 1.
```

**Why it happens.** Build caches, downloaded dependencies, container layers, and temp files accumulate during a job. On a small or reused runner disk, a normal build can cross the limit partway through.

The failure is transient in the sense that nothing is wrong with the code, the same commit succeeds the moment space is available again.

**The manual fix**

The manual fix is to reclaim space and rerun:

1. Prune unused container images, build cache, and volumes.
2. Delete large preinstalled toolchains the job does not use.
3. Add a `.dockerignore` / trim the build context so less is written.
4. Re-run the job once space is available.

Manual cleanup:
```
docker system prune --all --force --volumes
sudo rm -rf /usr/share/dotnet /opt/ghc
df -h
```

**How it gets automated.** Because the trigger (a disk-space error) and the remedy (reclaim space, then retry) are both well-defined, this class of failure can be handled with no human involvement. A self-healing pipeline detects the disk-exhaustion condition, frees space on the runner using safe cleanup, retries the step, and, where appropriate, suggests a durable change so it stops recurring.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-heal-disk-full-no-space

### Self-Healing CI: Recovering When the Runner Fills Up Mid-Build
<!-- slug: self-healing-disk-full-mid-build -->
Area: self-healing-ci · class: disk · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-disk-full-mid-build

**The problem.** A build progresses normally and then fails because the runner ran out of disk space partway through -- intermediate artifacts, layers, and caches accumulated until a write failed. A human adds a cleanup step or re-runs on a fresh runner and the build passes unchanged.

Typical symptom:
```
tar: write error: No space left on device
##[error] Process completed with exit code 2.
```

**Why it happens.** A build writes a growing pile of intermediate output -- compiled objects, container layers, downloaded dependencies, logs -- and on a runner with limited disk that total can cross the ceiling mid-build even though each step is reasonable on its own.

It is mechanical and self-correcting: nothing is wrong with the code, and the same commit succeeds the moment adequate space is available again.

**The manual fix**

The manual fix is to reclaim space and rerun:

1. Prune intermediate build output, unused images, and caches before the heavy step.
2. Remove large preinstalled toolchains the job does not use.
3. Re-run on a runner with a larger disk if the build legitimately needs it.

Manual cleanup:
```
docker builder prune --force
rm -rf ./build/tmp ~/.cache/*
df -h
```

**How it gets automated.** A mid-build disk-exhaustion failure has a clear signature and a well-defined remedy: reclaim space, then retry. A self-healing CI pipeline detects the out-of-space condition, frees space on the runner with safe cleanup or retries with adequate capacity, and can suggest a durable change so the build stops outgrowing its disk.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-disk-full-mid-build

### Self-Healing CI: Recovering npm EINTEGRITY on a Corrupt Cache
<!-- slug: self-healing-npm-eintegrity-corrupt-cache -->
Area: self-healing-ci · class: disk · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-npm-eintegrity-corrupt-cache

**The problem.** An `npm install`/`npm ci` fails with `EINTEGRITY` because a cached package tarball did not match its expected checksum. The lockfile and the published package are fine; a cache entry was written partially or corrupted. A human clears the npm cache and re-runs, and the install passes unchanged.

Typical symptom:
```
npm error code EINTEGRITY
npm error sha512-... integrity checksum failed when using sha512: wanted ... but got ...
```

**Why it happens.** npm verifies each downloaded or cached tarball against the integrity hash in the lockfile. If a cache entry was truncated by an interrupted previous job, or storage returned a partial object, the bytes no longer match the expected hash and npm refuses them.

It is mechanical and self-correcting: discarding the bad cache entry and re-fetching the package from the registry produces a matching tarball, with no change to your dependencies.

**The manual fix**

The manual fix is to clear the cache and reinstall:

1. Verify/clean the npm cache (`npm cache verify` or `npm cache clean --force`).
2. Remove the corrupted cache directory if needed, then re-run the install.
3. Confirm the next install restores a valid cache before relying on it.

Manual fix:
```
npm cache clean --force
rm -rf ~/.npm/_cacache
npm ci
```

**How it gets automated.** An EINTEGRITY failure has a clear integrity-error signature, and the remedy is deterministic: discard the bad cache entry and re-fetch from the registry. A self-healing CI pipeline detects the corruption, evicts the affected cache, retries so the package is re-downloaded cleanly, and only escalates if the mismatch recurs against a fresh fetch, which would indicate a real upstream problem.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-npm-eintegrity-corrupt-cache

### Self-Healing CI: Recovering a Cypress Binary Cache Miss Download
<!-- slug: self-healing-cypress-binary-download -->
Area: self-healing-ci · class: disk · Source: https://latchkey.dev/learn/self-healing-ci/self-healing-cypress-binary-download

**The problem.** A Cypress step fails because, on a cache miss, it had to download the Cypress binary and that download timed out or reset. The version is valid; a missing cache forced a large fetch that hit a transient network problem. A human re-runs and the binary downloads (and re-caches) cleanly.

Typical symptom:
```
The Cypress App could not be downloaded.
Error: ESOCKETTIMEDOUT (downloading https://download.cypress.io/desktop/...)
```

**Why it happens.** Cypress caches its binary between runs, but on a cache miss it must download a large binary archive, and that single big transfer is exposed to a brief network blip or a momentary 5xx.

It is a transient fetch failure compounded by a missing cache, not a test problem: the version is valid and the same binary downloads once the fetch is retried, after which the cache is repopulated.

**The manual fix**

Manual mitigations for a Cypress binary download:

1. Re-run the job to retry the binary download.
2. Cache the Cypress binary cache (`CYPRESS_CACHE_FOLDER`) so misses are rare.
3. Wrap the install in a bounded retry, or set `CYPRESS_DOWNLOAD_MIRROR`.

Manual retry:
```
npx cypress install   || (sleep 5 && npx cypress install)
```

**How it gets automated.** A Cypress cache-miss download failure has a recognizable transient signature -- a timeout or reset on a large fetch -- and the safe response is to retry, then repopulate the cache. A self-healing CI pipeline detects the download failure, retries the install, and only escalates if the binary is genuinely unavailable, distinguishing a blip from a real availability problem.

> **Self-healable (disk).** This failure is a capacity ceiling, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/self-healing-ci/self-healing-cypress-binary-download
