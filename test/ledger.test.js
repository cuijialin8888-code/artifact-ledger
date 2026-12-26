import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rename, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { snapshot, check, validateManifest, validatePath, compareManifests, readManifest } from '../src/ledger.js';
import { htmlReport, textReport } from '../src/report.js';

async function fixture(t) {
  const base = await mkdtemp(path.join(tmpdir(), 'artifact-ledger-test-'));
  // Only remove this exact fresh temporary directory, never a caller-supplied path.
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = path.join(base, 'data');
  await mkdir(root);
  return { base, root };
}
const cli = fileURLToPath(new URL('../bin/artifact-ledger.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('hashes binary bytes, empty files and Unicode paths deterministically', async t => {
  const { root } = await fixture(t);
  await mkdir(path.join(root, '实验'));
  const bytes = Buffer.from([0, 255, 13, 10, 128]);
  await writeFile(path.join(root, '实验', '样本.bin'), bytes);
  await writeFile(path.join(root, 'empty'), '');
  const manifest = await snapshot(root);
  assert.deepEqual(await snapshot(root), manifest);
  assert.equal(manifest.files[1].sha256, createHash('sha256').update(bytes).digest('hex'));
  assert.equal(manifest.files[1].bytes, 5);
  assert.equal(manifest.files[0].sha256, createHash('sha256').digest('hex'));
  assert.ok(!JSON.stringify(manifest).includes(root));
});

test('distinguishes same-size edits, missing files, additions and unchanged files', async t => {
  const { root } = await fixture(t);
  for (const name of ['edit', 'gone', 'same']) await writeFile(path.join(root, name), 'old');
  const manifest = await snapshot(root);
  await writeFile(path.join(root, 'edit'), 'new');
  await rename(path.join(root, 'gone'), path.join(root, 'added'));
  const report = await check(root, manifest);
  assert.equal(report.status, 'changed');
  assert.deepEqual(report.changed, ['edit']);
  assert.deepEqual(report.missing, ['gone']);
  assert.deepEqual(report.added, ['added']);
  assert.equal(report.unchanged, 1);
});

test('manifest works after moving the folder', async t => {
  const { base, root } = await fixture(t);
  await writeFile(path.join(root, 'sample'), 'data');
  const manifest = await snapshot(root);
  const moved = path.join(base, 'moved');
  await rename(root, moved);
  assert.equal((await check(moved, manifest)).status, 'clean');
});

test('exclusions match literal path boundaries; defaults apply at all depths', async t => {
  const { root } = await fixture(t);
  for (const directory of ['cache', 'cache-more', 'nested/.git', 'nested/node_modules']) {
    await mkdir(path.join(root, directory), { recursive: true });
    await writeFile(path.join(root, directory, 'a'), 'data');
  }
  const manifest = await snapshot(root, ['cache', 'cache']);
  assert.deepEqual(manifest.files.map(f => f.path), ['cache-more/a']);
  assert.equal(manifest.excludes.filter(x => x === 'cache').length, 1);
});

test('empty folders are a valid clean snapshot', async t => {
  const { root } = await fixture(t);
  const manifest = await snapshot(root);
  assert.equal((await check(root, manifest)).status, 'clean');
  assert.deepEqual(manifest.files, []);
});

test('directory links are skipped without reading their target', async t => {
  const { root, base } = await fixture(t);
  const outside = path.join(base, 'outside');
  await mkdir(outside);
  await writeFile(path.join(outside, 'secret'), 'never traversed');
  await symlink(outside, path.join(root, 'link'), process.platform === 'win32' ? 'junction' : 'dir');
  const manifest = await snapshot(root);
  assert.deepEqual(manifest.files, []);
  assert.deepEqual(manifest.skipped, [{ path: 'link', reason: 'symlink' }]);
});

for (const name of ['../escape', '/absolute', 'C:/data', 'a\\b', 'a//b', './a', 'a/..', 'nul.txt', 'a/CON', 'trailing.', 'a\nlog']) {
  test(`rejects unsafe or nonportable manifest path ${JSON.stringify(name)}`, () => {
    assert.throws(() => validatePath(name), /Invalid portable/);
  });
}

test('rejects malformed metadata, duplicate paths and hidden manifest entries', async t => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'a'), 'a');
  const baseline = await snapshot(root);
  for (const mutate of [
    m => { m.version = 99; }, m => { m.algorithm = 'md5'; },
    m => { m.files[0].bytes = -1; }, m => { m.files[0].bytes = 0.5; },
    m => { m.files[0].sha256 = 'not-a-hash'; }, m => { m.files.push(m.files[0]); },
    m => { m.excludes.push('a'); }, m => { m.skipped = null; },
    m => { m.files[0].path = '../outside'; },
  ]) {
    const changed = structuredClone(baseline);
    mutate(changed);
    assert.throws(() => validateManifest(changed));
  }
  assert.throws(() => compareManifests(baseline, { ...baseline, excludes: ['other'] }), /different exclusion/);
});

