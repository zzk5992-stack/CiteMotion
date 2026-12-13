import {
  connectionSchema,
  providers,
  destination,
  type Connection,
  type ProviderId,
  providerIds,
} from '../core/providers.ts';
import type { Prompt, ModelUse } from '../core/planner.ts';
import { el, tr, esc, on, icon, modal, option, outside, repo, message, copy } from './ui.ts';
import { local } from './api.ts';

type Mode = ProviderId | 'basic' | 'paste' | 'same';
export type ModelState = { mode: Mode; model: string; key: string; base: string };
export const blank = (): ModelState => ({ mode: 'basic', model: '', key: '', base: '' });
export function choose(s: ModelState, mode: Mode) {
  s.mode = mode;
  s.key = '';
  s.base = mode === 'compatible' ? (local?.compatibleBase ?? '') : '';
  s.model = mode === 'mlx' ? 'qwen9' : '';
}
export function config(s: ModelState, parent?: ModelState): Connection {
  if (s.mode === 'same' && parent) return config(parent);
  if (!local)
    throw new Error(tr('Use a local studio to connect providers.', '请在本地工作台连接服务商。'));
  const parsed = connectionSchema.safeParse({
    provider: s.mode,
    model: s.model,
    key: s.key || undefined,
    base: s.mode === 'compatible' ? s.base.trim() : undefined,
  });
  if (!parsed.success)
    throw new Error(
      tr('Choose a provider and specify a valid model ID.', '请选择服务商并填写有效的模型 ID。'),
    );
  const c = parsed.data;
  if (
    c.provider === 'compatible' &&
    !/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:\/[\w./~-]*)?$/i.test(c.base ?? '')
  )
    throw new Error(tr('Enter a plain API base URL.', '请填写 API 根地址。'));
  if (
    !c.key &&
    providers[c.provider].keyVar &&
    !local.keys.includes(c.provider) &&
    c.provider !== 'compatible'
  )
    throw new Error(tr('Provide a key or set the environment variable.', '请输入密钥或设置环境变量。'));
  return c;
}
export function modelPanel(
  s: ModelState,
  parent?: ModelState,
  role: 'author' | 'review' | 'rewrite' = parent ? 'review' : 'author',
) {
  const mode = s.mode;
  const same = parent && providerIds.some((id) => id === parent.mode);
  if (parent && (mode === 'basic' || (!same && mode === 'same'))) s.mode = same ? 'same' : 'paste';
  const active = s.mode === 'same' ? parent! : s;
  const id = active.mode as ProviderId;
  const provider = providerIds.includes(id) ? providers[id] : undefined;
  const options = [
    parent
      ? same
        ? option('same', tr('Use author model', '沿用生成模型'), s.mode)
        : ''
      : option('basic', tr('Source excerpts · no AI', '原文摘读 · 无需模型'), s.mode),
    option('paste', tr('Copy prompt · paste JSON', '复制提示词 · 粘贴 JSON'), s.mode),
  ];
  if (local) {
    const choices: ProviderId[] = [
      'ollama',
      'compatible',
      'openai',
      'deepseek',
      'gemini',
      'anthropic',
      'openrouter',
    ];
    if (local.mlx) choices.unshift('mlx');
    for (const key of choices) options.push(option(key, providers[key].name, s.mode));
  }
  let inner = '';
  if (s.mode === 'basic')
    inner = `<p class="hint">${tr('Keeps the selected wording in its source language. Edit the narration before export.', '保留选段原文和原语言。导出前可自行改写讲解。')}</p>`;
  else if (s.mode === 'paste')
    inner = `<p class="hint">${tr('Get a prompt for your own chat app, then paste its reply here.', '把提示词复制到常用对话模型，再粘贴它的回答。')}</p>`;
  else if (provider && local) {
    const validEnv =
      local.keys.includes(id) &&
      (id !== 'compatible' ||
        local.compatibleBase === destination({ provider: id, model: 'x', base: active.base }));
    const fields =
      id === 'mlx' || s.mode === 'same'
        ? ''
        : `
  ${id === 'compatible' ? `<label>${tr('API base URL', 'API 根地址')}<input name="base" type="url" spellcheck="false" autocomplete="off" placeholder="https://…/v1" value="${esc(active.base)}"></label>` : ''}
  <label>${tr('Model ID', '模型 ID')}<input name="model" maxlength="150" value="${esc(active.model)}" autocomplete="off" spellcheck="false" placeholder="${tr('Exact model name', '服务商提供的完整模型名')}"></label>
  ${provider.keyVar ? `<label>API key <input type="password" name="key" placeholder="${esc(validEnv ? tr('Loaded from environment', '使用环境变量') : id === 'compatible' ? tr('Optional', '可选') : provider.keyVar)}" autocomplete="off" maxlength="1024" spellcheck="false"></label>` : ''}`;
    inner = `${fields}<div class="connect-meta"><span>${id === 'mlx' ? tr('Offline · Apple Silicon', '离线 · Apple 芯片') : s.mode === 'same' ? esc(provider.name + ' ' + active.model) : outside(provider.docs, tr('Provider docs', '官方文档'))}</span><button class="link" data-connect="test">${tr('Test connection', '测试连接')}</button></div>
    ${provider.keyVar && s.mode !== 'same' ? `<div class="key-foot">${icon('lock', 13)} ${tr('In this tab only', '仅当前标签内存')}<button data-connect="clear" class="link">${tr('Clear key', '清除密钥')}</button></div>` : ''}`;
  }
  return `<div data-model="${role}" class="model-panel"><label>${role === 'rewrite' ? tr('Model for this scene', '单镜改写模型') : parent ? tr('Review model', '复核模型') : tr('Narration & storyboard', '讲解与分镜')}<select name="provider">${options.join('')}</select></label>${inner}
 ${!local ? `<button class="setup-link" data-connect="setup">${icon('sliders', 15)} ${tr('Connect your API or local model', '接入外部 API 或本地模型')} ${icon('right', 14)}</button>` : ''}</div>`;
}
export function bindModel(box: HTMLElement, state: ModelState, update: () => void, test: () => void) {
  const select = el<HTMLSelectElement>('[name=provider]', box);
  select.onchange = () => {
    choose(state, select.value as Mode);
    update();
  };
  const key = box.querySelector<HTMLInputElement>('[name=key]');
  const base = box.querySelector<HTMLInputElement>('[name=base]');
  const model = box.querySelector<HTMLInputElement>('[name=model]');
  if (key) {
    key.value = state.key;
    key.oninput = () => (state.key = key.value.trim());
  }
  if (model) model.oninput = () => (state.model = model.value.trim());
  const clear = () => {
    state.key = '';
    if (key) key.value = '';
  };
  if (base)
    base.oninput = () => {
      if (base.value !== state.base) {
        clear();
        if (key) key.placeholder = tr('Optional', '可选');
      }
      state.base = base.value;
    };
  on(box, '[data-connect=clear]', clear);
  on(box, '[data-connect=test]', test);
  on(box, '[data-connect=setup]', setup);
}
export function setup() {
  const command = 'git clone ' + repo + '.git\ncd CiteMotion\nnpm ci\nnpm run studio';
  const box = modal(
    tr('Bring your own model', '用自己的模型'),
    `
 <p>${tr('The public demo never asks for a key. Open Studio on your own computer to call a provider. Requires Node.js 22.13+ or 24 LTS.', '公开页不接收密钥。要直接调用 API，请在自己电脑上启动工作台。需要 Node.js 22.13+ 或 24 LTS。')}</p>
 <pre>${esc(command)}</pre><button class="soft tiny" data-copy>${icon('copy', 15)} ${tr('Copy commands', '复制命令')}</button>
 <p>${tr('Open', '浏览器访问')} <code>http://127.0.0.1:7860</code></p>
 <p>${tr('Choose OpenAI, Anthropic, DeepSeek, Gemini, OpenRouter, a compatible endpoint, Ollama or optional Apple MLX. Use a separate reviewer if you like.', '支持 OpenAI、Anthropic、DeepSeek、Gemini、OpenRouter、兼容接口、Ollama，以及可选的 Apple MLX。可以给复核单独选一个模型。')}</p>
 ${outside(repo + '/blob/main/docs/providers.md', tr('Providers, privacy and speech setup', '模型、隐私与配音安装说明'))}`,
  );
  on(box, '[data-copy]', () => void copy(command));
}
export function approve(c: Connection, prompt: Prompt | undefined, send: () => void) {
  if (c.provider === 'mlx') {
    send();
    return;
  }
  const dest = destination(c);
  const loopback = /^http:\/\/(?:localhost|127\.0\.0\.1):[1-9]\d*(?:\/v1)?$/.test(dest);
  const box = modal(
    prompt ? tr('Check what will be sent', '确认发送内容') : tr('Test the connection', '测试连接'),
    `
 <p>${esc(providers[c.provider].name)} · <b>${esc(c.model)}</b></p><code class="dest">${esc(dest)}</code>
 <p>${prompt ? tr('The service receives the instructions and the text below. The PDF stays on this device.', '服务商将收到下方的指令和文字，PDF 文件保留在本机。') : tr('Sends a tiny synthetic JSON request, with no paper content.', '只发送一条简短的 JSON 测试请求，不含论文。')}</p>
 <p class="hint">${loopback ? tr('Your local endpoint may forward data. Check its configuration.', '目标为本机地址，请确认该服务是否还会转发数据。') : tr('Provider terms and usage charges may apply. Only send text you can share.', '服务商可能收费并按其政策处理数据。请只发送允许共享的内容。')}</p>
 ${prompt ? `<details><summary>${tr('Exact instructions', '完整指令')}</summary><pre>${esc(prompt.system)}</pre></details><pre class="payload">${esc(JSON.stringify(JSON.parse(prompt.user), null, 2))}</pre>` : ''}
 <div class="modal-actions"><button class="bordered" data-stop>${tr('Cancel', '取消')}</button><button class="dark" data-approve>${tr('Send once', '发送一次')}</button></div>`,
    !!prompt,
  );
  on(box, '[data-stop]', () => box.close());
  on(box, '[data-approve]', () => {
    box.close();
    send();
  });
}
export function handoff(prompt: Prompt, read: (raw: string) => void) {
  const plain = prompt.system + '\n\n' + prompt.user;
  const box = modal(
    tr('Use your preferred chat model', '使用常用的对话模型'),
    `
 <p>${tr('Copy the prompt to a model you trust. It includes the text below. Paste only the resulting JSON here. Never paste an API key.', '复制提示词给你信任的模型，内容含下方选段。请只粘贴它返回的 JSON，不要输入 API 密钥。')}</p>
 <details><summary>${tr('Read prompt', '查看提示词')}</summary><pre class="payload">${esc(plain)}</pre></details>
 <button data-copy class="soft">${icon('copy', 16)} ${tr('Copy prompt', '复制提示词')}</button>
 <label class="answer">${tr('Model response', '模型回复')}<textarea name="reply" spellcheck="false" placeholder="{ … }" rows="7" maxlength="64000"></textarea></label>
 <p role="alert" class="danger"></p>
 <div class="modal-actions"><button class="dark" data-paste>${tr('Read and check', '解析并检查')}</button></div>`,
    true,
  );
  on(box, '[data-copy]', async (n) => {
    try {
      await navigator.clipboard.writeText(plain);
      n.textContent = tr('Copied', '已复制');
    } catch {
      el<HTMLDetailsElement>('details', box).open = true;
      const range = document.createRange();
      range.selectNodeContents(el('pre', box));
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    }
  });
  on(box, '[data-paste]', () => {
    try {
      read(el<HTMLTextAreaElement>('textarea', box).value);
      box.close();
    } catch (e) {
      el('[role=alert]', box).textContent = message(e);
    }
  });
}
export function usage(u: ModelUse) {
  return [
    u.provider === 'paste' ? tr('Pasted reply', '粘贴的回复') : u.model,
    u.ms ? (u.ms / 1000).toFixed(1) + ' s' : null,
    u.inputTokens && u.outputTokens ? `${u.inputTokens} → ${u.outputTokens} tokens` : null,
    u.separatorsRestored ? tr('Missing commas restored', '已补回缺失逗号') : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
