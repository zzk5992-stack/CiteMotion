import { z } from './validation.ts';
export const providerIds = [
  'openai',
  'deepseek',
  'gemini',
  'anthropic',
  'openrouter',
  'compatible',
  'ollama',
  'mlx',
] as const;
export type ProviderId = (typeof providerIds)[number];
export type Format = 'responses' | 'chat' | 'messages' | 'mlx';
export type Provider = { name: string; format: Format; base: string; keyVar?: string; docs: string };
export const providers: Record<ProviderId, Provider> = {
  openai: {
    name: 'OpenAI · Responses',
    format: 'responses',
    base: 'https://api.openai.com/v1',
    keyVar: 'OPENAI_API_KEY',
    docs: 'https://developers.openai.com/api/docs/quickstart',
  },
  anthropic: {
    name: 'Anthropic · Messages',
    format: 'messages',
    base: 'https://api.anthropic.com/v1',
    keyVar: 'ANTHROPIC_API_KEY',
    docs: 'https://platform.claude.com/docs/en/api/messages/create',
  },
  deepseek: {
    name: 'DeepSeek',
    format: 'chat',
    base: 'https://api.deepseek.com',
    keyVar: 'DEEPSEEK_API_KEY',
    docs: 'https://api-docs.deepseek.com/',
  },
  gemini: {
    name: 'Google Gemini',
    format: 'chat',
    base: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyVar: 'GEMINI_API_KEY',
    docs: 'https://ai.google.dev/gemini-api/docs/openai',
  },
  openrouter: {
    name: 'OpenRouter',
    format: 'chat',
    base: 'https://openrouter.ai/api/v1',
    keyVar: 'OPENROUTER_API_KEY',
    docs: 'https://openrouter.ai/docs/quickstart',
  },
  compatible: {
    name: 'OpenAI-compatible',
    format: 'chat',
    base: '',
    keyVar: 'CITEMOTION_API_KEY',
    docs: 'https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create',
  },
  ollama: {
    name: 'Ollama',
    format: 'chat',
    base: 'http://127.0.0.1:11434/v1',
    docs: 'https://docs.ollama.com/openai',
  },
  mlx: {
    name: 'Qwen3.5 9B · MLX',
    format: 'mlx',
    base: 'mlx',
    docs: 'https://huggingface.co/mlx-community/Qwen3.5-9B-4bit',
  },
};
export const connectionSchema = z.strictObject({
  provider: z.enum(providerIds),
  model: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .regex(/^[\w/.+:@-]+$/),
  base: z.string().max(360).optional(),
  key: z
    .string()
    .trim()
    .max(1024)
    .regex(/^[!-~]*$/)
    .optional(),
});
export type Connection = z.infer<typeof connectionSchema>;
export type Availability = {
  keys: ProviderId[];
  compatibleBase?: string;
  mlx: boolean;
  voice: boolean;
  arxiv: boolean;
};
export function destination(c: Connection) {
  return c.provider === 'compatible'
    ? (c.base ?? '').trim().replace(/\/+$/, '')
    : providers[c.provider].base;
}
export function endpoint(c: Connection) {
  const base = destination(c);
  const f = providers[c.provider].format;
  return f === 'mlx'
    ? base
    : base + (f === 'responses' ? '/responses' : f === 'messages' ? '/messages' : '/chat/completions');
}
