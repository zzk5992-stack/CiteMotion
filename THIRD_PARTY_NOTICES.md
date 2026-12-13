# Credits and redistribution

The [MIT license](LICENSE) covers CiteMotion's original code. Our examples include original explanatory text, programmatic illustrations and synthetic narration. The MIT license on the code grants no rights in third-party papers, trademarks, model weights, voices or imported material. Review the applicable licenses and permissions before sharing a film, especially one containing original figures or quotations.

The swipe-to-read idea was inspired by [PaperScroll](https://github.com/yanggoumao2/paperscroll). This is an independent implementation with no copied upstream source, screenshots or data.

## Sources for the edited shorts

The cited pages are PDF page numbers for the linked versions. Each [English](examples/en) and [Chinese](examples/zh) story lists the page, location and an original reading note. Simulated paths, obstacles, example signals and the mountain illustration were drawn for teaching. They are not experimental data or model predictions. The generated [toy PDF](src/core/example.ts) also contains only synthetic examples.

| Short | Reference |
| --- | --- |
| Social GAN | Gupta et al., [Social GAN](https://arxiv.org/abs/1803.10892v1) |
| PatchTST | Nie et al., [A Time Series is Worth 64 Words](https://arxiv.org/abs/2211.14730v2) |
| DDPM | Ho et al., [Denoising Diffusion Probabilistic Models](https://arxiv.org/abs/2006.11239v2) |
| LoRA | Hu et al., [Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685v2) |
| Trajectron++ | Salzmann et al., [Dynamically-Feasible Trajectory Forecasting With Heterogeneous Data](https://arxiv.org/abs/2001.03093v5) |
| Informer | Zhou et al., [Beyond Efficient Transformer for Long Sequence Time-Series Forecasting](https://arxiv.org/abs/2012.07436v3) |

## Browser distribution

The built site includes license texts under `licenses/` and the upstream notices inside `cmaps/`, `standard_fonts/` and `wasm/`. The downloadable offline player includes its own code notices in the footer and uses system fonts.

| Component | Purpose | License / source |
| --- | --- | --- |
| [PDF.js](https://github.com/mozilla/pdf.js) | PDF reading, fonts, character maps and WebAssembly codecs | Apache-2.0 for PDF.js. Individual assets carry additional notices. |
| [Mediabunny](https://github.com/Vanilagy/mediabunny/tree/58f25e184a75d9a83406c5d2e5c20d385aee325f) | Browser video muxing | MPL-2.0. [Unmodified source for 1.66.7](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.7.tgz) is available under that license. |
| [Zod](https://github.com/colinhacks/zod) | Input validation | MIT |
| [Manrope](https://fontsource.org/fonts/manrope) and [IBM Plex Mono](https://fontsource.org/fonts/ibm-plex-mono) | Local Latin web fonts, distributed by Fontsource | SIL Open Font License 1.1 |

The [lockfile](package-lock.json) pins exact npm artifacts. Native canvas, the local HTTP stack, build tools and tests run from the installed npm packages and are not included in the static site.

## Optional runtimes

- The sample tracks use [Kokoro multilingual v1.1](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) through [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). [The rebuild script](scripts/voices.ts) regenerates narration from our own scripts. No voice weights are bundled.
- [Qwen3.5-9B 4-bit](https://huggingface.co/mlx-community/Qwen3.5-9B-4bit) uses [MLX LM](https://github.com/ml-explore/mlx-lm). A download is optional. [The manifest](python/models.json) lists source URLs, revisions and SHA-256 checksums.
- [FFmpeg](https://ffmpeg.org/) and any codecs in your local build are installed separately. No FFmpeg executable is included.
