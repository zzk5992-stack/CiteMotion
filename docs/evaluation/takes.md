# Can a small model fix one shot?

[Choose between two drafts in English](https://zzk5992-stack.github.io/CiteMotion/?lang=en&view=studio&sample=compare) · [打开中文版逐镜挑稿](https://zzk5992-stack.github.io/CiteMotion/?lang=zh&view=studio&sample=compare) · [Inputs](../../examples/field-test.json) · [Original outputs](../../examples/field-results.json) · [Changes and timings](single-scene.json)

**先试第 3 镜。** 虚构的鸟鸣分类任务里，线性分类器在模拟验证集上的 top-1 准确率为 84%。Moss 是 80%，差 4 个百分点，相对提升 5%。另一个有监督基线跟它持平。只记住百分数，很容易讲错比较对象。第 4 镜还要判断“同等计算预算”和“通常”是否保留。你可以逐镜挑选、揭晓来源，再自己改稿。

![在同一段依据下挑选讲解，两个版本分别保留了不同的比较信息](../assets/compare-zh.png)

两版都来自同一台机器上的 4 位 Qwen3.5 9B。一个请求写四镜，另一个版本每次只写一镜。中文耗时分别为 8.880 秒和 11.812 秒，英文为 7.807 秒和 11.650 秒。各跑一次，使用本机 MLX 单次进程。逐镜版在中文第 3 镜保留了两组比较，到了第 4 镜却漏了“通常”。英文第 3 镜混入了中文。示例保留这些首轮输出，修订后复测另记。两种写法都需要人核对，未比较付费云端模型。更换模型时，先盲看讲解是否完整可靠，再考虑速度和费用。

## What you are choosing

A fictional bird-call exercise has four fixed passages. Studio displays the source and two possible explanations, with the order independently randomized on each scene. The names appear at the end. No preference keeps the current draft. Applying your choices keeps the current visuals, evidence, film title and palette. Only the selected headings, narration and estimated durations can change. The picks stay in this tab. There is no vote collection or leaderboard. People who already know a draft may recognize it.

Both sets were recorded on one machine with [the same local weights and environment](README.md#repeat-the-procedure). The [first pass](https://github.com/zzk5992-stack/CiteMotion/tree/f6991d5) used one four-scene call and four individual evidence-only calls per language. Each invocation started a new MLX process. Times include the local invocation and model load, with file caches potentially warm. They exclude preparing the input, user review, speech and rendering. The single-scene version borrows the whole draft's film title. The player compiles both from the saved words. The illustrated control and timing data come from the engine.

| Output | Whole draft | Four separate calls, summed | What to inspect |
| --- | ---: | ---: | --- |
| Chinese | 8.880 s | 11.812 s | The separate version kept both comparisons in shot 3 but lost “generally” in shot 4. |
| English | 7.807 s | 11.650 s | The separate version inserted the Chinese term for a tie into shot 3. The whole draft reports the gain over Moss and omits the tie. |

On the simulated validation set, the linear classifier with Reed features scores 84% top-1. Moss scores 80%. The absolute gap is four percentage points. The relative gain is (84 − 80) / 80 = 5%. A different, supervised baseline ties Reed. The mock comparison with Pine also assumes equal compute and says “generally”. Real forest recordings were never evaluated.

**False positives matter.** The original rules demanded a relative qualifier for an isolated absolute score and missed a named comparator after 相对. They now look for the percentage attached to the change. The revised rules still caution about the English heading claiming a win over Moss when a tie also appears elsewhere in the same excerpt. That particular win is supported. Inspect each flag in context.

After seeing those examples, we removed Chinese cue words from the English rewrite instructions and reinforced frequency qualifiers. We ran only the last two shots again in each language on [40461d8](https://github.com/zzk5992-stack/CiteMotion/tree/40461d8). The English shot stopped switching languages and the Chinese shot now includes the frequency qualifier. The [new text is recorded separately](single-scene.json). This is a development check on known examples. Neither the sample nor the edits measure general accuracy, and we did not run a cloud model.

## Try a different model

The original passages are fictional and have no private document content. Start by previewing what would be sent. These three commands require no model.

```sh
npm run cli -- draft examples/field-test.json --picks 1,2,3,4 --angle results --lang zh --prompt
npm run cli -- draft examples/field-test.json --picks 1,2,3,4 --angle results --lang zh --out out/seed.json
npm run cli -- rewrite out/seed.json --scene 3 --mode evidence --prompt
```

After [setting up a provider](../providers.md), repeat the inputs. Each command with `--send` invokes your chosen model once. Using an external service may incur charges. Replace `--provider mlx` with `--provider openai --model MODEL_ID` or another supported choice. Credentials belong in your environment. Change output paths between runs. For English, use `--lang en` for both drafts and point the rewrites at the English seed.

```sh
npm run cli -- draft examples/field-test.json --picks 1,2,3,4 --angle results --lang zh --provider mlx --send --out out/whole.json
npm run cli -- rewrite out/seed.json --scene 3 --mode evidence --provider mlx --send --out out/scene3.json
npm run cli -- check out/scene3.json
```

Repeat the second command for scenes 1, 2 and 4 with distinct filenames to cover all four passages. Each saved project changes only its requested scene. To compare complete drafts in Studio, import the two project JSON files consecutively. Click **Compare → Choose scene by scene**. For a fair comparison keep the paper, passage order, visual choices, output language and prompt revision fixed. Record failures as well as usable drafts. Check each title separately from the spoken words. A full draft and four separate calls differ in context, task and cost.

## Earlier development cases from real papers

We chose three previously inspected passages that had caused trouble. Each request started from the same excerpt without the old narration. These nine calls used the local MLX bridge. We adjusted instructions and checks between rounds. The first two rounds came from development versions before the feature commit. The third used the prompt in [5b39738](https://github.com/zzk5992-stack/CiteMotion/tree/5b39738). The [record](single-scene.json) gives PDF and excerpt hashes, prompt hashes, request timings and flags at the time of the run and on replay. Page numbers count PDF pages from one. No PDF, source excerpt, figure pixels or private draft is included for these three papers.

| Source | Round 1 | Round 2 | Round 3 |
| --- | --- | --- | --- |
| [SimCLR, p. 1](https://arxiv.org/abs/2002.05709v1) | The heading claimed a win while the narration said tie. | The narration omitted the linear classifier and introduced a test split. | The classifier returned. The baseline for the 7% relative gain remained unnamed. |
| [Adam, p. 1](https://arxiv.org/abs/1412.6980v1) | A positive comparison was turned into a claim of superiority. | The revision limited the statement to good performance in the comparison. | The more cautious wording remained. |
| [ViT, Fig. 5 on p. 7](https://arxiv.org/abs/2010.11929v1) | The new take preserved generally and equal compute. | Both qualifiers remained. | Both qualifiers remained. |

The source excerpts are retained locally by the evaluator. The public metadata cannot independently substantiate a full wording assessment for real papers. The synthetic test above makes that inspection possible for an original example. [See the separate whole-paper drafting study](README.md).
