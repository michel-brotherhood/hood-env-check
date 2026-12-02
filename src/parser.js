// Só os nomes e o estado vazio são retidos. Valores não entram nos relatórios.
const ASSIGNMENT = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

function closingQuote(value, quote, from = 0) {
  for (let i = from; i < value.length; i++) {
    if (value[i] !== quote) continue;
    if (quote === '"') {
      let slashes = 0;
      for (let j = i - 1; j >= 0 && value[j] === '\\'; j--) slashes++;
      if (slashes % 2) continue;
    }
    return i;
  }
  return -1;
}

export function parseEnvKeys(source) {
  const variables = new Map();
  const duplicates = [];
  const invalidLines = [];
  const lines = source.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  for (let index = 0; index < lines.length; index++) {
    const lineNumber = index + 1;
    const line = lines[index].trim();
    if (!line || line.startsWith('#')) continue;
    const match = ASSIGNMENT.exec(line);
    if (!match) { invalidLines.push(lineNumber); continue; }
    const [, key, initial] = match;
    let value = initial;
    let empty;
    if (value.startsWith('"') || value.startsWith("'")) {
      const quote = value[0];
      value = value.slice(1);
      let end = closingQuote(value, quote);
      while (end === -1 && index + 1 < lines.length) {
        const scanned = value.length;
        value += '\n' + lines[++index];
        end = closingQuote(value, quote, scanned);
      }
      if (end === -1) { invalidLines.push(lineNumber); break; }
      const tail = value.slice(end + 1).trim();
      if (tail && !tail.startsWith('#')) { invalidLines.push(lineNumber); continue; }
      empty = end === 0;
    } else {
      empty = value.split('#', 1)[0].trim().length === 0;
    }
    if (variables.has(key)) duplicates.push({ key, line: lineNumber });
    variables.set(key, { line: lineNumber, empty });
  }
  return { variables, duplicates, invalidLines };
}
