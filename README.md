# CiteMotion · 帧读

**Turn a paper into an interactive short.** Pick a prediction, change a parameter, then open the page behind the claim.

[**Try the player**](https://zzk5992-stack.github.io/CiteMotion/?lang=en) · [Make a film in your browser](https://zzk5992-stack.github.io/CiteMotion/?lang=en&view=studio) · [中文说明](README.zh-CN.md) · [Download examples](https://github.com/zzk5992-stack/CiteMotion/releases/latest)

[![The real CiteMotion player. Choose a route in Social GAN, slide the stride in PatchTST and add noise in DDPM.](docs/assets/watch-en.webp)](https://zzk5992-stack.github.io/CiteMotion/?lang=en)

A pedestrian is about to turn. Pick one of twenty simulated paths **before** the future is revealed. Then look at the score you can get if you pick **after** the walk. That difference is the point of [our Social GAN short](https://zzk5992-stack.github.io/CiteMotion/?story=social&lang=en).

CiteMotion is a local-first video studio, player and CLI. It turns a PDF or selected passages into an editable sequence of short explanations, each tied to a page or note. An optional language model writes the narration. A deterministic renderer draws the diagrams. Export a vertical video, a widescreen talk clip, or **one HTML file** that plays offline with its audio, interactions and evidence.

## Try it in 60 seconds

1. [Open the free demo](https://zzk5992-stack.github.io/CiteMotion/?lang=en). Choose a path and press **Reveal**. Swipe up or use ↓ to change papers.
2. [Change the stride](https://zzk5992-stack.github.io/CiteMotion/?story=patch&lang=en). With 336 points, a window of 16 and stride 8, flip padding to see why a count can change from 41 to 42.
3. [Pick three figures from a sample PDF](https://zzk5992-stack.github.io/CiteMotion/?lang=en&view=studio&sample=figures). Click **Build draft** and try **Zoom or highlight**. Export an **Interactive file** that your reading group can open offline.
4. [Pick the clearer explanation for each shot](https://zzk5992-stack.github.io/CiteMotion/?lang=en&view=studio&sample=compare). Can you spot the lost qualifier or the unexpected language switch? These are two saved runs on fictional material. Reveal the sources and keep your favorite lines.

The public demo uses no API key. It reads documents in your browser and can copy a prompt for any chat app. The six bilingual films are edited examples with original diagrams and synthetic voices. The sample PDF contains invented teaching data. Actual automatic drafts vary.

## Start from the graph

[![Pick figures in order, highlight a result and inspect the original chart in playback](docs/assets/figures-en.webp)](https://zzk5992-stack.github.io/CiteMotion/?lang=en&view=studio&sample=figures)

Open your PDF and choose **Find figures & tables**. Check the suggested crops and pick up to four in story order. Move in on a detail or mark it while keeping the axes visible. During playback readers can move their own magnifier, even in the downloaded HTML.

The writer can work from the selected captions. The chart pixels stay on the device. If a caption only says “Main results”, add the relevant excerpt or write the explanation yourself. [What the detector missed on real papers](docs/evaluation/figures.md).

## Run Studio on your computer

Use Node.js 24 or 22.13+ with npm. The basic studio needs no Python, GPU, model download or FFmpeg.

```sh
git clone https://github.com/zzk5992-stack/CiteMotion.git
cd CiteMotion
npm ci
npm run studio
```

Open [127.0.0.1:7860](http://127.0.0.1:7860/?lang=en&view=studio). On later visits, use `npm run serve`. Rebuild after changing source. Direct API calls, arXiv import and optional local synthesis live here.

| Step | What you control |
| --- | --- |
| Read | Import PDF, TXT, Markdown, story JSON or an arXiv ID. Pin up to four excerpts and set their order. |
| Write | Keep source wording, paste a response from another chat app, or use Ollama, Apple MLX, OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter or a compatible endpoint. |
| Rewrite | Switch models for one shot. Start from the cited text alone or simplify your existing narration. Preview up to three proposals before committing a change. |
| Check | Inspect source links, numbers, units and conditions. Compare drafts or ask a second model to review one scene. The reviewer cannot rewrite your draft. |
| Illustrate | Choose a supported chart or animation, highlight the passage, or frame a figure on the referenced page. Bring a voice track, synthesize locally or choose a separate speech API. |
| Watch & share | Add your film to the queue. Export MP4 / WebM, interactive HTML, SRT, PNG or editable JSON. The CLI renders MP4 with FFmpeg. |

[![Studio with pinned excerpts, a video preview and an editable shot](docs/assets/studio-en.jpg)](docs/guide.md)

[Studio walkthrough](docs/guide.md) · [Model and speech setup](docs/providers.md) · [Privacy and security](SECURITY.md) · [How the renderer works](CONTRIBUTING.md)

## Render from the terminal

The checked-in story includes a matching voice track. Install FFmpeg with H.264 support for CLI video export. Use a fresh output name each time.

```sh
npm run cli -- check examples/en/social.json
npm run cli -- render examples/en/social.json --out out/social.mp4 --short 1080 --srt out/social.srt
```

To start from a graph, try `npm run cli -- inspect paper.pdf --figures --out out/paper.json --sheet out/figures.png`. Keep the contact sheet private if the figures are sensitive. Preview exactly what a model would see with `npm run cli -- draft out/paper.json --prompt`. [See the full workflow](docs/guide.md#command-line).

## How much can you trust the model?

[**Try a four-scene comparison**](https://zzk5992-stack.github.io/CiteMotion/?lang=en&view=studio&sample=compare). The same local model wrote one full draft and a second version one scene at a time. The choices are shuffled for each shot. [See the inputs, errors and two timings, or repeat with your API](docs/evaluation/takes.md).

[![A choice of two explanations against the same evidence. The unedited model output includes a stray Chinese word.](docs/assets/compare-en.png)](https://zzk5992-stack.github.io/CiteMotion/?lang=en&view=studio&sample=compare)

On six new papers, a local 4-bit Qwen3.5 9B produced **5 parseable drafts and 4 parseable reviews**. Median draft latency was 8.48 s across the five completed requests. One generated explanation dropped both “relative” and “top-1”. New checks catch this particular example on replay. We have no matched cloud-model comparison.

Most automatically selected scenes in that small run used highlighted passages. Cinematic examples take editorial work. Check the source, especially for dense tables, prior work, dataset names or causal language. The checks cannot establish scientific truth. [Read the failures, per-paper records and reproduction steps](docs/evaluation/README.md).

## Contribute a paper

Pick one result that changes when you move a slider, reverse a comparison or remove a condition. A tiny example with a page number and a test is enough to get started. [Contribution guide](CONTRIBUTING.md) · [Suggest a paper](https://github.com/zzk5992-stack/CiteMotion/issues/new?template=paper.yml)

Inspired by the swipe-to-read idea in [PaperScroll](https://github.com/yanggoumao2/paperscroll). CiteMotion is an independent implementation. Original code is [MIT licensed](LICENSE). [Credits, papers and third-party licenses](THIRD_PARTY_NOTICES.md).
