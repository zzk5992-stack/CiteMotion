import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { join, extname, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import pkg from '../../package.json' with { type: 'json' };
import { arxivId, storySchema } from '../core/story.ts';
import { maxBytes, checkPdf } from '../core/extract.ts';
import { planSchema } from '../core/planner.ts';
import { connectionSchema, destination } from '../core/providers.ts';
import { rewriteSchema } from '../core/rewrite.ts';
import { availability, generate, review, rewrite, testConnection } from './providers.ts';
import { PublicError, transport } from './transport.ts';
import { speechRequest } from '../core/speech.ts';
import { apiNarration } from './remote-speech.ts';
import { speak, speechSchema } from './speech.ts';
import { root } from './bridge.ts';

const job = { connection: connectionSchema, approvedDestination: z.string().min(1).max(360) };
const task = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('test'), ...job }),
  z.strictObject({ action: z.literal('generate'), ...job, plan: planSchema }),
  z.strictObject({ action: z.literal('rewrite'), ...job, input: rewriteSchema }),
  z.strictObject({ action: z.literal('review'), ...job, story: storySchema }),
  z.strictObject({
    action: z.literal('speech'),
    data: speechRequest,
    approvedDestination: z.string().min(1).max(360),
  }),
  z.strictObject({ action: z.literal('voice'), data: speechSchema }),
  z.strictObject({ action: z.literal('arxiv'), id: arxivId }),
]);
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.bcmap': 'application/octet-stream',
  '.txt': 'text/plain; charset=utf-8',
  '.ttf': 'font/ttf',
  '.pfb': 'application/octet-stream',
  '.wasm': 'application/wasm',
};
function finish(res: ServerResponse, status: number, body: unknown) {
  if (res.destroyed || res.headersSent) return;
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}
async function serveFile(req: IncomingMessage, res: ServerResponse, url: URL, base: string) {
  // Only opaque bundled assets. Source code, credentials, model files and user papers live outside dist.
  const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!/^[\w/-]+(?:[.][\w-]+)*$/.test(path) || path.includes('..') || path.includes('//'))
    return finish(res, 404, { error: 'Missing file' });
  const type = mime[extname(path)];
  if (!type) return finish(res, 404, { error: 'Missing file' });
  const file = await realpath(join(base, path)).catch(() => null);
  if (!file || !file.startsWith(base + sep)) return finish(res, 404, { error: 'Missing file' });
  const info = await stat(file);
  if (!info.isFile()) return finish(res, 404, { error: 'Missing file' });
  const size = info.size;
  let start = 0,
    end = size - 1,
    status = 200;
  const range = req.headers.range;
  if (range) {
    const parts = /^bytes=(\d{1,12})-(\d{1,12})?$/.exec(range);
    if (!parts || Number(parts[1]) >= size || (parts[2] && Number(parts[2]) < Number(parts[1]))) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size });
      res.end();
      return;
    }
    start = Number(parts[1]);
    end = parts[2] ? Math.min(end, Number(parts[2])) : end;
    status = 206;
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  }
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD' || size === 0) {
    res.end();
    return;
  }
  await pipeline(createReadStream(file, { start, end }), res);
}
async function bodyOf(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 256 * 1024) throw new PublicError('Request too large. / 请求过大。');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new PublicError('Invalid JSON. / 请求格式无效。');
  }
}
let lastFetch = 0;
export async function arxivPdf(id: string, signal?: AbortSignal) {
  if (!arxivId.safeParse(id).success) throw new PublicError('Invalid arXiv ID.');
  if (Date.now() - lastFetch < 3500)
    throw new PublicError('Wait four seconds before another arXiv request. / 请稍等 4 秒再请求 arXiv。');
  lastFetch = Date.now();
  const response = await transport({
    url: new URL('https://arxiv.org/pdf/' + id),
    method: 'GET',
    headers: {
      Accept: 'application/pdf',
      'User-Agent': `CiteMotion/${pkg.version} (+https://github.com/zzk5992-stack/CiteMotion)`,
    },
    signal,
    limit: maxBytes,
  });
  if (response.status !== 200)
    throw new PublicError(
      'arXiv HTTP ' + response.status + '. Download the PDF and open it here. / 请手动下载 PDF 后导入。',
    );
  try {
    checkPdf(response.body);
  } catch {
    throw new PublicError('arXiv did not return a PDF. / arXiv 没有返回有效 PDF。');
  }
  return response.body;
}

