import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { open, readdir, lstat, realpath, readFile } from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_EXCLUDES = ['.git', 'node_modules'];
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

// Manifest paths are portable, relative names, never native absolute paths.
export function validatePath(value) {
  if (typeof value !== 'string' || !value || /[\\\x00-\x1f<>:"|?*]/u.test(value)
      || value.split('/').some(p => !p || p === '.' || p === '..' || /[. ]$/.test(p)
        || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p))) {
    throw new Error(`Invalid portable relative path: ${JSON.stringify(value)}`);
  }
  return value;
}

export function normalizeExcludes(excludes) {
  if (!Array.isArray(excludes)) throw new Error('Excludes must be an array.');
  return [...new Set(excludes.map(validatePath))].sort(compare);
}

function excluded(name, excludes) {
  return excludes.some(prefix => name === prefix || name.startsWith(`${prefix}/`))
    || name.split('/').some(part => DEFAULT_EXCLUDES.includes(part));
}

async function digest(filename) {
  const handle = await open(filename, constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile()) throw new Error(`Not a regular file: ${filename}`);
    if (before.size > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('File is too large.');
    const hash = createHash('sha256');
    for await (const chunk of handle.createReadStream({ autoClose: false })) hash.update(chunk);
    const after = await handle.stat({ bigint: true });
    const named = await lstat(filename, { bigint: true });
    if (before.size !== after.size || before.mtimeNs !== after.mtimeNs || before.ctimeNs !== after.ctimeNs
        || before.ino !== named.ino || before.dev !== named.dev || named.isSymbolicLink()
        || after.size !== named.size || after.mtimeNs !== named.mtimeNs) {
      throw new Error(`File changed while reading; retry with a quiet folder: ${filename}`);
    }
    return { bytes: Number(after.size), sha256: hash.digest('hex') };
  } finally {
    await handle.close();
  }
}

export async function snapshot(folder, excludes = []) {
  const root = await realpath(folder);
  if (!(await lstat(root)).isDirectory()) throw new Error('Input must be a folder.');
  const rules = normalizeExcludes([...DEFAULT_EXCLUDES, ...excludes]);
  const files = [];
  const skipped = [];
  async function walk(relative) {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true });
    entries.sort((a, b) => compare(a.name, b.name));
    for (const entry of entries) {
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      if (excluded(name, rules)) continue;
      validatePath(name);
      const absolute = path.join(root, ...name.split('/'));
      const stat = await lstat(absolute);
      if (stat.isSymbolicLink()) {
        skipped.push({ path: name, reason: 'symlink' });
        continue;
      }
      // Detect a parent replaced by a link between directory enumeration and access.
      if (await realpath(absolute) !== absolute) throw new Error(`Path changed while scanning: ${name}`);
      if (stat.isDirectory()) await walk(name);
      else if (stat.isFile()) files.push({ path: name, ...await digest(absolute) });
      else skipped.push({ path: name, reason: 'special-file' });
    }
  }
  await walk('');
  files.sort((a, b) => compare(a.path, b.path));
  skipped.sort((a, b) => compare(a.path, b.path));
  return { version: 1, algorithm: 'sha256', excludes: rules, files, skipped };
}

export function validateManifest(manifest) {
  if (!manifest || manifest.version !== 1 || manifest.algorithm !== 'sha256'
      || !Array.isArray(manifest.files) || !Array.isArray(manifest.skipped)) {
    throw new Error('Unsupported or malformed manifest (expected version 1, sha256).');
  }
  const excludes = normalizeExcludes(manifest.excludes);
  const seen = new Set();
  function registerPath(name) {
    validatePath(name);
    if (seen.has(name)) throw new Error(`Duplicate manifest path: ${name}`);
    if (excluded(name, excludes)) throw new Error(`Manifest file is excluded: ${name}`);
    seen.add(name);
  }
  for (const file of manifest.files) {
    if (!file || !Number.isSafeInteger(file.bytes) || file.bytes < 0
        || typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw new Error('Invalid file entry in manifest.');
    }
    registerPath(file.path);
  }
  for (const item of manifest.skipped) {
    if (!item || !['symlink', 'special-file'].includes(item.reason)) throw new Error('Invalid skipped entry.');
    registerPath(item.path);
  }
  return manifest;
}

export async function readManifest(filename) {
  return validateManifest(JSON.parse((await readFile(filename, 'utf8')).replace(/^\uFEFF/, '')));
}

export function compareManifests(expected, actual) {
  validateManifest(expected);
  validateManifest(actual);
  if (JSON.stringify(normalizeExcludes(expected.excludes)) !== JSON.stringify(normalizeExcludes(actual.excludes))) {
    throw new Error('Cannot compare manifests with different exclusion rules.');
  }
  const oldFiles = new Map(expected.files.map(file => [file.path, file]));
  const newFiles = new Map(actual.files.map(file => [file.path, file]));
  const added = [], changed = [], missing = [];
  let unchanged = 0;
  for (const file of actual.files) {
    const old = oldFiles.get(file.path);
    if (!old) added.push(file.path);
    else if (old.sha256 !== file.sha256 || old.bytes !== file.bytes) changed.push(file.path);
    else unchanged++;
  }
  for (const file of expected.files) if (!newFiles.has(file.path)) missing.push(file.path);
  return {
    version: 1,
    status: added.length + changed.length + missing.length ? 'changed' : 'clean',
    unchanged,
    added: added.sort(compare), changed: changed.sort(compare), missing: missing.sort(compare),
    skipped: actual.skipped,
    excludes: normalizeExcludes(expected.excludes),
  };
}

export async function check(folder, manifest) {
  validateManifest(manifest);
  return compareManifests(manifest, await snapshot(folder, manifest.excludes));
}
