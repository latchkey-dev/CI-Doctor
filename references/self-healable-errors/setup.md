# Missing tools & setup gaps: self-healable errors

Errors whose failure class is **setup**: transient or mechanical, recoverable by a retry with the right remediation. Each entry has the durable fix and the canonical writeup.

> Generated from Latchkey Learn (https://latchkey.dev/learn). Do not edit by hand; run `node scripts/generate-skill.mjs` to regenerate.

## Missing tools & setup gaps

### esbuild "you installed esbuild for another platform", Optional Deps in CI
<!-- slug: esbuild-platform-binary-mismatch-optional-deps -->
Area: frontend-build · class: setup · Source: https://latchkey.dev/learn/frontend-build/esbuild-platform-binary-mismatch-optional-deps

**Symptom.** The build fails immediately with `you installed esbuild for another platform than the one you're currently using`, or `Host version "x" does not match binary version "y"`. It is tied to where/how `node_modules` was created.

esbuild:
```
Error: You installed esbuild for another platform than the one you're currently using.
Specifically the "@esbuild/darwin-arm64" package is present but this platform
needs the "@esbuild/linux-x64" package instead.
```

**Likely causes**
- **node_modules cached or committed cross-platform**: A `node_modules` built on macOS/Windows was committed, or a CI cache from a different OS/arch was restored, so the wrong `@esbuild/<os>-<arch>` optional package is present.
- **Optional dependencies skipped at install**: Installing with `--no-optional` (or a lockfile that omits the platform package) leaves esbuild without the binary for the current platform.

**Durable fix**

*Reinstall on the target platform*

Delete the foreign `node_modules` and install fresh so npm fetches the correct optional binary.

Terminal:
```
rm -rf node_modules
npm ci   # installs the platform-correct @esbuild/<os>-<arch> package
```

*Stop caching node_modules across platforms*

1. Never commit `node_modules`; add it to `.gitignore`.
2. Key any `node_modules` cache on the runner OS/arch, or cache `~/.npm` and run `npm ci`.
3. Do not install with `--no-optional`, esbuild's binary is an optional dependency.

**Prevent recurrence.** Never commit `node_modules`; install on the runner with `npm ci`.

Scope dependency caches to the runner OS/arch.

Avoid `--no-optional` so platform binaries are installed.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/frontend-build/esbuild-platform-binary-mismatch-optional-deps

### CMake "Could NOT find <Package> (missing: <Package>_DIR)"
<!-- slug: cmake-could-not-find-package -->
Area: cpp-cmake · class: setup · Source: https://latchkey.dev/learn/cpp-cmake/cmake-could-not-find-package

**Symptom.** CMake configure aborts with "Could NOT find <Package>" and a "missing: <Package>_DIR" hint. The same project configures locally where the dependency is installed, but fails on a bare CI image.

CMake output:
```
CMake Error at CMakeLists.txt:8 (find_package):
  Could NOT find OpenSSL (missing: OPENSSL_INCLUDE_DIR OPENSSL_CRYPTO_LIBRARY)
  (Required is at least version "1.1.1")
```

**Likely causes**
- **Development package not installed**: A runtime library may be present, but `find_package()` needs the `-dev`/`-devel` package that ships the headers and the CMake config (e.g. `libssl-dev` for OpenSSL). On a slim CI image it is absent.
- **Package installed outside CMAKE_PREFIX_PATH**: The dependency lives in a non-standard prefix (a custom `/opt` path, a vendored build, a Homebrew cellar) that CMake’s default search does not cover, so it cannot find `<Package>Config.cmake`.

**Durable fix**

*Install the development package*

Add the `-dev`/`-devel` package that provides the headers and CMake config before configuring.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libssl-dev
cmake -S . -B build
```

*Point CMake at the install prefix*

When the dependency lives in a custom location, add its prefix so `find_package()` can see the config file.

Terminal:
```
cmake -S . -B build -DCMAKE_PREFIX_PATH=/opt/openssl
# or set <Package>_DIR directly at the config file
cmake -S . -B build -DOpenSSL_DIR=/opt/openssl/lib/cmake/OpenSSL
```

*Confirm what find_package is looking for*

1. Re-run with `--debug-find` to see every directory CMake searched.
2. Check whether the package ships a `Find<Package>.cmake` module or a `<Package>Config.cmake` config, they search differently.
3. For pkg-config-based packages, ensure `pkg-config` and the `.pc` file are installed.

**Prevent recurrence.** Install all `-dev`/`-devel` dependencies in the runner image, not ad hoc.

Pass `CMAKE_PREFIX_PATH` for any dependency in a custom prefix.

Pin dependency versions so `find_package(... REQUIRED <version>)` stays satisfiable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/cpp-cmake/cmake-could-not-find-package

### CMake "The following variables are used ... but set to NOTFOUND"
<!-- slug: cmake-variables-set-to-notfound -->
Area: cpp-cmake · class: setup · Source: https://latchkey.dev/learn/cpp-cmake/cmake-variables-set-to-notfound

**Symptom.** Configure fails listing one or more variables "set to NOTFOUND", usually a `*_LIBRARY` or `*_INCLUDE_DIR`. It typically follows a `find_library()`/`find_path()` that did not locate the dependency.

CMake output:
```
CMake Error: The following variables are used in this project, but they are
set to NOTFOUND. Please set them or make sure they are set and tested
correctly in the CMake files:
ZLIB_LIBRARY (ADVANCED)
    linked by target "app" in directory /src
```

**Likely causes**
- **A library or header was never found**: A `find_library()`/`find_path()` returned `NOTFOUND` because the `-dev` package is missing or the file lives outside the search paths, and the result is used unconditionally.
- **Stale NOTFOUND cached from a prior failed configure**: Once a variable is cached as `NOTFOUND`, CMake will not re-search it on the next run. Installing the dependency without clearing the cache leaves the stale value in place.

**Durable fix**

*Install the missing library, then re-configure clean*

Add the dependency and wipe the cache so CMake re-runs its find steps.

Terminal:
```
apt-get install -y zlib1g-dev
rm -rf build
cmake -S . -B build
```

*Tell CMake where the file is*

If the dependency is in a custom prefix, set the variable or the prefix path explicitly.

Terminal:
```
cmake -S . -B build -DCMAKE_PREFIX_PATH=/opt/zlib
# or set the specific cache variable
cmake -S . -B build -DZLIB_LIBRARY=/opt/zlib/lib/libz.so -DZLIB_INCLUDE_DIR=/opt/zlib/include
```

**Prevent recurrence.** Delete the build directory when changing dependencies, not just re-run cmake.

Install all `-dev` packages the project’s find_* calls require.

Guard optional dependencies with `if(NOT X_FOUND)` so a missing one fails clearly.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/cpp-cmake/cmake-variables-set-to-notfound

### CMake "No CMAKE_CXX_COMPILER could be found"
<!-- slug: cmake-no-cxx-compiler-could-be-found -->
Area: cpp-cmake · class: setup · Source: https://latchkey.dev/learn/cpp-cmake/cmake-no-cxx-compiler-could-be-found

**Symptom.** Configure fails almost immediately, before reading much of `CMakeLists.txt`, saying no C or C++ compiler could be found, often pointing at a missing toolchain on a minimal image.

CMake output:
```
CMake Error at CMakeLists.txt:2 (project):
  No CMAKE_CXX_COMPILER could be found.

  Tell CMake where to find the compiler by setting either the environment
  variable "CXX" or the CMake cache entry CMAKE_CXX_COMPILER to the full
  path to the compiler, or to the compiler name if it is in the PATH.
```

**Likely causes**
- **No compiler installed on the image**: A slim base image ships CMake (or you installed it) but no `build-essential`/`gcc-c++`, so there is no `g++` for CMake to detect.
- **Compiler not on PATH or wrong CXX**: A compiler is installed in a non-standard location, or `CXX` points at a binary that does not exist, so CMake’s probe fails.

**Durable fix**

*Install a C/C++ toolchain*

Add the compiler package, then re-configure from a clean build dir.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential
# Fedora/RHEL
# dnf install -y gcc gcc-c++ make
rm -rf build && cmake -S . -B build
```

*Point CMake at a specific compiler*

When the compiler is installed but not detected, set it explicitly. Do this on a clean cache, compiler choice cannot change in place.

Terminal:
```
cmake -S . -B build -DCMAKE_CXX_COMPILER=clang++ -DCMAKE_C_COMPILER=clang
```

**Prevent recurrence.** Bake `build-essential` (or `gcc`/`gcc-c++`) into the runner image.

Use a toolchain-complete base image (e.g. `gcc:`, `silkeh/clang`) for C/C++ jobs.

Assert `g++ --version` early in the job so a missing compiler fails loudly.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/cpp-cmake/cmake-no-cxx-compiler-could-be-found

### gcc/g++ "fatal error: X.h: No such file or directory"
<!-- slug: gcc-fatal-error-header-not-found -->
Area: cpp-cmake · class: setup · Source: https://latchkey.dev/learn/cpp-cmake/gcc-fatal-error-header-not-found

**Symptom.** Compilation stops at the `#include` line with "fatal error: <header>: No such file or directory" and "compilation terminated." It often passes locally where the `-dev` package is installed.

g++ output:
```
main.cpp:3:10: fatal error: curl/curl.h: No such file or directory
    3 | #include <curl/curl.h>
      |          ^~~~~~~~~~~~~
compilation terminated.
```

**Likely causes**
- **Development headers not installed**: The runtime library may exist, but the `-dev`/`-devel` package that ships the headers (e.g. `libcurl4-openssl-dev`) is missing on the CI image.
- **Include directory not on the search path**: The header is installed in a custom prefix that the compiler does not search by default, so `-I` is needed (or the CMake target’s include directories are incomplete).

**Durable fix**

*Install the development package*

Add the `-dev`/`-devel` package that provides the header.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libcurl4-openssl-dev
# Fedora/RHEL
# dnf install -y libcurl-devel
```

*Add the include directory*

For a header in a custom prefix, add it to the compiler’s search path, or to the CMake target.

Terminal:
```
g++ -I/opt/curl/include main.cpp
# CMake equivalent
# target_include_directories(app PRIVATE /opt/curl/include)
```

**Prevent recurrence.** Install all `-dev`/`-devel` packages your includes require in the runner image.

Use `find_package()`/`target_include_directories` so include paths are explicit.

Prefer pkg-config (`pkg-config --cflags`) over hard-coded `-I` paths.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/cpp-cmake/gcc-fatal-error-header-not-found

### ld "cannot find -lXXX", Missing Library at Link Time
<!-- slug: ld-cannot-find-l-library -->
Area: cpp-cmake · class: setup · Source: https://latchkey.dev/learn/cpp-cmake/ld-cannot-find-l-library

**Symptom.** Link fails with "/usr/bin/ld: cannot find -lXXX" and then "collect2: error: ld returned 1 exit status". Compilation succeeded; only the link step can’t locate the library file.

ld output:
```
/usr/bin/ld: cannot find -lpq: No such file or directory
collect2: error: ld returned 1 exit status
```

**Likely causes**
- **Development library not installed**: The `-dev`/`-devel` package that ships the linkable `libXXX.so` (e.g. `libpq-dev` for `-lpq`) is absent on the CI image. A runtime-only package does not include the unversioned `.so` symlink the linker needs.
- **Library directory not on the search path**: The library is in a custom prefix the linker does not search; without `-L<dir>` (or it on the CMake target), `ld` cannot find it.

**Durable fix**

*Install the development package*

Terminal:
```
# Debian/Ubuntu — provides linkable libpq.so for -lpq
apt-get update && apt-get install -y libpq-dev
# Fedora/RHEL
# dnf install -y libpq-devel
```

*Add the library search directory*

For a library in a custom prefix, add `-L` (and at runtime, the rpath).

Terminal:
```
g++ main.o -o app -L/opt/pg/lib -lpq -Wl,-rpath,/opt/pg/lib
# CMake:
# target_link_directories(app PRIVATE /opt/pg/lib)
```

**Prevent recurrence.** Install all `-dev`/`-devel` libraries your link line needs in the runner image.

Use `find_package`/imported targets so library locations are resolved by CMake.

Add custom prefixes via `CMAKE_PREFIX_PATH` rather than ad hoc `-L` flags.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/cpp-cmake/ld-cannot-find-l-library

### Next.js/SWC "Failed to load SWC binary", Fix in CI
<!-- slug: next-swc-failed-to-load -->
Area: frontend-build · class: setup · Source: https://latchkey.dev/learn/frontend-build/next-swc-failed-to-load

**Symptom.** The build fails with `Failed to load SWC binary for <platform>/<arch>` and a note to reinstall. It is consistent and tied to where `node_modules` was created or how it was installed.

next build output:
```
Failed to load SWC binary for linux/x64, see more info here:
https://nextjs.org/docs/messages/failed-loading-swc

Error: Cannot find module '@next/swc-linux-x64-gnu'
```

**Likely causes**
- **node_modules built on a different platform**: A `node_modules` created on macOS/Windows (or restored from a cache for a different OS/arch) has the wrong `@next/swc` binary, so the Linux runner cannot load it.
- **Optional binary skipped at install**: Installing with `--no-optional`, or a lockfile that omits the platform package, leaves Next without the SWC binary for the current platform.
- **glibc vs musl mismatch**: On Alpine (musl) the build needs the `-musl` SWC variant; a glibc-built install fails to load on musl and vice versa.

**Durable fix**

*Reinstall on the target platform*

Remove the foreign tree and reinstall so Next fetches the correct SWC binary for the runner.

Terminal:
```
rm -rf node_modules
npm ci   # installs the platform-correct @next/swc-<os>-<arch>
```

*Match the libc variant and keep optional deps*

1. On Alpine, use a glibc base image, or ensure the `-musl` SWC variant installs.
2. Do not install with `--no-optional`; the SWC binary is an optional dependency.
3. Scope any `node_modules` cache to the runner OS/arch.

**Prevent recurrence.** Never commit `node_modules`; install on the runner with `npm ci`.

Scope dependency caches to the runner OS/arch and libc.

Avoid `--no-optional` so the SWC binary is installed.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/frontend-build/next-swc-failed-to-load

### esbuild "you installed esbuild for another platform", Fix in CI
<!-- slug: esbuild-platform-binary-mismatch-bundler -->
Area: frontend-build · class: setup · Source: https://latchkey.dev/learn/frontend-build/esbuild-platform-binary-mismatch-bundler

**Symptom.** The build fails immediately with `you installed esbuild for another platform than the one you're currently using` or `Host version "x" does not match binary version "y"`. It is consistent and tied to where `node_modules` was created.

build output:
```
Error: You installed esbuild for another platform than the one you're currently using.
This won't work because esbuild is written with native code and needs to
install a platform-specific binary executable.
  Specifically the "@esbuild/darwin-arm64" package is present but this platform
  needs the "@esbuild/linux-x64" package instead.
```

**Likely causes**
- **node_modules committed or cached cross-platform**: A `node_modules` directory built on a developer's macOS/Windows machine was committed, or a CI cache from a different OS/arch was restored, so the wrong esbuild binary is present.
- **Optional-deps skipped at install**: Installing with `--no-optional`, or a lockfile that omits the platform binary package, leaves esbuild without the binary for the current platform.

**Durable fix**

*Reinstall on the target platform*

Delete the foreign `node_modules` and install fresh so esbuild fetches the correct binary for the runner.

Terminal:
```
rm -rf node_modules
npm ci   # installs the platform-correct @esbuild/<os>-<arch> binary
```

*Stop caching/committing node_modules across platforms*

1. Add `node_modules` to `.gitignore`; never commit it.
2. Key any `node_modules` cache on the runner OS/arch, or cache `~/.npm` and run `npm ci` instead.
3. Do not install with `--no-optional`; esbuild's binary is an optional dependency.

**Prevent recurrence.** Never commit `node_modules`; install it on the runner with `npm ci`.

Scope dependency caches to the runner OS/arch.

Avoid `--no-optional` so platform binaries are installed.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/frontend-build/esbuild-platform-binary-mismatch-bundler

### GitHub Actions "Waiting for a runner" on a Larger/Custom Runner Label
<!-- slug: gha-waiting-for-runner-larger-label -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-waiting-for-runner-larger-label

**Symptom.** A job requesting a larger/custom runner label queues and never starts, while jobs on standard ubuntu-latest run fine. There is no error, just an unbounded wait for the specific label.

Actions log:
```
Requested labels: ubuntu-latest-8-cores
Waiting for a runner to pick up this job...
```

**Likely causes**
- **Runner group at capacity**: Larger runners have a configured maximum concurrency. When all are in use, additional jobs queue until one frees up.
- **Label not configured or no group access**: The custom label must exactly match a runner defined in a runner group, and the repository must be granted access to that group, or no runner can ever pick up the job.

**Durable fix**

*Use a configured label and grant access*

Request the exact label your runner group defines, and ensure the repo can use that group.

.github/workflows/ci.yml:
```
runs-on: ubuntu-latest-8-cores   # must match a runner-group label
# Org settings > Actions > Runner groups: grant this repo access
```

*Raise capacity or fall back*

1. Increase the max-concurrency for the larger-runner group if jobs routinely queue.
2. Confirm the label spelling matches the runner-group configuration exactly.
3. Fall back to a standard label for jobs that do not truly need the larger runner.

**Prevent recurrence.** Match custom runner labels exactly to the runner-group definition.

Grant repositories access to the runner groups they target.

Size larger-runner concurrency to your peak demand.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-waiting-for-runner-larger-label

### GitHub Actions Cache "Path Validation Error" / No Files Matched the Glob
<!-- slug: gha-cache-glob-no-files-warning -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-cache-glob-no-files-warning

**Symptom.** The cache step logs that there are no matching files for the path, saves nothing, and subsequent runs always report a cache miss for that key even though the key is stable.

Actions log:
```
Warning: There is no matching files for the path '~/.cache/build'.
# nothing is cached, so restores always miss
```

**Likely causes**
- **Path does not exist at save time**: If the directory is generated later (or never), the cache save finds nothing to store. The cache post-step runs at job end, but the path still must exist by then.
- **Wrong glob or base directory**: A relative path is resolved from the workspace; a typo, a missing ~ expansion, or a non-recursive glob can match nothing on this runner.

**Durable fix**

*Point path at a real, populated directory*

Cache a path that exists by the end of the job, and verify it before relying on the cache.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      ~/.npm
      node_modules
    key: deps-${{ hashFiles('package-lock.json') }}
- run: ls -la node_modules | head   # confirm it was populated
```

*Fix the glob and base path*

1. Use an absolute path or ~ for home-relative caches so it does not depend on the working directory.
2. Ensure the step that creates the directory runs before the cache save (i.e. before job end).
3. Echo the resolved path and list it to confirm files exist before caching.

**Prevent recurrence.** Cache only paths that exist by job end.

Use absolute or ~-anchored paths to avoid base-directory surprises.

Verify the cached directory is populated before trusting the cache.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-glob-no-files-warning

### GitHub Actions Cache "Cannot open: File exists" / tar Extraction Failed
<!-- slug: gha-cache-tar-extraction-failed -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-cache-tar-extraction-failed

**Symptom.** The cache restore step fails with tar errors like "Cannot open: File exists", usually because something created or restored files at the same path before the cache action extracted its archive.

Actions log:
```
/usr/bin/tar: ./node_modules/.bin/x: Cannot open: File exists
/usr/bin/tar: Exiting with failure status due to previous errors
Warning: Failed to restore: ...
```

**Likely causes**
- **Path already populated before restore**: A step (an install, a checkout of vendored files, a second cache) created files at the cache path. tar then refuses to overwrite existing files during extraction.
- **Two cache steps target the same path**: Restoring two caches into the same directory makes the second collide with files the first already wrote.

**Durable fix**

*Restore before populating the path*

Place the cache restore before any step that writes to that path, so extraction lands in a clean directory.

.github/workflows/ci.yml:
```
- uses: actions/checkout@v4
- uses: actions/cache@v4        # restore FIRST, into an empty path
  with:
    path: node_modules
    key: deps-${{ hashFiles('package-lock.json') }}
- run: npm ci                   # then populate / reconcile
```

*Avoid overlapping cache paths*

1. Do not restore two caches into the same directory.
2. Clear or use a clean directory before restoring if an earlier step must populate it.
3. If a tool must write first, cache a different, non-overlapping path.

**Prevent recurrence.** Restore caches before steps that write to the same path.

Keep each cache pointed at a distinct, non-overlapping directory.

Avoid restoring into a directory another step already populated.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-tar-extraction-failed

### GitHub Actions "Bad credentials" / Token Expired From Runner Clock Skew
<!-- slug: gha-runner-clock-skew-token-expired -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-runner-clock-skew-token-expired

**Symptom.** Auth fails intermittently on a self-hosted runner with "Bad credentials" or a JWT "not before"/"expired" error, and the host's clock turns out to be off by minutes. Other runners with correct time work fine.

Actions log:
```
Error: Bad credentials
# or, for app/JWT auth:
'Expiration time' claim ('exp') is in the past  /  token used before issued
```

**Likely causes**
- **Runner system clock drifted**: A runner whose clock is wrong (no NTP, VM paused/resumed) signs or validates time-bound tokens incorrectly, so they look expired or not-yet-valid.
- **GitHub App / OIDC tokens are time-sensitive**: App installation JWTs and OIDC tokens carry iat/exp claims validated against the clock. A few minutes of skew is enough to reject them.

**Durable fix**

*Sync the runner clock*

Enable time synchronization on the host so token timestamps are valid.

Terminal:
```
# Linux: enable NTP
sudo timedatectl set-ntp true
timedatectl status   # confirm 'System clock synchronized: yes'
```

*Keep time accurate on the fleet*

1. Run an NTP/chrony service on all self-hosted runner hosts.
2. For VMs, ensure the host resyncs time after pause/resume.
3. Re-run the failed job after fixing the clock; the auth failure is transient.

**Prevent recurrence.** Run NTP/chrony on every self-hosted runner host.

Resync VM clocks after pause/resume.

Treat sudden auth failures with correct credentials as possible clock skew.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-runner-clock-skew-token-expired

### GitHub Actions Label-Based Routing Sends Jobs to the Wrong Runner
<!-- slug: gha-runner-label-routing-multiple -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-runner-label-routing-multiple

**Symptom.** A job runs on an unexpected runner, wrong architecture, missing tools, or a pool you meant to reserve, because more than one runner set matched the requested labels.

.github/workflows/ci.yml:
```
# both an x64 and an arm64 fleet are labeled [self-hosted, build]
runs-on: [self-hosted, build]   # may match either fleet
```

**Likely causes**
- **Labels overlap across fleets**: When two runner groups share the same labels, any of them can claim a matching job, so routing is not deterministic.
- **Too-generic label set**: Requesting only broad labels (self-hosted, linux) without a distinguishing one lets unintended runners pick up the job.

**Durable fix**

*Add a distinguishing label*

Give each fleet a unique label and request it so only the intended pool matches.

.github/workflows/ci.yml:
```
# arm64 fleet carries 'arm64'; x64 fleet carries 'x64'
runs-on: [self-hosted, build, arm64]
```

*Use runner groups for isolation*

1. Assign unique, specific labels per fleet and request the exact set.
2. Use runner groups to restrict which repos and jobs reach a fleet.
3. Avoid relying on broad shared labels for routing-sensitive jobs.

**Prevent recurrence.** Give every runner fleet a unique distinguishing label.

Request specific labels for routing-sensitive jobs.

Isolate sensitive fleets behind runner groups.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-runner-label-routing-multiple

### GitHub Actions cache/restore Never Saves, Missing cache/save Step
<!-- slug: gha-cache-restore-only-no-save -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-cache-restore-only-no-save

**Symptom.** Every run is a cache miss because nothing ever saves the cache. The restore step runs but no corresponding save persists the directory after the build.

.github/workflows/ci.yml:
```
# restore only — cache is never written back
- uses: actions/cache/restore@v4
  with: { path: ~/.npm, key: npm-${{ hashFiles('package-lock.json') }} }
- run: npm ci
# (no actions/cache/save step) -> next run misses again
```

**Likely causes**
- **Split restore without save**: actions/cache/restore only reads. Unlike the combined actions/cache, it has no post step that saves, so without an explicit save the cache is never written.
- **Assuming auto-save like the combined action**: The combined actions/cache saves automatically at job end. The restore/save split trades that convenience for control, so you own the save step.

**Durable fix**

*Add a matching cache/save step*

Save with the same key (often gated on a cache miss) after the build produces the directory.

.github/workflows/ci.yml:
```
- uses: actions/cache/restore@v4
  id: cache
  with: { path: ~/.npm, key: npm-${{ hashFiles('package-lock.json') }} }
- run: npm ci
- if: steps.cache.outputs.cache-hit != 'true'
  uses: actions/cache/save@v4
  with: { path: ~/.npm, key: npm-${{ hashFiles('package-lock.json') }} }
```

*Or use the combined action*

1. Switch to actions/cache when you want automatic restore + save.
2. Use restore/save split only when you need to control when the save happens.
3. Keep the save key consistent with the restore key.

**Prevent recurrence.** Pair every actions/cache/restore with an actions/cache/save.

Use the combined actions/cache when you do not need split control.

Gate the save on a cache miss to avoid redundant uploads.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-restore-only-no-save

### GitHub Actions Cache From Another Workflow Run Not Restored
<!-- slug: gha-cache-key-from-another-run-missing -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-cache-key-from-another-run-missing

**Symptom.** A feature-branch run misses a cache that a different feature branch populated, even with the same key, because cache scoping does not share across sibling branches.

Actions log:
```
# branch feature/a saved key deps-abc123
# branch feature/b run misses it -> rebuilds
Cache not found for input keys: deps-abc123
```

**Likely causes**
- **Cache scope is per branch**: Caches are scoped to the branch that created them, plus read access to the base and default branch. A different feature branch cannot read another feature branch’s cache.
- **Expecting a global cache**: Assuming any run can read any cache by key ignores the branch-scoping rule, so cross-branch reuse silently misses.

**Durable fix**

*Seed the cache on the default branch*

Run the cache-producing workflow on the default branch so feature branches inherit it via base-branch read access.

.github/workflows/warm-cache.yml:
```
# a scheduled/push job on the default branch warms the cache
on:
  push:
    branches: [main]
# feature branches then restore it via base-branch scope
```

*Use restore-keys for partial hits*

1. Add restore-keys prefixes so a near-match from the base branch still helps.
2. Warm shared caches on the default branch, not on feature branches.
3. For cross-run artifacts (not deps), use artifacts with run-id download instead.

**Prevent recurrence.** Warm shared caches on the default branch so all branches can read them.

Use restore-keys prefixes to survive key changes and branch scoping.

Do not expect sibling feature branches to share each other’s caches.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-cache-key-from-another-run-missing

### GitHub Actions runs-on From a Matrix Expression Not Resolving
<!-- slug: gha-runs-on-expression-not-evaluated -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-runs-on-expression-not-evaluated

**Symptom.** A job using runs-on: ${{ matrix.os }} (or a fromJSON expression) never matches a runner or errors at start, because the resolved value is not a valid label or label array.

.github/workflows/ci.yml:
```
strategy:
  matrix:
    runner: ['["self-hosted","gpu"]']
runs-on: ${{ matrix.runner }}   # a string, not an array of labels
```

**Likely causes**
- **Expression resolves to the wrong type**: runs-on accepts a string, a label array, or a group object. An expression that yields a JSON string instead of an array does not become a label set.
- **Matrix value missing for some legs**: If the matrix key feeding runs-on is absent in some combinations (e.g. only added via include), those legs get an empty runs-on and cannot match.

**Durable fix**

*Resolve to a real label or array*

Use a plain string for a single label, or fromJSON to produce a real label array.

.github/workflows/ci.yml:
```
strategy:
  matrix:
    os: [ubuntu-latest, macos-latest]
runs-on: ${{ matrix.os }}          # single label string
# for an array of labels:
runs-on: ${{ fromJSON('["self-hosted","gpu"]') }}
```

*Ensure the matrix key is always present*

1. Define the runs-on key in the base matrix so every leg has it.
2. Use fromJSON when you need an actual array of labels from a string.
3. Echo the resolved value in a debug step to confirm its shape.

**Prevent recurrence.** Drive runs-on from a matrix key present in every combination.

Use fromJSON to turn a JSON string into a real label array.

Verify the resolved runs-on shape before relying on it.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-runs-on-expression-not-evaluated

### GitHub Actions Job Stuck "Waiting for a runner to pick up this job"
<!-- slug: gha-job-stuck-queued-no-runner -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-job-stuck-queued-no-runner

**Symptom.** The job sits indefinitely with "Waiting for a runner to pick up this job" and never starts. There is no failure, just an unbounded queue wait.

Actions log:
```
Requested labels: self-hosted, gpu, linux
Waiting for a runner to pick up this job...
```

**Likely causes**
- **No runner matches all requested labels**: runs-on requires a runner that carries every label listed. If no online runner has all of them (for example a missing gpu label), the job waits forever.
- **Self-hosted runner offline or busy**: A self-hosted runner that crashed, lost network, or is already running its max jobs cannot accept the queued job.
- **Out of concurrency or minutes**: Hitting the plan concurrency cap, or running out of included minutes/billing, leaves hosted jobs queued until capacity frees up.

**Durable fix**

*Match runs-on to an available runner*

Use a label set that an online runner actually carries, or a valid GitHub-hosted label.

.github/workflows/ci.yml:
```
# GitHub-hosted
runs-on: ubuntu-latest
# self-hosted: every label must exist on an online runner
runs-on: [self-hosted, linux, x64]
```

*Bring runners online and check limits*

1. Confirm self-hosted runners show as Idle/Online in repo or org settings.
2. Check that billing is active and you have not exhausted included minutes.
3. Verify you are within the concurrent-jobs limit for your plan.

**Prevent recurrence.** Keep runs-on labels in sync with the labels your runners actually register.

Monitor self-hosted runner health and auto-restart offline runners.

Watch concurrency and minutes usage so jobs do not silently queue.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-job-stuck-queued-no-runner

### GitHub Actions Self-Hosted Runner Offline, Jobs Never Picked Up
<!-- slug: gha-self-hosted-runner-offline -->
Area: github-actions · class: setup · Source: https://latchkey.dev/learn/github-actions/gha-self-hosted-runner-offline

**Symptom.** Jobs targeting the runner stay queued while the runner shows a red Offline status in repo or org settings. Restarting the runner service brings it back online.

Runner settings:
```
# in Settings > Actions > Runners
my-runner-01   Offline   self-hosted, linux, x64
```

**Likely causes**
- **Runner service stopped or crashed**: The self-hosted runner runs as a service or process. If it exits (OOM, host reboot, crash) without auto-restart, it disconnects and goes offline.
- **Lost network or expired registration**: A firewall change, lost outbound HTTPS, or an expired/revoked registration token prevents the runner from maintaining its long-poll connection to GitHub.

**Durable fix**

*Restart the runner service*

Terminal:
```
# from the runner install directory
sudo ./svc.sh status
sudo ./svc.sh start
# or reconfigure with a fresh registration token
./config.sh remove --token <OLD>
./config.sh --url https://github.com/org/repo --token <NEW>
```

*Restore connectivity and auto-recovery*

1. Confirm the host can reach github.com and *.actions.githubusercontent.com over HTTPS.
2. Install the runner as a service so it restarts after a reboot or crash.
3. Use ephemeral runners or an autoscaler for fleets that recycle frequently.

**Prevent recurrence.** Run self-hosted runners as a managed service with auto-restart.

Monitor runner online status and alert when one drops.

Use ephemeral/autoscaled runners to avoid stale long-lived agents.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/github-actions/gha-self-hosted-runner-offline

### Go "failed to initialize build cache", Fix Cache Permissions in CI
<!-- slug: go-build-cache-permission-denied -->
Area: go · class: setup · Source: https://latchkey.dev/learn/go/go-build-cache-permission-denied

**Symptom.** A build fails with `failed to initialize build cache at <path>: ... permission denied`, or `mkdir <path>: permission denied`. It often appears after switching users in a container or restoring a cache owned by root.

go output:
```
go: failed to initialize build cache at /home/runner/.cache/go-build:
	mkdir /home/runner/.cache/go-build: permission denied
```

**Likely causes**
- **GOCACHE owned by a different user**: A cache directory created as root (or restored with root ownership) is not writable by the non-root user the build runs as.
- **A read-only or missing cache path**: GOCACHE points at a path that is mounted read-only or does not exist and cannot be created by the current user.

**Durable fix**

*Point GOCACHE at a writable directory*

Set the cache to a path the build user owns.

Terminal:
```
export GOCACHE="$HOME/.cache/go-build"
mkdir -p "$GOCACHE"
go build ./...
```

*Fix ownership of a restored cache*

When a cached directory comes back owned by root, reassign it to the build user.

Terminal:
```
chown -R "$(id -u):$(id -g)" "$HOME/.cache/go-build"
```

> Cache restores can carry the ownership from whatever user saved them. Normalizing ownership after restore avoids this class of failure.

*Cache the right path for the build user*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cache/go-build
    key: go-build-${{ hashFiles('go.sum') }}
```

**Prevent recurrence.** Set `GOCACHE` to a directory the build user owns.

Normalize cache ownership after restoring it across user contexts.

Avoid running part of the build as root and part as a non-root user.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-build-cache-permission-denied

### Go "-race requires cgo", Fix Race Detector Setup in CI
<!-- slug: go-test-race-requires-cgo -->
Area: go · class: setup · Source: https://latchkey.dev/learn/go/go-test-race-requires-cgo

**Symptom.** A `go test -race ./...` step fails immediately with `-race requires cgo` or `go test: -race is only supported on <list> with cgo`. Non-race tests run fine; only the race build fails.

go test output:
```
go test: -race requires cgo
# or
-race is only supported on linux/amd64, ... and requires cgo
```

**Likely causes**
- **CGO_ENABLED=0 disables the race runtime**: A pipeline that sets `CGO_ENABLED=0` (often for static builds) turns off cgo, but the race detector cannot be built without it.
- **No C compiler on a slim runner**: The race detector needs gcc/clang. A minimal image without a C toolchain cannot build the instrumented binary.

**Durable fix**

*Enable cgo for the race step*

Turn cgo on so the race runtime can be compiled.

Terminal:
```
CGO_ENABLED=1 go test -race ./...
```

*Install a C compiler*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential
# Alpine
apk add --no-cache build-base
CGO_ENABLED=1 go test -race ./...
```

*Run race tests on a supported platform*

1. Confirm the runner OS/arch is one the race detector supports (e.g. linux/amd64).
2. Keep `CGO_ENABLED` unset or `1` for the race job specifically.
3. Bake the C toolchain into the runner image so the race build always works.

**Prevent recurrence.** Run `-race` jobs with cgo enabled and a C compiler present.

Do not set `CGO_ENABLED=0` for the race-test step.

Bake `build-essential`/`build-base` into images that run race tests.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-test-race-requires-cgo

### Go Tests "too many open files", Fix the FD Limit in CI
<!-- slug: go-test-too-many-open-files -->
Area: go · class: setup · Source: https://latchkey.dev/learn/go/go-test-too-many-open-files

**Symptom.** Tests fail intermittently with `too many open files` or `socket: too many open files`, often deep in a test that opens connections or files. It can grow worse as the suite runs, pointing at a leak, or fail immediately under high parallelism, pointing at the limit.

go test output:
```
--- FAIL: TestFetchAll (2.13s)
	client_test.go:44: Get "http://...": dial tcp: socket: too many open files
```

**Likely causes**
- **Leaked file or socket descriptors**: Tests open files, connections, or response bodies without closing them. Across many cases the descriptors accumulate until the limit is hit.
- **A low nofile ulimit on the runner**: Container or minimal runners often set a low `nofile` soft limit. A parallel suite that legitimately opens many descriptors then exceeds it.

**Durable fix**

*Close descriptors and response bodies*

Ensure every opened file, connection, and HTTP body is closed, `defer resp.Body.Close()` is the usual culprit.

Go:
```
resp, err := http.Get(url)
if err != nil { t.Fatal(err) }
defer resp.Body.Close()   // and drain it so the connection is reused
```

*Raise the file-descriptor limit*

When the suite legitimately needs many descriptors, raise the soft limit before running tests.

Terminal:
```
ulimit -n 8192
go test ./...
```

> Raising `nofile` helps when the usage is legitimate. If the count keeps climbing, fix the leak, a higher limit only delays it.

*Reduce test parallelism while you investigate*

Terminal:
```
go test -p 2 -parallel 2 ./...
```

**Prevent recurrence.** Always close files, connections, and HTTP response bodies in tests.

Set a sensible `nofile` ulimit on CI runners.

Use `httptest` servers and shared clients to bound open connections.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-test-too-many-open-files

### Go cgo "gcc: command not found", Fix Missing C Toolchain in CI
<!-- slug: go-cgo-gcc-not-found -->
Area: go · class: setup · Source: https://latchkey.dev/learn/go/go-cgo-gcc-not-found

**Symptom.** A build fails with `exec: "gcc": executable file not found in $PATH` while compiling a cgo-enabled package. Pure-Go packages build fine; only the cgo one fails, and only on images without a compiler.

go build output:
```
# runtime/cgo
exec: "gcc": executable file not found in $PATH

# or
cgo: C compiler "gcc" not found: exec: "gcc": executable file not found in $PATH
```

**Likely causes**
- **No C compiler on a slim runner image**: Minimal/Alpine images skip a C toolchain. A package with cgo (sqlite drivers, some crypto, system bindings) cannot build without gcc/clang.
- **cgo unexpectedly enabled**: A transitive dependency pulls in cgo even though your own code does not, so a build you assumed was pure Go now needs a compiler.

**Durable fix**

*Install a C toolchain*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential
# Alpine
apk add --no-cache build-base
go build ./...
```

*Disable cgo if you do not need it*

When no dependency truly requires cgo, a fully static pure-Go build avoids the compiler entirely.

Terminal:
```
CGO_ENABLED=0 go build ./...
```

> CGO_ENABLED=0 also produces a static binary that runs on scratch/distroless images. It only works if nothing in the graph genuinely needs cgo.

*Find what pulls in cgo*

1. Build with `go build -x` to see the gcc invocation and which package triggers it.
2. If a driver offers a pure-Go variant (e.g. a non-cgo SQLite), switch to it.
3. Bake the C toolchain into the runner image if cgo is unavoidable.

**Prevent recurrence.** Set `CGO_ENABLED=0` for pure-Go builds to make them portable and toolchain-free.

Bake `build-essential`/`build-base` into images that compile cgo packages.

Prefer pure-Go driver variants where they exist.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/go/go-cgo-gcc-not-found

### Testcontainers "Could not find a valid Docker environment" in CI
<!-- slug: testcontainers-no-docker-environment-ci -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/testcontainers-no-docker-environment-ci

**Symptom.** Tests using `@Testcontainers` fail in setup with `Could not find a valid Docker environment. Please see logs and check the configuration`. Often the daemon is not started or the socket is unreachable.

junit:
```
org.testcontainers ... IllegalStateException:
Could not find a valid Docker environment. Please see logs and check the configuration
        at org.testcontainers.dockerclient.DockerClientProviderStrategy...
```

**Likely causes**
- **No Docker daemon available on the runner**: The runner has no Docker installed/started, or the user cannot access the Docker socket, so Testcontainers cannot connect.
- **Wrong DOCKER_HOST or transient socket blip**: A misconfigured `DOCKER_HOST`/`TESTCONTAINERS_*` var points at nothing, or the daemon was briefly not ready when tests started (transient).

**Durable fix**

*Ensure Docker is present and reachable*

Confirm the daemon is up before tests run; on hosted Linux runners Docker is usually available.

.github/workflows/ci.yml:
```
- run: docker info        # must succeed before tests
- run: ./gradlew test     # Testcontainers connects to the daemon
```

*Fix host/permissions configuration*

1. Verify `DOCKER_HOST` (and any `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE`) point at the real socket.
2. Ensure the job user has access to the Docker socket.
3. On self-managed runners, start the Docker service in a setup step.

**Prevent recurrence.** Run Testcontainers on runners with a ready Docker daemon, assert `docker info` early, and keep `DOCKER_HOST`/socket configuration correct.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/testcontainers-no-docker-environment-ci

### Testcontainers "Container startup failed" in CI, Fix Container Boot
<!-- slug: testcontainers-container-startup-failed-ci -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/testcontainers-container-startup-failed-ci

**Symptom.** A `@Testcontainers` test fails with `ContainerLaunchException: Container startup failed` or `Timed out waiting for container port to open` / `Wait strategy failed`. The container may have pulled slowly or crashed during init.

junit:
```
org.testcontainers.containers.ContainerLaunchException: Container startup failed for image postgres:16
Caused by: org.testcontainers.containers.ContainerLaunchException:
Timed out waiting for container port to open (localhost ports: [49213] should be listening)
```

**Likely causes**
- **Wait strategy or readiness timeout**: The default/declared wait strategy did not match how the container signals readiness, or the container was slow to start within the timeout (sometimes transient under load).
- **Image pull or container crash on boot**: A slow registry pull, or the container exiting on startup (bad env/config), prevents it from ever listening.

**Durable fix**

*Use an accurate wait strategy with headroom*

Wait on the real readiness signal (log line or HTTP) with a generous timeout.

java:
```
var db = new GenericContainer<>("postgres:16")
    .withExposedPorts(5432)
    .waitingFor(Wait.forLogMessage(".*database system is ready to accept connections.*\\s", 2)
        .withStartupTimeout(Duration.ofSeconds(120)));
```

*Diagnose the boot failure*

1. Read the container logs Testcontainers prints on failure to see if it crashed on startup.
2. Pre-pull or pin images to avoid slow first-run pulls inside the timeout.
3. Check the env/config passed to the container is valid for that image.

**Prevent recurrence.** Pin and pre-pull images, set readiness-accurate wait strategies with adequate timeouts, and validate container config so startup is reliable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/testcontainers-container-startup-failed-ci

### Maven "No compiler is provided" (JRE not JDK), Fix in CI
<!-- slug: maven-no-compiler-is-provided -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/maven-no-compiler-is-provided

**Symptom.** The compile goal fails immediately with `No compiler is provided in this environment. Perhaps you are running on a JRE rather than a JDK?`, JAVA_HOME points at a JRE directory.

mvn output:
```
[ERROR] Failed to execute goal
org.apache.maven.plugins:maven-compiler-plugin:3.13.0:compile (default-compile)
on project app: No compiler is provided in this environment.
Perhaps you are running on a JRE rather than a JDK?
```

**Likely causes**
- **JAVA_HOME points at a JRE**: A JRE ships `java` but not `javac` or the compiler API. If JAVA_HOME (or PATH) resolves a JRE, the compiler plugin has nothing to compile with.
- **Only a JRE installed on the runner**: A minimal image or one provisioned with a runtime-only package has no JDK, so the build can run Maven but cannot compile.

**Durable fix**

*Install a full JDK and point JAVA_HOME at it*

Provision a JDK (not a JRE) and set JAVA_HOME to its home directory.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'   # installs a full JDK with javac
- run: javac -version    # confirm the compiler exists
```

*Verify javac is present in a container build*

On a bare image, install the JDK package and confirm javac is on PATH.

Terminal:
```
apt-get update && apt-get install -y openjdk-21-jdk
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
javac -version
```

> A retry on the same image fails identically, this clears only once a JDK with javac is actually installed and selected.

**Prevent recurrence.** Always provision a JDK (not a JRE) in CI and assert `javac -version`.

Point JAVA_HOME at a JDK home, never a JRE.

Use JDK base images for container builds.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-no-compiler-is-provided

### Maven "Could not create local repository", Fix ~/.m2 Permissions
<!-- slug: maven-could-not-create-local-repository -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/maven-could-not-create-local-repository

**Symptom.** Maven fails at startup with `Could not create local repository at /path/.m2/repository` before resolving anything. The path is unwritable for the user the job runs as.

mvn output:
```
[ERROR] Could not create local repository at /home/runner/.m2/repository
-> [Help 1]
```

**Likely causes**
- **Unwritable or wrong-owner ~/.m2**: In a container, the job user may differ from the directory owner, or HOME may be unset, so Maven cannot create `~/.m2/repository`.
- **localRepository points at a read-only path**: A `<localRepository>` in settings.xml (or `-Dmaven.repo.local`) pointing at a read-only mount or a non-existent parent cannot be created.

**Durable fix**

*Point the local repo at a writable path*

Set a job-local, writable repository directory explicitly.

Terminal:
```
mvn -B -Dmaven.repo.local=$PWD/.m2/repository verify
```

*Fix ownership and HOME in containers*

Ensure HOME is set and the .m2 directory is owned by the job user.

Terminal:
```
export HOME=/root
mkdir -p "$HOME/.m2/repository"
chown -R "$(id -u):$(id -g)" "$HOME/.m2"
```

> A retry will not help if the path stays read-only, fix the permission or repoint the local repository to a writable location.

**Prevent recurrence.** Set `-Dmaven.repo.local` to a writable, cacheable path in CI.

Ensure HOME and ownership are correct for the job user in containers.

Avoid mounting ~/.m2 read-only when the build must write to it.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-could-not-create-local-repository

### Maven/Gradle "JAVA_HOME is set to an invalid directory", Fix in CI
<!-- slug: jvm-java-home-invalid-directory -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/jvm-java-home-invalid-directory

**Symptom.** The build script aborts at startup with `The JAVA_HOME environment variable is not defined correctly` / `JAVA_HOME is set to an invalid directory`, before Maven or Gradle does any work.

Terminal:
```
The JAVA_HOME environment variable is not defined correctly,
this environment variable is needed to run this program.
NB: JAVA_HOME should point to a JDK not a JRE
```

**Likely causes**
- **JAVA_HOME points at a wrong or non-existent path**: A stale path, a trailing `/bin` (it should be the home, not the bin dir), or a directory that was removed makes JAVA_HOME invalid.
- **JAVA_HOME unset or pointing at a JRE**: If JAVA_HOME is empty, or points at a JRE rather than a JDK, the build tool’s validation rejects it.

**Durable fix**

*Set JAVA_HOME to a real JDK home*

Let setup-java export it, or set it explicitly to the JDK home directory (not its bin).

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'
- run: echo "JAVA_HOME=$JAVA_HOME" && ls "$JAVA_HOME/bin/java"
```

*Fix the path in a container build*

Point JAVA_HOME at the JDK home and confirm java/javac exist under it.

Terminal:
```
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64
test -x "$JAVA_HOME/bin/javac" && echo OK
```

> A retry will not help while the path is wrong, this clears only once JAVA_HOME points at a directory that actually contains a JDK.

**Prevent recurrence.** Use setup-java (or a JDK base image) so JAVA_HOME is set correctly.

Point JAVA_HOME at the JDK home, never its `/bin` subdirectory or a JRE.

Assert `$JAVA_HOME/bin/javac` exists early in the job.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-java-home-invalid-directory

### Maven "Cannot find the class file for java.lang.Object", Fix Broken JDK
<!-- slug: maven-cannot-find-class-file-java-lang-object -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/maven-cannot-find-class-file-java-lang-object

**Symptom.** Compilation fails with `cannot access Object` / `Cannot find the class file for java.lang.Object`, or `bad class file` for a core JDK class. The error is about the JDK, not your code, your sources never get a chance to compile.

mvn output:
```
[ERROR] COMPILATION ERROR :
[ERROR] error: cannot access Object
  bad class file: ... cannot find the class file for java.lang.Object
[ERROR] Failed to execute goal
org.apache.maven.plugins:maven-compiler-plugin:3.13.0:compile
```

**Likely causes**
- **Broken or incomplete JDK install**: A truncated download, a partially-extracted archive, or a stripped image missing `lib/modules` (or `rt.jar` on JDK 8) means the compiler cannot load the core classes.
- **Wrong bootclasspath or JAVA_HOME**: A manually overridden `-bootclasspath`, or a JAVA_HOME pointing at a directory that is not a real JDK home, leaves the core library unreachable.

**Durable fix**

*Reinstall a clean, complete JDK*

Provision a full JDK from a trusted distribution and confirm it is intact.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'
- run: |
    java -version
    ls "$JAVA_HOME/lib/modules"   # core image must exist (JDK 9+)
```

*Remove a bad bootclasspath override*

Let the compiler use the JDK’s own core library, do not override the bootclasspath unless you truly mean to.

Terminal:
```
# verify JAVA_HOME is a real JDK home
echo "$JAVA_HOME"
"$JAVA_HOME/bin/javac" -version
```

> A clean reinstall on a fresh runner image clears a corrupt download; the same broken/stripped JDK image fails identically until replaced.

**Prevent recurrence.** Use `setup-java` or a known-good JDK base image rather than ad hoc downloads.

Verify the JDK is complete (`java -version`, core module image present) early in CI.

Avoid overriding `-bootclasspath` unless cross-compiling deliberately.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/maven-cannot-find-class-file-java-lang-object

### Gradle "No locally installed toolchains match", Fix JDK Toolchain in CI
<!-- slug: gradle-no-locally-installed-toolchains-match -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/gradle-no-locally-installed-toolchains-match

**Symptom.** The build fails with `No matching toolchains found for the requested specification` and `No locally installed toolchains match (and toolchain auto-provisioning is not enabled)`, naming the requested version (e.g. `{languageVersion=21, ...}`).

gradle output:
```
* What went wrong:
Could not determine the dependencies of task ':app:compileJava'.
> Failed to calculate the value of task ':app:compileJava' property 'javaCompiler'.
   > No matching toolchains found for the requested specification:
     {languageVersion=21, vendor=any, implementation=vendor-specific}.
     No locally installed toolchains match and toolchain download repositories
     have not been configured.
```

**Likely causes**
- **Requested JDK not installed on the runner**: The `java.toolchain { languageVersion = 21 }` needs a JDK 21 present. If CI only provisioned JDK 17, no local toolchain matches.
- **Auto-provisioning disabled with no download repo**: Toolchain download requires a configured provisioning repository (e.g. the Foojay resolver) and network access. Disabled or unconfigured, Gradle cannot fetch the missing JDK.

**Durable fix**

*Provision the requested JDK in CI*

Install the JDK the toolchain asks for so a local toolchain matches. setup-java exposes it for auto-detection.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'   # satisfies languageVersion = 21
```

*Enable toolchain auto-provisioning*

Add the Foojay toolchains resolver so Gradle can download a matching JDK when none is installed.

settings.gradle.kts:
```
// settings.gradle.kts
plugins {
    id("org.gradle.toolchains.foojay-resolver-convention") version "0.8.0"
}
```

> Installing the requested JDK (or enabling auto-download) is the fix, until a matching toolchain exists, the build fails identically every run.

**Prevent recurrence.** Provision the toolchain JDK in CI with setup-java, and let Gradle auto-detect it.

Add the Foojay resolver so a missing toolchain can be downloaded.

Keep `languageVersion` aligned with a JDK that CI actually installs.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-no-locally-installed-toolchains-match

### Gradle Toolchain "No compatible toolchains found" (Detection), Fix in CI
<!-- slug: jvm-toolchain-no-jdk-detected -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/jvm-toolchain-no-jdk-detected

**Symptom.** The build fails with `No compatible toolchains found for request specification: {languageVersion=21, ...} (auto-detect false, auto-download false)`. A JDK 21 may even be installed, but Gradle is not detecting it.

gradle output:
```
> No compatible toolchains found for request specification:
  {languageVersion=21, vendor=any, implementation=vendor-specific}
  (auto-detect false, auto-download false).
```

**Likely causes**
- **Requested JDK not installed where Gradle detects**: The toolchain `languageVersion` has no matching JDK in Gradle’s detected installations, so there is nothing to select.
- **Auto-detect/auto-download disabled**: With `org.gradle.java.installations.auto-detect=false` (or auto-download off) Gradle will neither scan standard locations nor fetch a JDK, so an uninstalled toolchain simply fails.

**Durable fix**

*Install the JDK and point Gradle at it*

Provision the requested JDK and pass its path via the installations property.

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'
- run: ./gradlew build \
    -Dorg.gradle.java.installations.paths=$JAVA_HOME
```

*Re-enable detection (or auto-download)*

Let Gradle scan standard install locations, or allow it to download a matching JDK.

gradle.properties:
```
# gradle.properties
org.gradle.java.installations.auto-detect=true
# optionally allow download (needs a resolver plugin):
org.gradle.java.installations.auto-download=true
```

> Installing or pointing Gradle at the JDK is mechanical setup. With detection and download both off and the JDK absent, it fails identically every run until one of those is changed.

**Prevent recurrence.** Install the toolchain JDK in CI and pass `org.gradle.java.installations.paths`.

Keep `auto-detect` on, or configure a download resolver, so toolchains can resolve.

Assert the toolchain resolves early (e.g. `./gradlew javaToolchains`).

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jvm-toolchain-no-jdk-detected

### Java "jlink"/"jpackage" Failed, Fix Custom Runtime/Installer Builds in CI
<!-- slug: jdk-jlink-jpackage-failed -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/jdk-jlink-jpackage-failed

**Symptom.** A `jlink`/`jpackage` step fails with `Error: Module <name> not found`, `Error: automatic module cannot be used with jlink`, or jpackage erroring that an external packaging tool is missing.

build output:
```
Error: Module com.example.app not found, required by com.example.cli
# or, for an automatic module:
Error: automatic module cannot be used with jlink:
  commons.lang3 from .../commons-lang3-3.14.0.jar
```

**Likely causes**
- **Module missing from the module path**: jlink resolves a closed set of modules. If a required module is not on `--module-path`, or a `requires` names a module that is not there, resolution fails.
- **Automatic module or a missing packaging tool**: jlink rejects automatic modules (plain jars on the module path). jpackage shells out to platform tools (e.g. for deb/rpm/msi); if that tool is absent, packaging fails.

**Durable fix**

*Put every required module on the path*

Ensure all modules jlink needs are on `--module-path`, and avoid automatic modules in the image.

Terminal:
```
jlink \
  --module-path "$JAVA_HOME/jmods:target/modules" \
  --add-modules com.example.app \
  --output target/runtime
```

*Install the jpackage platform tool*

Provision the OS packaging tool jpackage invokes (and a full JDK that ships jpackage).

.github/workflows/ci.yml:
```
- uses: actions/setup-java@v4
  with:
    distribution: temurin
    java-version: '21'   # full JDK ships jlink + jpackage
# on Linux, install the packaging tool jpackage shells out to (e.g. fakeroot/dpkg or rpm)
```

> Installing a missing JDK/packaging tool is mechanical setup; a missing or automatic module fails identically until the module path is corrected, jlink cannot consume automatic modules.

**Prevent recurrence.** Keep all required modules on the module path; avoid automatic modules in jlink images.

Use a full JDK that ships jlink and jpackage, and install platform packaging tools.

Verify the image resolves (`jlink --suggest-providers` / a dry assemble) before packaging.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/jdk-jlink-jpackage-failed

### Gradle Build Cache Errors, "Corrupted" / Cache Miss in CI
<!-- slug: gradle-build-cache-corruption -->
Area: java-jvm · class: setup · Source: https://latchkey.dev/learn/java-jvm/gradle-build-cache-corruption

**Symptom.** Builds fail intermittently with a cache-unpack error, or a task is incorrectly marked `FROM-CACHE` and produces stale outputs. Deleting the cache makes it pass, which points squarely at the cache.

gradle output:
```
> Task :app:compileJava FROM-CACHE
> Could not load entry ... from the build cache:
  Cache entry 'a1b2c3...' is corrupt. Could not unpack.
```

**Likely causes**
- **Partially written cache entry**: An interrupted or OOM-killed build can leave a half-written entry in the local or remote build cache. Reading it later fails to unpack.
- **Non-reproducible task inputs**: A task whose inputs are not fully declared can be served a stale cached output that no longer matches reality, producing wrong-looking results.

**Durable fix**

*Clear the cache and rebuild clean*

Remove the local build cache and force a fresh build to confirm the cache was the problem.

Terminal:
```
rm -rf ~/.gradle/caches/build-cache-1
./gradlew clean build --no-build-cache
```

*Key the CI cache so corruption cannot persist*

Use a cache key that changes with build inputs, and avoid caching across interrupted runs.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.gradle/caches
    key: gradle-${{ runner.os }}-${{ hashFiles('**/*.gradle*', 'gradle/wrapper/gradle-wrapper.properties') }}
```

**Prevent recurrence.** Avoid persisting the cache from interrupted/OOM-killed runs.

Ensure tasks fully declare inputs/outputs so caching stays correct.

Use a versioned cache key tied to build scripts and wrapper version.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/java-jvm/gradle-build-cache-corruption

### Playwright "Executable doesn't exist", Run npx playwright install
<!-- slug: playwright-executable-doesnt-exist-in-ci -->
Area: test-runners · class: setup · Source: https://latchkey.dev/learn/test-runners/playwright-executable-doesnt-exist-in-ci

**Symptom.** Tests fail before running with "browserType.launch: Executable doesn't exist at .../chromium-XXXX/chrome-linux/chrome." The message even prints the install command; every test errors identically because no browser is present.

playwright:
```
browserType.launch: Executable doesn't exist at
/home/runner/.cache/ms-playwright/chromium-1140/chrome-linux/chrome

Looks like Playwright Test or Playwright was just installed or updated.
Please run the following command to download new browsers:
    npx playwright install
```

**Likely causes**
- **Browsers never downloaded**: `npm ci` installs `@playwright/test` but not the browser binaries. Without an explicit `playwright install` step, the executable is missing.
- **Version drift between package and cache**: After a Playwright upgrade, the new version expects a newer browser build than what is cached, so the path it looks for does not exist.

**Durable fix**

*Install the browsers (with OS deps)*

Run the install step after `npm ci`; `--with-deps` also installs the Linux system libraries the browsers need.

Terminal:
```
npm ci
npx playwright install --with-deps
npx playwright test
```

*Or use the official Playwright image*

.github/workflows/ci.yml:
```
# in CI
container: mcr.microsoft.com/playwright:v1.49.0-jammy
```

> A self-healing managed runner (Latchkey) auto-retries transient install/download failures, but a missing install step recurs until added, pin the install and cache `~/.cache/ms-playwright`.

**Prevent recurrence.** Run `npx playwright install --with-deps` after dependency install in CI.

Cache `~/.cache/ms-playwright` keyed on the Playwright version.

Prefer the official Playwright Docker image for a matched toolchain.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-executable-doesnt-exist-in-ci

### Playwright "Host system is missing dependencies" in CI
<!-- slug: playwright-install-deps-missing-libraries -->
Area: test-runners · class: setup · Source: https://latchkey.dev/learn/test-runners/playwright-install-deps-missing-libraries

**Symptom.** Launch fails with "Host system is missing dependencies to run browsers" and a list of missing `.so` libraries, or "error while loading shared libraries: libnss3.so." Common in slim base images.

playwright:
```
Host system is missing dependencies to run browsers.
Missing libraries:
    libnss3.so
    libatk-1.0.so.0
    libgbm.so.1

Please install them with the following command:
    npx playwright install-deps
```

**Likely causes**
- **Slim base image without browser libs**: Minimal Linux images (alpine, slim) omit the X/graphics/font libraries Chromium and Firefox link against, so the browser cannot start.
- **install-deps step skipped**: `npx playwright install` downloaded the browsers but `install-deps` (or `--with-deps`) was never run, so the OS packages are missing.

**Durable fix**

*Install the system dependencies*

Run `install-deps` (root/sudo) or use `--with-deps` when installing browsers.

Terminal:
```
sudo npx playwright install-deps
# or in one step:
npx playwright install --with-deps
```

*Or use the official Playwright image*

.github/workflows/ci.yml:
```
container: mcr.microsoft.com/playwright:v1.49.0-jammy
```

> Self-healing managed runners (Latchkey) auto-retry transient setup failures, but a missing dependency layer recurs until baked in, prefer the official image or a cached deps step.

**Prevent recurrence.** Use `--with-deps` or the official Playwright image in CI.

Pin the image so browser libraries match the Playwright version.

Avoid alpine/slim images for browser tests unless deps are added.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-install-deps-missing-libraries

### Cypress "Verification of Cypress binary timed out" in CI
<!-- slug: cypress-binary-verification-timed-out -->
Area: test-runners · class: setup · Source: https://latchkey.dev/learn/test-runners/cypress-binary-verification-timed-out

**Symptom.** CI fails before any spec with "Verification of Cypress binary timed out" or "Cypress failed to start... This may be due to a missing dependency." Re-running after clearing the cache often succeeds.

cypress:
```
Verifying Cypress can run /root/.cache/Cypress/13.6.0/Cypress

Cypress verification timed out.

This command failed with the following output:
  Xvfb exited with a non zero exit code...
```

**Likely causes**
- **Corrupt or incomplete binary cache**: A partially downloaded or cached Cypress binary (often from an interrupted install or a stale CI cache) fails the verification smoke test.
- **Missing system libraries**: The verification launches the browser via Xvfb; missing libs (libgtk, libnss3, Xvfb) make it fail or hang to a timeout.

**Durable fix**

*Clear the cache and reinstall*

Terminal:
```
npx cypress cache clear
npm ci
npx cypress verify
```

*Install required libraries / use the image*

.github/workflows/ci.yml:
```
# Cypress factory image ships browsers + deps
container: cypress/factory:latest
```

> Self-healing managed runners (Latchkey) auto-retry transient download/verification failures; a corrupt cache or missing deps recurs until cleared or installed.

**Prevent recurrence.** Cache `~/.cache/Cypress` keyed on the Cypress version, and validate it.

Use the official `cypress/factory` image so deps are present.

Run `cypress verify` as an explicit step after install.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/cypress-binary-verification-timed-out

### Puppeteer "Failed to launch the browser process" (no sandbox)
<!-- slug: puppeteer-failed-to-launch-no-sandbox -->
Area: test-runners · class: setup · Source: https://latchkey.dev/learn/test-runners/puppeteer-failed-to-launch-no-sandbox

**Symptom.** Launch fails with "Failed to launch the browser process!" and "Running as root without --no-sandbox is not supported," or a "No usable sandbox!" message. No page ever opens.

puppeteer:
```
Error: Failed to launch the browser process!

[0617/120000.123:FATAL:zygote_host_impl_linux.cc(...)] No usable sandbox!
Update your kernel or see https://chromium.../suid_sandbox_development.md
```

**Likely causes**
- **Running as root without --no-sandbox**: CI containers run as root, where Chrome's setuid sandbox is unavailable. Without `--no-sandbox` the process refuses to start.
- **Missing headless/shm flags**: In a constrained container Chrome also needs `--disable-dev-shm-usage` (and headless) to avoid crashing on the small default `/dev/shm`.

**Durable fix**

*Pass CI-safe launch args*

test.js:
```
const browser = await puppeteer.launch({
  headless: 'new',
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
});
```

*Or raise container shared memory*

Terminal:
```
docker run --shm-size=2g ...   # instead of --disable-dev-shm-usage
```

> These are mechanical environment fixes; once the flags/shm are right the crash stops, and a self-healing managed runner (Latchkey) auto-retries transient launch failures from a misconfigured container.

**Prevent recurrence.** Always launch with `--no-sandbox --disable-dev-shm-usage` in CI.

Raise `--shm-size` for browser-heavy jobs.

Bake a known-good Chrome into the runner image.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/puppeteer-failed-to-launch-no-sandbox

### Puppeteer "Could not find Chromium", Browser Not Downloaded in CI
<!-- slug: puppeteer-could-not-find-chromium -->
Area: test-runners · class: setup · Source: https://latchkey.dev/learn/test-runners/puppeteer-could-not-find-chromium

**Symptom.** Launch fails with "Could not find Chromium (rev. NNNNNN). This can occur if either you did not perform an installation before running the script..." No browser is present to drive.

puppeteer:
```
Error: Could not find Chromium (rev. 1108766). This can occur if either:
 1. you did not perform an installation before running the script
    (e.g. `npm install`) or
 2. your cache path is incorrectly configured.
```

**Likely causes**
- **Download skipped at install**: `PUPPETEER_SKIP_DOWNLOAD`/`PUPPETEER_SKIP_CHROMIUM_DOWNLOAD` was set, or `puppeteer-core` (which never downloads a browser) is used, so no Chromium was fetched.
- **Cache path mismatch**: A custom `PUPPETEER_CACHE_DIR` at install time differs from runtime, or the CI cache was restored to a different path, so Puppeteer cannot find the build it expects.

**Durable fix**

*Install the browser explicitly*

Terminal:
```
npx puppeteer browsers install chrome
# and unset any skip-download env var in CI
```

*Pin a consistent cache dir*

.npmrc:
```
# .npmrc or CI env
PUPPETEER_CACHE_DIR=/home/runner/.cache/puppeteer
```

> Self-healing managed runners (Latchkey) auto-retry transient download failures, but a skipped install or mismatched cache recurs until fixed.

**Prevent recurrence.** Run `puppeteer browsers install chrome` after `npm ci` if downloads are skipped.

Set a stable `PUPPETEER_CACHE_DIR` for both install and run, and cache it.

Use `puppeteer` (not `puppeteer-core`) when you want a bundled browser.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/puppeteer-could-not-find-chromium

### Headless Browser "error while loading shared libraries" in CI
<!-- slug: headless-browser-missing-libs-ci-container -->
Area: test-runners · class: setup · Source: https://latchkey.dev/learn/test-runners/headless-browser-missing-libs-ci-container

**Symptom.** The browser fails to launch with "error while loading shared libraries: libnss3.so: cannot open shared object file," regardless of which runner (Playwright, Puppeteer, Selenium, Karma) drives it.

CI log:
```
/root/.cache/.../chrome: error while loading shared libraries:
libnss3.so: cannot open shared object file: No such file or directory
```

**Likely causes**
- **Slim base image without browser libraries**: Minimal images (alpine, debian-slim, distroless) omit the X/graphics/audio/font libraries Chromium and Firefox need, so the binary cannot load.
- **Browser installed without its OS deps**: The browser was downloaded by the test tool, but no step installed the matching system packages (`install-deps`, apt packages).

**Durable fix**

*Install the required system libraries*

Terminal:
```
apt-get update && apt-get install -y \
  libnss3 libatk1.0-0 libatk-bridge2.0-0 libgbm1 \
  libasound2 libxkbcommon0 fonts-liberation
```

*Or use a browser-ready image*

.github/workflows/ci.yml:
```
# Playwright, Cypress, and Selenium publish full images with deps
container: mcr.microsoft.com/playwright:v1.49.0-jammy
```

> Self-healing managed runners (Latchkey) auto-retry transient setup failures, but a missing library layer recurs until installed, bake the deps in or use a full image.

**Prevent recurrence.** Use the tool's official browser-ready image in CI.

If using a slim image, install browser deps in the build, not per-run.

Pin the image so libraries match the browser version.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/headless-browser-missing-libs-ci-container

### Xcode "xcrun: error: invalid active developer path" in CI
<!-- slug: xcrun-error-active-developer-path -->
Area: more-languages · class: setup · Source: https://latchkey.dev/learn/more-languages/xcrun-error-active-developer-path

**Symptom.** A tool invocation through `xcrun` (e.g. `xcrun simctl`, `xcrun altool`) fails with "invalid active developer path" or "unable to find utility". It happens on images where the selected Xcode path does not exist.

Terminal:
```
xcrun: error: invalid active developer path
(/Applications/Xcode_15.0.app/Contents/Developer),
missing xcrun at: .../usr/bin/xcrun
```

**Likely causes**
- **xcode-select points at a missing Xcode**: The runner image upgraded Xcode, but the selected developer path still references the old `Xcode_15.0.app`, which is no longer installed.
- **Command Line Tools not installed**: On a bare image without the CLT, `xcrun` has no developer directory to resolve utilities from.

**Durable fix**

*Select an Xcode that exists on the runner*

List the installed Xcodes and point `xcode-select` at one of them.

Terminal:
```
ls /Applications | grep Xcode
sudo xcode-select -s /Applications/Xcode_16.2.app/Contents/Developer
xcrun --version
```

*Install or reset the Command Line Tools*

If no full Xcode is needed, install the CLT and reset the path.

Terminal:
```
xcode-select --install
sudo xcode-select --reset
```

**Prevent recurrence.** Pin the Xcode version your image ships and select it explicitly in CI.

Run `xcode-select -p` early to assert the path is valid.

Avoid hardcoding an Xcode app path that a newer image may not have.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/xcrun-error-active-developer-path

### iOS Simulator "Unable to boot device" in CI
<!-- slug: simulator-unable-to-boot-device -->
Area: more-languages · class: setup · Source: https://latchkey.dev/learn/more-languages/simulator-unable-to-boot-device

**Symptom.** A test run or `xcrun simctl boot` fails with "Unable to boot device in current state: Booted" or "...: Failed". Re-running sometimes works once the stuck device is reset, but a missing runtime fails every time.

simctl output:
```
An error was encountered processing the command (domain=NSPOSIXErrorDomain, code=...):
Unable to boot device in current state: Booted
# or
Unable to boot device because we cannot determine the runtime bundle.
```

**Likely causes**
- **Simulator stuck in a bad state**: A simulator left "Booted" or half-initialized from a prior job cannot be booted again until it is shut down or erased.
- **Missing runtime or starved resources**: The requested OS runtime is not installed, or the runner is low on memory/CPU, so CoreSimulator cannot bring the device up.

**Durable fix**

*Shut down and erase before booting*

Reset simulator state so a stuck device does not block the boot.

Terminal:
```
xcrun simctl shutdown all
xcrun simctl erase all
xcrun simctl boot "iPhone 16"
```

*Boot a device whose runtime is installed*

List available runtimes/devices and target one that exists on the runner.

Terminal:
```
xcrun simctl list runtimes
xcrun simctl list devices available
```

**Prevent recurrence.** Shut down/erase simulators at the start of the job for a clean state.

Target a simulator+runtime the runner image actually ships.

Avoid booting many simulators at once on small runners.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/simulator-unable-to-boot-device

### Elixir "dialyzer" PLT Build Fails in CI
<!-- slug: mix-dialyzer-plt-failed -->
Area: more-languages · class: setup · Source: https://latchkey.dev/learn/more-languages/mix-dialyzer-plt-failed

**Symptom.** `mix dialyzer` fails to find or build the PLT, or it rebuilds the entire PLT from scratch (taking many minutes) on every run because the PLT was not cached. A stale PLT can also error after an OTP/Elixir bump.

mix output:
```
Could not find PLT file _build/dev/dialyxir_erlang-26_elixir-1.16.plt
# or
Old PLT file is invalid because it was built with a different OTP version.
```

**Likely causes**
- **PLT missing or not cached**: Without a cached PLT, dialyzer rebuilds it from the OTP/Elixir stdlib and your deps every run, slow and occasionally flaky.
- **PLT stale against the toolchain**: A PLT built for a different OTP/Elixir version is invalid after an upgrade and must be rebuilt.

**Durable fix**

*Cache the PLT keyed on the toolchain*

Cache the PLT directory so it is reused, keyed on OTP/Elixir and `mix.lock`.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: priv/plts
    key: plt-otp26-elixir1.16-${{ hashFiles('mix.lock') }}
- run: mix dialyzer --plt
```

*Build the PLT explicitly before analyzing*

Generate the PLT once, then run the analysis.

Terminal:
```
mix dialyzer --plt
mix dialyzer
```

> Point dialyxir at a stable PLT path (e.g. `priv/plts`) in `mix.exs` so it is cacheable across runs.

**Prevent recurrence.** Cache the PLT keyed on OTP/Elixir version and `mix.lock`.

Store the PLT at a fixed path so caching is straightforward.

Rebuild the PLT when you bump OTP or Elixir.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/mix-dialyzer-plt-failed

### Phoenix "mix assets.deploy" Fails in CI
<!-- slug: phoenix-assets-deploy-failed -->
Area: more-languages · class: setup · Source: https://latchkey.dev/learn/more-languages/phoenix-assets-deploy-failed

**Symptom.** `mix assets.deploy` (often part of a release build) fails, esbuild/tailwind "could not be found / installed", a missing input file, or an error in `phx.digest`. The runtime release then has no compiled assets.

mix output:
```
** (RuntimeError) esbuild could not be found ...
You can install it by running: mix esbuild.install
# or
** (File.Error) could not read file "assets/css/app.css": no such file or directory
```

**Likely causes**
- **esbuild/tailwind binary not installed**: The `esbuild`/`tailwind` Mix packages download a platform binary. If `mix esbuild.install` (or the tailwind equivalent) did not run, the binary is missing.
- **Missing asset input or wrong path**: A referenced source file (`assets/css/app.css`, a JS entrypoint) is absent or misconfigured, so the bundle step cannot read it.

**Durable fix**

*Install the asset toolchain binaries*

Install esbuild/tailwind before deploying assets.

Terminal:
```
mix esbuild.install --if-missing
mix tailwind.install --if-missing
mix assets.deploy
```

*Verify inputs and run the steps in order*

assets.deploy runs minify then digest, make sure inputs exist and dependencies are fetched.

Terminal:
```
mix deps.get
mix assets.deploy
# assets.deploy = esbuild/tailwind --minify + phx.digest
```

**Prevent recurrence.** Run `mix esbuild.install --if-missing` (and tailwind) in CI before assets.deploy.

Cache the installed esbuild/tailwind binaries between runs.

Keep asset entrypoint paths in `config/config.exs` accurate.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/phoenix-assets-deploy-failed

### Flutter "Flutter SDK not found" in CI
<!-- slug: flutter-sdk-not-found -->
Area: more-languages · class: setup · Source: https://latchkey.dev/learn/more-languages/flutter-sdk-not-found

**Symptom.** A step fails with "flutter: command not found" or the Android Gradle build reports "Flutter SDK not found. Define location with flutter.sdk in local.properties". Nothing builds because the SDK is absent.

CI log:
```
Flutter SDK not found. Define location with flutter.sdk in the
local.properties file.
# or
./scripts/build.sh: line 2: flutter: command not found
```

**Likely causes**
- **Flutter not installed on the runner**: A bare runner image does not ship Flutter. Without a setup step, no `flutter` binary exists.
- **SDK present but not on PATH or in local.properties**: Flutter was downloaded but its `bin` is not on PATH, or the Android build cannot find `flutter.sdk` in `android/local.properties`.

**Durable fix**

*Install Flutter with the setup action*

Use the maintained setup action so PATH and the SDK are configured for you.

.github/workflows/ci.yml:
```
- uses: subosito/flutter-action@v2
  with:
    channel: stable
    flutter-version: '3.24.0'
- run: flutter --version
```

*Put Flutter on PATH manually*

If you install Flutter yourself, export its bin directory for later steps.

Terminal:
```
git clone https://github.com/flutter/flutter.git -b stable --depth 1
echo "$PWD/flutter/bin" >> "$GITHUB_PATH"
flutter precache
```

**Prevent recurrence.** Use a Flutter setup action and pin the version.

Cache the Flutter SDK and pub cache keyed on your lockfile.

Run `flutter doctor` early to confirm the toolchain is present.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/flutter-sdk-not-found

### Elixir "could not compile dependency" in CI
<!-- slug: elixir-could-not-compile-dependency -->
Area: more-languages · class: setup · Source: https://latchkey.dev/learn/more-languages/elixir-could-not-compile-dependency

**Symptom.** `mix compile` or `mix deps.compile` fails with "could not compile dependency :dep, ... run mix deps.compile dep for more information". The error above it points at a native build failure or an Erlang/Elixir version mismatch.

mix output:
```
==> bcrypt_elixir
could not compile dependency :bcrypt_elixir, "mix compile" failed.
You can recompile this dependency with "mix deps.compile bcrypt_elixir --force"
** (Mix) "cc" exited with status 1
```

**Likely causes**
- **Missing native build toolchain or library**: Dependencies with NIFs (bcrypt_elixir, comeonin C bits, fast_html) need a C compiler and headers. A slim runner image without `build-essential`/`make` cannot compile them.
- **Stale build artifacts or version mismatch**: A `_build` directory compiled against a different Erlang/OTP or Elixir version, or restored from a bad cache, can break compilation until cleaned.

**Durable fix**

*Install the build toolchain*

Add a compiler and make so NIF-based dependencies can build.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential make
mix deps.compile
```

*Force-recompile the offending dependency*

Run the suggested command to see the real error, then recompile clean.

Terminal:
```
mix deps.compile bcrypt_elixir --force
# if a stale build is suspected:
mix deps.clean --build bcrypt_elixir && mix deps.compile
```

*Key the build cache on the toolchain*

1. Include the Elixir/OTP version in your `_build`/`deps` cache key.
2. Invalidate the cache when you bump Elixir or OTP.
3. Run `mix deps.get` before compiling so deps are present.

**Prevent recurrence.** Bake `build-essential`/`make` into the runner image for NIF deps.

Include the OTP/Elixir version in your build cache key.

Pin Elixir and OTP versions so native builds stay consistent.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/elixir-could-not-compile-dependency

### Elixir "Unchecked dependencies" in CI
<!-- slug: elixir-unchecked-dependencies -->
Area: more-languages · class: setup · Source: https://latchkey.dev/learn/more-languages/elixir-unchecked-dependencies

**Symptom.** A `mix compile`, `mix test`, or release task fails immediately with "Unchecked dependencies for environment <env>", listing the deps and telling you to run `mix deps.get`. Nothing compiles because the deps are missing.

mix output:
```
** (Mix) Unchecked dependencies for environment prod:
  * jason (Hex package)
    the dependency is not available, run "mix deps.get"
```

**Likely causes**
- **Dependencies not fetched in this environment**: A CI step ran `mix compile` without first running `mix deps.get` for that `MIX_ENV`, so `deps/` is empty for it.
- **Lockfile changed without a re-fetch**: A `mix.lock` update (new or bumped dep) was committed but `mix deps.get` was not re-run, so `deps/` is stale relative to the lock.

**Durable fix**

*Fetch deps for the right environment*

Run `mix deps.get` (and set `MIX_ENV`) before compiling or testing.

Terminal:
```
mix deps.get
MIX_ENV=prod mix deps.get
MIX_ENV=prod mix compile
```

*Cache deps and key on the lockfile*

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: |
      deps
      _build
    key: mix-${{ hashFiles('mix.lock') }}
- run: mix deps.get
```

**Prevent recurrence.** Always run `mix deps.get` before compile/test in CI.

Cache `deps` and `_build` keyed on `mix.lock`.

Commit `mix.lock` so the resolved set is reproducible.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/elixir-unchecked-dependencies

### CocoaPods "activesupport requires Ruby version" in CI
<!-- slug: cocoapods-incompatible-ruby-version -->
Area: more-languages · class: setup · Source: https://latchkey.dev/learn/more-languages/cocoapods-incompatible-ruby-version

**Symptom.** `gem install cocoapods` or `pod install` fails with "activesupport requires Ruby version >= 3.1.0" (or similar) and the runner’s Ruby is older. It is deterministic until the Ruby version is raised.

gem output:
```
ERROR: Error installing cocoapods:
  The last version of activesupport (>= 5.0, < 8) to support your Ruby & RubyGems
  was 6.1.7.6. activesupport requires Ruby version >= 3.1.0.
```

**Likely causes**
- **System Ruby too old for the gem**: CocoaPods’ transitive dependency activesupport requires a newer Ruby than the runner’s default. The old system Ruby cannot install the current CocoaPods.
- **No Ruby version pinned in CI**: Without `ruby/setup-ruby` or a `.ruby-version`, the job inherits whatever Ruby the image ships, which may be too old.

**Durable fix**

*Pin a compatible Ruby version*

Set up a Ruby new enough for current CocoaPods.

.github/workflows/ci.yml:
```
- uses: ruby/setup-ruby@v1
  with:
    ruby-version: '3.3'
- run: gem install cocoapods
```

*Or pin an older CocoaPods for an old Ruby*

If you cannot upgrade Ruby, install a CocoaPods version whose dependencies still support it.

Terminal:
```
gem install cocoapods -v 1.12.1
```

> Prefer upgrading Ruby, pinning an old CocoaPods is a stopgap and misses fixes.

**Prevent recurrence.** Pin Ruby with `ruby/setup-ruby` and a committed `.ruby-version`.

Keep Ruby aligned with the CocoaPods version you install.

Use Bundler with a Gemfile to lock CocoaPods and its deps.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/more-languages/cocoapods-incompatible-ruby-version

### npm EACCES "permission denied" on the npm cache, Fix in CI
<!-- slug: npm-eacces-cache-permission -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/npm-eacces-cache-permission

**Symptom.** npm fails while writing to ~/.npm/_cacache or node_modules with "EACCES: permission denied". It frequently appears after a step ran as root (or a cached layer was created as root) and a later step runs as a non-root user.

npm output:
```
npm error code EACCES
npm error syscall mkdir
npm error path /home/runner/.npm/_cacache/...
npm error errno -13
npm error Error: EACCES: permission denied, mkdir '/home/runner/.npm/_cacache/...'
```

**Likely causes**
- **Cache or node_modules owned by root**: A previous step (often a Docker build run as root, or a `sudo npm` call) created ~/.npm or node_modules owned by root. When the build user runs npm next, it cannot write there.
- **Installing globally without permission**: `npm install -g` writes to a system prefix the CI user cannot modify. Global installs as non-root commonly hit EACCES.

**Durable fix**

*Fix ownership of the cache and modules*

Hand the npm directories back to the current user.

Terminal:
```
sudo chown -R "$(id -u):$(id -g)" "$HOME/.npm" node_modules 2>/dev/null || true
npm ci
```

> In Docker, set ownership in the image (e.g. chown the app dir to the runtime user) rather than chowning on every CI run.

*Avoid root-owned state and sudo installs*

1. Do not run `sudo npm install`, it leaves root-owned files behind.
2. Use a user-writable global prefix (`npm config set prefix ~/.npm-global`) or `npx` instead of global installs.
3. In Dockerfiles, run npm as the same user that runs the build, not root.

**Prevent recurrence.** Never mix root and non-root npm runs in the same workspace.

Set a user-writable npm prefix for global tools.

Bake correct ownership into base images.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-eacces-cache-permission

### node-gyp "gyp ERR! build error", Fix Native Module Compilation in CI
<!-- slug: node-gyp-build-error -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/node-gyp-build-error

**Symptom.** Install fails compiling a native module (often with `gyp ERR! build error` and a non-zero `make`/`node-gyp rebuild` exit). The package has no prebuilt binary for this platform, so it falls back to building from source and the toolchain is missing.

npm output:
```
gyp ERR! build error
gyp ERR! stack Error: `make` failed with exit code: 2
gyp ERR! stack     at ChildProcess.onExit (.../node-gyp/lib/build.js)
npm error code 1
npm error path /app/node_modules/some-native-addon
```

**Likely causes**
- **No C/C++ compiler on the runner**: Minimal/Alpine images often lack gcc/g++/make. node-gyp cannot compile the addon without a toolchain.
- **Missing Python or build dependencies**: node-gyp needs Python and platform build tools. A slim image without them fails at configure or build time.
- **No prebuilt binary for this platform/arch**: Packages that normally ship prebuilds may have none for your OS/arch (e.g. Alpine musl, arm64), forcing a from-source build that needs the full toolchain.

**Durable fix**

*Install the build toolchain*

Add a compiler, make, and Python before installing.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y python3 make g++
# Alpine
apk add --no-cache python3 make g++
npm ci
```

> On Alpine, the build-base + python3 packages are the usual fix. On Debian, build-essential covers g++/make.

*Prefer a prebuilt path*

1. Use a base image that already includes build tools, or the package’s prebuilt-friendly variant.
2. On Alpine, consider a glibc image if prebuilds only target glibc.
3. Cache the compiled node_modules keyed on lockfile + platform to avoid rebuilding every run.

**Prevent recurrence.** Use CI images with a C/C++ toolchain for native deps.

Match the image libc/arch to available prebuilds.

Cache built native modules per platform.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-gyp-build-error

### node-pre-gyp "Prebuilt binary … not found", Fix Native Fallback in CI
<!-- slug: node-pre-gyp-prebuilt-binary-missing -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/node-pre-gyp-prebuilt-binary-missing

**Symptom.** Install logs show node-pre-gyp could not find a prebuilt binary, tries a source compile, and that compile fails (often the same toolchain gap as node-gyp). Common on Alpine/musl and arm64 where prebuilds are absent.

npm output:
```
node-pre-gyp WARN Pre-built binaries not found for some-pkg@2.0.0 and node@20
node-pre-gyp WARN Hit error Connection timed out / 404
gyp ERR! build error
npm error code 1
```

**Likely causes**
- **No prebuild for this platform/arch/Node ABI**: The package only publishes prebuilds for certain platforms. On musl, arm64, or a newer Node ABI, none matches and it falls back to source.
- **The fallback source build lacks a toolchain**: Once it falls back, it needs a C/C++ compiler, make, and Python, missing on slim images, so the source compile fails too.
- **The prebuilt binary host was unreachable**: node-pre-gyp fetches binaries from a remote host (often S3). A network/404 there forces the source path.

**Durable fix**

*Provide the toolchain for the fallback*

Install build tools so the source compile can succeed.

Terminal:
```
apt-get update && apt-get install -y python3 make g++
npm ci
```

*Pick a platform with prebuilds*

1. Use a glibc base image if prebuilds only target glibc, not musl.
2. Pin a Node major that the package publishes prebuilds for.
3. Retry if the binary host timed out; the prebuild path avoids compiling entirely.

**Prevent recurrence.** Match image libc/arch/Node to the package’s prebuilds.

Keep a toolchain available for source fallbacks.

Cache compiled modules per platform to avoid repeat builds.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-pre-gyp-prebuilt-binary-missing

### sharp "Could not load the … module using the … runtime", Fix in CI
<!-- slug: sharp-platform-binary-mismatch -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/sharp-platform-binary-mismatch

**Symptom.** At runtime sharp throws "Could not load the sharp module using the <platform> runtime", often after copying node_modules from a host into a Linux container, or after installing with optional dependencies skipped.

Runtime output:
```
Error: Could not load the "sharp" module using the linux-x64 runtime
Possible solutions:
- Ensure optional dependencies can be installed:
    npm install --include=optional sharp
- Ensure your package manager supports multi-platform installation
```

**Likely causes**
- **node_modules built for a different platform**: Installing on macOS/Windows then copying node_modules into a Linux image leaves the wrong sharp binary; the linux-x64 (or arm64) variant is missing.
- **Optional dependencies were skipped**: sharp’s prebuilt binaries are optional dependencies. `--no-optional`/`--omit=optional` or a frozen install that drops them leaves no usable binary.
- **Architecture mismatch (x64 vs arm64)**: Building on x64 and running on arm64 (or vice versa) installs the wrong native variant.

**Durable fix**

*Install sharp on the target platform*

Run the install inside the same OS/arch that runs the code, with optional deps enabled.

Terminal:
```
rm -rf node_modules
npm ci --include=optional
# or force the correct platform binaries:
npm install --cpu=x64 --os=linux sharp
```

> Do not copy node_modules across platforms. Install in the container (or a matching builder stage) so the right native variant is fetched.

*Align Docker build and runtime*

1. Run `npm ci` inside the Dockerfile, not on the host, so binaries match the image.
2. Set the builder platform to match runtime (`--platform=linux/amd64` or arm64).
3. Keep optional dependencies enabled for image installs.

**Prevent recurrence.** Install native deps in the same platform that runs them.

Keep optional dependencies enabled for sharp.

Never ship a host-built node_modules into a different OS/arch.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/sharp-platform-binary-mismatch

### esbuild "Cannot find module @esbuild/linux-x64", Fix Platform Binary in CI
<!-- slug: esbuild-platform-binary-mismatch -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/esbuild-platform-binary-mismatch

**Symptom.** A build using esbuild (directly, or via Vite/tsup) fails with "Cannot find module '@esbuild/linux-x64'" or a message that the installed esbuild binary version does not match the host. Typical after copying node_modules from a Mac/Windows host into a Linux container.

Build output:
```
Error: Cannot find module '@esbuild/linux-x64'
Require stack:
- /app/node_modules/esbuild/lib/main.js
# or:
Error: Expected "0.21.5" but got "0.20.2" (host version mismatch)
```

**Likely causes**
- **node_modules copied across platforms**: esbuild’s native binary is platform-scoped. A node_modules installed on one OS/arch lacks the @esbuild/<platform> package the target needs.
- **Optional dependencies were not installed**: The platform binary is an optional dependency. Installing with optional deps omitted (or a misbehaving lockfile) leaves esbuild without its binary.
- **esbuild and its binary version drifted**: A partial update can leave the esbuild JS at one version and the platform binary at another, causing the host-version-mismatch error.

**Durable fix**

*Reinstall on the target platform with optional deps*

Do a clean install inside the runtime platform so the right @esbuild/<platform> package is fetched.

Terminal:
```
rm -rf node_modules package-lock.json
npm install            # in the target OS/arch, optional deps enabled
# CI:
npm ci --include=optional
```

> Install inside the container/image, not on the host. Keep optional dependencies enabled so the platform binary resolves.

*Fix version drift*

1. Ensure esbuild and @esbuild/<platform> are the same version (regenerate the lockfile).
2. Set the Docker build platform to match runtime.
3. Avoid mounting/copying a host node_modules into the image.

**Prevent recurrence.** Install esbuild on the platform that runs it.

Keep optional dependencies enabled in CI/Docker.

Regenerate the lockfile after esbuild upgrades.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/esbuild-platform-binary-mismatch

### npm EPERM "operation not permitted", Fix Locked/Read-Only Files in CI
<!-- slug: npm-eperm-operation-not-permitted -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/npm-eperm-operation-not-permitted

**Symptom.** npm fails with `npm error path ...` and `EPERM: operation not permitted, unlink/rename`. It is common on read-only mounts, root-owned files in Docker, or when another process holds the file.

npm output:
```
npm error code EPERM
npm error syscall unlink
npm error path /app/node_modules/.staging/esbuild-XXXX
npm error errno -1
npm error Error: EPERM: operation not permitted, unlink '/app/node_modules/...'
```

**Likely causes**
- **Files owned by another user (root) or read-only**: A `node_modules` created by root (or on a read-only mount) cannot be modified by the non-root build user, so unlink/rename is denied.
- **A file held by another process**: An antivirus, file watcher, or a parallel step holding a handle to a file under node_modules blocks npm from replacing it.

**Durable fix**

*Fix ownership and start clean*

Hand node_modules back to the build user and reinstall on a writable path.

Terminal:
```
sudo chown -R "$(id -u):$(id -g)" node_modules 2>/dev/null || true
rm -rf node_modules
npm ci
```

> In Docker, set ownership of the app directory to the runtime user in the image, and install on a writable layer, not a read-only mount.

*Remove contention and read-only mounts*

1. Ensure no other step or watcher is touching node_modules during install.
2. Install into a writable directory, not a read-only volume.
3. In images, run npm as the same user that owns the workspace.

**Prevent recurrence.** Keep node_modules owned by the build user.

Install on writable layers/mounts only.

Avoid concurrent processes touching node_modules.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-eperm-operation-not-permitted

### Node "Cannot find module 'node-gyp'", Fix Missing node-gyp on Native Install in CI
<!-- slug: node-gyp-cannot-find-module -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/node-gyp-cannot-find-module

**Symptom.** Installing a package with a native addon fails because node-gyp itself is missing, `Cannot find module 'node-gyp'` or `gyp ERR! node-gyp not found`. The compile never starts because the build tool is absent.

npm output:
```
npm error gyp ERR! configure error
npm error gyp ERR! stack Error: Cannot find module 'node-gyp'
npm error gyp ERR! stack     at Function._resolveFilename (node:internal/modules/cjs/loader)
```

**Likely causes**
- **node-gyp not available to the install**: A very old npm, a global setup missing node-gyp, or an environment that stripped it leaves native builds with no build driver.
- **Toolchain present but node-gyp not resolvable**: Even with a compiler installed, if node-gyp cannot be resolved (broken global modules, custom prefix), the native build cannot proceed.

**Durable fix**

*Provide node-gyp and the toolchain*

Update npm (which bundles node-gyp) or install node-gyp explicitly, plus the build tools.

Terminal:
```
npm install -g npm@latest        # bundles a current node-gyp
# or install node-gyp explicitly
npm install -g node-gyp
# and the toolchain it drives
apt-get update && apt-get install -y python3 make g++
npm ci
```

> node-gyp also needs Python and a C/C++ toolchain to actually build. Installing node-gyp alone is not enough if the compiler/make/Python are missing.

*Fix the resolution path*

1. Use a CI image where npm bundles node-gyp and the toolchain is present.
2. Check a custom npm prefix is not hiding node-gyp from resolution.
3. Prefer packages with prebuilt binaries to avoid building at all.

**Prevent recurrence.** Use a current npm so node-gyp is bundled.

Bake Python + a C/C++ toolchain into CI images with native deps.

Prefer prebuilt-binary packages where possible.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-gyp-cannot-find-module

### prebuild-install "WARN install … falling back to source compile", Fix in CI
<!-- slug: node-prebuild-install-fallback-compile -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/node-prebuild-install-fallback-compile

**Symptom.** Install logs show `prebuild-install WARN install` and a fallback to building from source, which then fails (often the familiar node-gyp/compiler error). Common on musl/Alpine, arm64, or a Node ABI with no published prebuild.

npm output:
```
prebuild-install WARN install No prebuilt binaries found
(target=20.0.0 runtime=node arch=arm64 platform=linux libc=musl)
prebuild-install WARN install falling back to source compile with node-gyp
gyp ERR! build error
```

**Likely causes**
- **No prebuild for this platform/arch/ABI**: The package publishes prebuilds only for some targets. On musl, arm64, or a newer Node ABI, none matches and prebuild-install falls back to source.
- **The fallback compile lacks a toolchain**: Once it falls back, it needs Python and a C/C++ compiler. On a slim image those are absent, so the source build fails.
- **The prebuilt binary host was unreachable**: prebuild-install downloads from a remote host (often GitHub releases). A network failure or 404 there forces the source path.

**Durable fix**

*Provide the toolchain for the fallback*

Install build tools so a source compile can succeed when no prebuild matches.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y python3 make g++
# Alpine
apk add --no-cache python3 make g++
npm ci
```

*Use a platform with prebuilds*

1. Switch to a glibc base image if prebuilds target glibc, not musl.
2. Pin a Node major the package publishes prebuilds for.
3. Retry if the binary host timed out, the prebuild path skips compiling entirely.

**Prevent recurrence.** Match image libc/arch/Node ABI to the package’s prebuilds.

Keep a C/C++ toolchain available for source fallbacks.

Cache compiled native modules per platform.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-prebuild-install-fallback-compile

### pnpm ERR_PNPM_LINKING_FAILED, Fix Store-to-node_modules Link Errors in CI
<!-- slug: pnpm-err-pnpm-linking-failed -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/pnpm-err-pnpm-linking-failed

**Symptom.** `pnpm install` fails with `ERR_PNPM_LINKING_FAILED`, often citing a cross-device link error (EXDEV) or a permission problem. Common in Docker when the pnpm store is on one mount/volume and the project on another.

pnpm output:
```
ERR_PNPM_LINKING_FAILED  Error: EXDEV: cross-device link not permitted,
link '/pnpm-store/v3/files/...' -> '/app/node_modules/.pnpm/...'
```

**Likely causes**
- **Store and project on different filesystems**: Hard links cannot cross filesystem boundaries (EXDEV). If the pnpm store is on a different mount/volume than `node_modules`, linking fails.
- **Permission or read-only target**: A read-only mount or a `node_modules` owned by another user prevents pnpm from creating the links.

**Durable fix**

*Put the store on the same filesystem*

Set the pnpm store to a path on the same volume as the project, or switch the link mode.

Terminal:
```
# keep store on the same filesystem as node_modules
pnpm config set store-dir /app/.pnpm-store
# or copy instead of hard-link if they must differ
pnpm install --config.package-import-method=copy
```

> In Docker, define the store dir on the same layer/volume as the project, or use the copy import method to avoid cross-device hard links.

*Fix permissions and mounts*

1. Ensure `node_modules` and the store are writable by the build user.
2. Avoid read-only mounts for the install target.
3. Place the store and project on one mount to keep hard-linking fast.

**Prevent recurrence.** Keep the pnpm store on the same filesystem as the project.

Use the copy import method when stores must be separate.

Install on writable, single-volume layers in Docker.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/pnpm-err-pnpm-linking-failed

### npm "EPERM: operation not permitted, rename", Fix Staging Rename in CI
<!-- slug: npm-eperm-rename-staging -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/npm-eperm-rename-staging

**Symptom.** npm fails with `EPERM: operation not permitted, rename` on a `.staging/<pkg>` path. It is common on Docker with root-owned node_modules, on read-only mounts, or when a file watcher/antivirus holds the file.

npm output:
```
npm error code EPERM
npm error syscall rename
npm error path /app/node_modules/.staging/esbuild-XXXX
npm error dest /app/node_modules/esbuild
npm error Error: EPERM: operation not permitted, rename '...' -> '...'
```

**Likely causes**
- **Root-owned or read-only node_modules**: A node_modules created by root (or on a read-only mount) cannot be modified by the non-root build user, so the staging rename is denied.
- **A process holding the file open**: A watcher, parallel step, or antivirus with a handle on the destination blocks the rename until released.

**Durable fix**

*Fix ownership and reinstall clean*

Hand node_modules back to the build user and reinstall on a writable path.

Terminal:
```
sudo chown -R "$(id -u):$(id -g)" node_modules 2>/dev/null || true
rm -rf node_modules
npm ci
```

> In Docker, own the app dir as the runtime user in the image and install on a writable layer. Remove any watcher touching node_modules during install.

*Remove locks and read-only mounts*

1. Ensure no watcher/antivirus holds files under node_modules during install.
2. Install on a writable layer, not a read-only volume.
3. Run npm as the user that owns the workspace.

**Prevent recurrence.** Keep node_modules owned by the build user.

Install on writable layers only.

Avoid concurrent processes holding module files.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/npm-eperm-rename-staging

### node-gyp "Could not find any Python installation", Fix Native Builds in CI
<!-- slug: node-gyp-python-not-found -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/node-gyp-python-not-found

**Symptom.** A native module install fails early with `gyp ERR! find Python` / `Could not find any Python installation to use`. The package has no prebuilt binary for this platform and falls back to a source build that node-gyp cannot start without Python.

npm output:
```
gyp ERR! find Python
gyp ERR! find Python Python is not set from command line or npm configuration
gyp ERR! find Python checking if "python3" can be used
gyp ERR! find Python You need to install the latest version of Python.
npm error code 1
```

**Likely causes**
- **No Python on the runner image**: Minimal/slim and some Alpine images ship no Python. node-gyp cannot run its configure/build step without it.
- **Python present but not discoverable**: Python exists under a non-standard name/path that node-gyp does not auto-detect, so it reports none found.

**Durable fix**

*Install Python and point node-gyp at it*

Add Python (plus a compiler) and, if needed, tell node-gyp where it is.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y python3 make g++
# Alpine
apk add --no-cache python3 make g++
# if auto-detect fails:
npm config set python "$(command -v python3)"
npm ci
```

> node-gyp needs Python plus a C/C++ toolchain. `python3` is fine for modern node-gyp; set `npm config set python` only if discovery fails.

*Prefer a prebuilt path*

1. Use a base image that already ships Python and build tools.
2. Pick a Node major / libc the package publishes prebuilds for so no source build is needed.
3. Cache compiled node_modules per platform to avoid rebuilding each run.

**Prevent recurrence.** Use CI images with Python + a C/C++ toolchain for native deps.

Match image to available prebuilds to skip source builds.

Set `npm config set python` when discovery is unreliable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/node-gyp-python-not-found

### pnpm "EACCES" on the Store / node_modules, Fix Permissions in CI
<!-- slug: pnpm-eacces-store-permission -->
Area: node-js · class: setup · Source: https://latchkey.dev/learn/node-js/pnpm-eacces-store-permission

**Symptom.** pnpm fails with `EACCES: permission denied` writing to the store path or node_modules. It commonly appears after a step ran as root (or a cached layer was created as root) and a later step runs as a non-root user.

pnpm output:
```
ERR_PNPM_... EACCES  permission denied, mkdir '/root/.pnpm-store/v3/...'
# or
EACCES: permission denied, symlink '...' -> '/app/node_modules/.pnpm/...'
```

**Likely causes**
- **Store or node_modules owned by root**: A previous root-run step (or a Docker layer built as root) created the store or node_modules owned by root; the non-root build user then cannot write there.
- **A store path the build user cannot access**: A `store-dir` under a root-only location (e.g. `/root/.pnpm-store`) is unwritable for a non-root CI user.

**Durable fix**

*Fix ownership and use a writable store*

Hand the store/modules back to the build user and point the store at a writable path.

Terminal:
```
sudo chown -R "$(id -u):$(id -g)" "$HOME/.pnpm-store" node_modules 2>/dev/null || true
pnpm config set store-dir "$HOME/.pnpm-store"
pnpm install
```

> In Docker, set ownership of the store and app dir to the runtime user in the image, and place `store-dir` somewhere that user owns.

*Avoid root-owned state*

1. Do not mix root and non-root pnpm runs in the same workspace.
2. Set `store-dir` to a user-owned path (e.g. under `$HOME`).
3. Run pnpm as the same user that owns the workspace.

**Prevent recurrence.** Keep the store and node_modules owned by the build user.

Point `store-dir` at a user-writable path.

Never mix root and non-root pnpm runs.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/node-js/pnpm-eacces-store-permission

### PHP Missing ext-intl / ext-gd / ext-zip, Specific Extension Gaps in CI
<!-- slug: php-ext-intl-gd-zip-missing -->
Area: php · class: setup · Source: https://latchkey.dev/learn/php/php-ext-intl-gd-zip-missing

**Symptom.** A runtime fatal naming `Collator`, `IntlDateFormatter`, an `image*` function, or `ZipArchive` as undefined. `php -m` on the runner does not list `intl`/`gd`/`zip`, even though your local PHP has them.

PHP error:
```
PHP Fatal error:  Uncaught Error: Class "Collator" not found in
/app/src/Sort.php:14            # ext-intl missing
# or
PHP Fatal error:  Uncaught Error: Call to undefined function imagecreatetruecolor()
# ext-gd missing
# or
PHP Fatal error:  Uncaught Error: Class "ZipArchive" not found   # ext-zip missing
```

**Likely causes**
- **The specific extension is not enabled**: Minimal PHP images ship core extensions only. `intl`, `gd`, and `zip` are common omissions, so their classes/functions are undefined at runtime.
- **The extension binary exists but is not loaded**: Some images include the `.so` but do not load it. `php -m` omits it, so PHP still treats the symbols as undefined.

**Durable fix**

*Enable the exact extensions in CI*

List the specific extensions on setup-php so they are loaded.

.github/workflows/ci.yml:
```
- uses: shivammathur/setup-php@v2
  with:
    php-version: '8.3'
    extensions: intl, gd, zip
```

*Install them in a Docker image*

Terminal:
```
apt-get update && apt-get install -y libicu-dev libpng-dev libzip-dev
docker-php-ext-install intl gd zip
php -m | grep -E 'intl|gd|zip'
```

*Assert the extension before using it*

1. Run `php -m` early and grep for `intl`/`gd`/`zip`.
2. Use `extension_loaded('intl')` to fail fast with a clear message.
3. Declare `ext-intl`/`ext-gd`/`ext-zip` in `composer.json` so installs fail loudly.

**Prevent recurrence.** Enable every required extension in CI via setup-php to mirror production.

Declare `ext-*` requirements in `composer.json`.

Run `php -m` early in CI to assert the extensions you depend on.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/php-ext-intl-gd-zip-missing

### PHP "could not find driver", Missing PDO Driver in CI
<!-- slug: php-pdo-driver-missing -->
Area: php · class: setup · Source: https://latchkey.dev/learn/php/php-pdo-driver-missing

**Symptom.** A database connection in CI throws `PDOException: could not find driver`, even though the database service is reachable. `php -m` does not list the relevant `pdo_*` driver, though base `PDO` is present.

PHP error:
```
PHP Fatal error:  Uncaught PDOException: could not find driver in
/app/src/Db.php:21
Stack trace:
#0 /app/src/Db.php(21): PDO->__construct('mysql:host=...')
```

**Likely causes**
- **The pdo_* driver extension is not loaded**: `pdo_mysql` for MySQL, `pdo_pgsql` for Postgres, `pdo_sqlite` for SQLite. Base `pdo` being present is not enough, the specific driver must be enabled.
- **Wrong DSN scheme for the loaded drivers**: A `mysql:` DSN with only `pdo_pgsql` loaded still fails, PDO has no driver matching the DSN prefix.

**Durable fix**

*Enable the right PDO driver in CI*

List the database-specific driver on setup-php.

.github/workflows/ci.yml:
```
- uses: shivammathur/setup-php@v2
  with:
    php-version: '8.3'
    extensions: pdo_mysql, pdo_pgsql, pdo_sqlite
```

*Install the driver in a Docker image*

Terminal:
```
docker-php-ext-install pdo_mysql pdo_pgsql
php -r "var_dump(PDO::getAvailableDrivers());"
```

*Match the DSN to a loaded driver*

1. Run `PDO::getAvailableDrivers()` to see which schemes are usable.
2. Confirm your DSN prefix (`mysql:`/`pgsql:`/`sqlite:`) matches one of them.
3. Declare `ext-pdo_mysql` (etc.) in `composer.json` so installs fail loudly.

**Prevent recurrence.** Enable the exact `pdo_*` driver your app uses in CI.

Assert drivers with `PDO::getAvailableDrivers()` early in the job.

Declare the driver as an `ext-*` requirement in `composer.json`.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/php-pdo-driver-missing

### PHPUnit "No code coverage driver available", Install pcov or Xdebug
<!-- slug: phpunit-coverage-driver-missing -->
Area: php · class: setup · Source: https://latchkey.dev/learn/php/phpunit-coverage-driver-missing

**Symptom.** PHPUnit aborts a coverage run with "No code coverage driver is available", or "Neither … pcov nor … Xdebug … is available". A plain test run (no `--coverage-*`) passes; only coverage fails.

PHPUnit output:
```
$ vendor/bin/phpunit --coverage-clover coverage.xml
No code coverage driver is available.
Make sure that pcov or Xdebug is installed and enabled.
```

**Likely causes**
- **No coverage driver enabled on the runner**: A minimal PHP image ships neither pcov nor Xdebug. PHPUnit has nothing to instrument lines with, so coverage cannot be produced.
- **Xdebug present but not in coverage mode**: Xdebug 3 only records coverage when `xdebug.mode` includes `coverage`. With `xdebug.mode=off|debug` it is loaded but unusable for coverage.

**Durable fix**

*Enable a coverage driver in CI*

pcov is fast and coverage-only; setup-php can enable it via `coverage:`.

.github/workflows/ci.yml:
```
- uses: shivammathur/setup-php@v2
  with:
    php-version: '8.3'
    coverage: pcov   # or xdebug
```

*Put Xdebug in coverage mode*

If using Xdebug, set its mode so it can record coverage.

Terminal:
```
XDEBUG_MODE=coverage vendor/bin/phpunit --coverage-clover coverage.xml
```

*Confirm the driver is active*

1. Run `php -m | grep -E 'pcov|xdebug'` to confirm it is loaded.
2. For Xdebug, check `php -i | grep xdebug.mode` includes `coverage`.
3. Prefer pcov for speed unless you also need Xdebug’s step debugger.

> Enabling a coverage driver is mechanical CI setup, not a code change, but with neither driver present the run cannot pass on retry.

**Prevent recurrence.** Enable pcov (or Xdebug coverage mode) in any CI job that collects coverage.

Prefer pcov for coverage-only runs; it is much faster than Xdebug.

Keep coverage jobs separate so non-coverage runs stay fast.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/phpunit-coverage-driver-missing

### Composer "requires ext-X but it is missing", Install PHP Extensions
<!-- slug: composer-requires-ext-missing -->
Area: php · class: setup · Source: https://latchkey.dev/learn/php/composer-requires-ext-missing

**Symptom.** `composer install` aborts during solving, naming a package that requires `ext-X` and noting it is missing from your system. The same `composer.lock` installs fine on a developer machine that has the extension.

composer output:
```
Your requirements could not be resolved to an installable set of packages.

  Problem 1
    - intervention/image[3.0.0, ...] require ext-gd * -> it is missing from your
      system. Install or enable PHP's gd extension.
```

**Likely causes**
- **The extension is not installed on the runner**: A minimal PHP image ships only core extensions. Packages needing `gd`, `intl`, `bcmath`, `zip`, or `mbstring` then fail the platform check.
- **The extension is installed but not enabled**: Some images ship the extension binary but do not load it. `php -m` does not list it, so Composer still treats it as missing.

**Durable fix**

*Install the extension on the runner*

On GitHub Actions, use shivammathur/setup-php to enable the extensions your packages need.

.github/workflows/ci.yml:
```
- uses: shivammathur/setup-php@v2
  with:
    php-version: '8.3'
    extensions: gd, intl, mbstring, zip
```

*Install it directly in a Docker image*

Terminal:
```
# Debian-based php image
apt-get update && apt-get install -y libpng-dev libjpeg-dev
docker-php-ext-configure gd --with-jpeg
docker-php-ext-install gd
php -m | grep gd
```

*Bypass the check only when the runtime truly has it*

If the build host genuinely cannot match the production extension set, you can skip the platform requirement, but install the extension where the code actually runs.

Terminal:
```
composer install --no-interaction --ignore-platform-req=ext-gd
```

> `--ignore-platform-req` only silences the check; it does not provide the extension. Use it deliberately, and make sure production has the extension enabled.

**Prevent recurrence.** Enable every required extension in CI via setup-php so it mirrors production.

Pin the PHP version and extension set in one place across all jobs.

Run `php -m` early in CI to assert the extensions you expect are loaded.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/composer-requires-ext-missing

### PHP "Call to undefined function", Missing Extension in CI
<!-- slug: php-call-to-undefined-function-extension -->
Area: php · class: setup · Source: https://latchkey.dev/learn/php/php-call-to-undefined-function-extension

**Symptom.** A script fails with "Call to undefined function <name>()". The same code runs locally because your local PHP has the extension enabled, but the runner’s PHP does not.

PHP error:
```
PHP Fatal error:  Uncaught Error: Call to undefined function mb_strlen() in
/app/src/Text.php:15
```

**Likely causes**
- **The providing extension is not enabled**: `mb_strlen` needs mbstring, `curl_init` needs curl, `json_encode` needs json, `Normalizer`/`intl_*` need intl. If the extension is missing, the function is undefined.
- **A package function not autoloaded**: Global helper functions from a package require its `files` autoload entry. If Composer’s autoloader was not generated, those functions are undefined.

**Durable fix**

*Enable the extension on the runner*

.github/workflows/ci.yml:
```
- uses: shivammathur/setup-php@v2
  with:
    php-version: '8.3'
    extensions: mbstring, intl, curl, json
```

*Confirm which functions/extensions are loaded*

1. Run `php -m` to list loaded extensions.
2. Run `php -r "var_dump(function_exists('mb_strlen'));"` to test a specific function.
3. If it is a package helper, run `composer dump-autoload` so `files` autoloads register.

**Prevent recurrence.** Enable every required extension in CI via setup-php to mirror production.

Assert critical functions exist early in the job (`php -m`).

Declare extension requirements (`ext-*`) in `composer.json` so Composer fails loudly.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/php/php-call-to-undefined-function-extension

### pip "Could not build wheels ... which use PEP 517" in CI
<!-- slug: pip-could-not-build-wheels-pep-517 -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/pip-could-not-build-wheels-pep-517

**Symptom.** After a build log, pip prints `ERROR: Could not build wheels for <pkg>, which is required to install pyproject.toml-based projects` (sometimes "which use PEP 517"). Nothing installs because the wheel build never completed.

pip output:
```
Building wheels for collected packages: lxml
  Building wheel for lxml (pyproject.toml) ... error
  ...
  src/lxml/etree.c:96:10: fatal error: libxml/xmlversion.h: No such file or directory
ERROR: Could not build wheels for lxml, which is required to install
pyproject.toml-based projects
```

**Likely causes**
- **A native build dependency is missing**: The PEP 517 backend needs a compiler, system headers, or a library (here libxml2 dev files) that the runner does not have, so the build aborts.
- **No wheel for this platform/Python**: With no compatible prebuilt wheel, pip must build from source, and any gap in the toolchain fails the PEP 517 build.

**Durable fix**

*Read the backend error and install what it needs*

1. Scroll up to the first `fatal error:`/`error:` line in the build output.
2. Install the missing system dev package (e.g. `libxml2-dev libxslt1-dev` for lxml).
3. Re-run; the PEP 517 build should now complete.

*Prefer a prebuilt wheel*

Force a binary wheel to skip the source build when one exists for your platform.

Terminal:
```
python -m pip install --upgrade pip
pip install --only-binary :all: lxml
```

*Install the toolchain for source builds*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential python3-dev libxml2-dev libxslt1-dev
```

**Prevent recurrence.** Bake required dev libraries into images that build from source.

Prefer wheels (`--only-binary`) and a current pip in CI.

Pin Python to a version with wheel coverage for native deps.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-could-not-build-wheels-pep-517

### pip "Microsoft Visual C++ 14.0 or greater is required" in CI
<!-- slug: pip-msvc-required-build -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/pip-msvc-required-build

**Symptom.** On a Windows job, a wheel build fails with `error: Microsoft Visual C++ 14.0 or greater is required`, pointing to the Build Tools download. Linux runners building the same package instead need gcc, not MSVC.

Build output:
```
error: Microsoft Visual C++ 14.0 or greater is required. Get it with
"Microsoft C++ Build Tools": https://visualstudio.microsoft.com/visual-cpp-build-tools/
error: command 'cl.exe' failed
```

**Likely causes**
- **No prebuilt wheel on Windows**: The package ships wheels for some platforms but not this Windows/Python combination, so pip falls back to compiling with MSVC, which is absent.
- **MSVC Build Tools not installed on the runner**: A bare Windows image has no C++ compiler. `cl.exe` is missing, so the source build cannot run.

**Durable fix**

*Prefer a wheel or run on Linux*

Most CI runs on Linux. If you only need the package built, a Linux runner with a manylinux wheel avoids MSVC entirely.

Terminal:
```
python -m pip install --upgrade pip
pip install --only-binary :all: <package>
```

*Install MSVC Build Tools on Windows runners*

If you must build on Windows, install the C++ Build Tools (GitHub-hosted `windows-latest` already includes them; bare images do not).

PowerShell:
```
choco install visualstudio2022buildtools --package-parameters   "--add Microsoft.VisualStudio.Workload.VCTools"
```

**Prevent recurrence.** Prefer Linux runners with manylinux wheels for native deps.

Use GitHub-hosted Windows images (Build Tools preinstalled) when Windows is required.

Keep pip current so it selects available Windows wheels.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-msvc-required-build

### Python "ImportError: libgthread-2.0.so.0: cannot open" in CI
<!-- slug: py-importerror-libgthread-glib -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-importerror-libgthread-glib

**Symptom.** Importing a package such as opencv crashes with `ImportError: libgthread-2.0.so.0: cannot open shared object file: No such file or directory`. The wheel installed cleanly; only the system GLib library is missing.

Python traceback:
```
ImportError: libgthread-2.0.so.0: cannot open shared object file:
No such file or directory
```

**Likely causes**
- **GLib runtime not installed**: Slim/headless images omit GLib. Wheels that dynamically link `libgthread`/`libglib` import fine on a full image but fail here.
- **Heavier package variant than needed**: A GUI-enabled variant (e.g. `opencv-python`) pulls in GLib at import; a headless variant avoids it.

**Durable fix**

*Install the GLib runtime*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libglib2.0-0
```

*Use a headless variant where possible*

Terminal:
```
pip uninstall -y opencv-python
pip install opencv-python-headless
```

> Headless variants drop GUI/X11/GLib dependencies and are ideal for CI.

**Prevent recurrence.** Bake GLib (`libglib2.0-0`) into images that import such wheels.

Prefer headless package variants in CI.

Map each `.so` in an ImportError to its system package and install it in the image.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-importerror-libgthread-glib

### Python "ImportError: libSM.so.6: cannot open shared object file"
<!-- slug: py-importerror-libsm-libxext -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-importerror-libsm-libxext

**Symptom.** Import fails with `ImportError: libSM.so.6: cannot open shared object file: No such file or directory` (or `libXext.so.6`/`libXrender.so.1`). The package installed fine; the X11 runtime it links is missing.

Python traceback:
```
ImportError: libSM.so.6: cannot open shared object file:
No such file or directory
```

**Likely causes**
- **X11 client libraries not on the runner**: Headless images omit X11 libs. A GUI-capable wheel that links `libSM`/`libXext` imports fine on a desktop image but not here.
- **GUI variant where headless would do**: The full package variant requires X11; a headless build (e.g. `opencv-python-headless`) avoids the dependency.

**Durable fix**

*Install the X11 client libraries*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libsm6 libxext6 libxrender1
```

*Switch to a headless variant*

Terminal:
```
pip uninstall -y opencv-python
pip install opencv-python-headless
```

**Prevent recurrence.** Prefer headless package variants in CI.

Bake `libsm6 libxext6 libxrender1` into images that need X11-linked wheels.

Map each missing `.so` to its system package and install it in the image.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-importerror-libsm-libxext

### Python "Cython.Compiler.Errors.CompileError" Building a Wheel in CI
<!-- slug: py-cython-compile-error-build -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-cython-compile-error-build

**Symptom.** A wheel build fails with `Cython.Compiler.Errors.CompileError`, or "Cython is required to compile" / "No module named 'Cython'" during the build step. It often appears on a brand-new Python before the package ships a wheel.

Build output:
```
Error compiling Cython file:
------------------------------------------------------------
...
^
------------------------------------------------------------
mypkg/_speedups.pyx:42:0: Compiler crash in ...
Cython.Compiler.Errors.CompileError: mypkg/_speedups.pyx
```

**Likely causes**
- **Cython missing or too old**: The isolated build env lacks Cython, or has a version too old to target your Python, so cythonization fails before the C compile.
- **Generated C incompatible with this Python**: On a very new Python, an old package’s `.pyx`/generated C uses removed CPython internals, so the compile crashes.

**Durable fix**

*Provide a recent Cython for the build*

Add Cython to the project’s build requirements, or pre-install it and disable isolation.

Terminal:
```
python -m pip install --upgrade pip setuptools wheel "cython>=3"
pip install --no-build-isolation <package>
```

*Prefer a wheel or a newer release*

A prebuilt wheel skips Cython entirely; a newer package release usually supports your Python.

Terminal:
```
pip install --only-binary :all: <package>
# or pin a release with wheels for your Python
pip install "<package>>=<version-with-wheels>"
```

**Prevent recurrence.** Declare `cython` in `[build-system] requires` for packages that need it.

Prefer wheels and recent releases in CI.

Pin Python to a version the package’s Cython sources support.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-cython-compile-error-build

### Python "ModuleNotFoundError: No module named '_ctypes'" in CI
<!-- slug: py-no-module-named-ctypes-libffi -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-no-module-named-ctypes-libffi

**Symptom.** Importing `ctypes` (directly or via a dependency) fails with `ModuleNotFoundError: No module named '_ctypes'`. The interpreter otherwise works, only this C extension is missing because libffi was absent at build time.

Python traceback:
```
ModuleNotFoundError: No module named '_ctypes'
# during a pyenv build you may have seen:
# WARNING: The Python ctypes extension was not compiled. Missing the libffi lib?
```

**Likely causes**
- **libffi dev headers missing at build time**: When Python was compiled from source without `libffi-dev`/`libffi-devel`, the `_ctypes` module is skipped. The resulting interpreter has no ctypes support.
- **A pyenv/from-source build on a slim image**: Building the interpreter on a minimal image without the libffi headers reproduces this every time until the headers are installed and Python is rebuilt.

**Durable fix**

*Install libffi headers, then rebuild the interpreter*

Add the dev package and recompile Python so `_ctypes` is built in.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libffi-dev
# then rebuild, e.g. with pyenv
pyenv install 3.12.4
```

*Or use a prebuilt interpreter*

A distro or `actions/setup-python` interpreter already includes `_ctypes`, avoiding the from-source build entirely.

.github/workflows/ci.yml:
```
- uses: actions/setup-python@v5
  with:
    python-version: '3.12'
```

**Prevent recurrence.** Install all of CPython’s build dependencies (incl. `libffi-dev`) before building from source.

Prefer prebuilt interpreters in CI over compiling per job.

Watch pyenv build warnings, skipped modules are reported there.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-no-module-named-ctypes-libffi

### Python "ModuleNotFoundError: No module named '_ssl'" in CI
<!-- slug: py-no-module-named-ssl-openssl -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-no-module-named-ssl-openssl

**Symptom.** Importing `ssl` fails with `ModuleNotFoundError: No module named '_ssl'`, or pip reports "the ssl module is not available." A from-source interpreter built without OpenSSL headers reproduces this on every TLS attempt.

Python traceback:
```
ModuleNotFoundError: No module named '_ssl'
# or from pip:
WARNING: pip is configured with locations that require TLS/SSL,
however the ssl module in Python is not available.
```

**Likely causes**
- **OpenSSL dev headers missing at build time**: Building CPython without `libssl-dev`/`openssl-devel` skips the `_ssl` module. The interpreter cannot do TLS and pip cannot reach PyPI.
- **pyenv build against an OpenSSL it cannot find**: On a slim image, a from-source build that does not see OpenSSL headers/libs produces an interpreter with no `_ssl`.

**Durable fix**

*Install OpenSSL headers and rebuild*

Add the dev package, then recompile the interpreter so `_ssl` is built.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libssl-dev
pyenv install 3.12.4
```

*Or use a prebuilt interpreter with TLS*

.github/workflows/ci.yml:
```
- uses: actions/setup-python@v5
  with:
    python-version: '3.12'
```

**Prevent recurrence.** Install `libssl-dev` (and other CPython build deps) before compiling from source.

Prefer prebuilt interpreters in CI so TLS modules are present.

Verify `python -c "import ssl"` early in jobs that build interpreters.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-no-module-named-ssl-openssl

### Python "ModuleNotFoundError: No module named '_bz2'" in CI
<!-- slug: py-no-module-named-bz2 -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-no-module-named-bz2

**Symptom.** Code that decompresses bzip2 or xz data fails with `ModuleNotFoundError: No module named '_bz2'` (or `_lzma`). Plain text and other formats work; only the missing compression extension breaks.

Python traceback:
```
ModuleNotFoundError: No module named '_bz2'
# common trigger:
import bz2  # or a library reading a .bz2 / .xz file
```

**Likely causes**
- **bzip2/lzma headers missing at build time**: Compiling CPython without `libbz2-dev` (or `liblzma-dev`) skips `_bz2`/`_lzma`. The interpreter cannot decompress those formats.
- **A from-source/pyenv build on a slim image**: Minimal images lack the compression dev libraries, so a from-source interpreter is missing these modules until the headers are added and Python is rebuilt.

**Durable fix**

*Install compression headers and rebuild*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libbz2-dev liblzma-dev
pyenv install 3.12.4
```

*Or use a prebuilt interpreter*

A distro or hosted-CI interpreter ships the full set of stdlib compression modules.

.github/workflows/ci.yml:
```
- uses: actions/setup-python@v5
  with:
    python-version: '3.12'
```

**Prevent recurrence.** Install the full CPython build-dep set (incl. `libbz2-dev`, `liblzma-dev`) before from-source builds.

Prefer prebuilt interpreters in CI.

Smoke-test `import bz2, lzma` after building an interpreter.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-no-module-named-bz2

### Python "error: command 'swig' failed" Building a Package in CI
<!-- slug: py-command-swig-failed-build -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-command-swig-failed-build

**Symptom.** A source build fails with `error: command 'swig' failed: No such file or directory`. Packages like `auto-sklearn`, `m2crypto`, or `pocketsphinx` need SWIG to generate wrappers, which a slim image lacks.

Build output:
```
building 'M2Crypto._m2crypto' extension
swigging SWIG/_m2crypto.i to SWIG/_m2crypto_wrap.c
error: command 'swig' failed: No such file or directory
```

**Likely causes**
- **SWIG not installed on the runner**: The package’s build step calls `swig` to generate wrapper sources. Without the `swig` package present, the build cannot proceed.
- **No prebuilt wheel for this platform**: With no compatible wheel, pip falls back to the source build that needs SWIG. A wheel would skip the SWIG step entirely.

**Durable fix**

*Install SWIG (and the toolchain)*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y swig build-essential python3-dev
```

*Prefer a wheel to skip SWIG*

Terminal:
```
pip install --only-binary :all: <package>
```

**Prevent recurrence.** Bake `swig` into images that build SWIG-based bindings.

Prefer wheels in CI so the SWIG step is skipped.

Pin a Python version with wheel coverage for such packages.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-command-swig-failed-build

### Python.h Not Found Despite python3-dev Installed in CI
<!-- slug: py-fatal-error-python-h-include-path -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-fatal-error-python-h-include-path

**Symptom.** A C-extension build fails with `fatal error: Python.h: No such file or directory` despite `python3-dev` (or `python3.X-dev`) being installed. The mismatch is between the headers’ Python version and the interpreter pip is building against.

Build output:
```
building 'wrapt._wrappers' extension
wrapt/_wrappers.c:1:10: fatal error: Python.h: No such file or directory
 #include <Python.h>
          ^~~~~~~~~~
compilation terminated.
```

**Likely causes**
- **Dev headers for a different Python version**: You installed `python3-dev` (system 3.11) but the build uses a pyenv/venv 3.12 interpreter whose headers are elsewhere, so the matching `Python.h` is not on the include path.
- **A pyenv/from-source interpreter without staged headers**: A from-source interpreter keeps its headers under its own prefix. If that prefix is not on the include path, the system `python3-dev` does not help.

**Durable fix**

*Install dev headers for the exact building Python*

Match the header package to the interpreter pip uses.

Terminal:
```
python -c "import sys; print(sys.version)"   # which interpreter builds
# Debian/Ubuntu: install the matching dev package
apt-get install -y python3.12-dev
```

*Confirm the include path points at the right prefix*

1. Run `python -c "import sysconfig; print(sysconfig.get_path('include'))"`.
2. Ensure that directory contains `Python.h`; if not, the headers for this interpreter are missing.
3. For pyenv builds, reinstall the interpreter so its headers are present under its prefix.

**Prevent recurrence.** Install the dev headers for the exact interpreter that compiles extensions.

Prefer wheels so no headers are needed at all.

Keep the building Python and its `-dev` package on the same minor version.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-fatal-error-python-h-include-path

### Python "ld: cannot find -lz" Linking a C Extension in CI
<!-- slug: py-ld-cannot-find-lz -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-ld-cannot-find-lz

**Symptom.** A source build reaches the link step and fails with `/usr/bin/ld: cannot find -lz` (or `-lssl`, `-ljpeg`, `-lxml2`). The compiler ran fine; only linking against the named system library failed.

Build output:
```
gcc -shared build/temp.../foo.o -L/usr/lib -lz -o build/lib.../foo.so
/usr/bin/ld: cannot find -lz: No such file or directory
collect2: error: ld returned 1 exit status
```

**Likely causes**
- **The library’s dev package is missing**: The linker needs the `-dev` package (e.g. `zlib1g-dev` for `-lz`) which provides the `libz.so` symlink and headers. The runtime `.so.1` alone is not linkable.
- **No prebuilt wheel for the platform**: With no compatible wheel, pip builds from source and must link the system library, exposing the missing dev package.

**Durable fix**

*Install the matching dev package*

Map the missing `-l<name>` to its dev package and install it.

Terminal:
```
# -lz -> zlib1g-dev ; -lssl -> libssl-dev ; -ljpeg -> libjpeg-dev
apt-get update && apt-get install -y zlib1g-dev
```

*Prefer a wheel to skip linking*

Terminal:
```
pip install --only-binary :all: <package>
```

**Prevent recurrence.** Bake required `-dev` packages into images that build native extensions.

Map each `-l<name>` link error to its `-dev` package and install it.

Prefer wheels in CI so the linker step is skipped.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-ld-cannot-find-lz

### pip "Could not build wheels for cryptography", Rust Toolchain Missing
<!-- slug: pip-cryptography-rust-toolchain-not-found -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/pip-cryptography-rust-toolchain-not-found

**Symptom.** pip prints a build log for cryptography ending in "can't find Rust compiler" or "Cargo, the Rust package manager, is not installed", then "Could not build wheels for cryptography". A prebuilt wheel would skip Rust entirely, the failure only appears when building from sdist.

pip output:
```
      = note: This package requires Rust >=1.63.0.
      = help: If you are installing from source, you need a Rust toolchain.
      error: can't find Rust compiler
ERROR: Could not build wheels for cryptography, which is required to install
pyproject.toml-based projects
```

**Likely causes**
- **No prebuilt wheel, so pip builds the Rust extension**: On an unusual platform (musl/Alpine, a brand-new Python, an odd arch) PyPI has no compatible cryptography wheel, so pip compiles from sdist, which needs Cargo and rustc.
- **Rust toolchain absent on the runner**: A slim image has no `cargo`/`rustc`. The Rust portion of cryptography cannot compile, so the wheel build fails before producing anything.

**Durable fix**

*Prefer a prebuilt wheel (no Rust needed)*

cryptography ships manylinux/macOS/Windows wheels for mainstream platforms. Upgrade pip so it selects one, and avoid forcing a source build.

Terminal:
```
python -m pip install --upgrade pip
pip install --only-binary cryptography cryptography
```

> On glibc x86_64/arm64 a wheel almost always exists; the Rust build is usually only hit on Alpine/musl or exotic arches.

*Install a Rust toolchain when you must build from source*

On musl or where no wheel exists, install Rust before pip so the extension compiles.

Terminal:
```
# Alpine
apk add --no-cache rust cargo gcc musl-dev libffi-dev openssl-dev
# Debian/Ubuntu
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
. "$HOME/.cargo/env"
pip install cryptography
```

*Or use a glibc base image*

1. Switch an Alpine base to `python:3.12-slim` (Debian) so manylinux wheels apply.
2. Pin a Python version cryptography ships wheels for.
3. Re-run; pip downloads the wheel and skips Rust.

**Prevent recurrence.** Prefer glibc images so cryptography installs from a wheel.

Keep pip current so it selects available wheels.

If you build from source, bake the Rust toolchain into the image.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-cryptography-rust-toolchain-not-found

### pip "Could not build wheels for cffi", Missing libffi & Compiler
<!-- slug: pip-cffi-wheel-build-failed -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/pip-cffi-wheel-build-failed

**Symptom.** Installing cffi (often pulled in by cryptography, bcrypt, or argon2) fails with `fatal error: ffi.h: No such file or directory` followed by "Could not build wheels for cffi". The package installed fine elsewhere where libffi-dev was present.

pip output:
```
  c/_cffi_backend.c:15:10: fatal error: ffi.h: No such file or directory
   15 | #include <ffi.h>
      |          ^~~~~~~
  compilation terminated.
ERROR: Could not build wheels for cffi, which is required to install
pyproject.toml-based projects
```

**Likely causes**
- **libffi development headers missing**: cffi’s C backend includes `ffi.h`, provided by `libffi-dev`/`libffi-devel`. Without it the compile cannot find the header and aborts.
- **No compiler or no compatible wheel**: On a slim image with no `gcc`, or a platform with no prebuilt cffi wheel, pip must build from source and hits the missing toolchain/headers.

**Durable fix**

*Prefer a wheel*

cffi ships wheels for mainstream platforms; upgrade pip so it picks one and skip the build.

Terminal:
```
python -m pip install --upgrade pip
pip install --only-binary cffi cffi
```

*Install the compiler and libffi headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential python3-dev libffi-dev
# Alpine
apk add --no-cache gcc musl-dev libffi-dev python3-dev
pip install cffi
```

**Prevent recurrence.** Prefer wheels for cffi and its dependents in CI.

Bake `libffi-dev` and a compiler into images that build from source.

Pin Python to a version with wheel coverage for cffi.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-cffi-wheel-build-failed

### pip "Could not build wheels for lxml", libxml2/libxslt Missing
<!-- slug: pip-lxml-libxml2-build-failed -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/pip-lxml-libxml2-build-failed

**Symptom.** Installing lxml fails with `fatal error: libxml/xmlversion.h: No such file or directory` (or a libxslt header), then "Could not build wheels for lxml". A wheel would avoid the build, so this appears on platforms lxml has no wheel for or when forcing a source build.

pip output:
```
  src/lxml/etree.c:96:10: fatal error: libxml/xmlversion.h: No such file or directory
   96 | #include "libxml/xmlversion.h"
      |          ^~~~~~~~~~~~~~~~~~~~~~
  compilation terminated.
ERROR: Could not build wheels for lxml
```

**Likely causes**
- **libxml2/libxslt dev headers missing**: lxml compiles against libxml2 and libxslt. Without `libxml2-dev` and `libxslt1-dev` (and their headers) the build cannot find `xmlversion.h` and aborts.
- **Forced or fallback source build**: With no compatible wheel (musl, exotic arch, very new Python) pip builds lxml from sdist and exposes the missing system libraries.

**Durable fix**

*Prefer a prebuilt wheel*

lxml publishes manylinux/macOS/Windows wheels. Upgrade pip so it selects one and skips the C build.

Terminal:
```
python -m pip install --upgrade pip
pip install --only-binary lxml lxml
```

*Install libxml2/libxslt dev packages*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential python3-dev libxml2-dev libxslt1-dev zlib1g-dev
# Alpine
apk add --no-cache gcc musl-dev libxml2-dev libxslt-dev python3-dev
pip install lxml
```

**Prevent recurrence.** Prefer wheels for lxml in CI.

Bake `libxml2-dev`/`libxslt1-dev` into images that build from source.

Use a glibc base so manylinux wheels apply.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-lxml-libxml2-build-failed

### pip psycopg2 "Error: pg_config executable not found" in CI
<!-- slug: pip-psycopg2-pg-config-not-found -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/pip-psycopg2-pg-config-not-found

**Symptom.** Installing psycopg2 fails early with `Error: pg_config executable not found.` and a hint to add it to PATH or install the Postgres dev package. The binary variant `psycopg2-binary` does not hit this, since it ships a prebuilt wheel.

pip output:
```
    Error: pg_config executable not found.

    pg_config is required to build psycopg2 from source.  Please add the directory
    containing pg_config to the $PATH or specify the full executable path ...
ERROR: Could not build wheels for psycopg2
```

**Likely causes**
- **PostgreSQL client dev package not installed**: `pg_config` ships with `libpq-dev` (Debian/Ubuntu) or `postgresql-devel` (RHEL). Without it the source build cannot locate libpq and fails.
- **Building the source variant instead of the binary**: The `psycopg2` distribution builds from source; `psycopg2-binary` is a self-contained wheel. Installing the former on a runner without libpq triggers this.

**Durable fix**

*Use psycopg2-binary in CI*

The binary wheel needs no compiler, no libpq-dev, and no pg_config, ideal for CI and dev.

Terminal:
```
pip install psycopg2-binary   # instead of psycopg2
```

> Some teams prefer the source build in production to link the system libpq. Choose deliberately; for CI the binary variant is usually right.

*Install the Postgres client dev package for source builds*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential python3-dev libpq-dev
pip install psycopg2
```

**Prevent recurrence.** Prefer `psycopg2-binary` in CI to avoid the source build.

Bake `libpq-dev` into images that build `psycopg2` from source.

Keep the choice of variant consistent across dev and CI.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-psycopg2-pg-config-not-found

### uv "No interpreter found for Python X" in CI
<!-- slug: uv-python-interpreter-not-found -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/uv-python-interpreter-not-found

**Symptom.** A `uv` command fails with `No interpreter found for Python 3.X in managed installations or search path`. The runner has no interpreter satisfying `requires-python` or the requested `--python` version.

uv output:
```
error: No interpreter found for Python 3.12 in managed installations or
search path
```

**Likely causes**
- **The requested Python is not installed**: A minimal runner has no Python 3.12 (or whatever `requires-python` needs), and uv’s managed installs directory is empty.
- **uv not allowed to fetch a managed interpreter**: With downloads disabled or offline, uv cannot provision the interpreter itself and finds nothing on PATH.

**Durable fix**

*Let uv install the interpreter*

uv can download and manage a matching CPython.

Terminal:
```
uv python install 3.12
uv sync   # now finds the interpreter
```

*Or provide Python via the CI action*

Set up the interpreter first, then point uv at it.

.github/workflows/ci.yml:
```
- uses: actions/setup-python@v5
  with:
    python-version: '3.12'
- run: uv sync --python "$(which python)"
```

**Prevent recurrence.** Use `uv python install` (or setup-python) so the interpreter exists before uv runs.

Keep `requires-python` aligned with an interpreter available on the runner.

Allow uv managed downloads, or pre-provision Python on offline runners.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/uv-python-interpreter-not-found

### Python ImportError: a Shared Library on LD_LIBRARY_PATH Not Found in CI
<!-- slug: py-ld-library-path-shared-object -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-ld-library-path-shared-object

**Symptom.** Importing a package fails with `ImportError: lib<name>.so.N: cannot open shared object file` even though the file exists somewhere on disk under a custom prefix (CUDA, a self-built library, a conda lib dir). Adding the directory to `LD_LIBRARY_PATH` fixes it.

Python traceback:
```
ImportError: libcudart.so.12: cannot open shared object file: No such file or directory
# the file exists, just not on the loader search path:
$ find / -name 'libcudart.so.12' 2>/dev/null
/usr/local/cuda-12/lib64/libcudart.so.12
```

**Likely causes**
- **Library in a non-standard prefix**: The dependent `.so` is under a custom location (e.g. `/usr/local/cuda/lib64`) that is not in the default loader search path or `ld.so.conf`.
- **LD_LIBRARY_PATH not propagated to the step**: A previous step set `LD_LIBRARY_PATH`, but each CI step is a fresh shell, so a later step that imports the package no longer has it.

**Durable fix**

*Add the library directory to LD_LIBRARY_PATH*

Terminal:
```
export LD_LIBRARY_PATH="/usr/local/cuda-12/lib64:${LD_LIBRARY_PATH}"
python -c "import the_package"
```

*Persist it across CI steps*

On GitHub Actions, write it to the job environment so later steps inherit it.

.github/workflows/ci.yml:
```
- run: echo "LD_LIBRARY_PATH=/usr/local/cuda-12/lib64:${LD_LIBRARY_PATH}" >> "$GITHUB_ENV"
```

*Or register the path with ldconfig*

Terminal:
```
echo "/usr/local/cuda-12/lib64" > /etc/ld.so.conf.d/cuda.conf
ldconfig
```

> ldconfig makes the path permanent for the image; `LD_LIBRARY_PATH` is fine for a single job.

**Prevent recurrence.** Register custom library prefixes with ldconfig in the runner image.

Persist `LD_LIBRARY_PATH` via `$GITHUB_ENV`, not a single step.

Prefer wheels that bundle their native libraries to avoid loader path issues.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-ld-library-path-shared-object

### nox "Python interpreter X not found" Skipping a Session in CI
<!-- slug: nox-no-interpreter-found-session -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/nox-no-interpreter-found-session

**Symptom.** nox reports a session as skipped with "Python interpreter 3.12 not found", or fails outright under strict mode. The matrix looks green because the session was skipped, hiding that the target Python was missing.

nox output:
```
nox > Python interpreter 3.12 not found. Skipping...
# or with strict mode:
nox > Python interpreter 3.12 not found.
Error: Missing interpreters: 3.12
```

**Likely causes**
- **Requested interpreter not installed**: The runner does not have the Python version the session targets, so nox cannot create the venv for it.
- **Skipping masks the gap**: nox skips missing interpreters by default, so a session you expected to run silently does not, the job still passes.

**Durable fix**

*Provide every interpreter the sessions need*

Set up the matrix of Python versions before invoking nox.

.github/workflows/ci.yml:
```
- uses: actions/setup-python@v5
  with:
    python-version: |
      3.11
      3.12
- run: nox
```

*Fail loudly on missing interpreters*

Turn skips into errors so a missing Python is caught instead of silently passing.

noxfile.py:
```
import nox
nox.options.error_on_missing_interpreters = True
# or on the CLI:
# nox --error-on-missing-interpreters
```

**Prevent recurrence.** Install every interpreter your nox matrix targets before running nox.

Enable `error_on_missing_interpreters` in CI so skips become failures.

Keep the session matrix aligned with interpreters available on the runner.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/nox-no-interpreter-found-session

### PDM/uv Build From Source Fails, Missing Compiler or Headers in CI
<!-- slug: py-pdm-build-from-source-toolchain -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-pdm-build-from-source-toolchain

**Symptom.** A `pdm install`/`pdm sync` or `uv sync`/`uv pip install` fails while building a native dependency from sdist, with a compiler "not found" or a `fatal error: <header>.h: No such file or directory`. A glibc image with wheels avoids it entirely.

pdm/uv output:
```
Building wheel for ujson (pyproject.toml): finished with status 'error'
  ujson.c:1:10: fatal error: Python.h: No such file or directory
error: command 'gcc' failed: No such file or directory
```

**Likely causes**
- **No compatible wheel, so a source build runs**: On musl/Alpine, an exotic arch, or a brand-new Python, the dependency has no prebuilt wheel, so PDM/uv must compile it from sdist.
- **Compiler or dev headers missing**: The source build needs gcc/clang plus the package’s headers (and `python3-dev`). A slim image without them fails the build.

**Durable fix**

*Install the toolchain and headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential python3-dev
# Alpine
apk add --no-cache gcc musl-dev python3-dev
pdm install   # or: uv sync
```

*Prefer wheels to skip the build*

Use a glibc base so manylinux wheels apply, or constrain the resolver to binary-only.

Terminal:
```
# uv: only use prebuilt wheels
uv pip install --only-binary :all: -r requirements.txt
```

> A glibc base image (e.g. python:3.12-slim) gives broad wheel coverage and usually removes the need to compile at all.

**Prevent recurrence.** Prefer glibc images so PDM/uv install from wheels.

Bake a compiler and common dev headers into images that build from source.

Pin Python to a version with wheel coverage for native deps.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-pdm-build-from-source-toolchain

### maturin Build Fails, Rust Toolchain or PyO3 Errors in CI
<!-- slug: py-maturin-rust-build-failed -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-maturin-rust-build-failed

**Symptom.** A `pip install` of a maturin-backed package, or a `maturin build`, fails with `cargo: command not found`, a `rustc` error, or a PyO3 linkage error. No prebuilt wheel exists for this platform, so maturin tried to compile.

Build output:
```
💥 maturin failed
  Caused by: Failed to run `cargo rustc`
  Caused by: No such file or directory (os error 2): cargo
```

**Likely causes**
- **Rust toolchain not installed**: maturin needs `cargo` and `rustc` on PATH. A bare runner without rustup has neither, so the compile cannot start.
- **No prebuilt wheel for this platform/Python**: With no compatible wheel on the index, pip builds from source via maturin, which then requires the full Rust toolchain.

**Durable fix**

*Install the Rust toolchain*

Provision rustup so cargo/rustc are available, then build.

Terminal:
```
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
. "$HOME/.cargo/env"
pip install <maturin-backed-package>
```

*Prefer a prebuilt wheel where one exists*

If the project publishes wheels, force a binary install to skip the Rust compile entirely.

Terminal:
```
python -m pip install --upgrade pip
pip install --only-binary :all: <package>
```

**Prevent recurrence.** Bake rustup into images that build Rust extensions.

Prefer wheels (`--only-binary`) and a current pip in CI.

Pin Python to a version with wheel coverage for the extension.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-maturin-rust-build-failed

### scikit-build-core "CMake ... not found" Build Failure in CI
<!-- slug: py-scikit-build-core-cmake-not-found -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-scikit-build-core-cmake-not-found

**Symptom.** A `pip install` of a scikit-build-core project fails with `Could not find CMake`, `ninja is required`, or a CMake configure/compile error. There is no wheel for this platform, so pip ran the CMake build.

Build output:
```
*** scikit-build-core 0.9 using CMake ...
CMake Error: CMake was not found on the PATH. Provide cmake or install it
(e.g. `pip install cmake ninja`).
```

**Likely causes**
- **CMake or ninja not installed**: The runner lacks `cmake`/`ninja`. scikit-build-core can pull them from PyPI as build requires, but only if declared, otherwise the build cannot configure.
- **Missing C/C++ compiler or library**: Even with CMake present, the configure step fails if the compiler or a required system library/header is absent.

**Durable fix**

*Provide CMake and ninja via build requires*

Let pip supply the build tools from PyPI in the isolated build env.

pyproject.toml:
```
[build-system]
requires = ["scikit-build-core", "cmake>=3.15", "ninja"]
build-backend = "scikit_build_core.build"
```

*Install the toolchain on the runner*

For system CMake plus a compiler and any needed dev libraries.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential cmake ninja-build
```

*Read the CMake configure error*

1. Scroll to the first `CMake Error:` line for the real cause (missing compiler, library, or header).
2. Install the named dev package, then re-run.
3. Prefer a prebuilt wheel (`--only-binary`) when one exists.

**Prevent recurrence.** Declare `cmake`/`ninja` in `[build-system] requires` for portability.

Bake the compiler and dev libraries into images that build from source.

Prefer wheels in CI to skip the CMake build.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-scikit-build-core-cmake-not-found

### nox "venv_backend='uv'" / tox-uv Backend Error in CI
<!-- slug: tox-nox-venv-backend-uv-error -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/tox-nox-venv-backend-uv-error

**Symptom.** A nox session or tox env fails to set up its environment with an error about an unknown/unsupported `venv_backend`, or `uv: command not found`. The same config works where uv and a recent nox/tox are installed.

nox output:
```
nox > Error: Expected venv_backend one of ('none','virtualenv','conda','mamba','venv','uv'),
but got 'uv' — uv was not found on PATH.
```

**Likely causes**
- **uv not installed on the runner**: The `uv` backend shells out to the `uv` binary. Without uv on PATH, nox/tox cannot create the environment with that backend.
- **nox/tox too old or plugin missing**: uv backend support was added in newer nox; tox needs the `tox-uv` plugin. An old version or a missing plugin does not recognize the backend.

**Durable fix**

*Install uv (and the tox plugin) first*

Terminal:
```
pip install --upgrade uv nox
# for tox:
pip install tox tox-uv
```

*Select the uv backend correctly*

Use the backend per the installed tool’s docs.

noxfile.py:
```
import nox

@nox.session(venv_backend="uv")
def tests(session):
    session.install("-e", ".[test]")
    session.run("pytest")
```

**Prevent recurrence.** Install uv and a recent nox/`tox-uv` before invoking uv-backed envs.

Pin the nox/tox (and plugin) versions that support the uv backend.

Fall back to the `venv` backend where uv is unavailable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/tox-nox-venv-backend-uv-error

### Python "shutil.which() returned None", Missing External Tool in CI
<!-- slug: py-shutil-which-returns-none-tool-missing -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-shutil-which-returns-none-tool-missing

**Symptom.** A script that locates a helper binary with `shutil.which` gets `None`, then fails, either a `RuntimeError` you raise, or a `TypeError: expected str ... not NoneType` when the `None` is passed to `subprocess`. It works locally where the tool is installed.

Python traceback:
```
tool = shutil.which("ffmpeg")   # -> None in CI
subprocess.run([tool, "-i", src])
# TypeError: expected str, bytes or os.PathLike object, not NoneType
# or your own:
RuntimeError: required executable 'ffmpeg' not found on PATH
```

**Likely causes**
- **External tool not installed on the runner**: The binary (ffmpeg, graphviz/dot, git, pandoc) is present on dev machines but not in the minimal CI image, so `which` finds nothing.
- **Installed but not on PATH**: The tool exists at a non-standard location not in PATH (e.g. installed to `/opt/...` without a symlink), so `shutil.which` still returns `None`.

**Durable fix**

*Install the external tool in CI*

Terminal:
```
# Debian/Ubuntu — example: ffmpeg
apt-get update && apt-get install -y ffmpeg
python -c "import shutil; print(shutil.which('ffmpeg'))"
```

*Add the tool’s directory to PATH*

If it’s installed but not discoverable, put its bin directory on PATH for the job.

Terminal:
```
export PATH="/opt/ffmpeg/bin:$PATH"
# GitHub Actions, persist across steps:
echo "/opt/ffmpeg/bin" >> "$GITHUB_PATH"
```

*Fail with a clear message*

Guard the lookup so a missing tool produces an actionable error instead of a cryptic NoneType crash.

Python:
```
tool = shutil.which("ffmpeg")
if tool is None:
    raise RuntimeError("ffmpeg not found on PATH; install it in CI")
```

**Prevent recurrence.** Bake required external binaries into the runner image.

Validate tool presence early with a clear error, not a NoneType crash.

Document the OS-level tools your scripts shell out to.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-shutil-which-returns-none-tool-missing

### Python subprocess "FileNotFoundError: No such file or directory" in CI
<!-- slug: py-subprocess-filenotfounderror-no-such-file -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-subprocess-filenotfounderror-no-such-file

**Symptom.** A `subprocess.run`/`Popen` call raises `FileNotFoundError: [Errno 2] No such file or directory: '<cmd>'`. The "file" in the message is the command itself, so Python couldn’t locate the executable to launch.

Python traceback:
```
subprocess.run(["pdflatex", "doc.tex"])
# FileNotFoundError: [Errno 2] No such file or directory: 'pdflatex'

# or, passing a shell string without shell=True:
subprocess.run("ls -la /tmp")
# FileNotFoundError: [Errno 2] No such file or directory: 'ls -la /tmp'
```

**Likely causes**
- **Executable not installed or not on PATH**: The named command isn’t present in the CI image (or its directory isn’t on PATH), so the OS can’t exec it.
- **A shell command string with shell=False**: Passing `"ls -la /tmp"` as a single arg without `shell=True` makes subprocess look for a literal executable named `ls -la /tmp`, which doesn’t exist.

**Durable fix**

*Install the program (and verify PATH)*

Terminal:
```
# example: TeX for pdflatex
apt-get update && apt-get install -y texlive-latex-base
python -c "import shutil; print(shutil.which('pdflatex'))"
```

*Pass a list, not a shell string*

With `shell=False` (the default) pass argv as a list. Only use a string with `shell=True`.

Python:
```
# correct
subprocess.run(["ls", "-la", "/tmp"])
# or, if you really need shell features
subprocess.run("ls -la /tmp", shell=True)
```

> Prefer the argv-list form. `shell=True` with untrusted input is an injection risk.

**Prevent recurrence.** Install required external programs in the runner image.

Pass argv as a list to subprocess unless you explicitly need a shell.

Probe with `shutil.which` and fail early with a clear message.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-subprocess-filenotfounderror-no-such-file

### Python "ModuleNotFoundError: No module named '_tkinter'" in CI
<!-- slug: py-tkinter-not-available-import -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-tkinter-not-available-import

**Symptom.** Code (or a dependency) that imports `tkinter` raises `ModuleNotFoundError: No module named '_tkinter'`. It’s common on minimal images and on pyenv-built Pythons compiled without Tk headers present.

Python traceback:
```
Traceback (most recent call last):
  File "gui.py", line 1, in <module>
    import tkinter
ModuleNotFoundError: No module named '_tkinter'
```

**Likely causes**
- **System Tcl/Tk package missing**: On Debian/Ubuntu the `python3-tk` package (and Tcl/Tk libs) provides `_tkinter`. A minimal image lacks it, so the import fails.
- **Interpreter built without Tk**: A Python compiled from source (pyenv) without the Tk dev headers present at build time omits `_tkinter` entirely; installing Tk afterward isn’t enough, it must be rebuilt.

**Durable fix**

*Install the Tk package*

Terminal:
```
# Debian/Ubuntu (system Python)
apt-get update && apt-get install -y python3-tk
python3 -c "import tkinter; print(tkinter.TkVersion)"
```

*Rebuild a pyenv Python with Tk*

For a from-source interpreter, install the Tk dev libs first, then rebuild so `_tkinter` is compiled in.

Terminal:
```
apt-get install -y tk-dev tcl-dev
pyenv install 3.12.4   # rebuild with Tk present
```

*Avoid Tk if you don’t need a GUI*

If Tk is only pulled in by matplotlib, switch to the Agg backend and the import disappears.

Terminal:
```
export MPLBACKEND=Agg
```

**Prevent recurrence.** Install `python3-tk` (and Tcl/Tk) in images that import tkinter.

Build pyenv interpreters with Tk dev headers present if you need GUI support.

Use the Agg backend so headless plotting doesn’t require Tk.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-tkinter-not-available-import

### Playwright (Python) "Executable doesn’t exist / run install" in CI
<!-- slug: py-playwright-install-browsers-missing -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-playwright-install-browsers-missing

**Symptom.** A test using Playwright fails at `launch()` with "Executable doesn’t exist" pointing at a browser path under `~/.cache/ms-playwright`, telling you to run `playwright install`, or it launches but crashes for missing shared libraries.

Python traceback:
```
playwright._impl._errors.Error: Executable doesn't exist at
/home/runner/.cache/ms-playwright/chromium-1140/chrome-linux/chrome
╔══════════════════════════════════════════════════════╗
║ Looks like Playwright was just installed or updated.  ║
║ Please run the following command to download new      ║
║ browsers:    playwright install                       ║
╚══════════════════════════════════════════════════════╝
```

**Likely causes**
- **Browser binaries not downloaded**: `pip install playwright` installs only the Python bindings. The Chromium/Firefox/WebKit binaries must be fetched separately with `playwright install`.
- **Missing host OS libraries on Linux**: Even with browsers downloaded, headless Chromium needs system libraries (libnss, libatk, fonts). On a slim image they’re absent, so the browser process won’t start.

**Durable fix**

*Install browsers and their dependencies*

Terminal:
```
pip install playwright
playwright install --with-deps chromium   # browsers + OS libs
```

> `--with-deps` installs the required apt packages too; it needs root. Use the official `mcr.microsoft.com/playwright/python` image to skip the system-deps step.

*Install host deps separately if needed*

Terminal:
```
python -m playwright install-deps
python -m playwright install chromium
```

*Cache the browser download*

Cache `~/.cache/ms-playwright` keyed on the Playwright version so installs don’t refetch every run.

.github/workflows/ci.yml:
```
- uses: actions/cache@v4
  with:
    path: ~/.cache/ms-playwright
    key: playwright-${{ hashFiles('requirements.txt') }}
```

**Prevent recurrence.** Run `playwright install --with-deps` as a dedicated CI step.

Use the official Playwright Python Docker image to get browsers + libs preinstalled.

Cache the ms-playwright browser directory keyed on the Playwright version.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-playwright-install-browsers-missing

### Selenium (Python) "WebDriverException: driver not found" / browser missing in CI
<!-- slug: py-selenium-driver-not-found -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-selenium-driver-not-found

**Symptom.** A Selenium test fails at `webdriver.Chrome()` with `WebDriverException`, either the driver "needs to be in PATH", a version mismatch between driver and browser, or the browser binary can’t be located. It passes locally where Chrome and chromedriver are installed.

Python traceback:
```
selenium.common.exceptions.WebDriverException: Message: 'chromedriver'
executable needs to be in PATH.
# or version skew
session not created: This version of ChromeDriver only supports Chrome version 124
```

**Likely causes**
- **Driver not on PATH (older Selenium)**: Selenium <4.6 needs `chromedriver`/`geckodriver` on PATH. If it isn’t installed, the session can’t start.
- **Browser missing or version-mismatched**: Selenium Manager (4.6+) downloads a matching driver automatically, but only if a browser is installed. No Chrome/Firefox on the runner, or a driver pinned to a different browser version, still fails.

**Durable fix**

*Let Selenium Manager handle the driver*

On Selenium 4.6+ you don’t manage the driver yourself, just install a browser and Selenium fetches a matching driver.

Terminal:
```
pip install --upgrade selenium   # 4.6+ includes Selenium Manager
# Debian/Ubuntu: install a browser
apt-get update && apt-get install -y chromium chromium-driver
```

*Run headless in CI*

Python:
```
from selenium import webdriver
opts = webdriver.ChromeOptions()
opts.add_argument("--headless=new")
opts.add_argument("--no-sandbox")
driver = webdriver.Chrome(options=opts)
```

> In containers, `--no-sandbox` is usually required for Chromium to launch as root. Match the driver and browser major versions if you pin the driver manually.

**Prevent recurrence.** Use Selenium 4.6+ and let Selenium Manager resolve the driver.

Install a real browser in the runner image and run headless.

If pinning the driver, keep its version in lockstep with the browser.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-selenium-driver-not-found

### pip "Failed building wheel for ...", Fix Wheel Build Failures
<!-- slug: pip-could-not-build-wheels -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/pip-could-not-build-wheels

**Symptom.** During install pip prints "Building wheel for <pkg> ... error" followed by a compiler error, then "Failed building wheel for <pkg>" and finally "Could not build wheels for <pkg>". The failure is in the native build, not in pip itself.

pip output:
```
Building wheel for psycopg2 (pyproject.toml) ... error
  error: command 'gcc' failed: No such file or directory

ERROR: Failed building wheel for psycopg2
ERROR: Could not build wheels for psycopg2, which is required to install
pyproject.toml-based projects
```

**Likely causes**
- **No prebuilt wheel for this platform/Python**: When PyPI has no compatible wheel, pip falls back to building from the sdist. That needs a working build toolchain the runner may not have.
- **Missing compiler or development headers**: The source build needs gcc/clang plus library headers (e.g. libpq-dev for psycopg2, python3-dev for the Python headers). On a slim image those are absent.

**Durable fix**

*Prefer a binary wheel where one exists*

Many packages ship a pure-binary variant that needs no compiler. For psycopg2, `psycopg2-binary` avoids the build entirely.

Terminal:
```
pip install psycopg2-binary   # instead of psycopg2
```

> Binary variants are great for CI and dev. For production some teams prefer the source build to link against the system library, choose deliberately.

*Install the build toolchain and headers*

If you must build from source, add the compiler and the package’s dev headers before installing.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential python3-dev libpq-dev
pip install psycopg2
```

*Pin to a version that ships a wheel*

1. Check `pip index versions <pkg>` for releases with wheels for your Python.
2. If a newer Python has no wheel yet, pin CI to a supported Python version.
3. Only fall back to a source build when no compatible wheel exists.

**Prevent recurrence.** Prefer wheels and `-binary` variants in CI to avoid compiling.

If you build from source, bake the toolchain and headers into the runner image.

Pin Python to a version with full wheel coverage for your dependencies.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/pip-could-not-build-wheels

### Python "fatal error: Python.h: No such file or directory"
<!-- slug: py-fatal-error-python-h-not-found -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-fatal-error-python-h-not-found

**Symptom.** During a wheel build or `setup.py build_ext`, the C compiler stops with `fatal error: Python.h: No such file or directory`. The interpreter runs fine; only the headers needed to compile against it are missing.

Build output:
```
psycopg/psycopgmodule.c:9:10: fatal error: Python.h: No such file or directory
    9 | #include "Python.h"
      |          ^~~~~~~~~~
compilation terminated.
error: command 'gcc' failed with exit status 1
```

**Likely causes**
- **Development headers not installed**: The base interpreter package does not include `Python.h`. Compiling any C extension requires the separate dev package (`python3-dev` on Debian/Ubuntu, `python3-devel` on RHEL/Fedora).
- **Headers for the wrong Python version**: If you installed `python3-dev` but build against a different minor version (e.g. a 3.12 from deadsnakes), you need that version’s headers (`python3.12-dev`).

**Durable fix**

*Install the matching dev headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y python3-dev
# version-specific
apt-get install -y python3.12-dev
# RHEL/Fedora
dnf install -y python3-devel
```

*Prefer a wheel to skip compiling*

If a prebuilt wheel exists for your platform, install it and you never touch Python.h.

Terminal:
```
pip install --only-binary :all: <package>
```

> `--only-binary :all:` forces wheels and fails loudly if none exists, rather than silently falling back to a source build that needs headers.

**Prevent recurrence.** Bake `python3-dev` (matching your Python version) into runner images that compile extensions.

Prefer wheels in CI to avoid needing headers at all.

Pin Python to a version with wheel coverage for your native dependencies.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-fatal-error-python-h-not-found

### Python "error: command 'gcc' failed", Missing Compiler in CI
<!-- slug: py-gcc-error-command-failed -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-gcc-error-command-failed

**Symptom.** A source build fails with `error: command gcc failed: No such file or directory` or `unable to execute gcc`. The compiler itself is absent, distinct from a header-not-found error, where gcc runs but can’t find a file.

Build output:
```
error: command 'gcc' failed: No such file or directory
# or
unable to execute 'gcc': No such file or directory
error: command 'gcc' failed with exit status 1
```

**Likely causes**
- **No C toolchain on a slim image**: Slim/Alpine base images omit a compiler to stay small. Any package without a prebuilt wheel then fails to build because gcc is not installed.
- **Toolchain present but incomplete**: make/headers may exist while the actual compiler or `cc` symlink is missing, so the build still can’t invoke gcc.

**Durable fix**

*Install the build toolchain*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential
# Alpine
apk add --no-cache build-base
# RHEL/Fedora
dnf groupinstall -y "Development Tools"
```

*Avoid the build with a wheel*

If the package ships a wheel for your platform, install it and no compiler is needed.

Terminal:
```
pip install --prefer-binary -r requirements.txt
```

**Prevent recurrence.** Bake `build-essential`/`build-base` into images that compile native deps.

Prefer wheels and `--prefer-binary` in CI.

Use full base images (not slim/Alpine) when native builds are unavoidable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-gcc-error-command-failed

### Python "ImportError: libX.so: cannot open shared object file"
<!-- slug: py-shared-library-not-found-importerror -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-shared-library-not-found-importerror

**Symptom.** The package installs without error, but importing it crashes with `ImportError: <lib>.so.N: cannot open shared object file: No such file or directory`. The wheel is fine; the OS-level library it links against is missing.

Python traceback:
```
ImportError: libGL.so.1: cannot open shared object file: No such file or directory
# common when importing opencv-python on a headless/slim image
```

**Likely causes**
- **Missing system library on a minimal image**: Headless and slim images omit common libraries (libGL, libglib, libsndfile). A wheel that dynamically links them imports fine elsewhere but fails here.
- **Wrong package variant**: Some packages ship a headless variant that avoids the dependency (e.g. `opencv-python-headless` instead of `opencv-python`).

**Durable fix**

*Install the missing system library*

Terminal:
```
# Debian/Ubuntu — example for libGL.so.1
apt-get update && apt-get install -y libgl1 libglib2.0-0
```

*Use a headless package variant*

When a headless build exists, it drops the GUI library dependency entirely.

Terminal:
```
pip uninstall -y opencv-python
pip install opencv-python-headless
```

*Find what library is missing*

1. Read the exact `.so` name in the ImportError.
2. Map it to a package (`apt-file search libGL.so.1`).
3. Install that package in the runner image, not just the job.

**Prevent recurrence.** Bake required system libraries into the runner image.

Prefer headless package variants in CI where available.

Document the OS-level dependencies your wheels need.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-shared-library-not-found-importerror

### pip "Cargo, the Rust package manager, is not installed"
<!-- slug: py-rust-cargo-required-build -->
Area: python · class: setup · Source: https://latchkey.dev/learn/python/py-rust-cargo-required-build

**Symptom.** During install pip reports that the package requires Rust and that Cargo is not installed, with a link to rustup. The pure-Python part is fine; the native Rust build cannot proceed without a compiler.

pip output:
```
error: can't find Rust compiler

If you are using an outdated pip version, ... a binary wheel is available ...
This package requires Rust >=1.63 and Cargo to build. ...
ERROR: Failed building wheel for cryptography
```

**Likely causes**
- **No wheel for this platform/Python**: On musl/Alpine, an exotic arch, or a brand-new Python, there may be no prebuilt wheel, so pip falls back to compiling the Rust extension.
- **Outdated pip not seeing the wheel**: An old pip can fail to select an available manylinux wheel and unnecessarily attempt a source build.

**Durable fix**

*Upgrade pip and prefer the wheel*

A current pip usually finds a prebuilt wheel and skips Rust entirely.

Terminal:
```
python -m pip install --upgrade pip
pip install --only-binary :all: cryptography
```

*Install Rust if you must build from source*

Terminal:
```
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
. "$HOME/.cargo/env"
pip install cryptography
```

> On Alpine you also need `apk add musl-dev gcc` for the Rust build to link.

**Prevent recurrence.** Use glibc base images where manylinux wheels are available.

Keep pip current so it selects prebuilt wheels.

Bake the Rust toolchain into images that genuinely need source builds.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/python/py-rust-cargo-required-build

### RubyGems "certificate verify failed" in CI, Fix the Trust Store
<!-- slug: bundler-certificate-verify-failed -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/bundler-certificate-verify-failed

**Symptom.** gem install or bundle install fails during the TLS handshake with "certificate verify failed" and "unable to get local issuer certificate". It is deterministic and environment-specific, it passes on a developer machine but fails on a bare CI image.

gem output:
```
Gem::RemoteFetcher::FetchError: SSL_connect returned=1 errno=0 state=error:
certificate verify failed (unable to get local issuer certificate)
(https://rubygems.org/specs.4.8.gz)
```

**Likely causes**
- **Missing or stale CA certificates on the runner**: A minimal image may not ship ca-certificates, so OpenSSL has no trust store to validate the source certificate against. Every verification then fails.
- **A proxy doing TLS interception**: Corporate proxies re-sign HTTPS with their own root CA. Unless that root is in the runner trust store, RubyGems rejects the substituted certificate.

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
cp corporate-root.pem /usr/local/share/ca-certificates/
update-ca-certificates
export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt
```

> Avoid bundle config set ssl_verify_mode 0, it disables verification and exposes installs to tampering. Fix the trust store instead.

**Prevent recurrence.** Use a runner image with ca-certificates preinstalled.

Add the corporate root CA to the trust store, not per-command overrides.

Keep the runner clock in sync so valid certificates are not rejected.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-certificate-verify-failed

### Ruby mysql2 Gem Build Fails, Missing libmysqlclient in CI
<!-- slug: ruby-mysql2-build-libmysqlclient -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-mysql2-build-libmysqlclient

**Symptom.** bundle install fails with "An error occurred while installing mysql2", and the build log shows a missing mysql.h, a missing mysql_config, or a link error against libmysqlclient.

gem output:
```
An error occurred while installing mysql2 (0.5.6), and Bundler cannot continue.

checking for mysql_config... no
ld: library not found for -lmysqlclient
*** extconf.rb failed ***
```

**Likely causes**
- **MySQL client development files not installed**: mysql2 needs the client headers and libmysqlclient to compile. The runtime MySQL package alone does not include the -dev files.
- **mysql_config not on PATH**: When mysql_config is missing, extconf cannot locate the client library to link against, even if a server package is present.

**Durable fix**

*Install the MySQL client dev package*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libmysqlclient-dev
# or MariaDB client
apt-get install -y libmariadb-dev
# Alpine
apk add --no-cache mariadb-dev
```

*Point the gem at mysql_config*

If the client is in a non-standard prefix, tell the gem where mysql_config lives.

Terminal:
```
gem install mysql2 -- --with-mysql-config=/usr/local/mysql/bin/mysql_config
```

**Prevent recurrence.** Bake libmysqlclient-dev (or libmariadb-dev) into images that build mysql2.

Keep the client dev package aligned across CI and production.

Pin a mysql2 version compatible with your installed client library.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-mysql2-build-libmysqlclient

### Ruby ffi Gem Build Fails, Missing libffi in CI
<!-- slug: ruby-ffi-build-error -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-ffi-build-error

**Symptom.** bundle install fails with "An error occurred while installing ffi", and the build log references libffi or a missing compiler. On a locked platform the precompiled gem installs with no compiling.

gem output:
```
An error occurred while installing ffi (1.16.3), and Bundler cannot continue.

checking for ffi.h... no
checking for ffi_call() in -lffi... no
*** extconf.rb failed ***
```

**Likely causes**
- **libffi development files not installed**: A source build of ffi needs libffi-dev (ffi.h and libffi). On a slim image those headers are absent, so extconf fails.
- **Linux platform not locked, forcing a source build**: Without x86_64-linux in PLATFORMS, Bundler will not select ffi’s precompiled gem and falls back to compiling from source.

**Durable fix**

*Use the precompiled platform gem*

Lock the Linux platform so Bundler picks ffi’s prebuilt gem and skips compiling.

Terminal:
```
bundle lock --add-platform x86_64-linux
bundle install
```

> ffi ships precompiled gems for common platforms, locking the platform is the most reliable path in CI.

*Install libffi and the toolchain for a source build*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential libffi-dev
# Alpine
apk add --no-cache build-base libffi-dev
```

**Prevent recurrence.** Keep x86_64-linux in Gemfile.lock so the precompiled ffi is used.

Bake libffi-dev and build-essential into images that compile ffi.

Pin ffi to a version that publishes precompiled platform builds.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-ffi-build-error

### Ruby sassc Gem Build Fails, Native Compile Error in CI
<!-- slug: ruby-sassc-build-error -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-sassc-build-error

**Symptom.** bundle install fails with "An error occurred while installing sassc", and the build log shows a C++ compile error or a missing compiler. The long libsass compile starts and then aborts.

gem output:
```
An error occurred while installing sassc (2.4.0), and Bundler cannot continue.

make: g++: No such file or directory
make: *** [Makefile:245: libsass.o] Error 127
```

**Likely causes**
- **No C++ compiler on the runner**: sassc compiles libsass, which is C++. A C-only toolchain (or none) fails because g++/clang++ is missing.
- **Missing Ruby headers**: The extension also needs the Ruby development headers (ruby-dev) to compile against the interpreter.

**Durable fix**

*Install the C++ toolchain and Ruby headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential g++ ruby-dev
# Alpine
apk add --no-cache build-base g++ ruby-dev
```

> build-essential includes g++, but on minimal images install g++ explicitly to be sure.

*Consider a maintained alternative*

sassc/libsass is deprecated. If you control the dependency, migrating to dartsass-rails or cssbundling avoids the native compile entirely.

> Only swap the gem deliberately, it is a code change, not a CI-only fix.

**Prevent recurrence.** Bake g++/build-essential and ruby-dev into images that build sassc.

Pin a sassc version known to compile on your toolchain.

Prefer a maintained Sass gem that does not compile libsass where feasible.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-sassc-build-error

### Ruby Gem Build "fatal error: ruby.h: No such file" in CI
<!-- slug: ruby-ruby-h-header-missing -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-ruby-h-header-missing

**Symptom.** A native gem build fails with "fatal error: ruby.h: No such file or directory" and "Failed to build gem native extension". The compiler exists (this is not a missing-compiler error); it simply cannot find the Ruby headers.

build output:
```
compiling extension.c
extension.c:1:10: fatal error: ruby.h: No such file or directory
    1 | #include <ruby.h>
      |          ^~~~~~~~
compilation terminated.
```

**Likely causes**
- **Ruby development headers not installed**: The base Ruby package omits the C headers. Compiling any extension needs the separate dev package (ruby-dev on Debian/Ubuntu, ruby-devel on RHEL/Fedora).
- **Headers for the wrong Ruby version**: A distro ruby-dev may not match a hand-built or rbenv Ruby. The build uses the active interpreter’s include path, so the headers must belong to that Ruby.

**Durable fix**

*Install the matching Ruby dev headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y ruby-dev
# RHEL/Fedora
dnf install -y ruby-devel
```

*For rbenv/asdf Ruby, use the build’s own headers*

A Ruby built via ruby-build includes its headers. If ruby.h is still not found, the build is shelling out to a different Ruby.

Terminal:
```
ruby -e 'puts RbConfig::CONFIG["rubyhdrdir"]'
rbenv which ruby
```

> Confirm the compile uses the same Ruby that owns the headers.

**Prevent recurrence.** Bake ruby-dev matching your Ruby into images that compile gems.

Use a version-managed Ruby whose build ships its own headers.

Prefer precompiled platform gems to avoid needing headers at all.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-ruby-h-header-missing

### Ruby Gem Build "make: command not found" in CI
<!-- slug: ruby-make-command-not-found -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-make-command-not-found

**Symptom.** A native gem build fails right after "creating Makefile" with "make: command not found" (or "sh: make: not found"). extconf succeeded; only the make step has nothing to run it.

build output:
```
creating Makefile

current directory: /usr/local/bundle/gems/byebug-11.1.3/ext/byebug
make: command not found

An error occurred while installing byebug, and Bundler cannot continue.
```

**Likely causes**
- **make not installed on a slim image**: Minimal and Alpine images omit make to stay small. mkmf can still write a Makefile, but there is no make binary to run it.
- **Compiler present but make missing**: An image may ship a compiler without the full build toolchain, so the configure step passes but the make step fails for lack of make.

**Durable fix**

*Install the build toolchain (includes make)*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential
# Alpine
apk add --no-cache build-base make
# RHEL/Fedora
dnf groupinstall -y "Development Tools"
```

> build-essential / build-base pull in make along with the compiler, the reliable one-step fix.

*Avoid the build with a precompiled gem*

If the gem ships a platform build, lock the Linux platform so no make is needed.

Terminal:
```
bundle lock --add-platform x86_64-linux
bundle install
```

**Prevent recurrence.** Bake build-essential / build-base into images that compile gems.

Prefer precompiled platform gems in CI to skip the build.

Use full base images, not slim, when native builds are unavoidable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-make-command-not-found

### Ruby mini_racer / libv8 Build Fails in CI
<!-- slug: ruby-mini-racer-libv8-build -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-mini-racer-libv8-build

**Symptom.** bundle install fails on mini_racer or libv8-node, reporting that a compatible libv8 could not be found for the platform, or a C++ compile error. It frequently appears when the Linux platform is missing from the lockfile.

gem output:
```
An error occurred while installing libv8-node (...), and Bundler cannot continue.

ERROR: could not find a precompiled libv8-node for your platform
(x86_64-linux). Building from source is not supported.
```

**Likely causes**
- **No precompiled libv8 for the locked platform**: libv8-node ships precompiled per platform. If x86_64-linux is missing from PLATFORMS, Bundler cannot find a matching V8 build and the install fails.
- **Missing C++ toolchain for mini_racer’s extension**: mini_racer still compiles a thin C++ binding against libv8. Without g++/clang++ and the Ruby headers, that compile fails even when libv8 is present.

**Durable fix**

*Lock the Linux platform for the precompiled libv8*

Add the runner platform so Bundler selects the matching precompiled libv8-node.

Terminal:
```
bundle lock --add-platform x86_64-linux
bundle install
```

> Add x86_64-linux-musl too for Alpine/musl runners, the glibc libv8 will not match.

*Install the C++ toolchain and headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential g++ python3 ruby-dev
```

> libv8-node’s build scripts also expect python3 to be present.

**Prevent recurrence.** Keep x86_64-linux (and -musl on Alpine) in Gemfile.lock so precompiled libv8 is used.

Pin mini_racer/libv8-node versions known to ship a build for your platform.

Bake g++, python3, and ruby-dev into images that build mini_racer.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-mini-racer-libv8-build

### Ruby execjs "Could not find a JavaScript runtime" in CI
<!-- slug: ruby-execjs-no-runtime -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-execjs-no-runtime

**Symptom.** A task such as assets:precompile fails with ExecJS::RuntimeUnavailable "Could not find a JavaScript runtime". The Ruby side is fine; there is simply no JS engine for ExecJS to drive.

Ruby error:
```
ExecJS::RuntimeUnavailable: Could not find a JavaScript runtime.
See https://github.com/rails/execjs for a list of available runtimes.
```

**Likely causes**
- **No JavaScript engine on the runner**: ExecJS needs an external runtime (Node.js is the usual choice). A slim image without Node, and without a JS-runtime gem like mini_racer, leaves ExecJS with nothing to use.
- **Node present but not on PATH**: Node may be installed but not on the PATH visible to the build step, so ExecJS cannot detect it.

**Durable fix**

*Install Node.js*

A Node runtime on PATH is the simplest engine for ExecJS.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y nodejs
# or in GitHub Actions
- uses: actions/setup-node@v4
  with:
    node-version: '20'
```

*Or add a JS runtime gem*

A bundled runtime gem removes the dependency on a system Node.

Gemfile:
```
# Gemfile
gem 'mini_racer'   # bundles V8 as the ExecJS runtime
```

> mini_racer needs its own native build, see the mini_racer/libv8 guide if that build fails.

**Prevent recurrence.** Provision Node.js in CI for any job that precompiles assets.

Or bundle a JS-runtime gem so the runtime travels with the app.

Confirm node is on PATH in the same step that runs ExecJS.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-execjs-no-runtime

### Ruby grpc Gem Build Fails / Times Out in CI
<!-- slug: ruby-grpc-build-error -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-grpc-build-error

**Symptom.** bundle install spends many minutes "Building native extensions" for grpc and then fails (missing compiler/headers) or exceeds the step timeout. With the precompiled gem it should install in seconds.

bundler output:
```
Installing grpc 1.62.0 with native extensions
Building native extensions. This could take a while...
ERROR: Failed to build gem native extension.
make: g++: command not found
```

**Likely causes**
- **No precompiled grpc gem for the platform**: When x86_64-linux is not locked (or force_ruby_platform is set), grpc compiles its large extension from source instead of using the prebuilt platform gem.
- **Missing C/C++ toolchain for the source build**: The source build needs g++/gcc, make, and headers. On a slim image those are absent, so the compile fails, and even when present, it is slow enough to risk a timeout.

**Durable fix**

*Use the precompiled platform gem*

Lock the Linux platform so Bundler installs grpc’s prebuilt gem and skips the compile.

Terminal:
```
bundle config set --local force_ruby_platform false
bundle lock --add-platform x86_64-linux
bundle install
```

> The precompiled grpc gem is the recommended path for CI; it avoids the long, fragile source build.

*If you must compile, install the toolchain*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential
# raise the step timeout so the long build can finish
```

**Prevent recurrence.** Lock x86_64-linux (and -musl on Alpine) so the precompiled grpc gem is used.

Keep force_ruby_platform off for grpc.

Bake build-essential into images that genuinely must compile grpc.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-grpc-build-error

### Ruby sqlite3 Gem Build Fails, Missing libsqlite3 in CI
<!-- slug: ruby-sqlite3-build-error -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-sqlite3-build-error

**Symptom.** bundle install fails installing sqlite3 with a missing sqlite3.h, a failed extconf, or a link error for -lsqlite3. The runtime sqlite binary alone does not provide the development headers.

mkmf output:
```
checking for sqlite3.h... no
sqlite3.h is missing. Try 'brew install sqlite3',
'yum install sqlite-devel' or 'apt-get install libsqlite3-dev'
*** extconf.rb failed ***
```

**Likely causes**
- **SQLite development headers not installed**: The gem needs sqlite3.h and libsqlite3 to compile when building from source. The runtime package does not include the -dev files.
- **Forced source build instead of the precompiled gem**: If x86_64-linux is not locked or force_ruby_platform is set, the gem compiles from source and needs the system library that the precompiled gem would have bundled.

**Durable fix**

*Install the SQLite dev package*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libsqlite3-dev
# Alpine
apk add --no-cache sqlite-dev
# RHEL/Fedora
dnf install -y sqlite-devel
```

*Or use the precompiled platform gem*

Recent sqlite3 releases ship a precompiled gem that bundles SQLite, lock the platform to use it.

Terminal:
```
bundle lock --add-platform x86_64-linux
bundle install
```

**Prevent recurrence.** Bake libsqlite3-dev into images that compile sqlite3 from source.

Lock the Linux platform so the precompiled sqlite3 gem is preferred.

Keep the sqlite3 gem version aligned with the available precompiled builds.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-sqlite3-build-error

### Ruby bcrypt Gem Build Fails, Missing Compiler in CI
<!-- slug: ruby-bcrypt-build-error -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-bcrypt-build-error

**Symptom.** bundle install fails building bcrypt’s native extension. Because bcrypt bundles its own C source, the error points at a missing compiler (gcc/clang) or missing Ruby headers rather than an absent -lXXX library.

gem output:
```
Installing bcrypt 3.1.20 with native extensions
ERROR: Failed to build gem native extension.

make: gcc: No such file or directory
make: *** [Makefile:245: bcrypt_ext.o] Error 127
```

**Likely causes**
- **No C compiler on the runner**: bcrypt needs gcc/clang to compile its bundled C source. A slim or Alpine image without a compiler fails the build immediately, since there is no precompiled gem to fall back to in many setups.
- **Ruby development headers missing**: Even with a compiler present, the extension needs the Ruby headers (ruby-dev) to compile against the interpreter. Without them mkmf cannot configure the build.

**Durable fix**

*Install the compiler and Ruby headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential ruby-dev
# Alpine
apk add --no-cache build-base ruby-dev
```

*Confirm the toolchain works*

A quick check that gcc and the headers are present catches the problem before bundle install.

Terminal:
```
gcc --version
ruby -e 'puts RbConfig::CONFIG["rubyhdrdir"]'
```

**Prevent recurrence.** Bake build-essential and ruby-dev into images that build bcrypt.

Use a full base image rather than slim when native gems are required.

Cache vendor/bundle so the compile only happens when the gem changes.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-bcrypt-build-error

### Ruby eventmachine Gem Build Fails, Missing OpenSSL/C++ in CI
<!-- slug: ruby-eventmachine-build-error -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-eventmachine-build-error

**Symptom.** bundle install fails installing eventmachine with a C++ compile error, a missing openssl/ssl.h, or a link failure. EventMachine’s extension needs g++ and (for TLS support) the OpenSSL development files.

gem output:
```
Installing eventmachine 1.2.7 with native extensions
ERROR: Failed to build gem native extension.

ssl.cpp:18:10: fatal error: openssl/ssl.h: No such file or directory
make: *** [Makefile:245: ssl.o] Error 1
```

**Likely causes**
- **No C++ compiler on the runner**: EventMachine compiles C++ sources, so it needs g++/clang++, not just a C compiler. A slim image without the C++ toolchain fails the build.
- **OpenSSL development headers missing**: When EventMachine links against OpenSSL for TLS, it needs openssl/ssl.h and libssl. Without libssl-dev the compile aborts on the missing header.

**Durable fix**

*Install the C++ toolchain and OpenSSL headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential libssl-dev
# Alpine
apk add --no-cache build-base openssl-dev
```

*Pin a version with a precompiled gem where available*

1. Check whether your eventmachine version ships a precompiled platform gem.
2. If so, lock the Linux platform so the compile is skipped.
3. Otherwise ensure g++ and libssl-dev are present before bundle install.

**Prevent recurrence.** Bake build-essential and libssl-dev into images that build eventmachine.

Use a full base image with the C++ toolchain for native gems.

Cache the bundle so the compile runs only when the gem changes.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-eventmachine-build-error

### Bundler "Gem::Ext::BuildError", Fix Native Build Failures in CI
<!-- slug: bundler-gem-ext-build-error -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/bundler-gem-ext-build-error

**Symptom.** bundle install stops with "An error occurred while installing <gem>", then Gem::Ext::BuildError and "Failed to build gem native extension". The pure-Ruby part is fine; the native compile cannot complete.

bundler output:
```
Gem::Ext::BuildError: ERROR: Failed to build gem native extension.

current directory: /usr/local/bundle/gems/ffi-1.16.3/ext/ffi_c
make: *** [Makefile:250: ffi.o] Error 1

An error occurred while installing ffi (1.16.3), and Bundler cannot continue.
```

**Likely causes**
- **No build toolchain or Ruby headers**: The gem needs gcc/clang plus the Ruby development headers (ruby-dev / ruby-devel) to compile its extension. Slim images often omit them.
- **A missing system library or its headers**: Gems like pg (libpq) or nokogiri (libxml2/libxslt) link against system libraries whose -dev packages must be present at build time.

**Durable fix**

*Read the real error above the wrapper*

1. Open mkmf.log (the path is printed) and find the first error line.
2. Install the missing compiler, Ruby headers, or library -dev package it names.
3. Re-run bundle install once the dependency is present.

*Install the toolchain and common headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential ruby-dev \
  libpq-dev libxml2-dev libxslt1-dev
# Alpine
apk add --no-cache build-base ruby-dev
```

**Prevent recurrence.** Bake build-essential, ruby-dev, and your gems’ system libraries into the runner image.

Pin gems to versions that ship precompiled platform gems where possible.

Keep a lockfile so the same native gems build the same way every run.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/bundler-gem-ext-build-error

### Ruby "Failed to build gem native extension" in CI
<!-- slug: ruby-failed-build-native-extension -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-failed-build-native-extension

**Symptom.** During install gem prints "Building native extensions. This could take a while..." then "ERROR: Failed to build gem native extension", followed by a make or compiler error. The failure is in the native build, not in RubyGems itself.

gem output:
```
Building native extensions. This could take a while...
ERROR:  Error installing nio4r:
	ERROR: Failed to build gem native extension.

current directory: /usr/local/bundle/gems/nio4r-2.7.0/ext/nio4r
make: *** [Makefile:245: monitor.o] Error 1
```

**Likely causes**
- **No precompiled gem for this platform or Ruby**: When no platform-specific gem matches the runner, RubyGems falls back to building from source, which needs a working toolchain the runner may not have.
- **Missing compiler or development headers**: The source build needs gcc/clang plus the Ruby headers (ruby-dev) and any library headers the gem links against. On a slim image those are absent.

**Durable fix**

*Install the build toolchain and Ruby headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential ruby-dev
# Alpine
apk add --no-cache build-base ruby-dev
```

*Prefer a precompiled platform gem*

Many gems ship precompiled builds. Make sure the Linux platform is in your lockfile so Bundler picks the prebuilt gem instead of compiling.

Terminal:
```
bundle lock --add-platform x86_64-linux
bundle install
```

> Precompiled gems skip the compile entirely and are far more reliable in CI.

*Read mkmf.log for the real error*

1. Open the mkmf.log path printed in the output.
2. Find the first error line, a missing header or library points at the package to install.
3. Install that -dev package, then re-run the install.

**Prevent recurrence.** Lock the Linux platform so precompiled gems are used in CI.

Bake build-essential and ruby-dev into images that must compile gems.

Pin gem versions that publish precompiled platform builds.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-failed-build-native-extension

### Ruby "mkmf.rb can't find header files for ruby" in CI
<!-- slug: ruby-mkmf-missing-header -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-mkmf-missing-header

**Symptom.** During a native gem build, mkmf stops immediately with "can't find header files for ruby" and points at a missing rbconfig.rb or header directory. Ruby itself runs fine; only the headers needed to compile against it are absent.

mkmf output:
```
checking for ruby/version.h... no
mkmf.rb can't find header files for ruby at /usr/lib/ruby/include/ruby.h

You might have to install separate package for the ruby development
environment, ruby-dev or ruby-devel for example.
```

**Likely causes**
- **Ruby development headers not installed**: The base Ruby package does not include the C headers. Compiling any gem extension requires the separate dev package (ruby-dev on Debian/Ubuntu, ruby-devel on RHEL/Fedora).
- **Headers for the wrong Ruby version**: A system-managed Ruby and a rbenv/asdf Ruby can diverge. mkmf looks under the active interpreter, so installing the distro ruby-dev may not match a hand-built Ruby.

**Durable fix**

*Install the matching Ruby dev headers*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y ruby-dev
# RHEL/Fedora
dnf install -y ruby-devel
```

*For rbenv/asdf Ruby, headers ship with the build*

A Ruby installed via ruby-build already includes its headers. If mkmf cannot find them, you are likely shelling out to the system Ruby instead of the version-managed one.

Terminal:
```
rbenv which ruby
ruby -e 'puts RbConfig::CONFIG["rubyhdrdir"]'
```

> Confirm the gem build uses the same Ruby that owns the headers.

**Prevent recurrence.** Bake ruby-dev (matching your Ruby) into images that compile gems.

Use a version-managed Ruby whose build ships its own headers.

Prefer precompiled platform gems to avoid needing headers at all.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-mkmf-missing-header

### Ruby pg gem "Can't find the PostgreSQL client library (libpq)"
<!-- slug: ruby-pg-libpq-missing -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-pg-libpq-missing

**Symptom.** Installing the pg gem fails during the native build with "Can't find the PostgreSQL client library (libpq)" or a missing pg_config. The gem cannot link without the Postgres client development files.

mkmf output:
```
checking for pg_config... no
checking for libpq-fe.h... no
Can't find the PostgreSQL client library (libpq)
*** extconf.rb failed ***
```

**Likely causes**
- **libpq development files not installed**: The pg gem needs libpq-fe.h and the libpq library to compile. The runtime Postgres package alone does not include the -dev headers.
- **pg_config not on PATH**: When pg_config is missing or not on PATH, extconf cannot locate the Postgres installation to link against.

**Durable fix**

*Install the libpq development package*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libpq-dev
# Alpine
apk add --no-cache postgresql-dev
# RHEL/Fedora
dnf install -y postgresql-devel
```

*Point the gem at pg_config explicitly*

If Postgres is installed in a non-standard prefix, tell the gem where pg_config lives.

Terminal:
```
gem install pg -- --with-pg-config=/usr/pgsql-16/bin/pg_config
```

**Prevent recurrence.** Bake libpq-dev into runner images that build the pg gem.

Use a precompiled pg platform gem where one is published.

Keep the Postgres client dev package version aligned across CI and prod.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-pg-libpq-missing

### Ruby Nokogiri Build Fails, Missing libxml2 / libxslt in CI
<!-- slug: ruby-nokogiri-libxml-build -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-nokogiri-libxml-build

**Symptom.** Installing Nokogiri fails during the native build referencing libxml2 or libxslt, or the build takes a very long time and then errors. On a correctly locked platform the precompiled gem should install with no compiling at all.

gem output:
```
ERROR: Failed to build gem native extension.
...
extconf.rb: libxml2 is missing. Please locate mkmf.log ...
checking for libxml/parser.h... no
```

**Likely causes**
- **Forced source build without libxml2/libxslt -dev**: When Nokogiri compiles from source (no platform gem locked, or --use-system-libraries set), it needs libxml2-dev and libxslt1-dev. Without them, the build fails.
- **Linux platform not in the lockfile**: If x86_64-linux is missing from PLATFORMS, Bundler will not select the precompiled Linux gem and falls back to a slow, fragile source compile.

**Durable fix**

*Use the precompiled platform gem*

Lock the Linux platform so Bundler picks Nokogiri’s prebuilt gem and skips compiling.

Terminal:
```
bundle lock --add-platform x86_64-linux
bundle config set force_ruby_platform false
bundle install
```

> The precompiled gem bundles its own libxml2/libxslt and is the recommended path for CI.

*Install the libraries for a source build*

If you must compile (system-libraries mode), install the headers first.

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libxml2-dev libxslt1-dev
```

**Prevent recurrence.** Keep x86_64-linux in Gemfile.lock so the precompiled Nokogiri is used.

Avoid --use-system-libraries in CI unless you have a specific reason.

Bake libxml2-dev/libxslt1-dev into images that build from source.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-nokogiri-libxml-build

### Ruby Gem Build "clang/gcc: command not found" in CI
<!-- slug: ruby-clang-gcc-not-found -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-clang-gcc-not-found

**Symptom.** A native gem build fails immediately with "gcc: command not found" or "clang: command not found", or mkmf reports "The compiler failed to generate an executable file". The compiler itself is absent, distinct from a header-not-found error where the compiler runs but cannot find a file.

build output:
```
make: gcc: No such file or directory
make: *** [Makefile:245: extension.o] Error 127

# or from mkmf
The compiler failed to generate an executable file.
You have to install development tools first.
```

**Likely causes**
- **No C toolchain on a slim image**: Slim and Alpine base images omit a compiler to stay small. Any gem without a precompiled build then fails because gcc/clang is not installed.
- **Toolchain present but incomplete**: make and headers may exist while the actual compiler or its cc symlink is missing, so the build still cannot invoke the compiler.

**Durable fix**

*Install the build toolchain*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential
# Alpine
apk add --no-cache build-base
# RHEL/Fedora
dnf groupinstall -y "Development Tools"
```

*Avoid the compile with a precompiled gem*

If the gem publishes a platform build, lock the Linux platform so no compiler is needed.

Terminal:
```
bundle lock --add-platform x86_64-linux
bundle install
```

**Prevent recurrence.** Bake build-essential / build-base into images that compile gems.

Prefer precompiled platform gems in CI.

Use full base images (not slim/Alpine) when native builds are unavoidable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-clang-gcc-not-found

### Ruby openssl Extension Build Fails, Missing libssl in CI
<!-- slug: ruby-openssl-extension-build -->
Area: ruby · class: setup · Source: https://latchkey.dev/learn/ruby/ruby-openssl-extension-build

**Symptom.** A ruby-build install or a gem native build stops reporting the OpenSSL library could not be found, or that openssl/ssl.h is missing. The build needs the OpenSSL -dev package, not just the runtime library.

build output:
```
checking for openssl/ssl.h... no
OpenSSL library could not be found. You might want to use
--with-openssl-dir=<dir> option to specify the prefix where OpenSSL
is installed.
```

**Likely causes**
- **OpenSSL development files not installed**: The base image has the OpenSSL runtime but not libssl-dev/openssl-devel, so the headers needed to compile against it are missing.
- **OpenSSL in a non-standard prefix**: On macOS/Homebrew or custom builds, OpenSSL lives outside the default search path, so the build cannot find it without an explicit prefix.

**Durable fix**

*Install the OpenSSL development package*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y libssl-dev
# Alpine
apk add --no-cache openssl-dev
# RHEL/Fedora
dnf install -y openssl-devel
```

*Point the build at a custom OpenSSL prefix*

When OpenSSL is in a non-default location, pass its directory.

Terminal:
```
RUBY_CONFIGURE_OPTS="--with-openssl-dir=$(brew --prefix openssl@3)" \
  rbenv install 3.3.0
```

**Prevent recurrence.** Bake libssl-dev/openssl-devel into images that build Ruby or openssl-linked gems.

Pin the OpenSSL prefix when using a non-default install.

Prefer precompiled gems that bundle their crypto dependencies.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/ruby/ruby-openssl-extension-build

### Rust "failed to run custom build command for X" in CI
<!-- slug: rust-build-script-failed-custom-command -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-build-script-failed-custom-command

**Symptom.** cargo fails with `error: failed to run custom build command for <crate>` followed by the script’s stdout/stderr and a `process didn't exit successfully` line. The pure-Rust crates compiled; only this crate’s build step failed.

cargo output:
```
error: failed to run custom build command for `zstd-sys v2.0.9`

Caused by:
  process didn't exit successfully: `/app/target/debug/build/zstd-sys-.../build-script-build` (exit status: 1)
  --- stderr
  thread 'main' panicked at 'Unable to find libclang: ...'
```

**Likely causes**
- **A tool the build script needs is missing**: Build scripts often invoke `cc`, `cmake`, `clang`/`libclang` (for bindgen), `protoc`, or `perl`. If the runner lacks it, the script panics or exits non-zero.
- **The script’s own compile or codegen failed**: A `-sys` crate compiles bundled C/C++ in `build.rs`. A missing header, wrong toolchain, or unsupported flag makes that inner compile fail and the script exit 1.

**Durable fix**

*Read the script’s stderr for the real cause*

1. Scroll into the `--- stderr` block, that is the actual error, not the wrapper line.
2. Map the missing tool (libclang, cmake, protoc, perl) to its package and install it.
3. Re-run with `cargo build -vv` to see the full build-script command and output.

*Install the build-time dependency*

Provide the tool the script needs before building.

Terminal:
```
# examples for common build.rs needs
apt-get update && apt-get install -y cmake clang libclang-dev protobuf-compiler
```

**Prevent recurrence.** Bake the build-time tools your `-sys` crates need into the runner image.

Read `build.rs`/crate docs for required system tooling before adding a dependency.

Use `cargo build -vv` to surface build-script commands when diagnosing.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-build-script-failed-custom-command

### Rust "could not find system library" via pkg-config in CI
<!-- slug: rust-build-script-pkg-config-missing -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-build-script-pkg-config-missing

**Symptom.** A build pulling in a `-sys` crate fails in the build script with `could not find system library `X` required by the `X-sys` crate`, listing the `pkg-config` probe it ran. The Rust toolchain is fine, only the OS library is absent.

cargo output:
```
error: failed to run custom build command for `libgit2-sys v0.16.2`

  --- stderr
  pkg-config exited with status code 1
  > PKG_CONFIG_PATH=... pkg-config --libs --cflags libgit2

  The system library `libgit2` required by crate `libgit2-sys` was not found.
```

**Likely causes**
- **The library’s -dev package is missing**: pkg-config locates a library via its `.pc` file, which ships in the `-dev`/`-devel` package. Without it (e.g. `libgit2-dev`), the probe returns nothing.
- **pkg-config not installed or wrong PKG_CONFIG_PATH**: If `pkg-config` itself is absent, or the library lives in a prefix not on `PKG_CONFIG_PATH`, the build script can’t discover it.

**Durable fix**

*Install pkg-config and the -dev package*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y pkg-config libgit2-dev
# Alpine
apk add --no-cache pkgconf libgit2-dev
```

*Point pkg-config at a non-standard prefix*

When the library is installed in an unusual location, tell pkg-config where its `.pc` files are.

Terminal:
```
export PKG_CONFIG_PATH=/opt/lib/pkgconfig:$PKG_CONFIG_PATH
pkg-config --libs --cflags libgit2   # verify it now resolves
```

> Many `-sys` crates also offer a `vendored` feature that builds the library from source, avoiding pkg-config entirely.

**Prevent recurrence.** Bake `pkg-config` plus the `-dev` packages your `-sys` crates need into the image.

Set `PKG_CONFIG_PATH` when libraries live in non-standard prefixes.

Prefer a crate’s `vendored` feature in CI to avoid system-library probing.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-build-script-pkg-config-missing

### Rust "could not find native static library" at Link Time in CI
<!-- slug: rust-could-not-find-native-static-library -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-could-not-find-native-static-library

**Symptom.** The link step fails with `could not find native static library `X`, perhaps an -L flag is missing?`. Unlike a missing dynamic `-lX`, here a static archive is required and absent, common when a crate requests static linking.

cargo output:
```
error: could not find native static library `sqlite3`, perhaps an -L flag is
missing?

error: could not compile `app` (bin "app") due to 1 previous error
```

**Likely causes**
- **The static library isn’t installed**: Static linking needs the `.a` archive (e.g. `libsqlite3.a`), which often ships separately from the shared `.so`. Many images include only the dynamic library.
- **Library present but not on the search path**: The `.a` exists in a non-standard prefix that rustc’s link search doesn’t include, so the linker can’t find it without an added `-L` path.

**Durable fix**

*Install the static library*

Add the package that provides the `.a` archive, or build the dependency with a `vendored`/static feature.

Terminal:
```
# Debian/Ubuntu often needs a -dev or static package
apt-get update && apt-get install -y libsqlite3-dev
# some distros split static libs out (e.g. *-static on Alpine)
apk add --no-cache sqlite-static
```

*Add the library search path*

If the archive lives elsewhere, point rustc at it with an `-L` flag via RUSTFLAGS or a build script.

Terminal:
```
export RUSTFLAGS="-L native=/opt/lib"
cargo build --locked
```

> Prefer a crate’s `bundled`/`vendored` feature when available, it builds and links the library statically without a system dependency.

**Prevent recurrence.** Install static archives (`.a`) when a crate links statically, not just the shared libs.

Use `bundled`/`vendored` crate features to avoid system static-lib dependencies.

Set `-L native=...` for libraries in non-standard prefixes.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-could-not-find-native-static-library

### Rust "linker `lld` not found", Missing Alternative Linker in CI
<!-- slug: rust-linker-lld-not-found -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-linker-lld-not-found

**Symptom.** Linking fails with `linker `lld` not found` (or `mold`), even though the default `cc` exists. It appears after someone adds a fast-linker `rustflags`/`linker` override to `.cargo/config.toml` that the CI image doesn’t satisfy.

cargo output:
```
error: linker `lld` not found
  |
  = note: No such file or directory (os error 2)

error: could not compile `app` (bin "app") due to 1 previous error
```

**Likely causes**
- **Config selects an uninstalled linker**: A `.cargo/config.toml` sets `linker = "lld"` or `-fuse-ld=mold` to speed up links locally, but the CI image ships neither, so rustc can’t invoke it.
- **Wrong binary name for the linker**: The linker is installed under a different name (`ld.lld`, `rust-lld`, `mold`) than the config references, so it isn’t found on PATH.

**Durable fix**

*Install the linker the config asks for*

Terminal:
```
# lld
apt-get update && apt-get install -y lld
# mold
apt-get update && apt-get install -y mold
```

*Or drop the override in CI*

If you don’t need the fast linker on the runner, remove or guard the `linker` setting so rustc uses the default `cc`.

.cargo/config.toml:
```
# .cargo/config.toml — point at an installed linker explicitly
[target.x86_64-unknown-linux-gnu]
linker = "clang"
rustflags = ["-C", "link-arg=-fuse-ld=lld"]
```

> rustc ships its own `rust-lld`; some setups enable it without a system lld. Match the config to what the image actually provides.

**Prevent recurrence.** Install `lld`/`mold` in the image when `.cargo/config.toml` selects them.

Keep linker overrides target-scoped so they only apply where the linker exists.

Document the linker your config requires alongside the build instructions.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-linker-lld-not-found

### Rust Incremental Compilation Cache Corruption in CI
<!-- slug: rust-incremental-cache-corrupted -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-incremental-cache-corrupted

**Symptom.** The build fails with `found invalid metadata files`, `failed to read ... incremental`, or an ICE referencing the incremental/`target` directory. It often follows a restored cache or a toolchain bump, and a clean rebuild succeeds with no code change, the mark of cache corruption rather than a real error.

cargo output:
```
error: failed to write dep-info to ... target/debug/incremental/...
thread 'rustc' panicked at 'found invalid metadata files for crate `app`'
error: internal compiler error: unexpected panic
note: the compiler unexpectedly panicked. this is a bug.
```

**Likely causes**
- **Partially restored or mismatched cache**: A CI cache restored over a different toolchain, or an incomplete restore, leaves incremental metadata inconsistent with the current compiler, which rustc rejects.
- **Interrupted or OOM-killed prior build**: A previous build that was cancelled or OOM-killed mid-write can leave half-written artifacts in `target/incremental`, poisoning the next build.

**Durable fix**

*Clear the cache and rebuild*

Remove the corrupted incremental/target artifacts so the next build regenerates them cleanly.

Terminal:
```
cargo clean
# or just the incremental dirs:
rm -rf target/debug/incremental target/release/incremental
cargo build --locked
```

*Key the CI cache on the toolchain and disable incremental in CI*

Include the rustc version in the cache key, and turn off incremental in CI where it mostly adds risk over a clean build.

.github/workflows/ci.yml:
```
# avoid incremental in CI
export CARGO_INCREMENTAL=0
# cache key includes the toolchain:
# key: cargo-${{ steps.toolchain.outputs.version }}-${{ hashFiles('Cargo.lock') }}
```

> Incremental compilation targets fast local rebuilds; CI typically benefits more from a clean, cacheable build with `CARGO_INCREMENTAL=0`.

**Prevent recurrence.** Set `CARGO_INCREMENTAL=0` in CI to avoid incremental cache hazards.

Include the rustc/toolchain version in the cargo cache key.

Bust the cache when the toolchain changes rather than restoring stale artifacts.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-incremental-cache-corrupted

### Rust "sccache: failed to start" / Compiler Wrapper Errors in CI
<!-- slug: rust-sccache-server-failed -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-sccache-server-failed

**Symptom.** The build fails early with `sccache: error: failed to start server` or `connection to server failed`, or with `RUSTC_WRAPPER` pointing at a missing `sccache` binary. The compiler itself is fine, the wrapper layer is what’s broken.

cargo output:
```
error: failed to run `rustc` to learn about target-specific information

Caused by:
  process didn't exit successfully: `sccache rustc ...`
  sccache: error: Server startup failed: cache storage failed to read: S3 error
  (no credentials)
```

**Likely causes**
- **sccache not installed or not on PATH**: `RUSTC_WRAPPER=sccache` requires the `sccache` binary on PATH. On a runner that never installed it, every rustc call fails because the wrapper can’t be found.
- **Cache backend unreachable or misconfigured**: sccache with an S3/GCS/Redis backend needs valid credentials and connectivity. Missing creds or a network issue make the server fail to start, taking the build down with it.

**Durable fix**

*Install sccache and configure its backend*

Install the binary and provide the cache backend env, or use the maintained action.

.github/workflows/ci.yml:
```
- uses: mozilla-actions/sccache-action@v0.0.6
- run: cargo build --locked
  env:
    RUSTC_WRAPPER: sccache
    SCCACHE_GHA_ENABLED: "true"
```

*Or disable the wrapper to unblock the build*

If sccache isn’t essential, unset the wrapper so rustc runs directly while you fix the backend.

Terminal:
```
unset RUSTC_WRAPPER
# or set it empty for one build:
RUSTC_WRAPPER="" cargo build --locked
```

> sccache is a build accelerator, not a requirement, dropping the wrapper trades cache hits for a working build while you diagnose the backend.

**Prevent recurrence.** Install sccache (e.g. via the sccache action) wherever `RUSTC_WRAPPER` is set.

Provide valid cache-backend credentials/connectivity in CI.

Keep the wrapper optional so a backend outage doesn’t hard-fail builds.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-sccache-server-failed

### Rust Cross-Compilation Linker Missing in CI
<!-- slug: rust-cross-compile-linker-missing -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-cross-compile-linker-missing

**Symptom.** A `--target <foreign>` build gets through compilation, then fails at link with `linker <arch>-gcc not found` (or a default `cc` producing wrong-architecture errors). The target’s std is installed, but the cross C toolchain/linker is missing.

cargo output:
```
error: linker `aarch64-linux-gnu-gcc` not found
  |
  = note: No such file or directory (os error 2)

error: could not compile `app` (bin "app") due to 1 previous error
```

**Likely causes**
- **No cross-linker for the target architecture**: Cross-compiling to `aarch64`/`arm`/musl needs a matching cross GCC (or lld) and often the target’s C runtime. Adding the rustc target alone doesn’t install the linker.
- **Cargo not told which linker to use**: Even with the cross-linker installed, Cargo defaults to `cc`. Without a per-target `linker = ...` in `.cargo/config.toml`, it invokes the host linker for the foreign target.

**Durable fix**

*Install the cross toolchain and point Cargo at it*

Add the cross GCC, then set the linker for that target.

Terminal:
```
apt-get update && apt-get install -y gcc-aarch64-linux-gnu
# .cargo/config.toml
[target.aarch64-unknown-linux-gnu]
linker = "aarch64-linux-gnu-gcc"
```

*Or use a cross-build tool*

Tools like `cross` (Docker-based) or `cargo-zigbuild` bundle the right toolchain so you don’t configure linkers by hand.

Terminal:
```
cargo install cross --git https://github.com/cross-rs/cross
cross build --target aarch64-unknown-linux-gnu --release
```

> `cross` runs the build in a container with the cross toolchain preinstalled, avoiding host linker setup entirely.

**Prevent recurrence.** Install the matching cross GCC/linker for every target you build.

Set a per-target `linker` in `.cargo/config.toml`.

Use `cross` or `cargo-zigbuild` for hands-off cross toolchains in CI.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-cross-compile-linker-missing

### Rust "ring" Build Failures, Missing Assembler/Compiler in CI
<!-- slug: rust-ring-build-failed -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-ring-build-failed

**Symptom.** A build using `ring` (directly or via `rustls`) fails in `failed to run custom build command for ring`, with the script’s stderr pointing at a missing `cc`/`perl`, an assembler error, or an unsupported cross target. Pure-Rust crates compile; only ring’s native build fails.

cargo output:
```
error: failed to run custom build command for `ring v0.17.8`

  --- stderr
  thread 'main' panicked at 'failed to execute "perl": No such file or directory'
  # or, cross: error: unsupported target for prebuilt asm; cc not found for target
```

**Likely causes**
- **Missing cc/perl for ring’s build script**: ring builds C and assembly at compile time; its build script invokes a C compiler and `perl`. A slim image without `build-essential`/`perl` makes the script fail.
- **Cross/wasm target without the right toolchain**: Cross-compiling or targeting wasm needs a compatible C toolchain (and sometimes a supported target) for ring’s native code. Without it, the assembly/C build can’t complete.

**Durable fix**

*Install ring’s build dependencies*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential perl
# Alpine
apk add --no-cache build-base perl
```

*Or avoid ring with an alternative backend*

Some stacks let you swap ring for `aws-lc-rs` or use a non-ring TLS backend, sidestepping the native build.

Cargo.toml:
```
# rustls can use the aws-lc-rs backend instead of ring
[dependencies]
rustls = { version = "0.23", default-features = false, features = ["aws-lc-rs"] }
```

> For cross/musl/wasm builds, a container-based tool like `cross` (with the toolchain preinstalled) is often the most reliable way to build ring.

**Prevent recurrence.** Bake `build-essential` and `perl` into images that build ring/rustls.

Use `cross`/`cargo-zigbuild` for ring on cross or musl targets.

Consider an `aws-lc-rs` or non-ring TLS backend where supported.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-ring-build-failed

### Cargo "Permission denied" Writing target/ in CI
<!-- slug: cargo-build-dir-permission-denied -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/cargo-build-dir-permission-denied

**Symptom.** The build fails early with `failed to create directory` or `Permission denied (os error 13)` pointing at `target/` or `~/.cargo`. Frequently appears after a step ran as root and left root-owned files the unprivileged build user cannot overwrite.

cargo:
```
error: failed to create directory `/home/runner/work/app/target/debug`

Caused by:
  Permission denied (os error 13)
```

**Likely causes**
- **Target/CARGO_HOME owned by another user**: A prior container or root step created `target/` or `~/.cargo` as root. The later build runs as an unprivileged user that cannot write into root-owned paths.
- **Read-only or wrong-permission mount**: A cached or volume-mounted target dir restored with restrictive permissions (or mounted read-only) blocks cargo from writing object files.

**Durable fix**

*Fix ownership or redirect the target dir*

Reclaim the path, or point cargo at a writable location.

Terminal:
```
# reclaim ownership
sudo chown -R "$(id -u):$(id -g)" target ~/.cargo
# or write somewhere you own
export CARGO_TARGET_DIR="${RUNNER_TEMP}/target"
```

*Run cargo as a consistent user*

Avoid mixing root and non-root steps that touch the same build dirs.

.github/workflows/ci.yml:
```
# in a container step, run the build as the runner user, not root
- run: cargo build --locked
  # ensure earlier steps did not create target/ as root
```

**Prevent recurrence.** Keep all build steps under one user so `target/` ownership stays consistent.

Point `CARGO_TARGET_DIR`/`CARGO_HOME` at writable, user-owned paths.

Do not cache root-owned build artifacts that a later unprivileged step must overwrite.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-build-dir-permission-denied

### Cargo "failed to run custom build command" in CI
<!-- slug: cargo-failed-to-run-custom-build-command -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/cargo-failed-to-run-custom-build-command

**Symptom.** cargo fails with `error: failed to run custom build command for `X v1.2.3`` followed by a `process didn't exit successfully` line and a `--- stdout` / `--- stderr` block. It is common for `-sys` crates that probe for native dependencies.

cargo:
```
error: failed to run custom build command for `zstd-sys v2.0.9`

Caused by:
  process didn't exit successfully: `.../build-script-build` (exit status: 101)
  --- stderr
  thread 'main' panicked at 'Unable to find libclang'
```

**Likely causes**
- **A native dependency or tool is missing**: The build script probes for a system library or tool (libclang, pkg-config, cmake, a compiler) and panics when it cannot find it on a minimal runner.
- **The build script itself errored**: The script hit a runtime error -- a failed command, a bad environment variable, or a network call it was not allowed to make -- and returned a non-zero exit code.

**Durable fix**

*Read the stderr block and install what it needs*

1. Scroll to the `--- stderr` section -- it states exactly what the script could not find or do.
2. Install the missing tool or library (e.g. `pkg-config`, `cmake`, `clang`/`libclang-dev`).
3. Set any env var the script expects (such as `LIBCLANG_PATH` or `<NAME>_DIR`).

*Install common native build deps*

Terminal:
```
# Debian/Ubuntu, typical -sys prerequisites
apt-get update && apt-get install -y \
  pkg-config cmake clang libclang-dev build-essential
```

**Prevent recurrence.** Bake the native build tools your `-sys` crates need into the runner image.

Pin `-sys` crate versions so their probing behavior stays predictable.

On Latchkey managed runners, build-script dependencies can be pre-resolved and cached so cold builds do not fail probing for native tools.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-failed-to-run-custom-build-command

### Rust bindgen "Unable to find libclang" in CI
<!-- slug: rust-bindgen-libclang-not-found -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-bindgen-libclang-not-found

**Symptom.** A `-sys` crate (or one with a `build.rs` calling bindgen) fails the custom build command with `Unable to find libclang` and a list of library names it tried. The pure-Rust crates compile; only the bindgen step fails.

cargo:
```
error: failed to run custom build command for `rocksdb-sys v0.6.1`
  --- stderr
  thread 'main' panicked at 'Unable to find libclang: "couldn't find any
  valid shared libraries matching: ['libclang.so', ...]"'
```

**Likely causes**
- **libclang not installed**: bindgen needs the libclang shared library. A slim image without `clang`/`libclang-dev` has nothing for it to load.
- **libclang present but not discoverable**: On some distros or macOS the library exists in a non-default path; bindgen cannot find it without `LIBCLANG_PATH` pointing at the directory.

**Durable fix**

*Install clang and libclang*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y clang libclang-dev
# Alpine
apk add --no-cache clang-dev llvm-dev
# RHEL/Fedora
dnf install -y clang clang-devel
```

*Point bindgen at libclang explicitly*

Set LIBCLANG_PATH if the library lives in a non-standard directory.

Terminal:
```
export LIBCLANG_PATH="$(llvm-config --libdir)"
cargo build --locked
```

> On Latchkey managed runners, bindgen prerequisites like libclang can be baked into the image so cold builds do not fail probing for it.

**Prevent recurrence.** Bake `clang`/`libclang-dev` into images that build bindgen-based `-sys` crates.

Set `LIBCLANG_PATH` when libclang is in a non-standard prefix.

Pin `-sys` crate versions so bindgen behavior stays stable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-bindgen-libclang-not-found

### Rust "build-script-build: Permission denied" in CI
<!-- slug: rust-build-script-permission-denied -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-build-script-permission-denied

**Symptom.** A crate with a `build.rs` fails to run its compiled build script with `Permission denied (os error 13)` even though the script compiled fine. Common when `target/` or `TMPDIR` sits on a `noexec` mount.

cargo:
```
error: failed to run custom build command for `ring v0.17.8`

Caused by:
  process didn't exit successfully: `.../build-script-build`
  Permission denied (os error 13)
```

**Likely causes**
- **Output directory mounted noexec**: If `target/` or the temp dir cargo uses is on a filesystem mounted `noexec`, the compiled build script cannot be executed regardless of its permission bits.
- **Lost execute permission**: A restored cache or a restrictive umask stripped the execute bit from the build-script binary, so the OS refuses to run it.

**Durable fix**

*Point the build at an exec-capable location*

Move the target/temp dir off any `noexec` mount.

Terminal:
```
export CARGO_TARGET_DIR="${HOME}/target"
export TMPDIR="${HOME}/tmp"
mkdir -p "$TMPDIR"
cargo build --locked
```

*Check the mount and permissions*

1. Run `mount | grep noexec` to see if the build dir is on a noexec filesystem.
2. Ensure `target/` is on a normal, exec-allowed volume.
3. Do not cache build-script binaries with their execute bit stripped.

**Prevent recurrence.** Keep `CARGO_TARGET_DIR`/`TMPDIR` on exec-capable mounts.

Avoid `noexec` temp filesystems for Rust builds.

Preserve permissions when restoring build caches.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-build-script-permission-denied

### Rust "no precompiled std", Wrong Host Toolchain in CI
<!-- slug: rust-wrong-host-target-no-precompiled-std -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-wrong-host-target-no-precompiled-std

**Symptom.** On Alpine or another musl runner, a build fails to find `std`/`core` or the linker behaves oddly, because the toolchain was installed for `x86_64-unknown-linux-gnu` while the host is `x86_64-unknown-linux-musl`. `rustup show` reveals the mismatched host.

cargo:
```
error[E0463]: can't find crate for `std`
  = note: the `x86_64-unknown-linux-gnu` toolchain is installed,
          but this runner's host is `x86_64-unknown-linux-musl`
```

**Likely causes**
- **Toolchain host triple differs from the runner**: rustup installed a toolchain for one host (commonly `-gnu`) while the container/runner is another (`-musl`). std is precompiled per host, so the wrong host has no usable std.
- **Glibc toolchain on a musl image**: Alpine images use musl; a default glibc rustup install does not match and cannot link a native binary against the host's libc.

**Durable fix**

*Install the toolchain for the correct host*

Match the toolchain host triple to the runner.

Terminal:
```
rustup toolchain install stable-x86_64-unknown-linux-musl
rustup default stable-x86_64-unknown-linux-musl
rustup show
```

*Or add the musl target and build for it*

Keep the gnu host but cross-target musl explicitly.

Terminal:
```
rustup target add x86_64-unknown-linux-musl
cargo build --target x86_64-unknown-linux-musl
```

> On Alpine, also install `musl-dev`/`gcc` so the linker has a working musl C toolchain.

**Prevent recurrence.** Match the rustup host triple to the runner's libc (gnu vs musl).

Use the official `rust:alpine` image when you need musl.

Run `rustup show` to verify the active host before building.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-wrong-host-target-no-precompiled-std

### Cargo "failed to write Cargo.lock", Read-only Source in CI
<!-- slug: cargo-failed-to-write-cargo-lock-readonly -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/cargo-failed-to-write-cargo-lock-readonly

**Symptom.** cargo fails with `failed to write <path>/Cargo.lock` and a `Read-only file system (os error 30)` or `Permission denied` cause. Common in containers that mount the source read-only or check it out as root.

cargo:
```
error: failed to write `/src/Cargo.lock`

Caused by:
  Read-only file system (os error 30)
```

**Likely causes**
- **Workspace mounted read-only**: A container or CI step mounts the source tree read-only, so cargo cannot create or update Cargo.lock during resolution.
- **Source owned by another user**: The checkout is owned by root (or a different user) while the build runs unprivileged, blocking the lockfile write.

**Durable fix**

*Build with --locked so no write is needed*

A committed, current lockfile plus `--locked` means cargo never rewrites it.

Terminal:
```
cargo build --locked   # uses Cargo.lock as-is, no write
```

> This works only if `Cargo.lock` is committed and already up to date with `Cargo.toml`.

*Make the workspace writable*

Mount the source read-write, or fix ownership so cargo can write the lockfile.

Terminal:
```
sudo chown -R "$(id -u):$(id -g)" .
# or remount the source read-write in the container
```

**Prevent recurrence.** Commit `Cargo.lock` and build with `--locked` so no lockfile write occurs in CI.

Mount the source read-write when resolution may update the lockfile.

Keep checkout ownership consistent with the build user.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/cargo-failed-to-write-cargo-lock-readonly

### Rust "linker `cc` not found", Fix Missing Linker in CI
<!-- slug: rust-linker-cc-not-found -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-linker-cc-not-found

**Symptom.** Compilation gets through code generation, then fails at the link step with `error: linker `cc` not found`. The Rust toolchain itself is fine, only the OS-level linker is missing, common on slim/Alpine images.

cargo output:
```
error: linker `cc` not found
  |
  = note: No such file or directory (os error 2)

error: could not compile `app` (bin "app") due to 1 previous error
```

**Likely causes**
- **No C toolchain on a minimal image**: Slim and Alpine base images omit a C compiler to stay small. rustc has nothing to invoke as `cc` for the link step.
- **rustup installed without a system compiler**: Installing Rust via rustup does not install a linker. On a bare image you must add `gcc`/`build-essential` separately.

**Durable fix**

*Install the C toolchain*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y build-essential
# Alpine
apk add --no-cache build-base
# RHEL/Fedora
dnf groupinstall -y "Development Tools"
```

*Or use an alternative linker*

If you install `lld` or `mold`, point Cargo at it instead of `cc`.

.cargo/config.toml:
```
# .cargo/config.toml
[target.x86_64-unknown-linux-gnu]
linker = "clang"
rustflags = ["-C", "link-arg=-fuse-ld=lld"]
```

**Prevent recurrence.** Bake `build-essential`/`build-base` into images that compile Rust.

Use the official `rust` Docker image, which ships a working linker.

Document the OS-level build dependencies your project needs.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-linker-cc-not-found

### Rust "error: linking with `cc` failed" in CI
<!-- slug: rust-linking-with-cc-failed -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-linking-with-cc-failed

**Symptom.** The build reaches `error: linking with `cc` failed: exit status: 1` followed by linker output. Unlike "linker cc not found", here the linker runs, the failure is in the link itself (missing `-l` library, undefined symbols).

cargo output:
```
  = note: /usr/bin/ld: cannot find -lpq: No such file or directory
          collect2: error: ld returned 1 exit status

error: linking with `cc` failed: exit status: 1
```

**Likely causes**
- **A required system library is missing**: A `-sys` crate links against an OS library (`-lpq`, `-lssl`, `-lz`). If the dev package isn’t installed, `ld` reports `cannot find -l<name>`.
- **Undefined symbols or ABI mismatch**: A native dependency expects symbols absent from the installed library version, or mixes incompatible C/C++ runtimes, producing undefined-reference link errors.

**Durable fix**

*Install the missing library*

Map the `cannot find -l<name>` to its dev package and install it.

Terminal:
```
# example: -lpq needs libpq-dev
apt-get update && apt-get install -y libpq-dev pkg-config
```

*Read the linker note carefully*

1. Scroll into the `= note:` block, the real `ld` error is there.
2. For `cannot find -lX`, install the `-dev` package providing `libX`.
3. For undefined references, check the native lib version matches what the `-sys` crate expects.

**Prevent recurrence.** Install `pkg-config` and the dev libraries your `-sys` crates need.

Bake those system libraries into the runner image.

Pin native dependency versions so the linked ABI stays stable.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-linking-with-cc-failed

### Rust "Could not find directory of OpenSSL", openssl-sys in CI
<!-- slug: rust-openssl-sys-not-found -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-openssl-sys-not-found

**Symptom.** A build that pulls in `openssl-sys` (transitively via reqwest, native-tls, etc.) fails in the build script with "Could not find directory of OpenSSL installation" and a hint about `OPENSSL_DIR`. The pure-Rust crates compile; only the OpenSSL link fails.

cargo output:
```
error: failed to run custom build command for `openssl-sys v0.9.102`

  Could not find directory of OpenSSL installation, and this `-sys` crate cannot
  proceed without this knowledge. ... try installing `pkg-config` and `libssl-dev`
```

**Likely causes**
- **OpenSSL dev headers and pkg-config missing**: The build script uses `pkg-config` to find OpenSSL’s headers and libraries. On a slim image both `libssl-dev` and `pkg-config` are absent, so it cannot locate them.
- **OpenSSL present but undiscoverable**: On Alpine or macOS, OpenSSL may be installed in a non-standard prefix that pkg-config doesn’t see without `OPENSSL_DIR`/`PKG_CONFIG_PATH` set.

**Durable fix**

*Install OpenSSL dev headers and pkg-config*

Terminal:
```
# Debian/Ubuntu
apt-get update && apt-get install -y pkg-config libssl-dev
# Alpine
apk add --no-cache pkgconf openssl-dev
```

*Avoid system OpenSSL entirely*

Use rustls (pure Rust TLS) or vendored OpenSSL so the build needs no system library.

Cargo.toml:
```
# vendored static OpenSSL
[dependencies]
openssl = { version = "0.10", features = ["vendored"] }
```

> rustls avoids OpenSSL altogether; the `vendored` feature statically builds OpenSSL from source (needs a C compiler and perl).

**Prevent recurrence.** Bake `pkg-config` and `libssl-dev` into images that build OpenSSL-linked crates.

Prefer rustls where the dependency supports it.

Set `OPENSSL_DIR` when OpenSSL lives in a non-standard prefix.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-openssl-sys-not-found

### Rust "error[E0463]: can't find crate for `std`" in CI
<!-- slug: rust-e0463-cant-find-crate-std -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rust-e0463-cant-find-crate-std

**Symptom.** A `--target` build fails with `error[E0463]: can't find crate for `std`` (sometimes with a note that `std` isn’t available for the target). The host build works; only the cross-target build fails for lack of its std.

cargo output:
```
error[E0463]: can't find crate for `std`
  |
  = note: the `aarch64-unknown-linux-musl` target may not be installed
  = help: consider downloading the target with `rustup target add aarch64-unknown-linux-musl`
```

**Likely causes**
- **Target std component not installed**: Each cross-compilation target needs its own precompiled `std` (`rust-std`). Without `rustup target add <target>`, rustc has no `std` for it.
- **A no_std-only or tier-3 target**: Some targets ship no prebuilt `std` at all. For those you need `-Z build-std` on nightly, or a `#![no_std]` crate, rather than a missing component.

**Durable fix**

*Add the target’s std*

rustup’s help line names the exact command, install the target component.

Terminal:
```
rustup target add aarch64-unknown-linux-musl
cargo build --target aarch64-unknown-linux-musl
```

*Request the target in the setup action*

.github/workflows/ci.yml:
```
- uses: dtolnay/rust-toolchain@stable
  with:
    targets: aarch64-unknown-linux-musl
```

> For tier-3 targets with no prebuilt std, build it from source with `-Z build-std` on nightly instead.

**Prevent recurrence.** Install every cross-target with `rustup target add` in CI setup.

Declare targets in the toolchain action so they’re always present.

Cache the toolchain so target components persist across runs.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rust-e0463-cant-find-crate-std

### Rust "target may not be installed", rustup target add in CI
<!-- slug: rustup-target-not-installed -->
Area: rust · class: setup · Source: https://latchkey.dev/learn/rust/rustup-target-not-installed

**Symptom.** cargo build --target ... fails noting the target "may not be installed" or that the target is unknown. Frequently seen for `wasm32-unknown-unknown`, musl, or ARM targets on a fresh runner.

cargo output:
```
error[E0463]: can't find crate for `core`
note: the `wasm32-unknown-unknown` target may not be installed
help: consider downloading the target with `rustup target add wasm32-unknown-unknown`
```

**Likely causes**
- **Cross target never added**: Targets like `wasm32-unknown-unknown` or `x86_64-unknown-linux-musl` aren’t installed by default. Building for them without `rustup target add` fails to find `core`/`std`.
- **Fresh runner without cached targets**: A cold runner starts with only the host target. Any cross build needs the target component re-added each run unless the toolchain is cached.

**Durable fix**

*Add the target before building*

Terminal:
```
rustup target add wasm32-unknown-unknown
cargo build --target wasm32-unknown-unknown
```

*List installed targets to verify*

Confirm which targets rustup actually has before the build step.

Terminal:
```
rustup target list --installed
```

**Prevent recurrence.** Add cross targets in the setup action’s `targets:` list.

Cache `~/.rustup` so installed targets persist across runs.

Assert the target is installed before the build step.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/rust/rustup-target-not-installed

### Playwright "browserType.launch: Executable doesn't exist"
<!-- slug: playwright-executable-doesnt-exist -->
Area: test-runners · class: setup · Source: https://latchkey.dev/learn/test-runners/playwright-executable-doesnt-exist

**Symptom.** Tests fail before running with "browserType.launch: Executable doesn't exist at .../chromium-XXXX/chrome-linux/chrome." The message even suggests the install command. Every test errors identically because no browser is present.

Playwright output:
```
browserType.launch: Executable doesn't exist at
/home/runner/.cache/ms-playwright/chromium-1124/chrome-linux/chrome

╔════════════════════════════════════════════════════════════╗
║ Looks like Playwright Test or Playwright was just installed ║
║ or updated. Please run the following command to download    ║
║ new browsers:    npx playwright install                     ║
╚════════════════════════════════════════════════════════════╝
```

**Likely causes**
- **Browsers never downloaded**: `npm ci` installs the `@playwright/test` package but not the browser binaries. Without an explicit `playwright install` step, the executable is missing.
- **Version drift between package and cache**: After a Playwright upgrade, the new version expects a newer browser build than what is cached, so the path it looks for does not exist.

**Durable fix**

*Install the browsers (with OS deps)*

Run the install step after `npm ci`. `--with-deps` also installs the system libraries the browsers need on Linux.

Terminal:
```
npm ci
npx playwright install --with-deps
npx playwright test
```

*Or use the official Playwright image*

The `mcr.microsoft.com/playwright` image ships the matching browsers and deps preinstalled.

.github/workflows/ci.yml:
```
# in CI
container: mcr.microsoft.com/playwright:v1.49.0-jammy
```

> Re-run `npx playwright install` after every Playwright version bump so the cached browser build matches.

**Prevent recurrence.** Always run `npx playwright install --with-deps` after dependency install in CI.

Pin the Playwright version and cache `~/.cache/ms-playwright` keyed on it.

Prefer the official Playwright Docker image for a matched toolchain.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/playwright-executable-doesnt-exist

### Selenium "WebDriverException: chrome not reachable" in CI
<!-- slug: selenium-chrome-not-reachable -->
Area: test-runners · class: setup · Source: https://latchkey.dev/learn/test-runners/selenium-chrome-not-reachable

**Symptom.** Session start or a command fails with "unknown error: chrome not reachable" or "unknown error: DevToolsActivePort file doesn't exist." Chrome cannot run under the default flags in a containerized CI environment.

Selenium output:
```
selenium.common.exceptions.WebDriverException: Message: unknown error:
Chrome failed to start: crashed.
  (unknown error: DevToolsActivePort file doesn't exist)
  (The process started from chrome location ... is no longer running)
```

**Likely causes**
- **Missing headless/sandbox flags in a container**: As root in Docker, Chrome needs `--no-sandbox`; without headless and disabled gpu/shm it fails to open the DevTools port and the driver reports it unreachable.
- **Tiny /dev/shm crashing Chrome**: The 64 MB default `/dev/shm` in containers makes Chrome crash on startup unless you pass `--disable-dev-shm-usage` or raise the shm size.

**Durable fix**

*Pass the CI-safe Chrome flags*

test_app.py:
```
from selenium import webdriver
opts = webdriver.ChromeOptions()
opts.add_argument('--headless=new')
opts.add_argument('--no-sandbox')
opts.add_argument('--disable-dev-shm-usage')
opts.add_argument('--disable-gpu')
driver = webdriver.Chrome(options=opts)
```

*Or raise container shared memory*

Terminal:
```
docker run --shm-size=2g ...   # instead of --disable-dev-shm-usage
```

> These are mechanical environment fixes, once the flags/shm are right, the crash stops. A misconfigured container can clear on a retry with corrected setup.

**Prevent recurrence.** Always run headless Chrome in CI with `--no-sandbox --disable-dev-shm-usage`.

Raise `--shm-size` for Chrome-heavy jobs.

Bake a known-good Chrome+driver into the runner image.

> **Self-healable (setup).** This failure is a missing tool or setup gap, not a code bug. On self-healing managed runners (e.g. [Latchkey](https://latchkey.dev)) this class is detected, fixed, and retried automatically, so a one-off blip never turns the build red. Full writeup: https://latchkey.dev/learn/test-runners/selenium-chrome-not-reachable
