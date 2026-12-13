import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, mkdir, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { serve } from '../src/local/server.ts';

test('loopback origin, per-process token, dist isolation, media ranges and explicit provider approval', async (t) => {
  const temp = await mkdtemp(join(tmpdir(), 'citemotion-'));
  const dir = join(temp, 'site');
  await mkdir(dir);
  await writeFile(join(dir, 'index.html'), '<title>Test</title>');
  await writeFile(join(dir, 'clip.mp3'), '12345678');
  await writeFile(join(temp, 'secret.txt'), 'withhold');
  if (process.platform !== 'win32') await symlink(join(temp, 'secret.txt'), join(dir, 'link.txt'));
  const { server, origin } = await serve(0, dir);
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await rm(temp, { recursive: true, force: true });
  });
  const get = (path: string, headers: Record<string, string> = {}) => fetch(origin + path, { headers });
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('access-control-allow-origin'), null);
  assert.match(home.headers.get('content-security-policy')!, /frame-ancestors 'none'/);
  assert.equal((await get('/api/session')).status, 403);
  assert.equal(
    (await get('/api/session', { 'x-citemotion': 'session', origin: 'https://example.org' })).status,
    403,
  );
  const good = await get('/api/session', { 'x-citemotion': 'session' });
  const auth = await good.json();
  assert.ok(auth.token.length >= 40);
  assert.equal(good.headers.get('cache-control'), 'no-store');
  for (const file of [
    '/../secret.txt',
    '/link.txt',
    '/.env',
    '/.git/config',
    '/node_modules/test.js',
    '/x%2f%2e%2e%2fsecret.txt',
  ]) {
    assert.equal((await get(file)).status, 404);
  }
  const part = await get('/clip.mp3', { range: 'bytes=1-3' });
  assert.equal(part.status, 206);
  assert.equal(await part.text(), '234');
  assert.equal((await get('/clip.mp3', { range: 'bytes=9-' })).status, 416);
  const send = (data: unknown, token = auth.token, from = origin) =>
    fetch(origin + '/api/test', {
      method: 'POST',
      headers: { origin: from, 'x-citemotion': token, 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
  const body = {
    action: 'test',
    connection: { provider: 'mlx', model: 'local' },
    approvedDestination: 'other',
  };
  assert.equal((await send(body, 'bad')).status, 403);
  assert.equal((await send(body, auth.token, 'null')).status, 403);
  assert.equal((await send(body, auth.token, 'https://untrusted.invalid')).status, 403);
  assert.equal((await send(body)).status, 400);
  assert.equal((await send({ ...body, action: 'generate' })).status, 400);
  assert.equal(
    (
      await send({
        ...body,
        connection: { provider: 'compatible', base: 'http://localhost:25/v1', model: 'm' },
        approvedDestination: 'http://localhost:25/v1',
      })
    ).status,
    422,
  );
});
