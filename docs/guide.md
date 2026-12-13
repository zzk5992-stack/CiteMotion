# Make a research short · 论文短片制作指南

[Player](https://zzk5992-stack.github.io/CiteMotion/) · [中文快速上手](#中文快速上手) · [Models and speech](providers.md) · [Local study](evaluation/README.md)

## 中文快速上手

1. 打开[公开工作台](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&view=studio)，点「示例 PDF」。这是为演示制作的合成数据。换自己的材料时，拖入有文本层的 PDF、TXT、MD，或粘贴原文，每行一段。需要直接获取 arXiv 或调用 API 时，在电脑上按 [README](../README.zh-CN.md) 启动本机版。
2. 先选「讲解角度」和语言，再点「选择与排序」。最多挑四段，建议先给问题，再给具体操作、结果和适用条件。导入时显示的初稿是原文摘读。保留原文模式不会自动翻译。
3. 无密钥也能做讲解。选「复制提示词 · 粘贴 JSON」，确认可以对外分享这些段落，再把提示词交给常用的聊天模型，将回复贴回。直连接口可按[配置说明](providers.md)选择。要比较两个模型，请保持选段与顺序一致，分别生成，再点「对比」。
4. 点镜头卡片，修改标题、讲解、画面与时长。在「片名与镜头顺序」中调整顺序、复制或移除镜头。有原始 PDF 时，可在引用页框选一张图表。不要裁掉单位、图例或限定条件。核对后再生成配音，修改旁白或时长会停用旧音轨。
5. 在「核对」逐镜检查，重点看单位、数据集、对照方法、相对变化与适用边界。红色问题需要先修复。模型复核可能遗漏错误或误报，发表前需要核对原文。
6. 进入「导出」。想接着刷就选「加入我的片库」，想在组会互动就下载 HTML，想发到视频平台就导出视频并核对配音、字幕与授权。页首「保存项目」会保留所有候选材料。导出区的 JSON 默认只保存用到的证据。JSON 不含原始 PDF 和音频，请分开备份。
7. 刷新页面会清空未保存的修改、对比记录和临时片库。本机版可手动勾选在当前浏览器长期保留，删除入口在「片库 → 我的短片」。切换浏览器、端口或设备不会迁移数据。

## Watch and try

Start from [the collection](https://zzk5992-stack.github.io/CiteMotion/?view=library&lang=en). Press Play for sound. On desktop, ↑ / ↓ change papers, ← / → seek three seconds, Space toggles playback and M toggles sound. Click the controls under **Try it** to pause and change the diagram. On a phone, swipe vertically on the video or tap **Try it**. Reset or press Play to return to the authored sequence. The interactive state never changes reported paper values.

**Source** follows each scene. A reading note is an editor's paraphrase. A PDF excerpt is automatically extracted text, which can lose layout and math symbols. Whenever possible use the page link to inspect the actual evidence. Browser PDF viewers may ignore the page fragment, so use the displayed PDF page number when needed.

## From a source to a watchable film

1. Open **Studio → Try sample PDF** or drag in a paper. PDF import accepts files up to 40 MiB and samples text on the first 36 pages. The parser keeps up to 24 candidate excerpts. Text and JSON imports in the browser are limited to 1 MiB. Pasted text is limited to 160,000 characters. Use a new line for each short excerpt. There is no OCR. For scans, formulas, broken columns or tables, transcribe the relevant evidence carefully and label the source.
2. Set the **Focus** and **Language**, then **Select & order** up to four excerpts. Changing focus resets the manual selection. Use an explicit study condition or limitation for the closing scene when available. Check what was extracted before generating.
3. Pick **Source excerpts** for an initial reading strip. It clips long text and retains the original language. Pick **Copy prompt** to work in another chat app, or choose a [provider](providers.md) in local Studio. The model writes a film title, on-screen headings and narration in the requested language. Each response slot maps to one fixed source. The program selects a diagram using the excerpt. If none fits, keep the passage or frame a figure.
4. Generate again with the same language and excerpts to compare drafts side by side. **Compare** keeps up to six prior drafts in this tab. It is a convenience for script comparison. Save your audio, PDF and JSON separately before switching projects.
5. Select a scene to edit its heading, narration, duration, palette and illustration. Expand **Film title & scene order** to move, duplicate or remove a shot. A project can have 1–8 shots of 1.5–35 seconds each. A selected chart uses data already present in that excerpt. You can change the excerpt instead of making a chart from unrelated numbers.
6. To use an actual diagram, choose **Frame a figure**. Drag a rectangle over the referenced page. Include axes, units and legend. Only the chosen area appears in playback. Story JSON stores the SHA-256 of the document and crop coordinates. Reopening the JSON requires the same PDF version to restore the crop. A saved library film has its cropped pixels, so it can play without the PDF. Attach the original to change the crop.
7. Check each result with the paper open. Blocking findings stop video, poster, library and HTML export. A project or SRT can still be saved for repair. Other findings are reminders. In **Check** ask a separate reviewer about a single scene or the whole draft. It can make mistakes. Nothing it writes changes your film unless you edit it.
8. Add speech last. The player disconnects old sound if narration, timing or story language changes. Imported audio is aligned by scaling all scene lengths proportionally. Check every cut. [Local and API speech options](providers.md) instead time scenes individually.

## Which file should I send?

| Goal | Format | What travels |
| --- | --- | --- |
| Browse a queue | Add to my library | Current cited text, images within selected regions and applicable audio. Tab-only by default. The local studio can store the collection in this browser's IndexedDB. |
| Run an interactive seminar | HTML | A self-contained player, cited source text, figure crops and optional audio. Use a browser that runs JavaScript. Paper and project links need a connection. |
| Share a video | MP4 or WebM | Portrait 9∶16 or landscape 16∶9, 30 fps in the browser, visible captions and optional voice. The browser tries H.264 with AAC, then VP9 with Opus. |
| Edit in another app | SRT, PNG, audio | Timed captions, a still from the current scene, or the current audio track. Captions use estimated timing within each scene. |
| Continue editing | JSON | Title, paper metadata, excerpt text, scene timing and diagram parameters. **Save project** includes unused excerpts. **Export → JSON** omits unused excerpts by default. Keep original PDFs and tracks separately. |

Library storage belongs to a browser origin. Clearing site data may delete it. A downloaded file is your backup. For private research, inspect the file before sharing. An imported audio file may carry its own embedded metadata. Only open interactive HTML from trusted sources.

## Command line

Build once with `npm ci`. The CLI runs TypeScript directly. Browser Studio also needs `npm run build`, which `npm run studio` performs for you. The following commands use different output names so they can run sequentially. The CLI refuses to overwrite files.

```sh
npm run cli -- --help
npm run cli -- check examples/en/patch.json
npm run cli -- poster examples/en/patch.json --time 2 --out out/patch.png
npm run cli -- render examples/en/patch.json --short 720 --landscape --srt out/patch.srt --out out/patch.mp4
```

Use FFmpeg with libx264 and AAC for terminal MP4 rendering. Set `FFMPEG` to an executable path if it is absent from PATH. On a headless machine install suitable system fonts for the manuscript language. Set `CITEMOTION_CJK_FONT` to a readable CJK font file for native Chinese output. A 1080 render has a short edge of 1080 pixels. Valid frame rates are 24, 30 and 60. Video with selected paper regions also needs `--pdf ORIGINAL.pdf`.

For your own paper use `inspect` first. Replace the example selection with actual IDs from the resulting evidence bank. Both PDF paths and modern identifiers such as `arxiv:2211.14730v2` are accepted. An arXiv ID fetches a PDF from arxiv.org. A failed web fetch can be replaced by a PDF you already have.

```sh
npm run cli -- inspect paper.pdf --out out/paper.json
npm run cli -- draft out/paper.json --lang zh --picks 1,3,5 --angle results --prompt
npm run cli -- draft out/paper.json --lang zh --picks 1,3,5 --angle results --out out/excerpts.story.json
npm run cli -- check out/excerpts.story.json
npm run cli -- review out/excerpts.story.json --prompt
```

Use [the provider guide](providers.md) to replace extractive drafting, or add `--provider mlx --send` after installing local MLX. The `check` command exits with code 2 for blocking findings. Rendering without an installed voice uses the bundled audio for unchanged examples and otherwise defaults to captions. For a custom local voice, install Kokoro and use `--voice local --speaker 0`. Save `--srt` and `--timed` alongside the video to preserve recalculated times.

## Troubleshooting

- **Only two writer options** means the static app is running. Open the URL printed by `npm run studio` using `127.0.0.1`. A generic static file server and `npm run dev` do not provide model APIs.
- **Invalid JSON** leaves the current project intact. Try fewer excerpts, inspect length and structure, or choose a different model. A narrow, disclosed repair can add missing commas between complete scene fields. The engine never asks a second provider behind your back.
- **Playback without video export** can occur if WebCodecs or an encoder is unavailable. Try a current desktop Chromium browser, a lower resolution, HTML export, or the CLI. Long 1080p exports use considerable memory. Keep the tab open while rendering.
- **No voice after a change** means the old timing may be stale. Record or synthesize the new text. Avoid importing audio with a dramatically different duration.
- **Terms or figures are wrong** means the selected excerpt may be incomplete. Check the original page and edit or replace the excerpt. A clean check does not prove the statement.
