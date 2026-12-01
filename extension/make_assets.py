import json
import struct
import zipfile
import zlib
from pathlib import Path

BASE = Path(__file__).resolve().parent
ICONS_DIR = BASE / "icons"
ICONS_DIR.mkdir(exist_ok=True)


def make_png_rgba(size: int) -> bytes:
    W = 32
    grid = [[(0, 0, 128, 255) for _ in range(W)] for _ in range(W)]
    for x in range(W):
        grid[0][x] = grid[1][x] = (223, 223, 223, 255)
        grid[W - 1][x] = grid[W - 2][x] = (64, 64, 64, 255)
    for y in range(W):
        grid[y][0] = grid[y][1] = (223, 223, 223, 255)
        grid[y][W - 1] = grid[y][W - 2] = (64, 64, 64, 255)
    for r, row in enumerate(["01110001110", "10001010001", "10000010000", "10000010000", "10001010001", "01110001110"]):
        for c, ch in enumerate(row):
            if ch == "1":
                grid[5 + r][5 + c] = (255, 255, 255, 255)
    for r, row in enumerate(["00100", "00010", "11111", "00010", "00100"]):
        for c, ch in enumerate(row):
            if ch == "1":
                grid[6 + r][20 + c] = (0, 255, 255, 255)
    zh_mask = [
        "000001100000", "000001100000", "011111111110", "011001100110",
        "011001100110", "011001100110", "011111111110", "000001100000",
        "000001100000", "000001100000", "000001100000",
    ]
    for r, row in enumerate(zh_mask):
        for c, ch in enumerate(row):
            if ch == "1":
                grid[15 + r][10 + c] = (255, 224, 102, 255)

    raw_rows = bytearray()
    for y in range(size):
        raw_rows.append(0)
        sy = min(W - 1, (y * W) // size)
        for x in range(size):
            sx = min(W - 1, (x * W) // size)
            r, g, b, a = grid[sy][sx]
            raw_rows.extend((r, g, b, a))

    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack("!I", len(data)) + tag + data + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack("!IIBBBBB", size, size, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), 9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def main() -> None:
    for sz in (16, 32, 48, 128):
        (ICONS_DIR / f"icon{sz}.png").write_bytes(make_png_rgba(sz))

    manifest = json.loads((BASE / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["manifest_version"] == 3
    ver = manifest["version"]

    zip_path = BASE.parent / f"YouTube-CC-Fixer-95-v{ver}.zip"
    include_files = [
        "manifest.json",
        "subtitle_core.js",
        "hook.js",
        "background.js",
        "content.js",
        "popup.html",
        "popup.js",
        "icons/icon16.png",
        "icons/icon32.png",
        "icons/icon48.png",
        "icons/icon128.png",
    ]
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel in include_files:
            p = BASE / rel
            assert p.exists(), f"Missing extension file: {rel}"
            zf.write(p, rel)
    print(f"Icons & store-ready ZIP built cleanly: {zip_path}")


if __name__ == "__main__":
    main()
