import { z } from 'zod';
import {
  connectionSchema,
  providers,
  providerIds,
  destination,
  endpoint,
  type Availability,
  type Connection,
  type Format,
} from '../core/providers.ts';
import {
  screenReview,
  compilePlan,
  makePrompt,
  modelObject,
  reviewPrompt,
  reviewSchema,
  type ModelUse,
  type Prompt,
  type RequestPlan,
  type ReviewResult,
} from '../core/planner.ts';
import {
  rewritePrompt,
  wordingSchema,
  type RewriteRequest,
  type RewriteResult,
} from '../core/rewrite.ts';
import type { Story } from '../core/story.ts';
import { installed, python } from './bridge.ts';
import { checkedBase, PublicError, transport, type Transport } from './transport.ts';

export function availability(): Availability {
  const base = process.env.CITEMOTION_BASE_URL?.replace(/\/+$/, '');
  let compatibleBase: string | undefined;
  if (base) {
    try {
      checkedBase(base);
      compatibleBase = base;
    } catch {
      /* Do not reveal malformed settings. */
    }
  }
  return {
    keys: providerIds.filter((id) => {
      const variable = providers[id].keyVar;
      return !!(variable && process.env[variable] && (id !== 'compatible' || compatibleBase));
    }),
    compatibleBase,
    voice: installed('voice'),
    mlx: installed('mlx'),
    arxiv: true,
  };
}
function secret(c: Connection) {
  const name = providers[c.provider].keyVar;
  // A user-entered address can never receive a key configured for another endpoint.
  const sameBase =
    c.provider !== 'compatible' ||
    destination(c) === process.env.CITEMOTION_BASE_URL?.replace(/\/+$/, '');
  const token = c.key || (name && sameBase ? process.env[name] : '') || '';
  if (!token && !['mlx', 'ollama', 'compatible'].includes(c.provider))
    throw new PublicError('Set a key for the selected provider. / 所选模型需要 API 密钥。');
  if (token && !/^[!-~]{1,1024}$/.test(token))
    throw new PublicError('Invalid credential format. / 密钥格式无效。');
  return token;
}
function payload(format: Format, model: string, p: Prompt, n: number) {
  const user = { role: 'user', content: p.user };
  switch (format) {
    case 'responses':
      return { model, instructions: p.system, input: p.user, store: false, max_output_tokens: n };
    case 'messages':
      return { model, system: p.system, messages: [user], max_tokens: n };
    case 'chat':
      return {
        model,
        messages: [{ role: 'system', content: p.system }, user],
        stream: false,
        max_tokens: n,
      };
    case 'mlx':
      return { messages: [{ role: 'system', content: p.system }, user], tokens: n };
  }
}
const chunks = z.array(z.object({ type: z.string().optional(), text: z.string().optional() }));
const envelope = z.object({
  choices: z
    .array(z.object({ message: z.object({ content: z.union([z.string(), chunks]).nullish() }) }))
    .optional(),
  output: z.array(z.object({ type: z.string().optional(), content: chunks.optional() })).optional(),
  content: chunks.optional(),
  raw: z.string().optional(),
  usage: z
    .object({
      input_tokens: z.number().optional(),
      output_tokens: z.number().optional(),
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
    })
    .optional(),
});
export function decode(format: Format, raw: Buffer) {
  try {
    const response = envelope.parse(JSON.parse(raw.toString('utf8')));
    const content = response.choices?.[0]?.message.content;
    const answer =
      format === 'responses'
        ? response.output
            ?.flatMap((a) => a.content ?? [])
            .filter((t) => t.type === 'output_text')
            .map((x) => x.text)
            .join('')
        : format === 'messages'
          ? response.content
              ?.filter((t) => t.type === 'text')
              .map((x) => x.text)
              .join('')
          : format === 'mlx'
            ? response.raw
            : typeof content === 'string'
              ? content
              : content?.map((x) => x.text).join('');
    if (!answer?.trim()) throw new Error();
    return {
      answer,
      inputTokens: response.usage?.input_tokens ?? response.usage?.prompt_tokens,
      outputTokens: response.usage?.output_tokens ?? response.usage?.completion_tokens,
    };
  } catch {
    throw new PublicError('The provider did not return a text message. / 服务未返回可读的文本消息。');
  }
}
function failure(status: number) {
  const note =
    status === 401 || status === 403
      ? 'Check the key and permissions / 检查密钥和权限'
      : status === 429
        ? 'Quota or rate limit / 检查额度或请求频率'
        : status >= 300 && status < 400
          ? 'Redirect refused / 已拒绝重定向'
          : 'Check model name, URL, context size and compatibility / 检查模型、地址和上下文长度';
  return new PublicError('HTTP ' + status + ' · ' + note);
}
type Controls = { signal?: AbortSignal; send?: Transport };

