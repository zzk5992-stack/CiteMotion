# What a local 9B model got wrong

[Choose between two recorded drafts](https://zzk5992-stack.github.io/CiteMotion/?lang=en&view=studio&sample=compare) · [One-scene rewrites and fixed synthetic input](takes.md) · [See the separate PDF figure evaluation and the ViT budget comparison](figures.md)

Can a small local model produce a paper short that is ready to publish? **Plan for an edit.** In one six-paper check, five drafts could be parsed and four returned a parseable review too. A plausible sentence still dropped important conditions. There is no paired cloud run, human rating panel, accuracy estimate or study of learning outcomes here.

**中文摘要**　选取六篇此前未用于本轮提示词调整的论文，固定材料筛选方式，要求本地 9B 模型生成中文四镜短片并自行复核。五篇可解析，四篇同时得到有效格式的复核。初稿成功请求的耗时中位数为 8.483 秒。原规则漏掉了一处相对提升和 top-1 限定。下面单列修改后回放结果。样本量小、模型同源、没有云端对照，不能据此宣称正确率或评判云端优劣。

## Why keep the failed runs?

We changed the output format after seeing invalid results. Repeating the same six inputs is useful for debugging. Only the last row below uses different papers. Each link contains per-paper timings in milliseconds, PDF hashes, excerpt IDs, candidate visual types and checks. A draft succeeds here if it compiles to the expected JSON and binds one scene to each selected excerpt. A review succeeds if its response parses and references valid scene numbers. Review requests run only after successful drafts.

| Run | Code | Papers | Compiled drafts | Parsed reviews / attempted | Observation |
| --- | --- | ---: | ---: | ---: | --- |
| [Development 1](dev-1.json) | [1952b58](https://github.com/zzk5992-stack/CiteMotion/tree/1952b58) | 6 | 4 | 4 / 4 | Initial output contract |
| [Development 2](dev-2.json) | [ccf89a9](https://github.com/zzk5992-stack/CiteMotion/tree/ccf89a9) | 6 | 5 | 5 / 5 | Named scene fields |
| [Development 3](dev-3.json) | [2fe4867](https://github.com/zzk5992-stack/CiteMotion/tree/2fe4867) | 6 | 6 | 5 / 6 | One draft needed a missing comma restored between complete scene objects |
| [New papers](new-papers.json) | [bbe2d07](https://github.com/zzk5992-stack/CiteMotion/tree/bbe2d07) | 6 | 5 | 4 / 5 | Different papers, updated prompt and selection, no separator repair |

The development papers were [MobileNets](https://arxiv.org/abs/1704.04861v1), [ALBERT](https://arxiv.org/abs/1909.11942v1), [ViT](https://arxiv.org/abs/2010.11929v1), [GAT](https://arxiv.org/abs/1710.10903v1), [iTransformer](https://arxiv.org/abs/2310.06625v1) and [DDIM](https://arxiv.org/abs/2010.02502v1). After the separator repair the DDIM draft still described a 10–50× statement as a hundredfold change. A local check blocked it. Other changes across commits prevent attribution of all differences to a single intervention.

## The new-paper pass

| Paper and version | Draft time | Compiled | Review parsed | What happened |
| --- | ---: | --- | --- | --- |
| [DCGAN](https://arxiv.org/abs/1511.06434v1) | 8.942 s | yes | yes | Scope and hedge cautions |
| [RoBERTa](https://arxiv.org/abs/1907.11692v1) | 8.483 s | yes | yes | Attribution caution |
| [QLoRA](https://arxiv.org/abs/2305.14314v1) | — | no | skipped | Storyboard contract rejected |
| [SimCLR](https://arxiv.org/abs/2002.05709v1) | 8.404 s | yes | no | Invalid review JSON. Scene 3 lost “relative” and “top-1” and added a dataset absent from that excerpt. |
| [XGBoost](https://arxiv.org/abs/1603.02754v1) | 9.065 s | yes | yes | No mechanical flag in this run |
| [Adam](https://arxiv.org/abs/1412.6980v1) | 6.638 s | yes | yes | Scene 3 added an efficiency claim unsupported by that excerpt. |

Median per successful draft request was 8.483 seconds, excluding parsing the PDF, the second model call, speech, rendering and any manual work. The model ran in an already-started local HTTP server. No percentiles are inferred beyond this tiny sample. The user-facing MLX helper loads a model in a new process per job.

Across the 24 **proposed** shots for all six PDFs, 17 used highlighted source text, five a numeric graphic, and two a mechanism diagram. This count includes the QLoRA proposal even though generation failed. It measures selection behavior before generation. The six bilingual playable examples are separately edited and outside both cohorts.

### Regression, separated from evaluation

The old checker blocked none of these five drafts. During inspection we found the SimCLR and Adam issues above. We added narrow checks and replayed the saved outputs without calling a model again. [Replay records](rule-replay.json) contain 1-based scene numbers, severity and rule names. The revised checks block the two omitted qualifiers and flag the added dataset and efficiency claim for review. These examples informed the rules. A clean future evaluation needs a different set. [Regression tests](../../tests/grounding.test.ts) use small examples.

## Repeat the procedure

1. Use the code revision listed for the run, plus the exact PDF versions named above. Verify each PDF's SHA-256 against the corresponding JSON. Name files like `1511.06434v1.pdf`. Retrieve only copies you have permission to use.
2. The development machine used Apple silicon with 32 GiB of unified memory, Python 3.12, `mlx-lm 0.32.2`, `mlx 0.32.5` and [these quantized Qwen3.5-9B weights](https://huggingface.co/mlx-community/Qwen3.5-9B-4bit/tree/8b2b98c00a6b4d291155e4890773ca8f769aee53). [Set up the weights](../providers.md#local-author-and-reviewer-on-apple-silicon) with the current installer first. Keep the model and virtual environment locally when switching revisions.
3. Start the server in one terminal. Keep it bound to loopback. This runtime may have different defaults from the one-shot MLX adapter.

```sh
.venv/bin/python -I -m mlx_lm.server --model "$PWD/.models/qwen9" \
  --host 127.0.0.1 --port 19143 --allowed-origins http://127.0.0.1:19143 \
  --chat-template-args '{"enable_thinking":false}'
```

4. In the other terminal, run `npm ci` and select the cohort. The script refuses to reuse an existing output directory. Use dedicated local test credentials or remove `CITEMOTION_BASE_URL` and `CITEMOTION_API_KEY`. Running this script explicitly requests drafts and reviews from the supplied loopback port.

```sh
npx tsx scripts/study.ts .local/papers .local/new-run 19143 validation
```

For development runs omit `validation`. Each run uses automatic selection, the results angle, Chinese output, and the same model for writing and review. Generation may differ by runtime or sampling. The JSON files record what happened on these runs. Repeating the procedure is a check of behavior, with no expectation of byte-for-byte reproduction.

Only reviewable metadata is published here. Original PDFs and private drafts stay outside the repository, so readers cannot use these files alone to independently adjudicate the prose. Never upload `*.private.json`. Inspect any metadata before sharing it, especially when studying private work.
