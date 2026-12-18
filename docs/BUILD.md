# Check the frozen source

The baseline is the 18 December 2026 Linux alpha. The application, packaging code and tests are unchanged. The repository CHECK file covers the 108 included implementation, packaging and test files. It excludes three historical lab helpers missing from the original source archive. The separate payload manifest covers the 44 files used by the installer.

## Offline checks

Use a disposable Linux environment. Development checks used Node.js 26 with built-in SQLite. The window tests use the Omarchy Electron 43 executable, bubblewrap and GNU timeout. No npm packages or sign-in are needed for these checks.

```sh
sha256sum --quiet -c CHECK
sha256sum --quiet -c docs/payload.sha256
node --test tests/*.test.cjs
bash tests/window.sh
bash tests/welcome.sh
bash tests/studio-window.sh
```

The three shell scripts run headless Electron with network isolation. Other lab harnesses have their own fixtures and may expect a signed-in development environment. Do not run the entire tests directory as a script.

## Packaging for an isolated lab

Use x86-64 Omarchy with a C compiler, Python 3.14, GNU coreutils, bsdtar, gpgv, zstd, rsvg-convert and xorriso. Inspect `packaging/runtime.py` and `packaging/package.py` before running them.

The active lock is `packaging/omarchy-4.0.4.lock`. Supply each exact signed package and matching .sig from a trusted source. The script checks hashes against the lock and signatures with the local pacman keyring. It also expects the system SPDX licence texts. These binary inputs are external. The repository contains neither a mirror nor a guaranteed way to obtain historical packages.

Set PACKAGES to the prepared package directory and STAGE to a new empty directory you control. Run from the repository root.

```sh
mkdir -p evidence
python -B packaging/runtime.py "$PACKAGES" "$STAGE"
python -B packaging/package.py "$STAGE" local-check
python -B packaging/lifecycle.py "evidence/local-check/Install Willow"
```

Use a fresh output name for later runs. The package script refuses to replace builds. Compare payloads and verify signatures independently. Build times and local tools may change archive bytes. The installer uses its own runtime manifest. The current bundler does not automatically include repository-level LICENSE and NOTICE, which must accompany any distribution. See [third-party review](../THIRD-PARTY.md) before sharing anything.
