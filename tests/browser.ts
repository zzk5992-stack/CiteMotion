/** Local browser flows. A loopback fixture emulates API protocols, never an external provider. */
import assert from 'node:assert/strict';
import { chromium, firefox, webkit, type Page } from 'playwright';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { serve } from '../src/local/server.ts';
import { examplePdf } from '../src/core/example.ts';
import { parseStory } from '../src/core/story.ts';
import { providers } from '../src/core/providers.ts';

const engine = process.argv[2] ?? 'chromium';
if (engine !== 'chromium' && engine !== 'webkit' && engine !== 'firefox')
  throw new Error('Choose chromium, webkit or firefox.');
const tmp = await mkdtemp(join(tmpdir(), 'citemotion-test-'));
process.env.CITEMOTION_MODELS = tmp;
for (const p of Object.values(providers)) if (p.keyVar) delete process.env[p.keyVar];
delete process.env.CITEMOTION_BASE_URL;
delete process.env.CITEMOTION_SPEECH_API_KEY;
const fakeKey = 'local-only-test-credential';
const mockCalls: string[] = [];
let broken = false;
const mock = createServer(async (req, res) => {
  const parts: Buffer[] = [];
  for await (const ch of req) parts.push(ch);
  const payload = JSON.parse(Buffer.concat(parts).toString('utf8'));
  if (req.url === '/v1/audio/speech') {
    assert.equal(req.headers.authorization, undefined);
    assert.equal(payload.response_format, 'pcm');
    assert.equal(typeof payload.input, 'string');
    assert.ok(!JSON.stringify(payload).includes('excerpts'));
    const bytes = Buffer.alloc(24000 * 2);
    for (let i = 0; i < 24000; i++) bytes.writeInt16LE(Math.floor(4400 * Math.sin(i * 0.05)), i * 2);
    mockCalls.push('speech');
    res.writeHead(200, { 'Content-Type': 'audio/pcm' });
    res.end(bytes);
    return;
  }
  assert.equal(req.headers.authorization, 'Bearer ' + fakeKey);
  assert.equal(req.url, '/v1/chat/completions');
  const input = payload.messages[1].content;
  let answer: unknown = { ok: true };
  if (input.includes('excerpts')) {
    mockCalls.push('draft');
    const p = JSON.parse(input);
    assert.equal(p.excerpts.length, 2);
    assert.ok(!input.includes('PRIVATE'));
    answer = {
      shortName: 'Testing',
      title: 'Predicting a turn',
      scene1: { title: 'Past and future', narration: 'Observe 3.2 seconds and predict 4.8 seconds.' },
      scene2: { title: 'Error', narration: 'Cedar has a mean error of 1.21 m.' },
    };
  } else if (input.includes('"mode":"evidence"')) {
    mockCalls.push('rewrite');
    assert.doesNotMatch(input, /PRIVATE|Toy test|Past and future|Cedar|Predicting a turn/);
    assert.match(input, /3.2 seconds/);
    assert.equal(payload.model, 'separate-rewriter');
    answer = { title: 'Time spans', narration: 'Watch for 3.2 seconds. Predict the next 4.8 seconds.' };
  } else if (input.includes('mechanicalChecks')) {
    mockCalls.push('review');
    const p = JSON.parse(input);
    assert.equal(p.scenes.length, 1);
    assert.ok(!input.includes('Cedar'));
    answer = {
      notes: [
        { scene: 1, severity: 'check', detail: 'Inspect the horizon.' },
        { scene: 1, severity: 'issue', detail: 'Try 92000 seconds.' },
      ],
    };
  } else mockCalls.push('test');
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      choices: [{ message: { content: broken ? '{"truncated"' : JSON.stringify(answer) } }],
    }),
  );
});
await new Promise<void>((r) => mock.listen(0, '127.0.0.1', r));
const address = mock.address();
if (!address || typeof address === 'string') throw new Error('No fixture port');
const api = 'http://127.0.0.1:' + address.port + '/v1';
const { server, origin } = await serve(0);
const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await { chromium, webkit, firefox }[engine].launch({
  executablePath:
    engine === 'chromium'
      ? process.env.CHROME_BIN || (existsSync(macChrome) ? macChrome : undefined)
      : undefined,
  headless: true,
});
console.log(engine, browser.version());
const errors: string[] = [];
server.on('request', (req) => {
  if (req.method !== 'POST') return;
  if (req.headers.origin !== origin) errors.push('Incorrect loopback origin');
  if (req.headers.referer && req.headers.referer !== origin + '/')
    errors.push('A local POST included page details in its referrer');
});
async function observe(p: Page) {
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  p.setDefaultTimeout(20000);
  p.on('console', (message) => {
    if (message.text().startsWith('CiteMotion: blocked script'))
      errors.push(message.text().slice(0, 100));
  });
  await p.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      if (event.effectiveDirective.startsWith('script-src'))
        console.error('CiteMotion: blocked script', event.effectiveDirective);
    });
  });
}
async function idle(p: Page, expectedError = false) {
  await p.waitForFunction(() => !document.querySelector('dialog[open] progress'), null, {
    timeout: 100000,
  });
  const error = p.locator('dialog[open] .danger').first();
  if (!expectedError && (await error.isVisible()))
    throw new Error((await error.textContent())?.slice(0, 210));
}
async function download(p: Page, button: string) {
  const dl = p.waitForEvent('download', { timeout: 15000 });
  await p.locator(button).click();
  const file = await dl;
  const path = join(tmp, file.suggestedFilename());
  await file.saveAs(path);
  return path;
}
async function offline(p: Page, kind: 'figures' | 'curated' | 'edited' | 'custom') {
  const file = await download(p, '[data-html]');
  const data = await readFile(file, 'utf8');
  assert.ok(!data.includes('PRIVATE') && !data.includes(fakeKey) && !data.includes(api));
  const viewer = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await observe(viewer);
  const external: string[] = [];
  viewer.on('request', (r) => {
    if (/^https?:/.test(r.url())) external.push(r.url());
  });
  await viewer.context().setOffline(true);
  await viewer.goto(pathToFileURL(file).href);
  await viewer.locator('.picture').waitFor();
  const pack = JSON.parse((await viewer.locator('#film-data').textContent())!);
  if (kind === 'figures') {
    assert.equal(pack.clips.length, 3);
    assert.deepEqual(
      pack.story.paper.evidence.map((s: { page: number }) => s.page),
      [1, 2, 2],
    );
    assert.equal(pack.story.scenes[0].art.focus.mode, 'highlight');
    await viewer.locator('.lens-map').click();
    assert.equal(await viewer.locator('.lens-control output').innerText(), '2.0×');
    await viewer.locator('[data-magnify]').fill('35');
    assert.equal(await viewer.locator('.lens-control output').innerText(), '3.5×');
    await viewer.locator('[data-reset]').click();
    assert.equal(await viewer.locator('.lens-control output').innerText(), '1.0×');
    assert.ok(pack.clips[0][1].startsWith('data:image/png;base64,'));
    assert.ok(!data.includes('application/pdf;base64'));
    assert.equal(pack.voice, undefined);
  }
  if (kind === 'curated') {
    assert.ok(pack.voice.startsWith('data:audio/'));
    await viewer.locator('[data-choice="2"]').click();
    await viewer.locator('[data-reveal]').click();
    assert.match(await viewer.locator('.lab-tip').innerText(), /#17/);
    await viewer.locator('[data-scene="1"]').click();
    await viewer.waitForFunction(
      () => Number((document.querySelector('.scrub input') as HTMLInputElement)?.value) > 12,
    );
  }
  if (kind === 'custom') {
    assert.ok(pack.ai && pack.voice.startsWith('data:audio/'));
    assert.equal(pack.story.paper.evidence.length, 2);
  }
  if (kind === 'edited') {
    assert.equal(await viewer.locator('script').count(), 2);
    assert.equal(await viewer.locator('h1').innerText(), '</script><script>bad()</script>');
  }
  assert.equal(await viewer.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(external, []);
  await viewer.close();
  console.log('Offline player', kind, 'passed');
}
async function film(p: Page, sound: boolean) {
  await p.locator('[name=size]').selectOption('540');
  await p.locator('[data-encode]').click();
  await idle(p);
  const out = await download(p, '[data-movie]');
  assert.match(out, /\.(?:mp4|webm)$/);
  const size = (await stat(out)).size;
  assert.ok(size > 9000);
  const movie = p.locator('dialog[open] video');
  await movie.evaluate(async (v: HTMLVideoElement) => {
    v.muted = true;
    await v.play();
    v.pause();
  });
  assert.deepEqual(
    await movie.evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight]),
    [540, 960],
  );
  assert.ok((await movie.evaluate((v: HTMLVideoElement) => v.duration)) > 2);
  if (sound) assert.ok((await readFile(out)).includes(out.endsWith('.mp4') ? 'soun' : 'A_OPUS'));
  await p.locator('[data-action=close-modal]').click();
  console.log('Decoded', out.endsWith('.mp4') ? 'MP4' : 'WebM', size, 'bytes');
}
const site = 'https://site.invalid/CiteMotion/';
async function staticSite() {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    ...(engine === 'firefox' ? {} : { isMobile: true }),
    hasTouch: true,
    acceptDownloads: true,
  });
  await observe(page);
  const requests: string[] = [];
  // Each static byte must resolve from a project subdirectory. No network escape.
  await page.route('**/*', async (route) => {
    const href = route.request().url();
    if (href.startsWith('blob:')) return route.continue();
    requests.push(href);
    if (!href.startsWith(site)) return route.abort();
    const path = new URL(href).pathname.slice('/CiteMotion/'.length) || 'index.html';
    const dir = resolve('dist'),
      target = resolve(dir, path);
    if (!target.startsWith(dir + sep) || !existsSync(target))
      return route.fulfill({ status: 404, body: '' });
    await route.fulfill({
      path: target,
      ...(target.endsWith('.mjs') ? { contentType: 'text/javascript' } : {}),
    });
  });
  await page.goto(site + '?lang=zh');
  const l = (key: string) => page.locator(key).first();
  const click = async (key: string) => l(key).click();
  await l('.picture').waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  await click('[data-jump=lab]');
  for (const [path, direction] of [
    [6, 0],
    [7, 1],
    [14, 1],
    [15, 2],
  ]) {
    await l('dialog .lab input[type=range]').fill(String(path));
    assert.equal(
      await l('dialog .lab [aria-pressed=true]').getAttribute('data-choice'),
      String(direction),
    );
    assert.equal(await l('dialog .lab output').innerText(), '#' + path);
  }
  await click('[data-choice="2"]');
  await click('[data-reveal]');
  assert.match(await l('.lab-tip').innerText(), /#17/);
  await click('[data-action=close-modal]');
  await page.keyboard.press('ArrowDown');
  assert.ok(page.url().includes('patch'));
  await click('[data-jump=lab]');
  await click('dialog .lab [type=checkbox]');
  assert.match(await l('dialog .lab-tip').innerText(), /41/);
  await click('[data-action=close-modal]');
  await click('[data-nav=library]');
  await click('.movie-card [data-save]');
  await click('[data-filter=saved]');
  assert.equal(await page.locator('.movie-card').count(), 1);
  await click('.movie-card [data-story]');
  await click('[data-lang]');
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  await click('[data-nav=studio]');
  await click('[data-input=sample]');
  await idle(page);
  assert.match(await l('.paper-name').innerText(), /toy street/);
  assert.equal(await page.locator('input[type=password]').count(), 0);
  assert.deepEqual(
    await l('[name=provider]')
      .locator('option')
      .evaluateAll((ns) => ns.map((n) => (n as HTMLOptionElement).value)),
    ['basic', 'paste'],
  );
  await click('[data-gallery]');
  await idle(page);
  assert.equal(await page.locator('[data-figure]').count(), 3);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.ok(await l('[data-use-figures]').isDisabled());
  await click('[data-figure="1"]');
  await click('[data-figure="0"]');
  assert.equal(await l('[data-figure="0"] .number').innerText(), '2');
  await click('[data-clear]');
  assert.ok(await l('[data-use-figures]').isDisabled());
  await click('[data-figure="0"]');
  await click('[data-figure="2"]');
  await click('[data-figure="1"]');
  await click('[data-use-figures]');
  await idle(page);
  assert.equal(await l('[name=heading]').inputValue(), 'Figure 1');
  assert.match(await l('[name=narration]').inputValue(), /synthetic crossing/);
  await click('[data-generate]');
  const guessed = parseStory(JSON.parse(await readFile(await download(page, '[data-json]'), 'utf8')));
  assert.deepEqual(
    guessed.scenes.map((s) => s.title),
    ['Figure 1', 'Table 1', 'Figure 2'],
  );
  assert.equal(guessed.scenes[0].art.kind, 'figure');
  await click('[data-crop]');
  await idle(page);
  await click('[data-use-fig]');
  await click('[data-focus]');
  await l('.lens-map').press('ArrowRight');
  await l('[data-magnify]').fill('24');
  await click('[value=highlight]');
  await click('[data-use-focus]');
  await l('[name=angle]').selectOption('results');
  await click('[data-generate]');
  const json = await download(page, '[data-json]');
  const figure = parseStory(JSON.parse(await readFile(json, 'utf8'))).scenes[0].art;
  assert.ok(figure.kind === 'figure');
  assert.deepEqual(figure.focus, { x: 0.55, y: 0.5, zoom: 2.4, mode: 'highlight' });
  await click('[data-rewrite]');
  assert.equal(await l('dialog [name=provider]').inputValue(), 'paste');
  assert.equal(await page.locator('dialog input[type=password]').count(), 0);
  await click('[data-run-rewrite]');
  const exposed = await l('dialog .payload').textContent();
  assert.match(exposed!, /synthetic crossing/);
  assert.doesNotMatch(exposed!, /Cedar|Spruce|toy street|0.55|highlight/);
  await l('[name=reply]').fill(
    JSON.stringify({ title: 'A proposal', narration: 'The result is 31%.', art: 'hidden' }),
  );
  await click('[data-paste]');
  assert.match(await l('dialog [role=alert]').innerText(), /title/);
  await l('[name=reply]').fill(JSON.stringify({ title: 'A proposal', narration: 'The result is 31%.' }));
  await click('[data-paste]');
  assert.ok(await l('[data-apply-rewrite]').isDisabled());
  assert.match(await l('[data-rewrite-check]').innerText(), /31%/);
  await l('[name=new-narration]').fill('These paths illustrate a crossing. No model was trained.');
  await click('[name=keep-timing]');
  await click('[data-again]');
  await l('[name=rewrite-mode]').selectOption('shorten');
  await click('[data-run-rewrite]');
  const secondPrompt = await l('dialog .payload').textContent();
  assert.doesNotMatch(secondPrompt!, /A proposal|Cedar|Spruce/);
  assert.match(secondPrompt!, /current/);
  await l('[name=reply]').fill(
    JSON.stringify({ title: 'Second take', narration: 'The paths are synthetic.' }),
  );
  await click('[data-paste]');
  assert.equal(await l('[name=new-title]').inputValue(), 'Second take');
  await click('dialog [data-dismiss]');
  await click('[data-rewrite]');
  await click('[data-saved-takes]');
  await l('[data-select-take]').selectOption('1');
  assert.equal(await l('[name=new-title]').inputValue(), 'A proposal');
  assert.ok(await l('[name=keep-timing]').isChecked());
  assert.ok(await l('[data-apply-rewrite]').isEnabled());
  await click('[data-apply-rewrite]');
  assert.equal(await l('[name=heading]').inputValue(), 'A proposal');
  const changed = parseStory(JSON.parse(await readFile(await download(page, '[data-json]'), 'utf8')));
  assert.deepEqual(changed.scenes[0].art, figure);
  assert.equal(changed.scenes[0].seconds, guessed.scenes[0].seconds);
  assert.deepEqual(changed.scenes.slice(1), guessed.scenes.slice(1));
  await click('[data-panel=export]');
  await offline(page, 'figures');
  const png = await download(page, '[data-poster]');
  assert.ok((await stat(png)).size > 10000);
  await click('[data-keep]');
  assert.equal(await page.locator('[name=keepOnDevice]').count(), 0);
  await click('[data-add-film]');
  await idle(page);
  await l('.details').waitFor();
  assert.match(await l('.credits').innerText(), /My film/);
  assert.equal(await page.locator('[data-action=share]').count(), 0);
  assert.ok(!page.url().includes('local-'));
  await click('[data-action=remix]');
  await click('[data-panel=export]');
  assert.ok(await l('[data-encode]').isEnabled());
  await click('[data-panel=edit]');
  await l('[name=narration]').fill('This unsupported claim uses 4865% error.');
  await click('[data-panel=export]');
  assert.ok(await l('[data-encode]').isDisabled());
  await click('[data-input=paste]');
  await l('[name=title]').fill('<b>Title</b>');
  await l('[name=excerpts]').fill('A tiny source snippet tests plain text and HTML escaping.');
  await click('[data-read]');
  await idle(page);
  assert.equal(await page.locator('.paper-name b b').count(), 0);
  await l('[name=provider]').selectOption('paste');
  await click('[data-generate]');
  await l('[name=reply]').fill(
    JSON.stringify({
      title: '</script><script>bad()</script>',
      shortName: 'Local',
      scene1: { title: 'Try a question', narration: 'Can we check this snippet?' },
    }),
  );
  await click('[data-paste]');
  assert.equal(await l('[name=heading]').inputValue(), 'Try a question');
  await click('[data-panel=export]');
  await offline(page, 'edited');
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(site + '?lang=en&view=studio&sample=compare');
  await l('[data-next]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  for (let i = 0; i < 4; i++) {
    assert.ok(await l('[data-next]').isDisabled());
    assert.doesNotMatch(await l('[data-pairs]').innerText(), /Whole draft|Written separately/);
    if (i === 0) {
      await page
        .locator('.pair-options button')
        .filter({ hasText: 'Simulated Bird Call Classification' })
        .click();
    } else await click('[data-version=tie]');
    await click('[data-next]');
  }
  assert.match(await l('.tally').innerText(), /Written separately/);
  assert.deepEqual(await page.locator('.tally b').allTextContents(), ['0', '1', '3']);
  await click('[data-return="2"]');
  assert.ok(await l('[data-next]').isEnabled());
  await click('[data-next]');
  await click('[data-next]');
  await click('[data-mix]');
  assert.equal(await l('[name=heading]').inputValue(), 'Simulated Bird Call Classification');
  await click('[data-history]');
  await click('[data-select-shots]');
  await l('[data-prior]').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(site + '?lang=zh&view=studio&sample=figures');
  await l('[data-figure]').waitFor();
  assert.equal(await page.locator('[data-figure]').count(), 3);
  assert.ok(await l('[data-use-figures]').isDisabled());
  assert.ok(
    requests.every((v) => v.startsWith(site) && !v.includes('/api/')),
    'Static mode attempted an unintended request',
  );
  await page.close();
  console.log(
    'Static prefix, touch controls, lab, bookmarks, PDF crop, XSS, handoff and blocking passed',
  );
}
async function studio() {
  const p = await browser.newPage({ acceptDownloads: true, viewport: { width: 1390, height: 900 } });
  await observe(p);
  const l = (s: string) => p.locator(s).first();
  const c = async (s: string) => l(s).click();
  await p.goto(origin + '/?lang=en');
  await c('[data-action=play]');
  await p.waitForFunction(
    () => Number((document.querySelector('.scrub input') as HTMLInputElement)?.value) > 8,
  );
  await c('[data-action=play]');
  await c('[data-action=export]');
  await offline(p, 'curated');
  await film(p, true);
  await l('[name=document]').setInputFiles({
    name: 'paper.pdf',
    buffer: Buffer.from(examplePdf()),
    mimeType: 'application/pdf',
  });
  await idle(p);
  assert.match(await l('.paper-name').innerText(), /toy street/);
  await c('[data-input=paste]');
  await l('[name=title]').fill('Toy test');
  await l('[name=excerpts]').fill(
    'Observe 3.2 seconds and predict 4.8 seconds.\nOn toy streets, mean error: Cedar 1.21 m; Spruce 0.94 m.\nKeep this PRIVATE line out of all model calls.',
  );
  await c('[data-read]');
  await idle(p);
  await c('[data-all]');
  await c('[data-id="3"]');
  await c('[data-use]');
  const a = '[data-model=author] ';
  await l(a + '[name=provider]').selectOption('compatible');
  await l(a + '[name=key]').fill('discard');
  await l(a + '[name=base]').fill(api);
  assert.equal(await l(a + '[name=key]').inputValue(), '');
  await l(a + '[name=model]').fill('fixture');
  await l(a + '[name=key]').fill(fakeKey);
  await c(a + '[data-connect=test]');
  await c('[data-stop]');
  assert.equal(mockCalls.length, 0);
  await c(a + '[data-connect=test]');
  await c('[data-approve]');
  await idle(p);
  await c('[data-generate]');
  assert.doesNotMatch(await l('dialog').innerText(), /PRIVATE/);
  await c('[data-approve]');
  await idle(p);
  assert.equal(await l('[name=heading]').inputValue(), 'Past and future');
  broken = true;
  await c('[data-generate]');
  await c('[data-approve]');
  await idle(p, true);
  assert.match(await l('dialog .danger').innerText(), /JSON/);
  await c('[data-action=close-modal]');
  broken = false;
  assert.equal(await l('[name=heading]').inputValue(), 'Past and future');
  await c('[data-panel=review]');
  await l('[data-model=review] [name=provider]').selectOption('same');
  await c('[data-current]');
  await c('[data-review]');
  await c('[data-approve]');
  await idle(p);
  assert.match(await l('.results').innerText(), /Inspect the horizon/);
  assert.doesNotMatch(await l('.results').innerText(), /92000/);
  await c('[data-panel=export]');
  await c('[data-speech-api]');
  await l('[name=speech-base]').fill(api);
  await l('[name=speech-model]').fill('test');
  await l('[name=speech-voice]').fill('voice');
  await c('[data-send-voice]');
  await idle(p);
  assert.match(await l('.audio-line').innerText(), /AI voice/);
  await film(p, true);
  await offline(p, 'custom');
  const project = await readFile(await download(p, '[data-save-json]'), 'utf8');
  assert.ok(!project.includes(fakeKey) && !project.includes('PRIVATE'));
  assert.equal(parseStory(JSON.parse(project)).scenes.length, 2);
  assert.ok(
    !(await p.evaluate((k) => JSON.stringify([localStorage, sessionStorage]).includes(k), fakeKey)),
  );
  assert.deepEqual(mockCalls, ['test', 'draft', 'draft', 'review', 'speech', 'speech']);
  await c('[data-panel=edit]');
  const initial = await l('[name=heading]').inputValue();
  const revision = 'dialog [data-model=rewrite] ';
  await c('[data-rewrite]');
  await l(revision + '[name=provider]').selectOption('compatible');
  await l(revision + '[name=base]').fill(api);
  await l(revision + '[name=model]').fill('separate-rewriter');
  await l(revision + '[name=key]').fill(fakeKey);
  await c('[data-run-rewrite]');
  assert.doesNotMatch(await l('dialog .payload').innerText(), /PRIVATE|Toy test|Past and future|Cedar/);
  await c('[data-stop]');
  assert.equal(await l('[name=heading]').inputValue(), initial);
  assert.ok(!mockCalls.includes('rewrite'));
  await c('[data-rewrite]');
  await c('[data-run-rewrite]');
  await c('[data-approve]');
  await idle(p);
  assert.equal(await l('[name=new-title]').inputValue(), 'Time spans');
  assert.match(await l('[data-timing]').innerText(), /audio/);
  assert.equal(await l('[name=heading]').inputValue(), initial);
  await c('[data-apply-rewrite]');
  assert.equal(await l('[name=heading]').inputValue(), 'Time spans');
  assert.match(await l('.draft-meta').innerText(), /Captions only/);
  assert.equal(await l(a + '[name=model]').inputValue(), 'fixture');
  assert.equal(mockCalls.filter((q) => q === 'rewrite').length, 1);
  await c('[data-rewrite]');
  assert.equal(await l(revision + '[name=key]').inputValue(), fakeKey);
  await c('dialog [data-dismiss]');
  await p.locator('dialog [name=key]').waitFor({ state: 'detached' });
  await c('[data-history]');
  await c('[data-restore]');
  assert.equal(await l('[name=heading]').inputValue(), initial);
  assert.match(await l('.draft-meta').innerText(), /With audio/);
  await c('[data-panel=export]');
  await c('[data-keep]');
  assert.equal(await l('[name=keepOnDevice]').isChecked(), false);
  await c('[name=keepOnDevice]');
  await c('[data-add-film]');
  await idle(p);
  assert.match(await l('.credits').innerText(), /My film · AI voice/);
  const storage = await p.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const db = indexedDB.open('citemotion-library');
        db.onsuccess = () => {
          const req = db.result.transaction('films').objectStore('films').getAll();
          req.onsuccess = () => {
            resolve(JSON.stringify(req.result));
            db.result.close();
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
  assert.ok(!storage.includes('PRIVATE') && !storage.includes(fakeKey) && !storage.includes(api));
  await p.reload();
  await c('[data-nav=library]');
  await c('[data-filter=mine]');
  assert.equal(await p.locator('.movie-card').count(), 1);
  await c('.movie-card [data-story]');
  assert.match(await l('.credits').innerText(), /My film · AI voice/);
  assert.equal(await p.locator('.paper-link[href]').count(), 0);
  await c('[data-action=remix]');
  await c('[data-panel=edit]');
  await l('[name=narration]').fill('New script.');
  assert.match(await l('.draft-meta').innerText(), /Captions only/);
  await c('[data-lang]');
  assert.equal(await l('[name=narration]').inputValue(), 'New script.');
  await c('[data-nav=library]');
  await c('[data-remove]');
  await c('[data-confirm-remove]');
  await l('.empty').waitFor();
  await p.reload();
  await c('[data-filter=mine]');
  await l('.empty').waitFor();
  // Retained figure pixels must work on a cold load without the original PDF.
  await p.goto(origin + '/?lang=en&view=studio&sample=figures');
  await c('[data-figure="0"]');
  await c('[data-figure="2"]');
  await c('[data-use-figures]');
  await idle(p);
  await c('[data-panel=export]');
  await c('[data-keep]');
  await c('[name=keepOnDevice]');
  await c('[data-add-film]');
  await idle(p);
  await l('.lens-map').waitFor();
  await p.goto(origin + '/?lang=en&view=library');
  await c('[data-filter=mine]');
  assert.equal(await p.locator('.movie-card').count(), 1);
  await c('.movie-card [data-story]');
  await c('.lens-map');
  await l('[data-magnify]').fill('32');
  assert.equal(await l('.lens-control output').innerText(), '3.2×');
  await c('[data-action=remix]');
  await c('[data-panel=export]');
  assert.ok(await l('[data-encode]').isEnabled());
  await p.close();
  console.log(
    'Local model routing, cancellation, failure recovery, review, speech, storage and downloads passed',
  );
}
try {
  await staticSite();
  await studio();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  server.closeAllConnections();
  server.close();
  mock.closeAllConnections();
  mock.close();
  await rm(tmp, { recursive: true, force: true });
}
