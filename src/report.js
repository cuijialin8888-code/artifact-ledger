const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

export function textReport(report) {
  const lines = [
    `Artifact Ledger: ${report.status.toUpperCase()}`,
    `${report.unchanged} unchanged | ${report.changed.length} changed | ${report.missing.length} missing | ${report.added.length} added`,
  ];
  for (const kind of ['changed', 'missing', 'added']) for (const file of report[kind]) lines.push(`  ${kind.toUpperCase()}  ${file}`);
  if (report.skipped.length) lines.push(`Skipped ${report.skipped.length} link/special file(s); these are not verified.`);
  lines.push(`Excluded: ${report.excludes.join(', ') || '(none)'}`);
  return lines.join('\n');
}

export function htmlReport(report) {
  const sections = ['changed', 'missing', 'added'].map(kind => `
    <section><h2>${kind[0].toUpperCase() + kind.slice(1)} <span>${report[kind].length}</span></h2>
    ${report[kind].length ? `<ul>${report[kind].map(file => `<li><code>${escape(file)}</code></li>`).join('')}</ul>` : '<p class="muted">None</p>'}</section>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Artifact Ledger — integrity report</title>
<style>
:root{color-scheme:light;font-family:system-ui,sans-serif;color:#172b35;background:#f1f5f4}
body{max-width:880px;margin:48px auto;padding:0 24px}header{border-top:5px solid #087f73;padding-top:24px}
.eyebrow{letter-spacing:.16em;font-size:12px;font-weight:750;color:#087f73}h1{font-size:38px;letter-spacing:-.04em;margin:12px 0}
.muted,footer{color:#52666d}section{background:white;border:1px solid #d9e4e1;border-radius:12px;padding:18px 24px;margin:16px 0}
h2{font-size:18px;margin:0 0 12px}span{float:right;color:#52666d}li{margin:10px 0;overflow-wrap:anywhere}code{font-size:14px}
.summary{font-size:18px;line-height:1.7}footer{font-size:13px;line-height:1.7;margin:28px 0}ul{padding-left:20px}
@media print{body{margin:0}section{break-inside:avoid}}@media(max-width:480px){body{margin:24px auto}h1{font-size:30px}}
</style></head><body><header><div class="eyebrow">ARTIFACT LEDGER / SHA-256</div>
<h1>${report.status === 'clean' ? 'All tracked files match.' : 'Your folder has changed.'}</h1>
<p class="summary">${report.unchanged} unchanged · ${report.changed.length} changed · ${report.missing.length} missing · ${report.added.length} added</p>
</header>${sections}<section><h2>Scope</h2><p>Excluded paths: <code>${escape(report.excludes.join(', '))}</code></p>
<p>Skipped links / special files: ${report.skipped.length}</p>
${report.skipped.length ? `<ul>${report.skipped.map(item => `<li><code>${escape(item.path)}</code> (${escape(item.reason)})</li>`).join('')}</ul>` : ''}
</section><footer>Generated locally by Artifact Ledger. No scripts, remote fonts, or network requests.<br>
This compares file bytes with a baseline; it does not prove authorship, authenticity, or scientific validity. Empty folders and metadata are not tracked.</footer>
</body></html>\n`;
}
