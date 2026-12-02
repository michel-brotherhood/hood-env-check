import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseEnvKeys } from '../src/parser.js';
import { checkFiles, compareEnv } from '../src/check.js';

const cli = fileURLToPath(new URL('../bin/hood-env-check.js', import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

test('confere nomes sem devolver os valores', () => {
  const result = compareEnv('TOKEN=\nPORT=3000', 'TOKEN=nao-imprimir-123\nPORT=8080');
  assert.equal(result.ok, true);
  assert.equal(result.exitCode, 0);
  assert.equal(JSON.stringify(result).includes('nao-imprimir-123'), false);
});

test('chave faltando é diferente de chave vazia', () => {
  const result = compareEnv('A=\nB=\nC=', 'A=ok\nB=');
  assert.deepEqual(result.missing, ['C']);
  assert.deepEqual(result.empty, ['B']);
  assert.equal(result.exitCode, 1);
});

for (const value of ['', ' ', '# comentário', '""', "''"]) {
  test(`detecta valor vazio: ${JSON.stringify(value)}`, () => {
    assert.deepEqual(compareEnv('A=', `A=${value}`).empty, ['A']);
  });
}

for (const value of ['0', 'false', '" "', "' '", 'null']) {
  test(`não confunde valor preenchido com vazio: ${JSON.stringify(value)}`, () => {
    assert.equal(compareEnv('A=', `A=${value}`).ok, true);
  });
}

test('extras são aviso por padrão e falha no modo estrito', () => {
  assert.equal(compareEnv('A=', 'A=1\nLOCAL=2').ok, true);
  const result = compareEnv('A=', 'A=1\nLOCAL=2', { strict: true });
  assert.deepEqual(result.extra, ['LOCAL']);
  assert.equal(result.exitCode, 1);
});

test('BOM, CRLF, comentários e export são aceitos', () => {
  const result = compareEnv('\uFEFF# exemplo\r\nexport A =\r\nB=', 'export A = "a#b" # nota\r\nB = valor # nota');
  assert.equal(result.ok, true);
});

test('valores multilinha não viram variáveis extras', () => {
  const result = compareEnv('CERT=', 'CERT="primeira linha\nFAKE=valor\núltima linha" # nota');
  assert.equal(result.ok, true);
  assert.deepEqual(result.extra, []);
});

test('aspas escapadas duplas não encerram o valor', () => {
  const parsed = parseEnvKeys('A="a\\"b"\nB=1');
  assert.deepEqual([...parsed.variables.keys()], ['A', 'B']);
  assert.deepEqual(parsed.invalidLines, []);
});

test('barra invertida não escapa uma aspa simples', () => {
  const result = compareEnv('A=', "A='a\\' # nota");
  assert.equal(result.ok, true);
});

test('duplicatas nos dois arquivos são relatadas com a linha correta', () => {
  const result = compareEnv('A=\nA=', 'A=primeiro\nA=segundo');
  assert.deepEqual(result.duplicates.example, [{ key: 'A', line: 2 }]);
  assert.deepEqual(result.duplicates.env, [{ key: 'A', line: 2 }]);
  assert.equal(result.exitCode, 1);
});

test('a linha de duplicata depois de um valor multilinha é a linha física', () => {
  const parsed = parseEnvKeys('A="um\ndois"\nA=outro');
  assert.equal(parsed.duplicates[0].line, 3);
});

for (const line of ['INVALIDO', '1A=valor', 'A-B=valor', 'A="valor" texto', 'A="sem fechar']) {
  test(`sintaxe inválida não vira sucesso: ${JSON.stringify(line)}`, () => {
    const result = compareEnv('A=', line);
    assert.equal(result.exitCode, 2);
    assert.deepEqual(result.syntax.env, [1]);
  });
}

test('referência vazia não produz falso positivo', () => {
  assert.equal(compareEnv('# nenhum nome', 'A=ok').exitCode, 2);
});

test('nomes respeitam maiúsculas e minúsculas', () => {
  const result = compareEnv('TOKEN=', 'token=ok');
  assert.deepEqual(result.missing, ['TOKEN']);
  assert.deepEqual(result.extra, ['token']);
});

test('não expande comandos, interpolação ou variáveis do processo', () => {
  const result = compareEnv('A=\nB=', 'A=$(comando-que-nao-existe)\nB=${SEGREDO}');
  assert.equal(result.ok, true);
});

test('CLI: código 0, saída sem segredos e arquivos intactos', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hood-env-'));
  try {
    const example = join(dir, 'referencia com espacos');
    const env = join(dir, 'ambiente com espacos');
    const source = 'TOKEN=nao-vazar-abcdef\nPORT=8080\n';
    await writeFile(example, 'TOKEN=\nPORT=');
    await writeFile(env, source);
    const result = run('--example', example, '--env', env);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /OK/);
    assert.equal((result.stdout + result.stderr).includes('nao-vazar-abcdef'), false);
    assert.equal(await readFile(env, 'utf8'), source);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('CLI: divergência retorna 1 e sintaxe inválida retorna 2', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hood-env-'));
  try {
    const example = join(dir, 'example');
    const env = join(dir, 'env');
    await writeFile(example, 'A='); await writeFile(env, 'B=valor');
    assert.equal(run('--example', example, '--env', env).status, 1);
    await writeFile(env, 'A="valor-secreto-sem-fechar');
    const result = run('--example', example, '--env', env);
    assert.equal(result.status, 2);
    assert.equal(result.stdout.includes('valor-secreto'), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('erro de leitura não expõe caminhos fornecidos pelo usuário', async () => {
  await assert.rejects(checkFiles({ example: '/caminho-inexistente-nao-exibir', env: '/outro-inexistente' }), (error) => {
    assert.match(error.message, /ENOENT/);
    assert.equal(error.message.includes('caminho-inexistente'), false);
    return true;
  });
});

test('arquivos acima de 2 MiB são rejeitados sem ecoar conteúdo', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hood-env-'));
  try {
    const path = join(dir, 'large');
    await writeFile(path, Buffer.alloc(2 * 1024 * 1024 + 1, 65));
    await assert.rejects(checkFiles({ example: path, env: path }), /arquivo inválido/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('help e version não dependem de arquivos .env', () => {
  assert.equal(run('--help').status, 0);
  assert.equal(run('--version').stdout.trim(), '0.3.0');
});

test('argumentos inválidos retornam 2 sem ecoar valores inesperados', () => {
  for (const args of [['--env'], ['--desconhecido-secreto'], ['--env', '--strict']]) {
    const result = run(...args);
    assert.equal(result.status, 2);
    assert.equal((result.stdout + result.stderr).includes('desconhecido-secreto'), false);
  }
});


test('JSON de sucesso é um documento válido, sem valores dos arquivos', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hood-env-json-'));
  try {
    const example = join(dir, 'example'); const env = join(dir, 'env');
    await writeFile(example, 'TOKEN='); await writeFile(env, 'TOKEN=valor-nao-publicar-123');
    const result = run('--json', '--example', example, '--env', env);
    assert.equal(result.status, 0);
    const report = JSON.parse(result.stdout);
    assert.equal(report.schemaVersion, 1); assert.equal(report.ok, true);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout.includes('valor-nao-publicar-123'), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('JSON de divergência preserva nomes, ordem e código de saída', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hood-env-json-'));
  try {
    const example = join(dir, 'example'); const env = join(dir, 'env');
    await writeFile(example, 'Z=\nA='); await writeFile(env, 'LOCAL=1');
    const result = run('--json', '--strict', '--example', example, '--env', env);
    const report = JSON.parse(result.stdout);
    assert.equal(result.status, 1); assert.equal(report.exitCode, 1);
    assert.deepEqual(report.missing, ['A', 'Z']); assert.deepEqual(report.extra, ['LOCAL']);
    assert.equal(result.stderr, '');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('erros de leitura e argumentos também produzem JSON sem mensagens cruas do sistema', () => {
  for (const args of [
    ['--json', '--example', '/nao-exibir-este-caminho', '--env', '/outro-inexistente'],
    ['--json', '--argumento-secreto'],
  ]) {
    const result = run(...args); const report = JSON.parse(result.stdout);
    assert.equal(result.status, 2); assert.equal(report.ok, false); assert.equal(report.schemaVersion, 1);
    assert.equal(result.stderr, '');
    assert.equal(result.stdout.includes('nao-exibir-este-caminho'), false);
    assert.equal(result.stdout.includes('argumento-secreto'), false);
  }
});
