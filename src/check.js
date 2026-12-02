import { open } from 'node:fs/promises';
import { parseEnvKeys } from './parser.js';

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const MAX_BYTES = 2 * 1024 * 1024;

async function readEnv(path, label) {
  let file;
  try {
    file = await open(path, 'r');
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_BYTES) {
      throw new Error('unsupported');
    }
    return await file.readFile('utf8');
  } catch (error) {
    // Não incluir error.message: algumas mensagens contêm dados fornecidos pelo usuário.
    const code = ['ENOENT', 'EACCES', 'EPERM'].includes(error.code) ? error.code : 'arquivo inválido';
    throw new Error(`Não foi possível ler ${label} (${code}).`);
  } finally {
    await file?.close();
  }
}

export function compareEnv(exampleText, envText, { strict = false, allowEmpty = [] } = {}) {
  if (!Array.isArray(allowEmpty) || allowEmpty.some((key) => typeof key !== 'string' || !NAME.test(key))) {
    throw new Error('A lista de variáveis que aceitam vazio contém um nome inválido.');
  }
  const example = parseEnvKeys(exampleText);
  const env = parseEnvKeys(envText);
  const expected = [...example.variables.keys()].sort();
  const optional = new Set(allowEmpty);
  if ([...optional].some((key) => !example.variables.has(key))) {
    throw new Error('A lista de variáveis que aceitam vazio contém nome ausente na referência.');
  }
  const missing = expected.filter((key) => !env.variables.has(key));
  const empty = expected.filter((key) => env.variables.get(key)?.empty && !optional.has(key));
  const allowedEmpty = expected.filter((key) => env.variables.get(key)?.empty && optional.has(key));
  const extra = [...env.variables.keys()].filter((key) => !example.variables.has(key)).sort();
  const syntax = {
    example: example.invalidLines,
    env: env.invalidLines,
  };
  const duplicates = { example: example.duplicates, env: env.duplicates };
  const invalid = syntax.example.length > 0 || syntax.env.length > 0 || expected.length === 0;
  const mismatch = missing.length > 0 || empty.length > 0 || duplicates.example.length > 0 || duplicates.env.length > 0 || (strict && extra.length > 0);
  return {
    ok: !invalid && !mismatch,
    exitCode: invalid ? 2 : mismatch ? 1 : 0,
    expectedCount: expected.length,
    missing, empty, allowedEmpty, extra, duplicates, syntax,
  };
}

export async function checkFiles({ example = '.env.example', env = '.env', strict = false, allowEmpty = [] } = {}) {
  const [reference, actual] = await Promise.all([
    readEnv(example, 'o arquivo de referência'),
    readEnv(env, 'o arquivo de ambiente'),
  ]);
  return compareEnv(reference, actual, { strict, allowEmpty });
}
