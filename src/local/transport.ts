import { lookup } from 'node:dns/promises';
import { request as http } from 'node:http';
import { request as https } from 'node:https';
import ipaddr from 'ipaddr.js';

export class PublicError extends Error {}

/** Never accept a URL from paper text. This guard applies to the user's model base URL. */
export function checkedBase(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new PublicError('Enter the API base URL. / 请填写 API 根地址。');
  }
  const local = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  if (
    !/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[\w./~-]*)?$/i.test(raw) ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    url.pathname.includes('//') ||
    /\/(?:chat\/completions|responses|messages|audio\/speech)\/?$/i.test(url.pathname) ||
    raw.includes('..') ||
    url.href.replace(/\/+$/, '') !== raw.replace(/\/+$/, '')
  ) {
    throw new PublicError(
      'Use a plain base URL without credentials, query or method path. / 仅填写根地址，去掉凭据、查询和操作路径。',
    );
  }
  if (local) {
    if (
      url.protocol !== 'http:' ||
      Number(url.port) < 1024 ||
      !url.port ||
      !/^\/(?:v1\/?)?$/.test(url.pathname)
    ) {
      throw new PublicError(
        'Local endpoints use http://127.0.0.1:PORT/v1 (port ≥1024). / 本地地址请使用回环地址和非特权端口。',
      );
    }
  } else if (
    url.protocol !== 'https:' ||
    !url.hostname.includes('.') ||
    url.hostname.endsWith('.local') ||
    (ipaddr.isValid(url.hostname) && !routable(url.hostname))
  ) {
    throw new PublicError(
      'Remote endpoints require a public HTTPS address. / 外部模型必须使用公网 HTTPS 地址。',
    );
  }
  return url;
}
export function routable(address: string) {
  if (!ipaddr.isValid(address)) return false;
  const addr = ipaddr.parse(address);
  if (addr.range() !== 'unicast') return false;
  if (addr.kind() === 'ipv6')
    return (addr as ipaddr.IPv6).match(ipaddr.parse('2000::') as ipaddr.IPv6, 3);
  return true;
}
export type Call = {
  url: URL;
  method: 'POST' | 'GET';
  headers: Record<string, string>;
  body?: string;
  limit?: number;
  signal?: AbortSignal;
};
export type Transport = (call: Call) => Promise<{ status: number; body: Buffer; mime?: string }>;
/** Validate the actual DNS answer and pin it to this connection. No redirects or retries. */
export const transport: Transport = async ({
  url,
  method,
  headers,
  body,
  limit = 1024 * 1024,
  signal,
}) => {
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  const results = local
    ? [{ address: '127.0.0.1', family: 4 }]
    : await lookup(url.hostname, { all: true, verbatim: true }).catch(() => {
        throw new PublicError('Host lookup failed. / 主机名解析失败。');
      });
  if (!results.length || (!local && results.some((x) => !routable(x.address))))
    throw new PublicError('Non-public endpoint blocked. / 已拒绝非公网地址。');
  const target = results.find((x) => x.family === 4) ?? results[0];
  if (!local && url.protocol !== 'https:') throw new PublicError('HTTPS required.');
  const cancel = AbortSignal.timeout(150000);
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http)(
      {
        method,
        hostname: target.address,
        port: url.port || undefined,
        path: url.pathname,
        agent: false,
        servername: ipaddr.isValid(url.hostname) ? undefined : url.hostname,
        signal: signal ? AbortSignal.any([signal, cancel]) : cancel,
        headers: {
          ...headers,
          Host: url.host,
          'Accept-Encoding': 'identity',
          ...(body ? { 'Content-Length': Buffer.byteLength(body) } : {}),
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status >= 300) {
          res.destroy();
          resolve({ status, body: Buffer.alloc(0) });
          return;
        }
        const parts: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > limit) {
            reject(new PublicError('Response too large. / 返回体超出限制。'));
            res.destroy();
            return;
          }
          parts.push(chunk);
        });
        res.on('end', () =>
          resolve({ status, body: Buffer.concat(parts), mime: res.headers['content-type'] }),
        );
        res.on('error', () => reject(new PublicError('Incomplete response. / 返回中断。')));
      },
    );
    req.on('error', () =>
      reject(
        new PublicError(
          cancel.aborted
            ? 'Timed out. / 请求超时。'
            : 'Connection failed or cancelled. / 连接失败或请求已取消。',
        ),
      ),
    );
    req.end(body);
  });
};
