import { speechApiSchema } from '../core/speech.ts';
import type { Story } from '../core/story.ts';
import { on, el, esc, tr, modal } from './ui.ts';
import { speech } from './api.ts';
import type { Jobs } from './jobs.ts';
export function speechSettings(
  story: Story,
  jobs: Jobs,
  attach: (s: Story, b: Blob, ext: string, ai: boolean) => void,
) {
  const n = story.scenes.length;
  const box = modal(
    tr('Speech API', '语音接口'),
    `
 <p class="hint">${tr('Compatible with the audio/speech protocol. The endpoint must accept response_format=pcm and return raw mono 24 kHz PCM16-LE.', '需要兼容 audio/speech 接口，支持 response_format=pcm，返回 24 kHz 单声道 PCM16 小端原始音频。')}</p>
 <label>API base URL<input name="speech-base" autocomplete="off" spellcheck="false" placeholder="https://…/v1"></label>
 <label>${tr('Speech model ID', '语音模型 ID')}<input name="speech-model" autocomplete="off" placeholder="${tr('Model name', '模型名称')}"></label>
 <label>${tr('Voice ID', '音色 ID')}<input name="speech-voice" autocomplete="off" placeholder="${tr('Built-in voice', '服务商内置音色')}"></label>
 <label>${tr('Speech API key', '独立语音密钥')}<input type="password" name="speech-key" autocomplete="off" placeholder="${tr('Optional · one job only', '可选 · 仅用于本次配音')}"></label>
 <p>${tr(n + ' requests, one per scene. The provider may charge per request. Only narration is sent with the model and voice settings.', '共 ' + n + ' 次请求，每个镜头一次，可能产生费用。只发送旁白和语音配置。')}</p>
 <details><summary>${tr('View all narration', '查看全部旁白')}</summary><ol>${story.scenes.map((s) => `<li>${esc(s.narration)}</li>`).join('')}</ol></details>
 <p class="danger" role="alert"></p><div class="modal-actions"><button class="dark" data-send-voice>${tr('Send ' + n + ' requests', '发送 ' + n + ' 次请求')}</button></div>`,
  );
  const field = (name: string) => el<HTMLInputElement>('[name=speech-' + name + ']', box);
  const base = field('base'),
    key = field('key');
  base.oninput = () => {
    key.value = '';
  };
  box.addEventListener('close', () => (key.value = ''), { once: true });
  on(box, '[data-send-voice]', () => {
    const parsed = speechApiSchema.safeParse({
      base: base.value.trim().replace(/\/+$/, ''),
      model: field('model').value.trim(),
      voice: field('voice').value.trim(),
      key: key.value.trim(),
    });
    if (!parsed.success) {
      el('[role=alert]', box).textContent = tr(
        'Check the URL, model ID and voice ID.',
        '请检查地址、模型名称与音色 ID。',
      );
      return;
    }
    box.close();
    void jobs.run(
      tr('Synthesizing ' + n + ' scenes', '正在合成 ' + n + ' 个镜头'),
      (signal, progress) => {
        progress(
          tr('If cancelled, previous calls may still be billed.', '取消后，已经发出的请求仍可能计费。'),
        );
        return speech(story, parsed.data, signal);
      },
      (r) => attach(r.story, r.blob, 'wav', true),
    );
  });
}
