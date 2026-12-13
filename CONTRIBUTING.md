# Contributing to CiteMotion

A small, checkable interaction is a good first contribution. Start with one sentence a viewer might misunderstand, the page it appears on, and one control that changes the viewer's intuition. [Suggest a paper](https://github.com/zzk5992-stack/CiteMotion/issues/new?template=paper.yml) or [report a bug](https://github.com/zzk5992-stack/CiteMotion/issues/new?template=bug.yml). English and Chinese are welcome.

欢迎提交一个有页码、有边界、可以复算的互动示例。请说明哪个量能变、哪个量要固定、什么条件下这个解读会失效。不要上传私有论文或密钥。

## Develop

Use Node.js 24 with npm. The core test suite runs without an account or model download.

```sh
npm ci
npm run dev
```

Vite serves a browser-only development build. For the loopback API run `npm run studio` instead. After editing, run the checks below. Set `CHROME_BIN` to a Chromium executable or run `npx playwright install chromium` if needed. Browser tests exercise a project subdirectory, a local mock provider, video export and offline HTML. They never require a paid account.

```sh
npm run format
npm run lint
npm run check
npm run test:browser
```

To check another engine, run the same tests against its Playwright build. Install only the browsers you want to test. On a desktop, the narrow screen uses touch emulation where supported. This does not cover a physical phone.

```sh
npx playwright install webkit firefox
npm run test:browser -- webkit
npm run test:browser -- firefox
```

The suite uses a disposable browser session and synthetic media. It checks local model requests, playback after a page reload, and a saved film with two PDF crops. Encoder selection depends on the browser and operating system. A supported build must encode and decode both the narrated sample and a new narrated film as MP4 or WebM.

The workflow builds a static Pages artifact from `dist/` on the main repository's main branch after the tests pass. A fork can serve the same directory on any static host. If enabling deployment in a fork, change the repository conditions, example links, metadata and homepage first.

## Where things live

| Concern | Files |
| --- | --- |
| Text and page extraction | [extract.ts](src/core/extract.ts) and [figures.ts](src/core/figures.ts) |
| Figure suggestions and focus | [detector](src/core/gallery.ts), [gallery](src/web/gallery.ts), [camera](src/renderer/figure.ts), [region tests](tests/gallery.test.ts) |
| Scene contract, sample stories | [story.ts](src/core/story.ts), [catalog.ts](src/core/catalog.ts), [examples](examples) |
| Excerpt order, writer and review prompts | [planner.ts](src/core/planner.ts) |
| Diagram choices and validation | [visuals.ts](src/core/visuals.ts), [patterns.ts](src/core/patterns.ts), [grounding.ts](src/core/grounding.ts) |
| Drawing and interaction | [frame.ts](src/renderer/frame.ts), [lab.ts](src/web/lab.ts), [player.ts](src/web/player.ts) |
| Export paths | [browser](src/web/encode.ts), [offline player](src/web/portable.ts), [native encoder](src/local/encode.ts) |
| Provider adapter and outbound client | [providers.ts](src/local/providers.ts), [transport.ts](src/local/transport.ts) |
| Local Python entry and weights | [bridge.py](python/bridge.py), [bootstrap.py](python/bootstrap.py) |

A `Story` records language, palette, paper metadata and scenes. Each scene refers to an evidence ID. The renderer is a function of the story, time, optional interactive state and approved figure assets. Browser and native output use the same layout logic. Text layout can differ by installed fonts.

## Add an interaction

1. Look at [a paired English example](examples/en/patch.json) and [the Chinese version](examples/zh/patch.json). Use original notes, public identifiers, versioned links and PDF page numbers. Distinguish hypotheses and synthetic examples from observations.
2. Extend the visual schema and its evidence check together. Provide a fallback when the evidence is insufficient. Keep responses declarative. A model must never provide executable drawing code or paths.
3. Draw from time and parameters. Label the units. Use the same underlying calculation in the film, the interactivity and the test. Add one positive test and a near miss that should fail.
4. Check the browser player, the offline reader, vertical and landscape layouts. For new stories, check both languages at phone width. Only include media you have permission to distribute. Regenerating an existing sample with `npx tsx scripts/voices.ts patch` replaces both sample JSON timings and MP3s. It requires local speech and FFmpeg.

## Changes worth testing

- Give a negative result the same care as a positive one. What sample and denominator changed?
- Can a visually striking plot be properly identified as a simulation?
- Does a model that returns malformed JSON leave the previous draft usable?
- Does the offline file play without any HTTP request?

Keep work in small, focused commits. Use synthetic fixtures. Check `git diff --cached` for credentials, PDFs, unpublished excerpts, absolute paths and generated study files. Please keep the [security guidance](SECURITY.md) in mind.