async function invoke(
  c: Connection,
  p: Prompt,
  maxTokens: number,
  { signal, send = transport }: Controls,
) {
  const cfg = connectionSchema.safeParse(c);
  if (!cfg.success) throw new PublicError('Invalid model settings. / 检查模型名称和配置。');
  const { provider, model } = cfg.data;
  const format = providers[provider].format;
  const start = Date.now();
  const payloadData = payload(format, model, p, maxTokens);
  let bytes: Buffer;
  if (format === 'mlx') {
    bytes = await python('mlx', payloadData, signal);
  } else {
    if (provider === 'compatible') checkedBase(destination(cfg.data));
    const token = secret(cfg.data);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (format === 'messages') {
      headers['x-api-key'] = token;
      headers['anthropic-version'] = '2023-06-01';
    } else if (token) headers.Authorization = 'Bearer ' + token;
    const response = await send({
      url: new URL(endpoint(cfg.data)),
      method: 'POST',
      body: JSON.stringify(payloadData),
      headers,
      signal,
    });
    if (response.status < 200 || response.status >= 300) throw failure(response.status);
    bytes = response.body;
    if (token && token.length >= 8 && bytes.includes(token))
      throw new PublicError('Credential echo refused. / 响应疑似包含密钥，已丢弃。');
  }
  const { answer, inputTokens, outputTokens } = decode(format, bytes);
  const usage: ModelUse = {
    provider,
    model: format === 'mlx' ? 'Qwen3.5-9B-4bit' : model,
    ms: Date.now() - start,
    inputTokens,
    outputTokens,
  };
  let obj: unknown;
  try {
    obj = modelObject(answer, usage);
  } catch {
    throw new PublicError(
      'Invalid model JSON. Try a different model. / 返回内容不符合 JSON 格式，请换模型或调整输入。',
    );
  }
  return { obj, usage };
}
export async function testConnection(c: Connection, controls: Controls = {}) {
  const { obj, usage } = await invoke(
    c,
    { system: 'Return valid JSON only.', user: 'Return this JSON exactly: {"ok":true}' },
    800,
    controls,
  );
  if (!z.object({ ok: z.literal(true) }).safeParse(obj).success)
    throw new PublicError('Unexpected test output. / 测试 JSON 不符合约定。');
  return { ok: true, usage };
}
export async function generate(c: Connection, req: RequestPlan, controls: Controls = {}) {
  const { obj, usage } = await invoke(c, makePrompt(req), 4200, controls);
  try {
    return { story: compilePlan(req, obj), usage };
  } catch {
    throw new PublicError(
      'Invalid storyboard, IDs or visual references. The previous draft is unchanged. / 模型分镜、引文或动画编号无效，原稿已保留。',
    );
  }
}
export async function review(
  c: Connection,
  story: Story,
  controls: Controls = {},
): Promise<ReviewResult> {
  const { obj, usage } = await invoke(c, reviewPrompt(story), 3600, controls);
  const checked = reviewSchema.safeParse(obj);
  if (!checked.success || checked.data.notes.some((n) => n.scene > story.scenes.length))
    throw new PublicError('Invalid review. / 模型复核结果无效。');
  return { ...screenReview(story, checked.data.notes), usage };
}

export async function rewrite(
  c: Connection,
  input: RewriteRequest,
  controls: Controls = {},
): Promise<RewriteResult> {
  const { obj, usage } = await invoke(c, rewritePrompt(input), 1800, controls);
  const result = wordingSchema.safeParse(obj);
  if (!result.success)
    throw new PublicError(
      'Invalid scene response. Expected just a title and narration. / 单镜回复格式无效，只需标题与讲解。',
    );
  return { words: result.data, usage };
}
