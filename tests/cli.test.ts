import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';

const project = 'examples/en/social.json';
const cli = (...args: string[]) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'src/local/cli.ts', ...args], {
    encoding: 'utf8',
    timeout: 20000,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      SYSTEMROOT: process.env.SYSTEMROOT,
      FFMPEG: join(tmpdir(), 'citemotion-missing-ffmpeg-test'),
    },
  });
test('CLI preview and scene selection cannot accidentally request a full draft', () => {
  const ok = cli('rewrite', project, '--scene', '2', '--prompt');
  assert.equal(ok.status, 0, ok.stderr);
  const prompt = JSON.parse(ok.stdout);
  assert.deepEqual(Object.keys(JSON.parse(prompt.user)).sort(), [
    'excerpt',
    'illustration',
    'lang',
    'mode',
  ]);
  const shorten = cli('rewrite', project, '--scene', '2', '--mode', 'shorten', '--prompt');
  assert.equal(shorten.status, 0, shorten.stderr);
  assert.ok(JSON.parse(JSON.parse(shorten.stdout).user).current.narration);
  assert.equal(cli('rewrite', project, '--scene', '7', '--prompt').status, 1);
  assert.equal(cli('draft', project, '--scene', '2', '--prompt').status, 1);
  assert.equal(cli('rewrite', project, '--scene', '1', '--provider', 'mlx').status, 1);
  const noPreview = cli('test', '--send', '--prompt', '--provider', 'openai', '--model', 'test');
  assert.equal(noPreview.status, 1);
  assert.match(noPreview.stderr, /Use --prompt/);
});
test('refuse conflicting output paths and missing encoders before voice or text jobs', async (t) => {
  const dest = await mkdtemp(join(tmpdir(), 'citemotion-cli-'));
  t.after(() => rm(dest, { recursive: true, force: true }));
  const exists = join(dest, 'already.json'),
    movie = join(dest, 'movie.mp4');
  await writeFile(exists, 'unchanged');
  const text = cli(
    'rewrite',
    project,
    '--scene',
    '1',
    '--provider',
    'openai',
    '--model',
    'test',
    '--send',
    '--out',
    exists,
  );
  assert.equal(text.status, 1);
  assert.match(text.stderr, /already exists/);
  assert.equal(await readFile(exists, 'utf8'), 'unchanged');
  const conflict = cli('render', project, '--voice', 'none', '--out', movie, '--timed', movie);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /distinct/);
  const missing = cli('render', project, '--voice', 'local', '--out', movie);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /FFmpeg/);
});
