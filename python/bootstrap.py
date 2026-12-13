"""Install optional, pinned weights into .models. No packages or code are executed."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import sys
import tarfile
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

HERE = Path(__file__).resolve().parent
MANIFEST = json.loads((HERE / "models.json").read_text(encoding="utf-8"))
MIB = 1024 * 1024


def valid(path, spec):
    if path.is_symlink() or not path.is_file() or path.stat().st_size != spec["bytes"]:
        return False
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest() == spec["sha256"]


def fetch(url, path, spec):
    """Keep resumable partials separate from any path the inference runtime can use."""
    if valid(path, spec):
        return
    tmp = path.with_name(path.name + ".partial")
    if path.exists() or tmp.is_symlink():
        raise ValueError(f"Unexpected file at {path}. Inspect before retrying.")
    size = spec["bytes"]
    for attempt in range(4):
        if valid(tmp, spec):
            tmp.replace(path)
            return
        n = tmp.stat().st_size if tmp.exists() else 0
        if n >= size:
            tmp.unlink()
            n = 0
        headers = {"User-Agent": "CiteMotion-model-setup/1", "Accept-Encoding": "identity"}
        if n:
            headers["Range"] = f"bytes={n}-"
        try:
            with urlopen(Request(url, headers=headers), timeout=120) as res:
                if not res.url.startswith("https://"):
                    raise ValueError("Expected an HTTPS model download.")
                if res.status == 200:
                    n = 0
                elif res.status != 206 or not res.headers.get("Content-Range", "").startswith(f"bytes {n}-"):
                    raise ValueError("Unexpected download offset. Check network settings.")
                last = 0
                with tmp.open("ab" if n else "wb") as stream:
                    while block := res.read(MIB):
                        n += len(block)
                        if n > size:
                            raise ValueError(f"{path.name} exceeds the pinned length.")
                        stream.write(block)
                        if n - last >= 64 * MIB or n == size:
                            print(f"{path.name}  {100 * n / size:.1f}%", flush=True)
                            last = n
            if n == size:
                if not valid(tmp, spec):
                    tmp.unlink()
                    raise ValueError(f"{path.name} failed SHA-256 verification.")
                tmp.replace(path)
                return
        except (TimeoutError, URLError, ConnectionError, HTTPError) as error:
            print(f"Download interrupted ({type(error).__name__}).", file=sys.stderr)
        if attempt < 3:
            time.sleep(2 ** attempt)
    raise ValueError(f"Could not fetch {path.name}. Rerun to resume.")


def verify(folder, files):
    bad = [name for name, spec in files.items() if not valid(folder / name, spec)]
    if bad:
        raise ValueError(f"{folder.name} is incomplete or changed: {', '.join(bad)}")


def unpack_voice(archive, stage, spec):
    # No extractall, symlinks, executable archive metadata, or optional eSpeak tree.
    allowed = {spec["name"] + "/" + name: name for name in spec["files"]}
    with tarfile.open(archive, mode="r|bz2") as tar:
        for entry in tar:
            name = allowed.get(entry.name.removeprefix("./"))
            if not name or valid(stage / name, spec["files"][name]):
                continue
            if not entry.isfile() or entry.size != spec["files"][name]["bytes"]:
                raise ValueError(f"Unexpected voice archive entry for {name}.")
            source = tar.extractfile(entry)
            if source is None:
                raise ValueError(f"Could not read {name}.")
            with source, tempfile.NamedTemporaryFile(dir=stage, delete=False) as stream:
                shutil.copyfileobj(source, stream, MIB)
                tmp = Path(stream.name)
            if not valid(tmp, spec["files"][name]):
                tmp.unlink()
                raise ValueError(f"{name} failed SHA-256 verification.")
            tmp.replace(stage / name)


def setup(which, root, check):
    qwen = which == "qwen"
    spec = MANIFEST["qwen" if qwen else "tts"]
    folder = root / ("qwen9" if qwen else spec["name"])
    for name in spec["files"]:
        if not name or Path(name).name != name or name in {".", ".."}:
            raise ValueError("Invalid manifest.")
    if check or folder.exists():
        verify(folder, spec["files"])
    else:
        stage = root / ("." + folder.name + "-install")
        if stage.is_symlink():
            raise ValueError("Refusing a linked installation folder.")
        stage.mkdir(parents=True, exist_ok=True)
        if qwen:
            base = "https://huggingface.co/{repo}/resolve/{commit}/".format(**spec)
            for name, record in spec["files"].items():
                fetch(base + name, stage / name, record)
        else:
            archive = root / (spec["name"] + ".tar.bz2")
            existed = archive.exists()
            fetch(spec["url"], archive, spec["archive"])
            unpack_voice(archive, stage, spec)
        verify(stage, spec["files"])
        if set(p.name for p in stage.iterdir()) != set(spec["files"]):
            raise ValueError("Unexpected files in the staging folder.")
        stage.rename(folder)
        if not qwen and not existed:
            archive.unlink()
    print(f"{folder.name} verified ({len(spec['files'])} files)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("component", choices=["voice", "qwen", "all"])
    parser.add_argument("--verify", action="store_true", help="Offline verification only")
    parser.add_argument("--dir", type=Path, default=os.environ.get("CITEMOTION_MODELS", HERE.parent / ".models"))
    args = parser.parse_args()
    try:
        for name in (["voice", "qwen"] if args.component == "all" else [args.component]):
            setup(name, args.dir, args.verify)
    except (ValueError, OSError, tarfile.TarError) as error:
        parser.exit(1, f"Setup stopped. {error}\n")
