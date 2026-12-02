import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { compareEnv } from '../src/check.js';

test('somente os nomes explicitamente permitidos aceitam vazio', () => {
  const report = compareEnv('TOKEN=\nSMTP=', 'TOKEN=\nSMTP=', { allowEmpty: ['SMTP'] });
  assert.equal(report.exitCode, 1);
  assert.deepEqual(report.empty, ['TOKEN']);
  assert.deepEqual(report.allowedEmpty, ['SMTP']);
});

test('permitir vazio não dispensa a presença da variável', () => {
  const report = compareEnv('SMTP=', '', { allowEmpty: ['SMTP'] });
  assert.equal(report.exitCode, 1);
  assert.deepEqual(report.missing, ['SMTP']);
  assert.deepEqual(report.allowedEmpty, []);
});

test('variável permitida preenchida não é relatada como vazia', () => {
  const report = compareEnv('SMTP=', 'SMTP=localhost', { allowEmpty: ['SMTP'] });
  assert.equal(report.ok, true);
  assert.deepEqual(report.allowedEmpty, []);
});

test('duplicatas continuam falhando mesmo com vazio permitido', () => {
  const report = compareEnv('SMTP=', 'SMTP=\nSMTP=', { allowEmpty: ['SMTP'] });
  assert.equal(report.exitCode, 1);
  assert.equal(report.duplicates.env.length, 1);
});

test('sintaxe inválida não é dispensada pela exceção', () => {
  assert.equal(compareEnv('SMTP=', 'SMTP="aberto', { allowEmpty: ['SMTP'] }).exitCode, 2);
});

test('extras no modo estrito continuam falhando', () => {
  const report = compareEnv('SMTP=', 'SMTP=\nEXTRA=1', { strict: true, allowEmpty: ['SMTP'] });
  assert.equal(report.exitCode, 1);
  assert.deepEqual(report.extra, ['EXTRA']);
});

test('erro de digitação e diferença de caixa não são ignorados', () => {
  for (const allowEmpty of [['SMPT'], ['smtp']]) {
    assert.throws(() => compareEnv('SMTP=', 'SMTP=', { allowEmpty }), /ausente na referência/);
  }
});

test('API rejeita lista malformada sem ecoar a entrada', () => {
  for (const allowEmpty of ['SMTP', [null], ['SECRET=valor-nao-ecoar'], ['']]) {
    assert.throws(() => compareEnv('SMTP=', 'SMTP=', { allowEmpty }), (error) => {
      assert.equal(error.message.includes('valor-nao-ecoar'), false);
      return true;
    });
  }
});

test('CLI aceita lista, espaços e repetição da opção nos dois formatos de saída', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hood-optional-'));
  try {
    const example = join(dir, 'example'); const env = join(dir, 'env');
    await writeFile(example, 'A=\nB=\nC='); await writeFile(env, 'A=\nB=\nC=valor-nao-imprimir');
    const cli = fileURLToPath(new URL('../bin/hood-env-check.js', import.meta.url));
    const base = [cli, '--example', example, '--env', env, '--allow-empty', ' A, B ', '--allow-empty', 'A'];
    const human = spawnSync(process.execPath, base, { encoding: 'utf8' });
    assert.equal(human.status, 0, human.stderr);
    assert.match(human.stdout, /Vazias permitidas: A, B/);
    const json = spawnSync(process.execPath, [...base, '--json'], { encoding: 'utf8' });
    assert.equal(json.status, 0);
    assert.deepEqual(JSON.parse(json.stdout).allowedEmpty, ['A', 'B']);
    assert.equal(json.stdout.includes('valor-nao-imprimir'), false);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('CLI rejeita lista ausente ou malformada com saída JSON válida', () => {
  const cli = fileURLToPath(new URL('../bin/hood-env-check.js', import.meta.url));
  for (const args of [['--allow-empty'], ['--allow-empty', '--strict']]) {
    const result = spawnSync(process.execPath, [cli, '--json', ...args], { encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.equal(JSON.parse(result.stdout).exitCode, 2);
  }
});
