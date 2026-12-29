"""Read-only shipping source gate: existing owned audio, no font/archival payload, private fields absent."""
from pathlib import Path
import hashlib
import json
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
AUDIO = {".m4a", ".mp3", ".wav", ".aac", ".ogg", ".flac", ".aiff", ".aif"}
FONTS = {".ttf", ".otf", ".woff", ".woff2", ".eot"}
PRIVATE = {"passage", "supporting_passage", "distractor_rationales", "private_notes", "raw_passage", "source_excerpt"}
ARCHIVED = {"Versions", "Corpus", "Course", "QuestionBank", "Designs to Base Everything On"}

def require(ok, reason):
    if not ok:
        raise ValueError(reason)

def git_blob(path):
    size = path.stat().st_size
    h = hashlib.sha1(("blob " + str(size) + "\0").encode())
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest(), size

def source_data(path):
    text = path.read_text(encoding="utf-8")
    if path.suffix == ".js":
        m = re.search(r"=\s*(\[|\{)", text)
        require(m is not None, "unrecognized bank structure: " + str(path))
        obj, _ = json.JSONDecoder().raw_decode(text[m.start(1):])
        return obj
    return json.loads(text)

def require_no_private_fields(obj, name):
    if isinstance(obj, dict):
        require(not PRIVATE.intersection(obj), "private editorial field in " + name)
        for x in obj.values():
            require_no_private_fields(x, name)
    elif isinstance(obj, list):
        for x in obj:
            require_no_private_fields(x, name)

def main():
    paths = {Path(x.decode()) for x in subprocess.check_output(
        ["git", "-C", str(ROOT), "ls-files", "-z"]).split(b"\0") if x}
    require(not any(p.parts[0] in ARCHIVED for p in paths), "archival/private corpus in release tree")
    require(not any(p.suffix.lower() in FONTS for p in paths), "font file in release tree")
    require(not any((ROOT / p).is_symlink() for p in paths), "symlink in release tree")
    manifest = json.loads((ROOT / "Tools/owned_audio_git_manifest.json").read_text())
    expected = {Path(k): v for k, v in manifest["assets"].items()}
    actual = {p for p in paths if p.suffix.lower() in AUDIO}
    require(actual == set(expected), "runtime audio asset identity set changed")
    require(len(actual) == manifest["asset_count"] == 281, "wrong audio file count")
    require(sum(v["bytes"] for v in expected.values()) == manifest["byte_count"] == 29_440_939, "wrong original audio byte total")
    for p, spec in expected.items():
        require(git_blob(ROOT / p) == (spec["git_blob"], spec["bytes"]), "owned audio blob changed: " + str(p))
    boot = source_data(ROOT / "Web/data/boot_assets.js")
    require(len(boot) == 314 and not any(x["kind"] == "font" for x in boot), "unexpected boot asset count or font")
    require({Path("Web") / x["src"] for x in boot if x["kind"] == "audio"} == actual, "boot audio manifest mismatch")
    require(not re.search(r"url\([^)]*\.(?:ttf|otf|woff2?|eot)", (ROOT / "Web/styles.css").read_text(), re.I),
            "downloadable font URL in release CSS")
    app = (ROOT / "Web/app.js").read_text()
    require("var Sound = (function" in app and "FAST_SFX" in app and "window.AudioContext" in app,
            "complete audio playback backend missing")
    expected_banks = {"Web/data/clues.js": 6051, "Web/data/clues_fa.js": 6051}
    for course, count in [("iran-in-world-politics", 693), ("qajars", 512), ("pahlavis", 512)]:
        for lang in ("en", "fa"):
            expected_banks[f"Web/courses/{course}/data/bank-{lang}.js"] = count
    for name, count in expected_banks.items():
        obj = source_data(ROOT / name)
        require(len(obj) == count, "unexpected bank size: " + name)
        require_no_private_fields(obj, name)
    require_no_private_fields(source_data(ROOT / "App/Resources/persian_clues.json"), "legacy Persian copy")
    for workflow in ("pages.yml", "itch.yml"):
        text = (ROOT / ".github/workflows" / workflow).read_text()
        require("workflow_dispatch:" in text and "if: ${{ inputs.publish == true }}" in text
                and not re.search(r"^\s*push:\s*$", text, re.M), "automatic external deployment trigger")
    print("PASS: 281 exact existing owned audio blobs; 314 boot assets; 8 full clean play banks; no font/archive/private payload; manual external publishing only.")
if __name__ == "__main__":
    main()