export async function serve(port = 7860, folder = join(root, 'dist')) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid port');
  const base = await realpath(folder).catch(() => {
    throw new Error('Build the studio with npm run build first.');
  });
  const token = randomBytes(32).toString('base64url');
  let host = '',
    origin = '',
    busy = false;
  const server = createServer({ requestTimeout: 20000, headersTimeout: 10000 }, async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; img-src 'self' blob: data:; connect-src 'self' blob:; worker-src 'self' blob:; form-action 'none'",
    );
    try {
      if (
        !host ||
        req.headers.host !== host ||
        !req.url?.startsWith('/') ||
        req.url.startsWith('//') ||
        req.url.includes('\\') ||
        (req.headers.origin && req.headers.origin !== origin)
      )
        return finish(res, 403, { error: 'Use the exact local Studio URL.' });
      const url = new URL(req.url, origin);
      if (!url.pathname.startsWith('/api/')) {
        if (!['HEAD', 'GET'].includes(req.method ?? '')) return finish(res, 405, { error: 'Use GET' });
        return await serveFile(req, res, url, base);
      }
      const site = req.headers['sec-fetch-site'];
      if (site && site !== 'same-origin') return finish(res, 403, { error: 'Local session required' });
      if (
        req.method === 'GET' &&
        url.pathname === '/api/session' &&
        req.headers['x-citemotion'] === 'session'
      )
        return finish(res, 200, { token, available: availability() });
      if (
        req.method !== 'POST' ||
        req.headers.origin !== origin ||
        req.headers['x-citemotion'] !== token ||
        !/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')
      )
        return finish(res, 403, { error: 'Reload Studio. / 请刷新本地工作台。' });
      const valid = task.safeParse(await bodyOf(req));
      if (!valid.success || url.pathname !== '/api/' + valid.data.action)
        return finish(res, 400, {
          error: 'Check the input and model settings. / 请核对输入和模型设置。',
        });
      const data = valid.data;
      if ('connection' in data && destination(data.connection) !== data.approvedDestination)
        return finish(res, 400, { error: 'Destination changed. / 请重新确认服务地址。' });
      if (data.action === 'speech' && data.approvedDestination !== data.data.config.base)
        return finish(res, 400, { error: 'Destination changed.' });
      if (busy) return finish(res, 409, { error: 'Another job is running. / 上一个任务仍在运行。' });
      const jobController = new AbortController(),
        signal = jobController.signal;
      res.once('close', () => {
        if (!res.writableEnded) jobController.abort();
      });
      busy = true;
      try {
        switch (data.action) {
          case 'arxiv': {
            const pdf = await arxivPdf(data.id, signal);
            if (!res.destroyed) {
              res.writeHead(200, {
                'Content-Type': 'application/pdf',
                'Content-Length': pdf.length,
                'Cache-Control': 'no-store',
                'Content-Disposition': 'attachment; filename="paper.pdf"',
              });
              res.end(pdf);
            }
            break;
          }
          case 'speech':
            return finish(res, 200, await apiNarration(data.data, { signal }));
          case 'voice':
            return finish(res, 200, await speak(data.data, signal));
          case 'test':
            return finish(res, 200, await testConnection(data.connection, { signal }));
          case 'generate':
            return finish(res, 200, await generate(data.connection, data.plan, { signal }));
          case 'rewrite':
            return finish(res, 200, await rewrite(data.connection, data.input, { signal }));
          case 'review':
            return finish(res, 200, await review(data.connection, data.story, { signal }));
        }
      } finally {
        busy = false;
      }
    } catch (error) {
      if (!res.destroyed && !res.headersSent)
        finish(res, error instanceof PublicError ? 422 : 500, {
          error: error instanceof PublicError ? error.message : 'Task failed. / 操作失败。',
        });
    }
  });
  await new Promise<void>((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => {
      const a = server.address();
      if (!a || typeof a === 'string') return fail(new Error('Missing loopback address'));
      host = '127.0.0.1:' + a.port;
      origin = 'http://' + host;
      ok();
    });
  });
  return { server, origin };
}
