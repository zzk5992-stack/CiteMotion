import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PublicError } from './transport.ts';
export const root = fileURLToPath(new URL('../../', import.meta.url));
const modelPath = () => resolve(process.env.CITEMOTION_MODELS || join(root, '.models'));
const pythonPath = () =>
  process.env.CITEMOTION_PYTHON ||
  join(root, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
export function installed(which: 'voice' | 'mlx') {
  const member = which === 'mlx' ? 'qwen9/config.json' : 'kokoro-multi-lang-v1_1/model.onnx';
  return (
    existsSync(pythonPath()) &&
    existsSync(join(modelPath(), member)) &&
    (which !== 'mlx' || (process.platform === 'darwin' && process.arch === 'arm64'))
  );
}
/** A fixed, isolated helper reads the job on stdin. No provider secrets in its environment. */
export function python(which: 'voice' | 'mlx', data: unknown, signal?: AbortSignal) {
  if (!installed(which))
    throw new PublicError(
      'Optional local model is not installed. / 未安装可选本机模型，请查看安装说明。',
    );
  const env: Record<string, string> = {
    CITEMOTION_MODELS: modelPath(),
    HF_HUB_OFFLINE: '1',
    HF_HUB_DISABLE_TELEMETRY: '1',
    TOKENIZERS_PARALLELISM: 'false',
    PYTHONUTF8: '1',
  };
  for (const name of [
    'PATH',
    'HOME',
    'TMPDIR',
    'TEMP',
    'TMP',
    'SYSTEMROOT',
    'LANG',
    'LC_ALL',
    'USERPROFILE',
  ])
    if (process.env[name]) env[name] = process.env[name]!;
  return new Promise<Buffer>((resolve, reject) => {
    const timeout = AbortSignal.timeout(300000);
    const proc = spawn(pythonPath(), ['-I', join(root, 'python/bridge.py'), which], {
      env,
      cwd: root,
      stdio: ['pipe', 'pipe', 'ignore'],
      signal: signal ? AbortSignal.any([timeout, signal]) : timeout,
    });
    const chunks: Buffer[] = [];
    let size = 0;
    proc.stdout.on('data', (b: Buffer) => {
      size += b.length;
      if (size > 19_000_000) {
        proc.kill();
        return;
      }
      chunks.push(b);
    });
    const fail = () =>
      reject(
        new PublicError(
          'Local model failed or timed out. Check the optional dependencies. / 本地模型未完成，请检查可选依赖或输入长度。',
        ),
      );
    proc.once('error', fail);
    proc.stdin.on('error', fail);
    proc.once('close', (code) =>
      code === 0 && size > 0 && size <= 19_000_000 ? resolve(Buffer.concat(chunks)) : fail(),
    );
    proc.stdin.end(JSON.stringify(data));
  });
}
