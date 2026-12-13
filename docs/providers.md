# Models and speech · 模型与配音

[English guide](guide.md) · [中文使用说明](guide.md#中文快速上手) · [Observed failure cases](evaluation/README.md)

## 先选一种方式

- **公开演示页**可保留选段原文，或选择「复制提示词 · 粘贴 JSON」。复制前请核对选段，粘贴给外部对话工具会把内容交给对方。公开页不收 API 密钥。
- **本机工作台**运行 `npm run studio`，打开 [中文界面](http://127.0.0.1:7860/?lang=zh&view=studio)，在左列「讲解与分镜」选择模型。使用服务商控制台里的实际模型 ID。可以只在当前页面输入密钥，也可在启动服务前设置环境变量。先「测试连接」，再核对目标地址与发送内容。
- **单镜改写**在「编辑」下单独切换模型。默认只读一条依据及语言、画面类型等提示。通俗化和缩写还会附上本镜当前标题与讲解。改稿模型看不到其他镜头、图像或之前未采用的建议。
- **分开复核**在右栏「核对」选择另一个模型。只复核一镜时，发送的材料限于该镜头、对应原文及片名与检查提示。复核意见不会自动改稿。发送后可能计费。外部模型通常有自己的数据处理政策。
- **配音**在「导出」导入音频、用本机 Kokoro，或填独立的语音接口信息。语音 API 只接收旁白和语音设置，一镜一次请求，取消前已发出的请求仍可能收费。
- **未发表材料**优先使用本机 MLX 或确认不会转发请求的本地端点。选段中可能含姓名、机构或保密数据，需逐项核对。关闭标签前保存项目。不要把密钥写进论文、旁白、项目、命令行参数或 Issue。

### Figures and captions · 图注与原图

An illustrated writing request contains the paper title, selected excerpts and fixed slot instructions. For a PDF illustration the model gets caption text. Image pixels, crop coordinates and camera moves are withheld from the writer, single-scene editor and reviewer. The reader sees the selected region and can zoom locally. A short caption may lack the data needed for an explanation. Check the paper before you add a number.

从原图起稿时，写作接口能读到标题和所选的图注等文字。模型看不到曲线、表格像素或特写位置。图注信息不足时请核对正文，勿让模型猜测数值。

## Pick a connection

Start the local site with `npm ci` followed by `npm run studio`. In **Studio**, choose a writer. In **Check**, choose a reviewer, reuse the writer or paste a reply. In **Edit → Rewrite scene**, you can use a third model. A test sends a short synthetic request for a JSON response, which may still incur cost. A successful test says nothing about the reliability of long outputs.

| Provider in Studio | CLI provider | Interface | Optional environment key |
| --- | --- | --- | --- |
| [OpenAI](https://developers.openai.com/api/reference/resources/responses/methods/create/) | `openai` | Responses, `store: false` | `OPENAI_API_KEY` |
| [Anthropic](https://platform.claude.com/docs/en/api/messages/create) | `anthropic` | Messages | `ANTHROPIC_API_KEY` |
| [DeepSeek](https://api-docs.deepseek.com/) | `deepseek` | Chat Completions | `DEEPSEEK_API_KEY` |
| [Gemini](https://ai.google.dev/gemini-api/docs/openai) | `gemini` | OpenAI compatibility endpoint | `GEMINI_API_KEY` |
| [OpenRouter](https://openrouter.ai/docs/quickstart) | `openrouter` | Chat Completions | `OPENROUTER_API_KEY` |
| [Ollama](https://docs.ollama.com/openai) | `ollama` | `http://127.0.0.1:11434/v1` | None |
| OpenAI-compatible | `compatible` | A base URL + `/chat/completions` | `CITEMOTION_API_KEY` together with `CITEMOTION_BASE_URL` |
| [Qwen3.5 9B 4-bit](https://huggingface.co/mlx-community/Qwen3.5-9B-4bit) | `mlx` | Apple silicon, local files | None |

**Use the model ID your account or server actually exposes.** Choose a model that can output a single JSON object within the request budget. The app uses non-streaming requests. Some reasoning models, proxies and old runtimes need different parameters. For native OpenAI models choose Responses. Hosts that expose only chat completions use the compatible option. See [the provider definitions](../src/core/providers.ts) and [wire adapters](../src/local/providers.ts).

Live checks used MLX both directly and through its local chat-completions server. Protocol tests for the other providers use fixtures. Paid cloud services, their availability and their relative quality have not been measured.

### Credentials, addresses and consent

- UI keys live in memory. Leaving Studio clears them. Environment variables are read by the Node server. It reports availability without sending key values back to the browser. The app does not read a `.env` file automatically.
- Use a base like `https://gateway.example.org/v1`, with no method path, credentials, query string or fragment. Remote hosts must use public HTTPS. Local endpoints use HTTP on `127.0.0.1` or `localhost`, a port ≥ 1024, and either `/v1` or the root. Remote redirects and LAN endpoints are blocked. The server does not use a corporate proxy configuration automatically.
- A compatible environment key is used only for its matching configured base. Changing the address clears a typed key. Provider selection is explicit. No paid fallback or silent retry runs after an error.
- The confirmation shows the model, destination, instructions and selected material. A draft sends a title and 1–4 excerpts with page numbers, diagram hints and any detected condition pairs. A review includes only the chosen scene data, evidence, film title and mechanical checks. Figure pixels and local PDF bytes stay on your computer. Disclosure of source **text** still matters.
- A single-scene rewrite sends the instructions, language, illustration category and one excerpt, with any condition pairs derived from that excerpt. Explain and shorten modes also send the heading and narration being edited. Earlier suggestions, other scenes, the paper title and PDF regions are excluded. A fresh request sends one prompt. [Try comparing approaches](evaluation/takes.md).
- A local gateway can itself call the cloud. Inspect its configuration. Provider settings such as `store: false` do not establish a universal retention guarantee. [Read the data flow](../SECURITY.md).

For the CLI, provide credentials via a trusted environment or a secret manager. Replace `MODEL_ID`. Use `--prompt` to see the request without invoking a model. Do not include a secret in the model ID or URL.

```sh
npm run cli -- test --provider compatible --base http://127.0.0.1:11434/v1 --model MODEL_ID --send
npm run cli -- draft paper.pdf --angle method --lang zh --prompt
npm run cli -- draft paper.pdf --angle method --lang zh --provider openai --model MODEL_ID --send --out out/my.story.json
npm run cli -- review out/my.story.json --provider anthropic --model REVIEWER_ID --send
```

## Optional on-device models · 可选本机模型

The studio works without these downloads. This section uses Python 3.12 and [uv](https://docs.astral.sh/uv/). Run from the repository root. Create a virtual environment once. With standard Python, you can instead run `python3.12 -m venv .venv` and install each requirements file using the venv's pip.

```sh
uv venv --python 3.12 .venv
```

### English and Chinese speech

The optional [Kokoro multilingual v1.1 package](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) downloads about 365 MB and installs about 406 MB of files. Allow space for both during setup. The bridge uses a CPU engine with English and Chinese lexicons.

```sh
uv pip install --python .venv/bin/python -r python/requirements-voice.txt
.venv/bin/python -I python/bootstrap.py voice
.venv/bin/python -I python/bootstrap.py voice --verify
```

### Local author and reviewer on Apple silicon

The optional weights require about 6 GB of disk. Inference uses additional memory. Chinese and English generation can be slow, produce invalid JSON, omit qualifiers or misread evidence. [See the small local study](evaluation/README.md).

```sh
uv pip install --python .venv/bin/python -r python/requirements-mlx.txt
.venv/bin/python -I python/bootstrap.py qwen
.venv/bin/python -I python/bootstrap.py qwen --verify
npm run cli -- test --provider mlx --send
```

The [installer](../python/bootstrap.py) uses [pinned files and hashes](../python/models.json). Rerun it to resume an interrupted download. It checks existing installations before use and stops on mismatches. Use `--verify` to check without network access. Only run setup in a folder you control. Read the respective model terms before downloading or redistributing any outputs.

Default paths are `.venv/bin/python` and `.models/`. For Windows voice setups use `.venv\Scripts\python.exe`. Set `CITEMOTION_PYTHON` and `CITEMOTION_MODELS` for custom locations. Use a Python version supported by the wheels on your platform. Restart Studio after setup. The local helper runs one job per process and reloads weights each time. The persistent server in the [timing study](evaluation/README.md) differs from this cold-start path.

## External speech · 独立语音 API

Open **Export → Use a speech API**. Enter the base, model and voice identifier supplied by your service. Speech credentials are separate. The client requests [Speech-style audio](https://developers.openai.com/api/docs/guides/text-to-speech) via `POST /audio/speech` with `model`, `voice`, `input` and `response_format: "pcm"`. It requires raw, mono, 24 kHz signed 16-bit little-endian audio. A service that returns WAV, MP3, SSE or base64 JSON cannot be used in this mode. Import its finished track instead.

The CLI reads `CITEMOTION_SPEECH_BASE_URL` and optionally `CITEMOTION_SPEECH_API_KEY`. Environment credentials apply only to the matching base. The renderer makes one call per scene, in sequence. Review the narration before sending. The app does not retry failed charges. Use voices you have permission to use. Disclose synthesized audio when you share it.

```sh
npm run cli -- render out/my.story.json --voice api --speech-model MODEL_ID --speech-voice VOICE_ID --send --out out/voiced.mp4 --srt out/voiced.srt --timed out/voiced.story.json
```
