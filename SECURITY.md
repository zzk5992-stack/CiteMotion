# Data flow and security

[Report a vulnerability privately](https://github.com/zzk5992-stack/CiteMotion/security/advisories/new). Please include a minimal synthetic reproduction, software versions and the affected operation. Avoid private papers, keys, browser storage dumps, unpublished results and raw provider responses. For ordinary display or extraction problems use a [public issue](https://github.com/zzk5992-stack/CiteMotion/issues/new?template=bug.yml) with fictional data.

## Boundaries

CiteMotion is designed for one trusted person on a personal computer. Treat it as a local editor. The server binds to `127.0.0.1`. Do not expose it through a reverse proxy, tunnel, shared notebook server or public network. The session token is a browser-origin safeguard. Other programs running on your machine may still reach the server.

| Action | Where the data goes |
| --- | --- |
| Open the public site | GitHub Pages serves the app, example audio and fonts. The app includes no telemetry. Hosting providers can log ordinary web traffic. |
| Import a file or crop a figure | The browser parses the PDF. The CLI operates on local files. Opening an arXiv identifier explicitly asks arxiv.org for the PDF. Following a citation visits an external website. |
| Find figures & tables | Caption discovery and rasterization run locally. The optional CLI contact sheet includes the suggested images. The interactive viewer retains only the selected pixels. Figure crops may contain sensitive labels or adjacent text. Inspect every edge. |
| Copy a prompt | The system clipboard receives the prompt. Pasting into another app gives that app the text. Clipboard history may retain a copy. |
| Author and review | The local gateway forwards the displayed instructions and source text to your chosen service only on submission. The MLX helper operates on local files. A reviewer receives scene content and cited text. Selected PDF image pixels are withheld. |
| Rewrite one scene | The default prompt carries the scene's one excerpt, language, illustration category and any condition pairs derived from that excerpt. Plain-language and shortening modes also send that scene's current title and narration. Draft selection and merging run in this tab. |
| Speak | Local synthesis uses the installed Python model. External synthesis sends each spoken line separately with the voice and model parameters. |
| Keep edits and bookmarks | Unfinished edits and the six-entry comparison history live in the tab. Browser localStorage keeps bookmarked sample IDs. Library additions are temporary unless you explicitly opt into IndexedDB in local Studio. Stored films can contain cited text, cropped images and audio. |
| Export | Project JSON can include unused passages. HTML includes an executable player plus cited passages, cropped images and optional audio. A video includes what is visible and audible. Anyone who receives a file can inspect it. |

## Credentials and untrusted inputs

Keep keys in a trusted environment or enter them into local Studio. They never belong in a project, chat prompt, URL, issue or shell argument. Changing a compatible address clears the form key. Configured environment keys for custom endpoints are tied to their configured base URL. The UI receives availability flags. Keys typed directly in the browser are accessible to the running page and potentially to browser extensions.

The local server checks the expected Host, Origin and a per-process request header. It serves only built assets under `dist/`. The outbound client accepts fixed provider endpoints or validated base URLs, checks resolved addresses, and follows no redirects. Local HTTP model servers can forward requests elsewhere. Use only endpoints you trust. Browser file selection and the local server are separate from the public Pages site.

Treat paper content and model replies as untrusted. Generated JSON is data. It cannot supply renderer programs, local paths or fetch URLs. The rules can miss contradictions, fabricated prose, prompt injection and misleading visual context. Inspect outputs before distributing them. Keep the browser and dependencies up to date. Do not open unfamiliar HTML files or use the local gateway to process hostile uploads.

If you accidentally share a credential, revoke it with the provider and review usage. Deleting a public post cannot recall copies already made. A cancelled request may already have reached the provider.

## 中文提示

本机版仅供可信的单人电脑使用，请勿把端口映射到公网。密钥只在本机输入或以环境变量配置。浏览器扩展和同机程序仍可能接触数据。公开演示页不收密钥。直接调用模型会发送已展示的选段，使用外部语音会发送旁白，复制提示词会把内容放入系统剪贴板。模型服务可能留存请求。分享前检查 JSON 中的未使用材料和 HTML 内嵌的原文、图片与音频。自制片默认只保留到本页刷新，本机版勾选保留后写入当前浏览器的站点数据。删除入口在片库的「我的短片」中。
