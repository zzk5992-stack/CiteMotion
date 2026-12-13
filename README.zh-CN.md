# CiteMotion · 帧读

**把论文做成能动手试的短视频。** 先猜一次、拖一下参数，再点开这一镜对应的论文页。

[**直接刷论文**](https://zzk5992-stack.github.io/CiteMotion/?lang=zh) · [在线制作](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&view=studio) · [下载样片](https://github.com/zzk5992-stack/CiteMotion/releases/latest) · [English](README.md)

[![实际界面演示，选择行人路线、改变窗口步长、给图像加噪声](docs/assets/watch-zh.webp)](https://zzk5992-stack.github.io/CiteMotion/?lang=zh)

行人走到路口，模型给出 20 条可能的路线。你现在选一条。等行人走完，再从中挑一条最接近真实路线的。**两次挑选，手头的信息有什么不同？** [打开 Social GAN 样片试一次。](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&story=social)

帧读包含播放器、短片工作台和命令行工具。每个镜头都有对应的原文选段或读文笔记。语言模型负责讲解，程序绘制图示，用户能逐镜修改。可以导出竖屏视频、组会用的横屏片段，或者**一个断网也能播放和交互的 HTML 文件**。

## 一分钟体验

1. [打开演示页](https://zzk5992-stack.github.io/CiteMotion/?lang=zh)，选一条路线，点「揭晓」。手机向上滑，电脑按 ↓ 切换论文。
2. [试试 PatchTST](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&story=patch)，把输入长度固定在 336，窗口长度 16，步长 8。勾选、取消末尾补齐，看看为什么会差一个窗口。
3. [从示例 PDF 里挑三张图表](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&view=studio&sample=figures)，点「生成图注分镜」，再试试「特写或标注」。选择「导出 → 离线互动短片」，对方用浏览器打开文件就能跟着操作。
4. [试着逐镜挑稿](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&view=studio&sample=compare)。同一段原文，两种讲法，先选再看来源。第 3 镜有两个不同的比较对象，第 4 镜里有一版少了一个限定词。

公开页无需注册或密钥。PDF 在浏览器内解析，支持复制提示词到常用对话工具再粘贴回复。六篇论文各有中英两版，样片单独编排，使用原创示意图和合成配音。示例 PDF 使用虚构教学数据。自动生成的初稿质量因论文和模型而异。

## 先挑图，再讲结论

[![从两页示例 PDF 依次选择图表，给画面添加标注，在播放页放大查看](docs/assets/figures-zh.webp)](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&view=studio&sample=figures)

打开论文，点「从原图和表格起稿」，按讲述顺序选 1 到 4 张。方法图适合把镜头推近再拉回。对比实验可以在全图中框出一组点，保留坐标轴和图例。观众暂停后也能自己放大细节，下载的 HTML 同样支持。

模型只能读到所选图注等文字，看不到图像。如果图注只写了“主要结果”，请补选正文证据，或对照表格自己写讲解。[九篇论文的试用记录和失败案例](docs/evaluation/figures.md)

## 在本机启动工作台

安装带 npm 的 Node.js 24 或 22.13+。基础功能无需 Python、显卡、模型权重和 FFmpeg。

```sh
git clone https://github.com/zzk5992-stack/CiteMotion.git
cd CiteMotion
npm ci
npm run studio
```

打开 [127.0.0.1:7860 中文工作台](http://127.0.0.1:7860/?lang=zh&view=studio)。以后可用 `npm run serve` 启动，更新代码后重新构建。本机版支持直连模型、获取 arXiv 论文和可选的本地配音。

| 环节 | 你能决定什么 |
| --- | --- |
| 选材 | 导入 PDF、TXT、Markdown、项目 JSON 或 arXiv 编号。挑选 1 至 4 段材料并排序。 |
| 起稿 | 保留原文，自行改写，粘贴外部模型的回答，或接入 Ollama、Apple MLX、OpenAI、Anthropic、Gemini、DeepSeek、OpenRouter 及兼容接口。 |
| 单镜改写 | 只重写拿不准的一镜。可以单独换模型，从选段重写、讲得通俗些或缩短讲解。对照最近三条建议再决定。 |
| 核对 | 逐镜查看页码、数字、单位和实验条件。同样的材料可换模型生成、对比，也可以单独指定复核模型。复核只给建议。 |
| 配图配音 | 使用程序图示、原文聚焦，或在引用页框选原图。可以导入录音、用本机语音模型，也可以单独选择语音 API。 |
| 刷片与分享 | 自制片可以加入播放队列。导出 MP4、WebM、互动 HTML、SRT、PNG 或可编辑 JSON。命令行版用 FFmpeg 编码 MP4。 |

[![帧读中文工作台，左侧选择原文，中间预览，右侧编辑镜头](docs/assets/studio-zh.jpg)](docs/guide.md)

[操作指南](docs/guide.md) · [模型和语音配置](docs/providers.md) · [隐私边界](SECURITY.md) · [参与开发](CONTRIBUTING.md)

## 命令行生成第一条视频

安装支持 H.264 的 FFmpeg。项目已附带样片音轨。为防止覆盖已有文件，重复运行时请更换输出文件名。

```sh
npm run cli -- check examples/zh/social.json
npm run cli -- render examples/zh/social.json --out out/social.mp4 --short 1080 --srt out/social.srt
```

从自己的论文提取图表可运行 `npm run cli -- inspect paper.pdf --figures --out out/paper.json --sheet out/figures.png`。预览图含论文原图，请按分享权限妥善保管。再用 `npm run cli -- draft out/paper.json --lang zh --prompt` 查看将发送的材料。[完整示例](docs/guide.md#command-line)

## 本地小模型够用吗？

[**用四个镜头试一次**](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&view=studio&sample=compare)。同一个模型整片起稿和逐镜写各做了一版，使用虚构的鸟鸣分类材料。每一镜随机排列，选完可以把喜欢的讲解合进同一条片子。[查看两组原始输出、耗时和复测方法](docs/evaluation/takes.md)。

[![逐镜选稿，判断哪个版本说清了相对提升和持平各自的比较对象](docs/assets/compare-zh.png)](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&view=studio&sample=compare)

在第二批六篇新论文上，本机 4 位量化 Qwen3.5 9B 有 **5 篇生成了可解析初稿，4 篇同时拿到格式有效的复核结果**。五次成功起稿的耗时中位数为 8.48 秒。有一镜省略了「相对」和「top-1」两个限定。修订后的规则能在回放中发现这个案例。还没有同条件的云端模型对照。

这批材料自动选择的镜头中，仍有 17 / 24 使用原文聚焦。想做出样片的效果，需要选对证据、调整讲解和构图。复杂表格、他人工作、数据集名称与因果措辞尤其值得回到原文核实。[逐篇记录、失败案例和复现方法](docs/evaluation/README.md)

## 一起做一篇

选一条能通过改变参数、调换比较对象或去掉条件来理解的结论。先给出原文页码和一个可以复算的例子。[贡献指南](CONTRIBUTING.md) · [提名论文](https://github.com/zzk5992-stack/CiteMotion/issues/new?template=paper.yml)

滑动阅读的想法来自 [PaperScroll](https://github.com/yanggoumao2/paperscroll)。帧读独立实现，原创代码按 [MIT](LICENSE) 授权。[论文与第三方鸣谢](THIRD_PARTY_NOTICES.md)
