#!/usr/bin/env node
import path from 'node:path';
import { realpath, writeFile } from 'node:fs/promises';
import { snapshot, check, readManifest } from '../src/ledger.js';
import { textReport, htmlReport } from '../src/report.js';

const HELP = `Artifact Ledger 0.1.0 — portable folder integrity checks

Usage:
  artifact-ledger snapshot <folder> --out <manifest.json> [--exclude <path>]...
  artifact-ledger check <folder> --manifest <manifest.json> [--json | --html <report.html>]

Options:
  --exclude   Literal root-relative file/folder path, using / (not a glob).
  --json      Print a machine-readable check report to stdout.
  --html      Create a standalone HTML report outside the checked folder.
  --help      Show this help.
  --version   Print the version.

Files are never overwritten. .git and node_modules folders are always excluded.
Symlinks and special files are skipped and reported. No network access.
Exit codes: 0 = success / clean, 1 = differences, 2 = invalid input / I/O error.
`;

function parse(args) {
  const [command, folder, ...rest] = args;
  if (!['snapshot', 'check'].includes(command) || !folder || folder.startsWith('--')) throw new Error('Expected a command and folder. Use --help.');
  const options = { command, folder, exclude: [] };
  const allowed = command === 'snapshot' ? ['--out', '--exclude'] : ['--manifest', '--json', '--html'];
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    if (!allowed.includes(flag)) throw new Error(`Unknown option: ${flag}`);
    const key = flag.slice(2);
    if (key !== 'exclude' && options[key] !== undefined) throw new Error(`Duplicate option: ${flag}`);
    if (key === 'json') options.json = true;
    else {
      const value = rest[++i];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
      if (key === 'exclude') options.exclude.push(value);
      else options[key] = value;
    }
  }
  if (command === 'snapshot' && !options.out) throw new Error('snapshot requires --out.');
  if (command === 'check' && !options.manifest) throw new Error('check requires --manifest.');
  if (options.json && options.html) throw new Error('Choose --json or --html, not both.');
  return options;
}

// Resolve the output parent too, so a linked directory cannot bypass scope checks.
async function outputLocation(filename, folder) {
  const absolute = path.resolve(filename);
  const target = path.join(await realpath(path.dirname(absolute)), path.basename(absolute));
  const root = await realpath(folder);
  const relative = path.relative(root, target);
  const inside = relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  return { target, inside, relative: relative.split(path.sep).join('/') };
}

async function main(args) {
  if (!args.length || (args.length === 1 && args[0] === '--help')) return void process.stdout.write(HELP);
  if (args.length === 1 && args[0] === '--version') return void process.stdout.write('0.1.0\n');
  const options = parse(args);
  if (options.command === 'snapshot') {
    const out = await outputLocation(options.out, options.folder);
    const rules = [...options.exclude, ...(out.inside ? [out.relative] : [])];
    const manifest = await snapshot(options.folder, rules);
    await writeFile(out.target, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    process.stdout.write(`Saved ${manifest.files.length} file fingerprint(s) to ${options.out}\nSkipped: ${manifest.skipped.length}. Excluded: ${manifest.excludes.join(', ')}\n`);
  } else {
    const manifest = await readManifest(options.manifest);
    let out;
    if (options.html) {
      out = await outputLocation(options.html, options.folder);
      if (out.inside) throw new Error('Save the HTML report outside the checked folder to avoid changing its contents.');
    }
    const report = await check(options.folder, manifest);
    if (out) await writeFile(out.target, htmlReport(report), { flag: 'wx' });
    process.stdout.write((options.json ? JSON.stringify(report, null, 2) : textReport(report)) + '\n');
    if (out) process.stdout.write(`Report saved to ${options.html}\n`);
    process.exitCode = report.status === 'clean' ? 0 : 1;
  }
}

try { await main(process.argv.slice(2)); }
catch (error) {
  process.stderr.write(`artifact-ledger: ${error.message}\n`);
  process.exitCode = 2;
}
