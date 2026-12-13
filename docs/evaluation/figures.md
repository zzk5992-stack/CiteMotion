# Can I start with the figures?

[Try the three example crops](https://zzk5992-stack.github.io/CiteMotion/?view=studio&sample=figures&lang=en) · [中文快速体验](https://zzk5992-stack.github.io/CiteMotion/?view=studio&sample=figures&lang=zh) · [Count records and document hashes](figure-counts.json) · [Language-model failures](README.md)

**中文摘要**　用编号图注定位原图，浏览器和命令行都在本地处理。前六篇论文首轮给出 61 个候选，三篇新材料首轮给出 30 个。修复表头裁切、长图和相邻表格后，同一批论文分别得到 65 和 32 个候选。数量无法说明正确率或召回率。下面的重叠率只对自制 PDF 的三个已知矩形成立。样片中的数字为虚构教学数据。真实论文请核对图例、单位、比较条件和分享权利。

## What we counted

The scan reads text geometry from numbered captions, estimates the column, and follows nearby ink or aligned table rules. It stops at a recognized references heading, 36 pages or 24 candidates. It skips rotated pages. An illustration is a suggestion that you can replace by hand. The scan has no OCR, vision model or network client.

We counted the cards returned for each PDF, before any manual acceptance. The first six PDFs had already been used for a separate [text-generation run](README.md). We reviewed their contact sheets and changed the detector. We then tried three different papers and found further issues. The replay includes those fixes. No human-labeled inventory of every caption exists, so neither set measures recall, precision or overall accuracy.

| Versioned PDF | First figures | First tables | Replay figures | Replay tables |
| --- | ---: | ---: | ---: | ---: |
| [Adam](https://arxiv.org/abs/1412.6980v1) | 4 | 0 | 4 | 0 |
| [DCGAN](https://arxiv.org/abs/1511.06434v1) | 8 | 0 | 8 | 1 |
| [XGBoost](https://arxiv.org/abs/1603.02754v1) | 13 | 3 | 13 | 4 |
| [RoBERTa](https://arxiv.org/abs/1907.11692v1) | 0 | 7 | 0 | 7 |
| [SimCLR](https://arxiv.org/abs/2002.05709v1) | 9 | 8 | 9 | 8 |
| [QLoRA](https://arxiv.org/abs/2305.14314v1) | 3 | 6 | 3 | 8 |
| **First six** | **37** | **24** | **37** | **28** |
| [ResNet](https://arxiv.org/abs/1512.03385v1) | 7 | 6 | 7 | 8 |
| [Attention Is All You Need](https://arxiv.org/abs/1706.03762v1) | 2 | 4 | 2 | 4 |
| [BERT](https://arxiv.org/abs/1810.04805v1) | 4 | 7 | 4 | 7 |
| **Next three** | **13** | **17** | **13** | **19** |

The first six used [163dcc0](https://github.com/zzk5992-stack/CiteMotion/tree/163dcc0). The new three used [dcab202](https://github.com/zzk5992-stack/CiteMotion/tree/dcab202). The replay used [1752333](https://github.com/zzk5992-stack/CiteMotion/tree/1752333) on the same files. Example failure modes from visual inspection follow.

- **Same count, different crops.** Running titles appeared above several SimCLR charts. Internal row labels were mistaken for paragraph breaks in RoBERTa tables. Rechecking the crops was essential even where the count stayed constant.
- **Tall diagrams.** ResNet Figure 3 on page 4 initially lost its top. Its proposed top edge moved from 25.87% to 9.52% of the page. Page 8 had two adjacent captions competing for the same table. The replay recovered separate regions for Tables 7 and 8. The two [synthetic regression tests](../../tests/gallery.test.ts) both failed against the earlier implementation.
- **Coverage gaps.** The references stop deliberately excludes some appendix figures, including attention visualizations in the Transformer paper. Unnumbered art, scanned pages and captions split across columns can be missing or incomplete. Very small legends may remain hard to read at video resolution.
- **The narration can still overreach.** On [ViT v1](https://arxiv.org/abs/2010.11929v1), a local Qwen3.5 9B draft using captions for Figures 1, 3 and 5 turned an equal-compute result into a claim of lower cost. A new [mechanical check](../../tests/grounding.test.ts) blocks that example on replay. A later draft retained the budget and frequency qualifier but added a scaling interpretation. Review the actual graph with the caption. Neither the writer nor the reviewer receives the pixels.

## Reproduce locally

After `npm ci` run the original two-page sample. No external downloads or model calls are made by these scripts.

```sh
npx --no-install tsx scripts/figure-study.ts
npm run cli -- sample --out out/toy.pdf
npm run cli -- inspect out/toy.pdf --figures --out out/toy.json --sheet out/toy.png
```

For the sample, intersection over union (IoU) is the area shared by the suggested and designed rectangles divided by their union. The three IoUs measured here are **0.9562**, **0.9617** and **0.9483**. These are development fixtures with known coordinates in [example.ts](../../src/core/example.ts). They check the coordinate system, including intentional margin padding. They give no estimate for real papers.

For the nine-paper replay, put the first six versioned PDFs in one directory and the next three in another. Use names like `1412.6980v1.pdf`. The script prints hashes, counts and the three fixture IoUs. Renderer and font differences can move crop boundaries. A contact sheet contains actual pixels from the paper. Keep it private unless you have permission to redistribute it.

```sh
npx --no-install tsx scripts/figure-study.ts /path/to/first-six /path/to/next-three
```
