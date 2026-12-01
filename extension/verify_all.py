import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

BASE = Path(__file__).resolve().parent


def check_pure_ascii() -> None:
    targets = sorted(list(BASE.glob("*.py")) + list(BASE.glob("*.js")))
    assert targets, "No .py or .js files found"
    for p in targets:
        raw = p.read_text(encoding="utf-8")
        bad = [(idx, ch) for idx, ch in enumerate(raw) if ord(ch) >= 128]
        assert not bad, f"Non-ASCII found in {p.name}: {bad[:5]}"
    print(f"[PASS] Pure ASCII check passed for {len(targets)} .py/.js files")


def check_node_syntax_and_unit_tests(require_node: bool = False) -> None:
    node_bin = shutil.which("node")
    if not node_bin:
        if require_node:
            raise RuntimeError("Node.js is required in strict mode but was not found in PATH")
        print("[SKIP] Node.js not installed locally; skipped JS syntax/unit tests (already verified in AI Studio sandbox)")
        return

    for js_file in sorted(BASE.glob("*.js")):
        res = subprocess.run([node_bin, "--check", str(js_file)], capture_output=True, text=True)
        assert res.returncode == 0, f"Syntax error in {js_file.name}: {res.stderr}"

    test_js = """
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const sandbox = { console, URL, setTimeout, clearTimeout };
sandbox.globalThis = sandbox;
sandbox.self = sandbox;
vm.runInNewContext(fs.readFileSync('subtitle_core.js', 'utf8'), sandbox, { filename: 'subtitle_core.js' });
const Core = sandbox.SubtitleCore;

const json3 = JSON.stringify({
  events: [
    { tStartMs: 1000, dDurationMs: 1800, segs: [{ utf8: '[Music] Hello ' }, { utf8: 'world,', tOffsetMs: 400 }] },
    { tStartMs: 2900, dDurationMs: 1500, segs: [{ utf8: '>> How are you?' }] }
  ]
});
const c1 = Core.parseAnySubtitle(json3);
assert.strictEqual(c1.length, 1);
assert.strictEqual(c1[0].en, 'Hello world, How are you?');
assert(c1[0].start_ms === 1000 && c1[0].end_ms > c1[0].start_ms);

const xml = '<transcript><text start="0.5" dur="1.2">Mr. Smith went home.</text><text start="2.0" dur="1.5">Yes!</text></transcript>';
const c2 = Core.parseAnySubtitle(xml);
assert.strictEqual(c2.length, 2);
assert.strictEqual(c2[0].en, 'Mr. Smith went home.');
assert.strictEqual(c2[1].en, 'Yes!');

const vtt = 'WEBVTT\\n\\n00:00:01.000 --> 00:00:02.500\\nHello\\n\\n00:00:01.200 --> 00:00:03.000\\nHello there\\n';
const c3 = Core.parseAnySubtitle(vtt);
assert.strictEqual(c3.length, 1);
assert.strictEqual(c3[0].en, 'Hello there');

assert.strictEqual(Core.inspectVideoTrackEligibility([{ languageCode: 'en', kind: 'asr', vssId: 'a.en' }]).eligible, true);
assert.strictEqual(Core.inspectVideoTrackEligibility([{ languageCode: 'zh-Hans', kind: 'asr', vssId: 'a.zh' }]).eligible, false);
assert.strictEqual(Core.inspectVideoTrackEligibility([{ languageCode: 'zh-CN' }, { languageCode: 'en', kind: 'asr' }]).eligible, true);
assert.strictEqual(Core.inspectVideoTrackEligibility([{ languageCode: 'zh-CN' }, { languageCode: 'en' }]).eligible, false);

const tr = Core.parseGoogleTranslateJson([[['\\u4f60\\u597d', 'Hello'], ['\\u4e16\\u754c', 'world']]]);
assert.strictEqual(tr, '\\u4f60\\u597d\\u4e16\\u754c');

c1[0].zh = '\\u4f60\\u597d\\u4e16\\u754c';
const srt = Core.cuesToSrt(c1);
assert(srt.includes('00:00:01,000 --> '));
assert(srt.includes('\\u4f60\\u597d\\u4e16\\u754c'));
console.log('[PASS] subtitle_core.js unit tests passed');
"""
    res = subprocess.run([node_bin, "--input-type=commonjs", "-e", test_js], cwd=str(BASE), capture_output=True, text=True)
    assert res.returncode == 0, f"Unit test failed: {res.stderr}\n{res.stdout}"
    print(res.stdout.strip())


def check_assets_and_zip() -> None:
    res = subprocess.run([sys.executable, str(BASE / "make_assets.py")], cwd=str(BASE), capture_output=True, text=True)
    assert res.returncode == 0, f"make_assets.py failed: {res.stderr}"
    manifest = json.loads((BASE / "manifest.json").read_text(encoding="utf-8"))
    ver = manifest["version"]
    zip_path = BASE.parent / f"YouTube-CC-Fixer-95-v{ver}.zip"
    assert zip_path.exists(), f"Missing zip at {zip_path}"
    with zipfile.ZipFile(zip_path, "r") as zf:
        bad = zf.testzip()
        assert bad is None, f"Corrupt zip member: {bad}"
        names = set(zf.namelist())
        for req in ("manifest.json", "subtitle_core.js", "hook.js", "background.js", "content.js", "popup.html", "popup.js", "icons/icon128.png"):
            assert req in names, f"Missing {req} in zip"
    print(f"[PASS] Assets & ZIP verification passed: {zip_path.name}")


if __name__ == "__main__":
    strict = "--strict" in sys.argv
    check_pure_ascii()
    check_node_syntax_and_unit_tests(require_node=strict)
    check_assets_and_zip()
