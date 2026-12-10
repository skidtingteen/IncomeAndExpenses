// CSV cell escaping with spreadsheet formula-injection protection (OWASP):
// cells that begin with = + - @ (or TAB / CR) get a leading apostrophe so
// Excel/Sheets treat them as text instead of evaluating them.
export function csvCell(value) {
  let s = value == null ? '' : String(value);
  if (/^[\t\r]|^\s*[=+\-@]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

export function buildCsv(rows, header) {
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) lines.push(r.map(csvCell).join(','));
  return '\uFEFF' + lines.join('\r\n'); // BOM so Excel reads Thai as UTF-8
}
