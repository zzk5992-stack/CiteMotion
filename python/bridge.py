"""Private, single-use helper. Only the two fixed operations below can be invoked."""

import base64
import io
import json
import os
import re
import sys
import wave
from pathlib import Path

MODELS = Path(os.environ.get("CITEMOTION_MODELS", ".models"))


def complete(job):
    from mlx_lm import generate, load
    from mlx_lm.sample_utils import make_sampler

    model, tokenizer = load(str(MODELS / "qwen9"), tokenizer_config={"trust_remote_code": False})
    prompt = tokenizer.apply_chat_template(
        job["messages"], tokenize=True, add_generation_prompt=True, enable_thinking=False
    )
    answer = generate(
        model, tokenizer, prompt=prompt, max_tokens=min(int(job["tokens"]), 2200),
        sampler=make_sampler(temp=0), verbose=False,
    )
    return {
        "raw": answer,
        "usage": {
            "input_tokens": len(prompt),
            "output_tokens": len(tokenizer.encode(answer, add_special_tokens=False)),
        },
    }


SMALL = ("zero one two three four five six seven eight nine ten eleven twelve thirteen "
         "fourteen fifteen sixteen seventeen eighteen nineteen").split()
TENS = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split()


def integer(n):
    if n < 20:
        return SMALL[n]
    if n < 100:
        return (TENS[n // 10] + " " + (SMALL[n % 10] if n % 10 else "")).strip()
    for base, name in ((10**9, "billion"), (10**6, "million"), (1000, "thousand"), (100, "hundred")):
        if n >= base:
            return integer(n // base) + " " + name + (" " + integer(n % base) if n % base else "")


def speakable(line, lang, lexicon):
    """Avoid silent out-of-vocabulary acronyms in the bilingual voice."""
    line = line.replace("−", "-").replace("++", " plus plus ").replace("×", " times " if lang=="en" else "乘以")
    line = re.sub(r"(?<=\d),(?=\d{3}(?:\D|$))", "", line)
    if lang == "en":
        def number(m):
            parts = m[0].split(".")
            whole = integer(int(parts[0])) if len(parts[0]) < 12 else " ".join(SMALL[int(c)] for c in parts[0])
            return " " + whole + (" point " + " ".join(SMALL[int(c)] for c in parts[1]) if len(parts)>1 else "") + " "

        line = re.sub(r"\d+(?:[.]\d+)?", number, line.replace("%", " percent "))
    else:
        line = re.sub(r"(\d+(?:\.\d+)?)\s*%", r"百分之\1", line)
        line = re.sub(r"(\d+)\.(\d+)", lambda m: m[1]+"点"+"".join("零一二三四五六七八九"[int(c)] for c in m[2]), line)
        line = line.replace("ResNet", "残差网络").replace("LoRA", "洛拉")
    terms = {"imagenet":"image net", "resnet":"res net", "gan":"gan", "patchtst":"patch T S T",
             "gpt":"G P T", "waymo":"way mo", "ms":"milliseconds", "ade":"A D E", "bert":"bert"}

    def expand(m):
        t=m[0]
        if t.lower() in terms:
            return " "+terms[t.lower()]+" "
        if t.isupper() or t.lower() not in lexicon:
            return " "+" ".join(t.upper())+" "
        return t.lower()

    return re.sub(r"\s+", " ", re.sub("[A-Za-z]+", expand, line)).strip()


def narrate(job):
    import numpy as np
    import sherpa_onnx as onnx

    folder = MODELS / "kokoro-multi-lang-v1_1"
    def file(name):
        return str(folder / name)

    lang = job["lang"]
    speaker = {"en": [0, 1, 2], "zh": [3, 41, 58]}[lang][job.get("voice", 0)]
    conf = onnx.OfflineTtsKokoroModelConfig(
        model=file("model.onnx"), voices=file("voices.bin"), tokens=file("tokens.txt"),
        lexicon=",".join([str(Path(__file__).with_name("pronounce.txt")), file("lexicon-zh.txt"), file("lexicon-us-en.txt")]),
    )
    engine_conf = onnx.OfflineTtsConfig(
        model=onnx.OfflineTtsModelConfig(kokoro=conf, num_threads=3),
        rule_fsts=file("number-zh.fst"), max_num_sentences=1, silence_scale=0.22,
    )
    if not engine_conf.validate():
        raise RuntimeError("Check Kokoro resources")
    engine = onnx.OfflineTts(engine_conf)
    lexicon = {x.split()[0] for x in (folder / "lexicon-us-en.txt").read_text().splitlines() if x}
    output=io.BytesIO()
    lengths=[]
    rate=24000
    with wave.open(output,"wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        for line in job["lines"]:
            spoken=speakable(line,lang,lexicon)
            samples=engine.generate(spoken, sid=speaker, speed=1.06 if lang=="zh" else 1.02)
            a=np.asarray(samples.samples, dtype=np.float32)
            hits=np.flatnonzero(np.abs(a)>.006)
            if not len(hits) or not np.isfinite(a).all() or samples.sample_rate!=rate:
                raise ValueError("Bad audio")
            a=a[max(0,hits[0]-1000):hits[-1]+2000].copy()
            a*=min(3,0.85/np.max(np.abs(a)),.115/np.sqrt((a*a).mean()))
            edge=min(len(a)//2,200)
            a[:edge]*=np.linspace(0,1,edge)
            a[-edge:]*=np.linspace(1,0,edge)
            length=max(rate*2,round((len(a)+.88*rate)/(rate/30))*(rate//30))
            if length>35*rate:
                raise ValueError("Shorten the narration")
            out=np.zeros(length,dtype="<i2")
            start=round(.24*rate)
            out[start:start+len(a)]=(a*32767).astype("<i2")
            wav.writeframes(out.tobytes())
            lengths.append(length/rate)
    return {"seconds": lengths, "wav": base64.b64encode(output.getvalue()).decode("ascii")}


if __name__ == "__main__":
    request = json.load(sys.stdin)
    response = {"mlx": complete, "voice": narrate}[sys.argv[1]](request)
    print(json.dumps(response, ensure_ascii=False))