test('skipped paths must be unique across the manifest and respect exclusions', () => {
  const manifest = {
    version: 1, algorithm: 'sha256', excludes: ['tmp'],
    files: [{ path: 'data', bytes: 0, sha256: '0'.repeat(64) }],
    skipped: [{ path: 'tmp-link', reason: 'symlink' }],
  };
  assert.equal(validateManifest(manifest), manifest);
  for (const path of ['data', 'tmp-link', 'tmp/cache', 'nested/.git/link']) {
    const skipped = [...manifest.skipped, { path, reason: 'special-file' }];
    assert.throws(() => validateManifest({ ...manifest, skipped }),
      /Duplicate manifest path|Manifest file is excluded/);
  }
});

test('reads a UTF-8 BOM manifest', async t => {
  const { base, root } = await fixture(t);
  const file = path.join(base, 'manifest.json');
  const manifest = await snapshot(root);
  await writeFile(file, '\uFEFF' + JSON.stringify(manifest));
  assert.deepEqual(await readManifest(file), manifest);
});

test('HTML escapes untrusted names and does not embed scripts or external resources', () => {
  const report = { status: 'changed', unchanged: 2, changed: ['<script>alert("x")</script>'], missing: [], added: [], skipped: [], excludes: ['a&b'] };
  const html = htmlReport(report);
  assert.ok(html.includes('&lt;script&gt;'));
  assert.ok(html.includes('a&amp;b'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!/\b(?:src|href)=/.test(html));
  assert.match(textReport(report), /2 unchanged/);
});

test('CLI completes snapshot, clean check, JSON changes and HTML report', async t => {
  const { root, base } = await fixture(t);
  const manifest = path.join(base, 'baseline.json');
  await writeFile(path.join(root, 'sample'), 'before');
  assert.equal(run('snapshot', root, '--out', manifest).status, 0);
  assert.equal(run('check', root, '--manifest', manifest).status, 0);
  await writeFile(path.join(root, 'sample'), 'after');
  const json = run('check', root, '--manifest', manifest, '--json');
  assert.equal(json.status, 1, json.stderr);
  assert.deepEqual(JSON.parse(json.stdout).changed, ['sample']);
  const report = path.join(base, 'report.html');
  assert.equal(run('check', root, '--manifest', manifest, '--html', report).status, 1);
  assert.match(await readFile(report, 'utf8'), /Your folder has changed/);
});

test('CLI excludes an internal manifest from its own checks', async t => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'sample'), 'data');
  const manifest = path.join(root, 'ledger.json');
  assert.equal(run('snapshot', root, '--out', manifest).status, 0);
  assert.equal(run('check', root, '--manifest', manifest).status, 0);
});

test('CLI refuses to overwrite manifests or reports and does not write reports into input', async t => {
  const { root, base } = await fixture(t);
  const manifest = path.join(base, 'baseline.json');
  assert.equal(run('snapshot', root, '--out', manifest).status, 0);
  const original = await readFile(manifest, 'utf8');
  assert.equal(run('snapshot', root, '--out', manifest).status, 2);
  assert.equal(await readFile(manifest, 'utf8'), original);
  const report = path.join(base, 'report.html');
  await writeFile(report, 'preserve');
  assert.equal(run('check', root, '--manifest', manifest, '--html', report).status, 2);
  assert.equal(await readFile(report, 'utf8'), 'preserve');
  assert.equal(run('check', root, '--manifest', manifest, '--html', path.join(root, 'report.html')).status, 2);
});

test('CLI resolves linked output parents before enforcing report scope', async t => {
  const { root, base } = await fixture(t);
  const manifest = path.join(base, 'baseline.json');
  assert.equal(run('snapshot', root, '--out', manifest).status, 0);
  const alias = path.join(base, 'alias');
  await symlink(root, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const result = run('check', root, '--manifest', manifest, '--html', path.join(alias, 'report.html'));
  assert.equal(result.status, 2);
  assert.match(result.stderr, /outside the checked folder/);
});

test('CLI reports invalid arguments and invalid JSON with exit 2', async t => {
  const { base, root } = await fixture(t);
  const manifest = path.join(base, 'invalid.json');
  await writeFile(manifest, '{');
  for (const args of [
    ['unknown', root], ['snapshot', root], ['snapshot', root, '--out'],
    ['snapshot', root, '--out', manifest, '--out', manifest],
    ['check', root, '--manifest', manifest, '--json', '--html', 'x'],
    ['check', root, '--manifest', manifest], ['check', root, '--man', manifest],
  ]) assert.equal(run(...args).status, 2, args.join(' '));
  assert.equal(run('--help').status, 0);
  assert.equal(run('--version').stdout.trim(), '0.1.0');
});
