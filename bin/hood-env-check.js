#!/usr/bin/env node
import { checkFiles } from '../src/check.js';

const HELP = `Hood Env Check

Uso: node bin/hood-env-check.js [opções]

  --example ARQUIVO  Referência (padrão: .env.example)
  --env ARQUIVO      Ambiente a conferir (padrão: .env)
  --strict           Falhar também com variáveis extras
  --json             Relatório JSON para scripts e pipelines
  --allow-empty LISTA Permitir valores vazios nos nomes separados por vírgula
  --help             Mostrar esta ajuda
  --version          Mostrar versão

Saída: 0 = conferido; 1 = divergência; 2 = erro de leitura, sintaxe ou uso.
Os arquivos são somente lidos. Nenhum valor é impresso ou executado.`;

function options(args) {
  const result = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--allow-empty') {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Falta a lista de variáveis. Use --help.');
      result.allowEmpty = [...(result.allowEmpty || []), ...args[++i].split(',').map((key) => key.trim())];
      continue;
    }
    if (arg === '--json') { result.json = true; continue; }
    if (arg === '--strict') { result.strict = true; continue; }
    if (arg === '--env' || arg === '--example') {
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error('Falta o caminho do arquivo. Use --help.');
      result[arg.slice(2)] = args[++i];
      continue;
    }
    throw new Error('Argumento não reconhecido. Use --help.');
  }
  return result;
}

function report(result) {
  const lines = [`Hood Env Check — ${result.expectedCount} variáveis na referência`];
  if (result.missing.length) lines.push(`Faltando: ${result.missing.join(', ')}`);
  if (result.empty.length) lines.push(`Vazias: ${result.empty.join(', ')}`);
  if (result.allowedEmpty.length) lines.push(`Vazias permitidas: ${result.allowedEmpty.join(', ')}`);
  if (result.extra.length) lines.push(`Extras: ${result.extra.join(', ')}`);
  for (const [source, label] of [['example', 'referência'], ['env', 'ambiente']]) {
    for (const duplicate of result.duplicates[source]) lines.push(`Duplicada na ${label}: ${duplicate.key} (linha ${duplicate.line})`);
    if (result.syntax[source].length) lines.push(`Sintaxe inválida na ${label}: linhas ${result.syntax[source].join(', ')}`);
  }
  if (!result.expectedCount) lines.push('A referência não contém variáveis válidas.');
  lines.push(result.ok ? 'OK — nenhuma pendência.' : 'Confira as pendências antes do deploy.');
  return lines.join('\n');
}

try {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') console.log(HELP);
  else if (args.length === 1 && args[0] === '--version') console.log('0.3.0');
  else {
    const { json, ...config } = options(args);
    const result = await checkFiles(config);
    console.log(json ? JSON.stringify({ schemaVersion: 1, ...result }) : report(result));
    process.exitCode = result.exitCode;
  }
} catch (error) {
  if (process.argv.slice(2).includes('--json')) {
    console.log(JSON.stringify({ schemaVersion: 1, ok: false, exitCode: 2, error: error.message }));
  } else {
    console.error(error.message);
  }
  process.exitCode = 2;
}
