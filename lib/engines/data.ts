import {
  encode,
  outputName,
  checkCancelled,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
export function parseCSV(text: string, delimiter = ','): string[][] {
  if (text.length > 20 * 1048576)
    throw new Error('CSV text is limited to 20 MB per file. Split the source first.');
  text = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [],
    cell = '',
    quoted = false,
    closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += c;
    } else if (c === '"' && !cell && !closed) quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = '';
      closed = false;
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      closed = false;
    } else {
      if (closed || c === '"')
        throw new Error('Malformed CSV quoting. Quote the entire cell and double embedded quotes.');
      cell += c;
    }
    if (rows.length > 100000 || row.length > 10000)
      throw new Error('Table limit: 100,000 rows and 10,000 columns.');
  }
  if (quoted) throw new Error('Unclosed quoted CSV cell.');
  if (cell || row.length || closed) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}
export function serializeCSV(rows: unknown[][], delimiter = ',', safe = true): string {
  return rows
    .map((row) =>
      row
        .map((v) => {
          let s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
          if (safe && /^[\s]*[=+@-]/.test(s)) s = "'" + s;
          return /["\r\n]/.test(s) || s.includes(delimiter) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(delimiter),
    )
    .join('\r\n');
}
export async function processData(
  operation: string,
  inputs: EngineInput[],
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  const out: EngineOutput[] = [];
  const delimiter = o.delimiter === 'tab' ? '\t' : String(o.delimiter || ',');
  const safe = o.spreadsheetSafe !== false;
  let merged: string[][] | undefined;
  for (let index = 0; index < inputs.length; index++) {
    checkCancelled(ctx);
    const f = inputs[index];
    if (f.bytes.length > 20 * 1048576)
      throw new Error('Text/data processing is limited to 20 MB per file.');
    let text = new TextDecoder('utf-8', { fatal: true }).decode(f.bytes),
      ext = 'txt',
      mime = 'text/plain';
    ctx.progress({ stage: `Processing ${f.name}`, completed: index, total: inputs.length });
    switch (operation) {
      case 'stats':
        text = JSON.stringify(
          {
            characters: Array.from(text).length,
            words: (text.match(/\S+/gu) || []).length,
            lines: text ? text.split(/\r?\n/).length : 0,
            readingMinutes: Math.ceil((text.match(/\S+/gu) || []).length / 200),
          },
          null,
          2,
        );
        ext = 'json';
        mime = 'application/json';
        break;
      case 'clean':
        text = text
          .replace(/\r\n?/g, '\n')
          .replace(/[\t ]+$/gm, '')
          .replace(/\n{3,}/g, '\n\n');
        break;
      case 'case':
        text =
          o.mode === 'upper'
            ? text.toLocaleUpperCase()
            : o.mode === 'lower'
              ? text.toLocaleLowerCase()
              : text
                  .toLocaleLowerCase()
                  .replace(
                    /(^|\s)(\p{L})/gu,
                    (_, space, letter) => space + letter.toLocaleUpperCase(),
                  );
        break;
      case 'sort':
        text = text
          .split(/\r?\n/)
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: !!o.numeric }))
          .join('\n');
        if (o.descending) text = text.split('\n').reverse().join('\n');
        break;
      case 'deduplicate': {
        const seen = new Set<string>();
        text = text
          .split(/\r?\n/)
          .filter((line) => {
            const key = o.ignoreCase ? line.toLocaleLowerCase() : line;
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .join('\n');
        break;
      }
      case 'replace':
        if (!String(o.find || '')) throw new Error('Enter the text to find.');
        text = text.split(String(o.find)).join(String(o.replacement || ''));
        break;
      case 'json-format':
        text = JSON.stringify(JSON.parse(text), null, 2);
        ext = 'json';
        mime = 'application/json';
        break;
      case 'json-minify':
        text = JSON.stringify(JSON.parse(text));
        ext = 'json';
        mime = 'application/json';
        break;
      case 'json-csv': {
        const records = JSON.parse(text);
        if (
          !Array.isArray(records) ||
          records.some((r) => !r || Array.isArray(r) || typeof r !== 'object')
        )
          throw new Error('JSON must contain an array of objects.');
        const headers = [...new Set<string>(records.flatMap((r) => Object.keys(r)))];
        text = serializeCSV([headers, ...records.map((r) => headers.map((k) => r[k]))], ',', safe);
        ext = 'csv';
        mime = 'text/csv';
        break;
      }
      case 'base64-decode': {
        const clean = text.trim().replace(/\s/g, '');
        if (
          !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(clean) ||
          !clean
        )
          throw new Error('Enter padded Base64 text without a data URL prefix.');
        const binary = atob(clean);
        out.push({
          name: outputName(f.name, 'decoded', 'bin'),
          bytes: Uint8Array.from(binary, (c) => c.charCodeAt(0)),
          mime: 'application/octet-stream',
        });
        continue;
      }
      default: {
        let rows = parseCSV(text, delimiter);
        if (!rows.length) throw new Error('The table is empty.');
        if (operation === 'csv-json') {
          const headers = rows[0];
          if (headers.some((h) => !h) || new Set(headers).size !== headers.length)
            throw new Error('Use unique, nonempty column headers.');
          if (rows.slice(1).some((r) => r.length !== headers.length))
            throw new Error('All CSV rows must have the same number of cells as the header.');
          text = JSON.stringify(
            rows.slice(1).map((r) => Object.fromEntries(headers.map((h, i) => [h, r[i]]))),
            null,
            2,
          );
          ext = 'json';
          mime = 'application/json';
        } else {
          switch (operation) {
            case 'csv-clean':
              rows = rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
              break;
            case 'csv-deduplicate': {
              const seen = new Set<string>();
              rows = [
                rows[0],
                ...rows.slice(1).filter((r) => {
                  const key = JSON.stringify(r);
                  if (seen.has(key)) return false;
                  seen.add(key);
                  return true;
                }),
              ];
              break;
            }
            case 'csv-sort': {
              const column = rows[0].indexOf(String(o.column || ''));
              if (column < 0) throw new Error('Choose an existing column name.');
              rows = [
                rows[0],
                ...rows
                  .slice(1)
                  .sort(
                    (a, b) =>
                      (o.descending ? -1 : 1) *
                      (a[column] || '').localeCompare(b[column] || '', undefined, {
                        numeric: !!o.numeric,
                      }),
                  ),
              ];
              break;
            }
            case 'csv-transpose': {
              const width = Math.max(...rows.map((r) => r.length));
              if (width * rows.length > 1000000)
                throw new Error('Transpose is limited to one million cells.');
              rows = Array.from({ length: width }, (_, i) => rows.map((r) => r[i] || ''));
              break;
            }
            case 'csv-filter': {
              const colIdx = rows[0].indexOf(String(o.column || ''));
              if (colIdx < 0) throw new Error('Choose an existing column name to filter.');
              const op = String(o.operator || 'contains');
              const needleRaw = String(o.value ?? '');
              const needle = o.caseSensitive ? needleRaw : needleRaw.toLowerCase();
              const numNeedle = Number(needleRaw);
              rows = [
                rows[0],
                ...rows.slice(1).filter((r) => {
                  const raw = String(r[colIdx] ?? '');
                  const cell = o.caseSensitive ? raw : raw.toLowerCase();
                  if (op === 'not-empty') return raw.trim().length > 0;
                  if (op === 'equals') return cell === needle;
                  if (op === 'starts-with') return cell.startsWith(needle);
                  if (op === 'gt') return Number(raw) > numNeedle;
                  if (op === 'lt') return Number(raw) < numNeedle;
                  return cell.includes(needle);
                }),
              ];
              break;
            }
            case 'csv-columns': {
              const wanted = String(o.columns || '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
              if (!wanted.length) throw new Error('Enter at least one comma-separated column name.');
              const indices = wanted.map((name) => {
                const idx = rows[0].indexOf(name);
                if (idx < 0) throw new Error(`Column "${name}" was not found in the CSV header.`);
                return idx;
              });
              rows = rows.map((r) => indices.map((idx) => r[idx] ?? ''));
              break;
            }
            case 'csv-summary': {
              const groupIdx = rows[0].indexOf(String(o.groupBy || ''));
              if (groupIdx < 0) throw new Error('Choose an existing Group By column name.');
              const valCol = String(o.valueColumn || '').trim();
              const valIdx = valCol ? rows[0].indexOf(valCol) : -1;
              if (valCol && valIdx < 0)
                throw new Error(`Value column "${valCol}" was not found in the CSV header.`);
              const buckets = new Map<string, { count: number; sum: number; min: number; max: number; numCount: number }>();
              for (const r of rows.slice(1)) {
                const key = (r[groupIdx] ?? '').trim() || '(Blank)';
                const entry = buckets.get(key) || { count: 0, sum: 0, min: Infinity, max: -Infinity, numCount: 0 };
                entry.count += 1;
                if (valIdx >= 0) {
                  const num = Number(String(r[valIdx] ?? '').replace(/[,$\s]/g, ''));
                  if (Number.isFinite(num)) {
                    entry.sum += num;
                    entry.min = Math.min(entry.min, num);
                    entry.max = Math.max(entry.max, num);
                    entry.numCount += 1;
                  }
                }
                buckets.set(key, entry);
              }
              const summaryRows: string[][] =
                valIdx >= 0
                  ? [[rows[0][groupIdx], 'Count', `Sum (${valCol})`, `Average (${valCol})`, `Min (${valCol})`, `Max (${valCol})`]]
                  : [[rows[0][groupIdx], 'Count']];
              for (const [key, b] of buckets.entries()) {
                if (valIdx >= 0) {
                  const avg = b.numCount ? b.sum / b.numCount : 0;
                  summaryRows.push([
                    key,
                    String(b.count),
                    b.sum.toFixed(2),
                    avg.toFixed(2),
                    b.numCount ? b.min.toFixed(2) : '0.00',
                    b.numCount ? b.max.toFixed(2) : '0.00',
                  ]);
                } else {
                  summaryRows.push([key, String(b.count)]);
                }
              }
              rows = summaryRows;
              break;
            }
            case 'csv-merge':
              if (merged && JSON.stringify(merged[0]) !== JSON.stringify(rows[0]))
                throw new Error('CSV headers must match exactly before merging.');
              merged = merged ? [...merged, ...rows.slice(1)] : rows;
              continue;
            default:
              throw new Error('Unknown data operation.');
          }
          text = serializeCSV(rows, delimiter, safe);
          ext = delimiter === '\t' ? 'tsv' : 'csv';
          mime = delimiter === '\t' ? 'text/tab-separated-values' : 'text/csv';
        }
      }
    }
    out.push({
      name: outputName(f.name, operation, ext),
      bytes: encode(text),
      mime,
      summary: text.slice(0, 50000),
    });
  }
  if (merged)
    out.push({
      name: 'merged.csv',
      bytes: encode(serializeCSV(merged, delimiter, safe)),
      mime: 'text/csv',
    });
  return out;
}
