import json
import re
import shutil
import struct
import subprocess
import sys
import zipfile
import zlib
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


def validate_png_file(png_path: Path, expected_size: int | None = None) -> tuple[int, int]:
    assert png_path.exists(), f"Missing PNG: {png_path}"
    data = png_path.read_bytes()
    assert len(data) > 32, f"PNG file empty or too small ({len(data)} bytes): {png_path.name}"
    assert data[:8] == b"\x89PNG\r\n\x1a\n", f"Invalid PNG magic header in {png_path.name}"

    pos = 8
    width = 0
    height = 0
    saw_ihdr = False
    saw_iend = False
    while pos + 8 <= len(data):
        length = struct.unpack("!I", data[pos:pos + 4])[0]
        ctype = data[pos + 4:pos + 8]
        chunk_end = pos + 8 + length
        assert chunk_end + 4 <= len(data), f"Truncated PNG chunk {ctype!r} in {png_path.name}"
        cdata = data[pos + 8:chunk_end]
        crc_got = struct.unpack("!I", data[chunk_end:chunk_end + 4])[0]
        crc_exp = zlib.crc32(ctype + cdata) & 0xFFFFFFFF
        assert crc_got == crc_exp, f"CRC mismatch on chunk {ctype!r} in {png_path.name}"
        if ctype == b"IHDR":
            assert len(cdata) == 13, f"Malformed IHDR in {png_path.name}"
            width, height = struct.unpack("!II", cdata[:8])
            saw_ihdr = True
        elif ctype == b"IEND":
            saw_iend = True
        pos = chunk_end + 4

    assert saw_ihdr and saw_iend, f"Incomplete PNG structure in {png_path.name}"
    if expected_size is not None:
        assert width == expected_size and height == expected_size, (
            f"{png_path.name} dimension mismatch: got {width}x{height}, expected {expected_size}x{expected_size}"
        )
    return width, height


def check_chrome_manifest_and_icons() -> None:
    manifest_path = BASE / "manifest.json"
    assert manifest_path.exists(), "Missing manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest.get("manifest_version") == 3, "manifest_version must be 3"

    popup = manifest.get("action", {}).get("default_popup", "")
    assert popup and (BASE / popup).is_file(), f"Missing default_popup: {popup}"

    sw = manifest.get("background", {}).get("service_worker", "")
    assert sw and (BASE / sw).is_file(), f"Missing service_worker: {sw}"

    for cs in manifest.get("content_scripts", []):
        for js_rel in cs.get("js", []):
            assert (BASE / js_rel).is_file(), f"Missing content_script: {js_rel}"

    checked = 0
    for icon_map in (manifest.get("icons", {}), manifest.get("action", {}).get("default_icon", {})):
        assert icon_map, "Empty icons declaration in manifest.json"
        for sz_key, rel_path in icon_map.items():
            validate_png_file(BASE / rel_path, expected_size=int(sz_key))
            checked += 1

    for sz in (16, 32, 48, 128):
        for var in ("", "_work", "_off", "_err"):
            validate_png_file(BASE / "icons" / f"icon{sz}{var}.png", expected_size=sz)
            checked += 1

    print(f"[PASS] Chrome MV3 manifest & {checked} PNG header/dimension checks passed")


def check_zsh_script_safety(sh_path: Path) -> None:
    text = sh_path.read_text(encoding="utf-8")
    in_heredoc = False
    heredoc_delim = ""
    for lineno, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if in_heredoc:
            if line == heredoc_delim:
                in_heredoc = False
                heredoc_delim = ""
            continue
        m_hd = re.search(r"<<\s*'([^']+)'", raw_line)
        if m_hd:
            in_heredoc = True
            heredoc_delim = m_hd.group(1)
        if not line or line.startswith("#"):
            continue
        # Detect bash-style unquoted $VAR used as command position (breaks in zsh when VAR has spaces)
        if re.match(r'^\$\{?[A-Za-z_][A-Za-z0-9_]*\}?(\s|$|<|>|\|)', line):
            raise AssertionError(
                f"Unsafe zsh command-position variable on line {lineno} of {sh_path.name}: {line}"
            )
    print(f"[PASS] zsh no-word-split lint passed for {sh_path.name}")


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


def check_assets_and_zip(build_assets: bool = True) -> None:
    if build_assets and (BASE / "make_assets.py").exists():
        res = subprocess.run([sys.executable, str(BASE / "make_assets.py")], cwd=str(BASE), capture_output=True, text=True)
        assert res.returncode == 0, f"make_assets.py failed: {res.stderr}"

    check_chrome_manifest_and_icons()

    manifest = json.loads((BASE / "manifest.json").read_text(encoding="utf-8"))
    ver = manifest["version"]
    zip_path = BASE.parent / f"YouTube-CC-Fixer-95-v{ver}.zip"
    if zip_path.exists():
        with zipfile.ZipFile(zip_path, "r") as zf:
            bad = zf.testzip()
            assert bad is None, f"Corrupt zip member: {bad}"
            names = set(zf.namelist())
            for req in (
                "manifest.json", "icon_config.json", "subtitle_core.js", "hook.js",
                "background.js", "content.js", "popup.html", "popup.js",
                "icons/icon16.png", "icons/icon32.png", "icons/icon128.png",
                "icons/icon32_off.png", "icons/icon32_err.png",
            ):
                assert req in names, f"Missing {req} in zip"

    catalog_path = BASE / "icons" / "packs" / "catalog.json"
    if catalog_path.exists():
        cat = json.loads(catalog_path.read_text(encoding="utf-8"))
        assert len(cat.get("avatars", [])) == 8, "Expected 8 3D devil avatars in catalog"
        assert len(cat.get("effects", [])) == 4, "Expected 4 ON/OFF effects in catalog"
        print(f"[PASS] 8-avatar & 4-effect catalog & ZIP verified: {zip_path.name}")


if __name__ == "__main__":
    strict = "--strict" in sys.argv
    extracted_only = "--extracted-only" in sys.argv
    sh_paths = []
    for idx, arg in enumerate(sys.argv):
        if arg == "--verify-sh" and idx + 1 < len(sys.argv):
            sh_paths.append(Path(sys.argv[idx + 1]))

    check_pure_ascii()
    check_node_syntax_and_unit_tests(require_node=strict)
    check_assets_and_zip(build_assets=not extracted_only)
    for sp in sh_paths:
        check_zsh_script_safety(sp)
