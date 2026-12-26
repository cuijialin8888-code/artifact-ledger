# Artifact Ledger

[![CI](https://github.com/cuijialin8888-code/artifact-ledger/actions/workflows/ci.yml/badge.svg)](https://github.com/cuijialin8888-code/artifact-ledger/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-087f73.svg)](LICENSE)

**Know what changed in a folder before you trust, share, or archive it.**

Artifact Ledger creates portable SHA-256 file manifests and checks a folder against a saved baseline. Find changed, missing, and added files; export a self-contained HTML report for someone who does not use the command line.

[中文说明](README.zh-CN.md) · [Example report](examples/report.html) · [Contributing](CONTRIBUTING.md)

```text
Artifact Ledger: CHANGED
1 unchanged | 1 changed | 1 missing | 1 added
  CHANGED  measurements.txt
  MISSING  attachment.txt
  ADDED  new-attachment.txt
Excluded: .git, node_modules
```

## Why use it?

- **Research handoffs:** check whether raw data or supplementary files changed after an archive was prepared.
- **Release folders:** detect missing or modified assets before distributing them.
- **Backup spot checks:** compare a copied folder to a baseline without relying on timestamps.

No account, server, runtime dependencies, or network requests. File hashing streams data rather than loading entire files into memory. Manifests contain relative paths, sizes, and hashes, so you can move the folder to another machine.

This is a focused file-integrity tool. It does not back up files, compare their contents line by line, or interpret experimental results.

## Quick start

Requires **Node.js 22 or later** and Git. Works from a clone without installing dependencies:

```sh
git clone https://github.com/cuijialin8888-code/artifact-ledger.git
cd artifact-ledger
node bin/artifact-ledger.js snapshot examples/before --out baseline.json
node bin/artifact-ledger.js check examples/after --manifest baseline.json --html report.html
```

Open `report.html` in your browser. The second command intentionally exits **1**: the synthetic examples contain one changed, one missing, and one added file.

The output directory must already exist. Commands refuse to overwrite files; use a new output name when repeating the demo. There is no npm-registry installation requirement or claim that this package is published to npm.

Optional local command installation, from this checkout:

```sh
npm install --global .
artifact-ledger --help
```

## Everyday use

Create a baseline outside your data folder:

```sh
artifact-ledger snapshot ./dataset --out ./baseline.json
artifact-ledger check ./dataset --manifest ./baseline.json
```

Exclude selected files or subfolders:

```sh
artifact-ledger snapshot ./dataset --out ./baseline.json --exclude scratch --exclude reports/draft.txt
```

Exclusions are **literal root-relative paths**, with `/` separators on every OS. They match the exact path and its descendants, not similarly named siblings. No glob syntax. `.git` and `node_modules` entries are always excluded at any depth. Exclusion rules are saved in the manifest and reused when checking.

For scripts or continuous integration:

```sh
artifact-ledger check ./dataset --manifest ./baseline.json --json
```

For a shareable report:

```sh
artifact-ledger check ./dataset --manifest ./baseline.json --html ./report.html
```

HTML reports must be saved **outside** the checked folder. They contain no JavaScript, external styles, fonts, or network resources. Paths are escaped as text. Reports and manifests expose filenames, so review those names before sharing.

| Exit code | Meaning |
| --- | --- |
| `0` | Snapshot created, help displayed, or all tracked files match |
| `1` | Added, missing, or changed files detected |
| `2` | Invalid arguments, malformed manifest, unsupported filename, or I/O failure |

`--json` and `--html` are mutually exclusive. Errors go to stderr. Options must be written in full; unknown and repeated single-value options are rejected.

## What a match means

- File **bytes and relative paths** match the baseline. Timestamps, permissions, ownership, empty directories, and extended metadata are not tracked.
- Same-size edits are detected. Renames appear as one missing file and one added file.
- Symbolic links, Windows directory junctions, and special files are **skipped and reported**, never deliberately traversed. A clean report covers regular, non-excluded files only.
- Names are case-sensitive in the manifest; Unicode normalization is not performed. Unsupported portable names (such as `CON`, trailing dots/spaces, or backslashes) produce an error rather than silently changing names.
- An output manifest placed inside the scanned folder is automatically excluded from its own baseline. Keep that relative name when moving it with the folder.
- The tool checks for file changes during hashing, but scanning is **not an atomic filesystem snapshot**. Stop writers or use a filesystem snapshot when consistency matters. Do not use it as a security boundary against a process actively replacing directories.
- A hash is not a signature. Keep the baseline somewhere trusted: changing both a file and its manifest can hide a modification. The tool does not prove authenticity, authorship, or scientific validity.
- All file bytes must be read. Runtime scales with total data size; memory scales with file count and manifest/report size. No incremental cache is used.

## JavaScript API

```js
import { snapshot, check } from './src/ledger.js';

const baseline = await snapshot('./dataset', ['scratch']);
const result = await check('./dataset', baseline);
console.log(result.status); // clean | changed
```

The version-1 JSON manifest stores `version`, `algorithm`, `excludes`, `files`, and `skipped`. Each file has `path`, `bytes`, and `sha256`. File lists and rules are sorted, and no timestamp or absolute root is recorded. The same quiet folder and exclusion rules produce the same serialized manifest. Validation rejects unsafe paths and invalid digests or sizes. Paths must be unique across `files` and `skipped` and respect the exclusion rules. API exports also include `readManifest`, `validateManifest`, `compareManifests`, `normalizeExcludes`, and `validatePath`.

## Development

```sh
npm test
npm run check
```

Tests exercise byte hashing, same-size edits, moves, Unicode names, exclusions, links, invalid manifests, HTML escaping, exit codes, and overwrite protection. CI runs on Windows, Linux, and macOS with Node.js 22 and 24. No dependency installation is needed for tests.

MIT licensed. All included example measurements are synthetic.
