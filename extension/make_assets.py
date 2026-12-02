import json
import math
import struct
import sys
import zipfile
import zlib
from pathlib import Path

BASE = Path(__file__).resolve().parent
ICONS_DIR = BASE / "icons"
PACKS_DIR = ICONS_DIR / "packs"
ICONS_DIR.mkdir(exist_ok=True)
PACKS_DIR.mkdir(exist_ok=True)

PALETTES = {
    "violet": {
        "hi": (218, 152, 255),
        "mid": (132, 46, 224),
        "low": (64, 14, 128),
        "rim": (28, 6, 54),
        "horn_hi": (200, 120, 250),
        "horn_low": (86, 22, 158),
        "glow_outer": (56, 189, 248),
        "glow_core": (240, 252, 255),
        "label": "\u7ecf\u5178\u7d2b\u9b54",
    },
    "crimson": {
        "hi": (250, 108, 96),
        "mid": (176, 30, 34),
        "low": (84, 12, 16),
        "rim": (34, 4, 8),
        "horn_hi": (228, 68, 64),
        "horn_low": (96, 14, 18),
        "glow_outer": (24, 240, 100),
        "glow_core": (236, 255, 242),
        "label": "H95 \u7329\u7ea2",
    },
}

AVATARS = [
    {
        "id": "imp_violet_angry",
        "name": "\u7ecf\u5178\u7d2b\u9b54 \u00b7 \u6012\u7709",
        "en": "Classic Violet Angry",
        "palette": "violet",
        "expr": "angry",
        "tag": "\u81f4\u656c\u82f9\u679c\u539f\u7248\u7d2b\u9b54\uff1a\u7c97\u6012\u7709\u538b\u773c + \u9971\u6ee1\u7403\u4f53\u9ad8\u5149\u4e0e\u5f3a\u8f6e\u5ed3",
    },
    {
        "id": "imp_violet_grin",
        "name": "\u7ecf\u5178\u7d2b\u9b54 \u00b7 \u574f\u7b11",
        "en": "Classic Violet Grin",
        "palette": "violet",
        "expr": "grin",
        "tag": "\u72e1\u9ee0\u6311\u7709 + \u95ea\u4eae\u7738\u5b50\u4e0e\u90aa\u9b45\u4e0a\u626c\u5927\u574f\u7b11",
    },
    {
        "id": "imp_violet_glow",
        "name": "\u7ecf\u5178\u7d2b\u9b54 \u00b7 \u9713\u8679\u7535\u773c",
        "en": "Classic Violet Glow",
        "palette": "violet",
        "expr": "glow",
        "tag": "\u6df1\u7d2b\u7acb\u4f53\u7403\u9762\u914d\u51b0\u84dd\u53d1\u5149\u53cc\u7738\uff0c\u6df1\u8272\u5de5\u5177\u680f\u6781\u5ea6\u9192\u76ee",
    },
    {
        "id": "imp_violet_shades",
        "name": "\u7ecf\u5178\u7d2b\u9b54 \u00b7 \u58a8\u955c\u9177\u9b54",
        "en": "Classic Violet Shades",
        "palette": "violet",
        "expr": "shades",
        "tag": "\u53cd\u5149\u9ed1\u66dc\u77f3\u58a8\u955c + \u7d2b\u9b54\u5c16\u89d2\u4e0e\u81ea\u4fe1\u6b6a\u5634\u7b11",
    },
    {
        "id": "imp_h95_angry",
        "name": "H95 \u7329\u7ea2 \u00b7 \u6012\u7709",
        "en": "H95 Crimson Angry",
        "palette": "crimson",
        "expr": "angry",
        "tag": "Hysteria95 \u6df1\u7eef\u7ea2\u7acb\u4f53\u7403\u9762 + \u539f\u7248\u9ad8\u5bf9\u6bd4\u6012\u7709\u538b\u773c",
    },
    {
        "id": "imp_h95_grin",
        "name": "H95 \u7329\u7ea2 \u00b7 \u574f\u7b11",
        "en": "H95 Crimson Grin",
        "palette": "crimson",
        "expr": "grin",
        "tag": "\u7329\u7ea2\u7acb\u4f53\u5c0f\u6076\u9b54 + \u6311\u7709\u4eae\u7738\u4e0e\u539a\u5b9e\u574f\u7b11",
    },
    {
        "id": "imp_h95_glow",
        "name": "H95 \u7329\u7ea2 \u00b7 \u7fe1\u7fe0\u7535\u773c",
        "en": "H95 Crimson Glow",
        "palette": "crimson",
        "expr": "glow",
        "tag": "Hysteria95 \u7329\u7ea2\u5934\u9885\u914d\u7fe1\u7fe0\u7eff\u53d1\u5149\u53cc\u7738",
    },
    {
        "id": "imp_h95_shades",
        "name": "H95 \u7329\u7ea2 \u00b7 \u58a8\u955c\u9177\u9b54",
        "en": "H95 Crimson Shades",
        "palette": "crimson",
        "expr": "shades",
        "tag": "H95 \u7329\u7ea2\u5c16\u89d2 + \u659c\u89d2\u53cd\u5149\u9ed1\u58a8\u955c\u4e0e\u9177\u70ab\u6b6a\u5634\u7b11",
    },
]

AVATAR_MAP = {a["id"]: a for a in AVATARS}

EFFECTS = [
    {
        "id": "emoji_3d_stone_off",
        "name": "\u5f00\u542f\u7acb\u4f53\u4eae\u8272 / \u5173\u95ed\u77f3\u96d5\u6697\u7070\uff08\u96f6\u906e\u6321\uff09",
        "cpu": "0%",
        "summary": "\u5f00\u542f\u4fdd\u6301\u9971\u6ee1\u7acb\u4f53\u7d2b/\u7329\u7ea2\u5149\u6cfd\uff1b\u5173\u95ed\u5207\u4e3a\u51b7\u8c03\u77f3\u96d5\u6697\u7070\u6d6e\u96d5\uff0c\u5931\u8d25\u7ea2\u8272\u5149\u6655\u8b66\u793a",
    },
    {
        "id": "emoji_3d_fade_off",
        "name": "\u5f00\u542f\u7acb\u4f53\u4eae\u8272 / \u5173\u95ed\u534a\u900f\u7070\u5316\uff08\u96f6\u906e\u6321\uff09",
        "cpu": "0%",
        "summary": "\u5f00\u542f 100% \u7eaf\u51c0\u7acb\u4f53\u5c0f\u6076\u9b54\uff1b\u5173\u95ed\u53d8\u4e3a 52% \u900f\u660e\u51b7\u7070\uff0c\u81ea\u7136\u9000\u5c45\u5de5\u5177\u680f\u80cc\u666f",
    },
    {
        "id": "exp_onoff_ribbon",
        "name": "\u5e95\u8fb9\u5fae\u6761\u878d\u5165 ON / OFF\uff08\u4e0d\u6321\u4e94\u5b98\uff09",
        "cpu": "0%",
        "summary": "\u5e95\u7f18\u878d\u5165\u8d85\u7a84 H95 \u72b6\u6001\u5fae\u6761\u663e\u793a ON / CC / OFF / ERR\uff0c\u5173\u95ed\u540c\u6b65\u8f6c\u77f3\u96d5\u7070",
    },
    {
        "id": "exp_onoff_corner_stamp",
        "name": "\u53f3\u4e0b\u8d34\u7eb8\u89d2\u5370\u878d\u5165 ON / OFF",
        "cpu": "0%",
        "summary": "\u53f3\u4e0b\u5b89\u5168\u89d2\u878d\u5165\u8ff7\u4f60\u5706\u89d2\u8d34\u7eb8\u5370\u7ae0\uff08ON / OFF\uff09\uff0c\u5173\u95ed\u540c\u6b65\u53d8\u77f3\u96d5\u6697\u7070",
    },
]

LEGACY_EFFECT_ALIAS = {
    "raw_pure_dim": "emoji_3d_stone_off",
    "raw_pure_fade": "emoji_3d_fade_off",
    "classic_glow_dim": "emoji_3d_stone_off",
    "green_led_corner": "emoji_3d_stone_off",
    "amber_progress_led": "exp_onoff_ribbon",
    "crimson_error_alert": "emoji_3d_stone_off",
    "crimson_zh_pixel": "exp_onoff_corner_stamp",
    "stealth_minimal": "emoji_3d_fade_off",
    "amber_pulse": "exp_onoff_ribbon",
    "crt_phosphor": "exp_onoff_corner_stamp",
    "bottom_status_bar": "exp_onoff_ribbon",
}

FONT_3X5 = {
    "O": ["111", "101", "101", "101", "111"],
    "N": ["1001", "1101", "1011", "1001", "1001"],
    "F": ["111", "100", "110", "100", "100"],
    "C": ["111", "100", "100", "100", "111"],
    "E": ["111", "100", "110", "100", "111"],
    "R": ["110", "101", "110", "101", "101"],
    "!": ["1", "1", "1", "0", "1"],
}


def _clamp(v: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if v < lo else (hi if v > hi else v)


def _mix(c1: tuple[float, float, float], c2: tuple[float, float, float], t: float) -> tuple[float, float, float]:
    t = _clamp(t)
    return (
        c1[0] + (c2[0] - c1[0]) * t,
        c1[1] + (c2[1] - c1[1]) * t,
        c1[2] + (c2[2] - c1[2]) * t,
    )


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    t = _clamp((x - edge0) / (edge1 - edge0))
    return t * t * (3.0 - 2.0 * t)


def _smin(a: float, b: float, k: float = 0.065) -> float:
    h = max(k - abs(a - b), 0.0) / k
    return min(a, b) - h * h * k * 0.25


def _sd_circle(px: float, py: float, cx: float, cy: float, r: float) -> float:
    return math.hypot(px - cx, py - cy) - r


def _sd_ellipse(px: float, py: float, cx: float, cy: float, rx: float, ry: float) -> float:
    dx = (px - cx) / rx
    dy = (py - cy) / ry
    return (math.hypot(dx, dy) - 1.0) * min(rx, ry)


def _sd_segment(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    vx = bx - ax
    vy = by - ay
    wx = px - ax
    wy = py - ay
    c2 = vx * vx + vy * vy
    t = _clamp((wx * vx + wy * vy) / c2) if c2 > 1e-8 else 0.0
    return math.hypot(px - (ax + t * vx), py - (ay + t * vy))


def _sd_taper_horn(px: float, py: float, side: float) -> float:
    # Curved tapered devil horn using 4 smooth segments from skull edge (-/+0.44,-0.34) to sharp curved tip
    pts = [
        (side * 0.42, -0.34, 0.165),
        (side * 0.56, -0.56, 0.115),
        (side * 0.65, -0.74, 0.068),
        (side * 0.61, -0.89, 0.028),
    ]
    d = 999.0
    for i in range(len(pts) - 1):
        ax, ay, ar = pts[i]
        bx, by, br = pts[i + 1]
        vx, vy = bx - ax, by - ay
        c2 = vx * vx + vy * vy
        t = _clamp(((px - ax) * vx + (py - ay) * vy) / c2)
        dist = math.hypot(px - (ax + t * vx), py - (ay + t * vy)) - (ar + (br - ar) * t)
        if dist < d:
            d = dist
    return d


def _sd_arc_curve(px: float, py: float, x_span: float, y_center: float, curvature: float, thick: float) -> float:
    # Fast analytical approx to quadratic arc y = y_center + curvature * x^2 for x in [-x_span, x_span]
    x_clamped = _clamp(px, -x_span, x_span)
    y_curve = y_center + curvature * (x_clamped * x_clamped)
    slope = 2.0 * curvature * x_clamped
    dist = math.hypot(px - x_clamped, py - y_curve) / math.sqrt(1.0 + 0.35 * slope * slope)
    return dist - thick


def _sd_round_box(px: float, py: float, cx: float, cy: float, hx: float, hy: float, r: float) -> float:
    qx = abs(px - cx) - (hx - r)
    qy = abs(py - cy) - (hy - r)
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


def _sample_devil_pixel(px: float, py: float, pal: dict, expr: str) -> tuple[float, float, float, float]:
    cy = 0.11
    head_r = 0.77
    d_sphere = _sd_circle(px, py, 0.0, cy, head_r)
    d_hl = _sd_taper_horn(px, py, -1.0)
    d_hr = _sd_taper_horn(px, py, 1.0)
    d_horns = min(d_hl, d_hr)
    d_body = _smin(d_sphere, d_horns, 0.055)

    # Anti-aliased silhouette alpha
    aa = 0.022
    alpha = 1.0 - _smoothstep(-aa * 0.4, aa * 0.8, d_body)
    if alpha <= 0.002:
        return (0.0, 0.0, 0.0, 0.0)

    # 3D spherical lighting + specular highlight + rim ambient occlusion
    dist_center = math.hypot(px, (py - cy) * 0.96)
    norm_r = _clamp(dist_center / head_r)
    light_dist = math.hypot(px + 0.24, (py - (cy - 0.42)) * 1.15)
    light_t = _clamp(light_dist / 1.15)

    if light_t < 0.45:
        col = _mix(pal["hi"], pal["mid"], light_t / 0.45)
    else:
        col = _mix(pal["mid"], pal["low"], (light_t - 0.45) / 0.55)

    # Extra glossy top-left specular arc (signature Apple 3D sheen)
    spec = math.exp(-((px + 0.18) ** 2 / 0.22 + (py + 0.34) ** 2 / 0.10))
    col = _mix(col, (255.0, 245.0, 255.0), 0.28 * spec)

    # Horn shading blend where horns emerge
    if d_horns < d_sphere + 0.04:
        horn_grad = _clamp((-py - 0.30) / 0.58)
        horn_c = _mix(pal["horn_low"], pal["horn_hi"], horn_grad)
        horn_spec = math.exp(-((abs(px) - 0.52) ** 2 / 0.012 + (py + 0.62) ** 2 / 0.045))
        horn_c = _mix(horn_c, (255.0, 240.0, 255.0), 0.32 * horn_spec)
        w_horn = 1.0 - _smoothstep(-0.04, 0.04, d_horns - d_sphere)
        col = _mix(col, horn_c, w_horn * 0.85)

    # Inner ambient edge darkening + crisp contour rim for 16px readability
    rim_shadow = _smoothstep(0.68, 1.0, norm_r)
    col = _mix(col, pal["low"], 0.45 * rim_shadow)
    rim_band = _smoothstep(-0.045, -0.004, d_body)
    col = _mix(col, pal["rim"], 0.88 * rim_band)

    dark_ink = (20.0, 10.0, 24.0)
    white_glint = (255.0, 252.0, 255.0)
    brow_shadow = (pal["low"][0] * 0.55, pal["low"][1] * 0.55, pal["low"][2] * 0.55)

    if expr in ("angry", "grin"):
        # Soft brow drop-shadow
        if expr == "angry":
            d_bl = _sd_segment(px, py - 0.035, -0.47, -0.15, -0.10, 0.03) - 0.068
            d_br = _sd_segment(px, py - 0.035, 0.47, -0.15, 0.10, 0.03) - 0.068
        else:
            d_bl = _sd_segment(px, py - 0.03, -0.46, -0.11, -0.12, -0.17) - 0.06
            d_br = _sd_segment(px, py - 0.03, 0.46, -0.11, 0.12, -0.17) - 0.06
        col = _mix(col, brow_shadow, 0.45 * (1.0 - _smoothstep(-0.02, 0.04, min(d_bl, d_br))))

        # Eyes (bold ovals + bright crisp white catchlights)
        eye_y = 0.085 if expr == "angry" else 0.05
        d_el = _sd_ellipse(px, py, -0.275, eye_y, 0.118, 0.145)
        d_er = _sd_ellipse(px, py, 0.275, eye_y, 0.118, 0.145)
        d_eyes = min(d_el, d_er)
        m_eyes = 1.0 - _smoothstep(-0.015, 0.015, d_eyes)
        col = _mix(col, dark_ink, m_eyes)

        # Crisp catchlight dots inside upper-left of each eye
        d_gl = _sd_circle(px, py, -0.31, eye_y - 0.042, 0.044)
        d_gr = _sd_circle(px, py, 0.24, eye_y - 0.042, 0.044)
        m_glint = 1.0 - _smoothstep(-0.012, 0.012, min(d_gl, d_gr))
        col = _mix(col, white_glint, m_glint)

        # Heavy expressive eyebrows
        if expr == "angry":
            d_b1 = _sd_segment(px, py, -0.47, -0.15, -0.09, 0.035) - 0.058
            d_b2 = _sd_segment(px, py, 0.47, -0.15, 0.09, 0.035) - 0.058
        else:
            d_b1 = _sd_segment(px, py, -0.46, -0.10, -0.11, -0.18) - 0.050
            d_b2 = _sd_segment(px, py, 0.46, -0.10, 0.11, -0.18) - 0.050
        m_brows = 1.0 - _smoothstep(-0.015, 0.015, min(d_b1, d_b2))
        col = _mix(col, dark_ink, m_brows)

        # Bold mouth: angry scowl vs wide devilish grin
        if expr == "angry":
            d_m = _sd_arc_curve(px, py, 0.27, 0.39, 1.45, 0.054)
            col = _mix(col, dark_ink, 1.0 - _smoothstep(-0.015, 0.015, d_m))
        else:
            # Bright grinning tooth crescent + crisp dark outline
            d_grin_fill = max(
                _sd_arc_curve(px, py, 0.34, 0.50, -1.25, 0.078),
                0.31 - py,
            )
            d_grin_stroke = _sd_arc_curve(px, py, 0.35, 0.50, -1.25, 0.056)
            col = _mix(col, dark_ink, 1.0 - _smoothstep(-0.015, 0.015, d_grin_stroke))
            # Subtle warm white grin interior highlight
            d_teeth = _sd_arc_curve(px, py, 0.25, 0.50, -1.25, 0.022)
            col = _mix(col, (255, 248, 232), 0.85 * (1.0 - _smoothstep(-0.012, 0.012, d_teeth)))

    elif expr == "glow":
        # Intense furrowed brow shadow + dark eye sockets + luminous neon eyes
        d_b1 = _sd_segment(px, py, -0.48, -0.14, -0.09, 0.02) - 0.058
        d_b2 = _sd_segment(px, py, 0.48, -0.14, 0.09, 0.02) - 0.058
        m_brows = 1.0 - _smoothstep(-0.015, 0.015, min(d_b1, d_b2))

        d_sock = min(
            _sd_ellipse(px, py, -0.28, 0.075, 0.16, 0.155),
            _sd_ellipse(px, py, 0.28, 0.075, 0.16, 0.155),
        )
        col = _mix(col, dark_ink, 0.72 * (1.0 - _smoothstep(-0.03, 0.06, d_sock)))

        # Glowing outer halo + crisp bright core
        glow_d = min(
            _sd_ellipse(px, py, -0.28, 0.075, 0.115, 0.095),
            _sd_ellipse(px, py, 0.28, 0.075, 0.115, 0.095),
        )
        halo = math.exp(-max(0.0, glow_d + 0.02) * 14.0)
        col = _mix(col, pal["glow_outer"], _clamp(halo * 0.75))
        col = _mix(col, pal["glow_outer"], 1.0 - _smoothstep(-0.015, 0.018, glow_d))
        core_d = min(
            _sd_ellipse(px, py, -0.28, 0.075, 0.068, 0.052),
            _sd_ellipse(px, py, 0.28, 0.075, 0.068, 0.052),
        )
        col = _mix(col, pal["glow_core"], 1.0 - _smoothstep(-0.012, 0.014, core_d))
        col = _mix(col, dark_ink, m_brows)

        d_m = _sd_arc_curve(px, py, 0.28, 0.47, -0.70, 0.050)
        col = _mix(col, dark_ink, 1.0 - _smoothstep(-0.015, 0.015, d_m))

    elif expr == "shades":
        # Thick sleek sunglasses across both eyes + diagonal sheen + cool asymmetric smirk
        d_left_lens = _sd_round_box(px, py, -0.31, 0.04, 0.26, 0.17, 0.065)
        d_right_lens = _sd_round_box(px, py, 0.31, 0.04, 0.26, 0.17, 0.065)
        d_bridge = _sd_round_box(px, py, 0.0, -0.02, 0.12, 0.048, 0.02)
        d_arm_l = _sd_segment(px, py, -0.74, -0.04, -0.52, -0.03) - 0.038
        d_arm_r = _sd_segment(px, py, 0.74, -0.04, 0.52, -0.03) - 0.038
        d_shades = min(d_left_lens, d_right_lens, d_bridge, d_arm_l, d_arm_r)

        # Soft shadow beneath glasses
        d_sh_drop = min(
            _sd_round_box(px, py - 0.04, -0.31, 0.04, 0.26, 0.17, 0.065),
            _sd_round_box(px, py - 0.04, 0.31, 0.04, 0.26, 0.17, 0.065),
        )
        col = _mix(col, brow_shadow, 0.48 * (1.0 - _smoothstep(-0.02, 0.045, d_sh_drop)))

        # Obsidian lens fill + diagonal specular stripe
        m_shades = 1.0 - _smoothstep(-0.015, 0.015, d_shades)
        lens_col = (18.0, 20.0, 28.0)
        stripe_l = abs((px + 0.31) * 0.8 + (py - 0.04) * 0.6)
        stripe_r = abs((px - 0.31) * 0.8 + (py - 0.04) * 0.6)
        in_lens = min(d_left_lens, d_right_lens) < -0.025
        if in_lens:
            s_hit = max(
                1.0 - _smoothstep(0.03, 0.065, stripe_l),
                1.0 - _smoothstep(0.03, 0.065, stripe_r),
            )
            lens_col = _mix(lens_col, (220.0, 232.0, 255.0), 0.65 * s_hit)
        col = _mix(col, lens_col, m_shades)

        # Cool asymmetric smirk on lower right
        d_smirk = _sd_arc_curve(px - 0.05, py, 0.26, 0.46, -1.10, 0.048)
        col = _mix(col, dark_ink, 1.0 - _smoothstep(-0.015, 0.015, d_smirk))

    return (col[0], col[1], col[2], alpha * 255.0)


def _render_master_128(avatar_info: dict) -> bytearray:
    pal = PALETTES[avatar_info["palette"]]
    expr = avatar_info["expr"]
    out = bytearray(128 * 128 * 4)
    # 3x3 stratified supersampling per pixel for ultra-clean Retina edges
    offsets = (-0.333, 0.0, 0.333)
    for y in range(128):
        for x in range(128):
            wr = wg = wb = wa = 0.0
            for oy in offsets:
                py = ((y + 0.5 + oy) / 128.0) * 2.0 - 1.0
                for ox in offsets:
                    px = ((x + 0.5 + ox) / 128.0) * 2.0 - 1.0
                    r, g, b, a = _sample_devil_pixel(px, py, pal, expr)
                    if a > 0.0:
                        na = a / 255.0
                        wr += r * na
                        wg += g * na
                        wb += b * na
                        wa += na
            idx = (y * 128 + x) * 4
            if wa > 1e-4:
                out[idx] = max(0, min(255, int(round(wr / wa))))
                out[idx + 1] = max(0, min(255, int(round(wg / wa))))
                out[idx + 2] = max(0, min(255, int(round(wb / wa))))
                out[idx + 3] = max(0, min(255, int(round((wa / 9.0) * 255.0))))
            else:
                out[idx] = out[idx + 1] = out[idx + 2] = out[idx + 3] = 0
    return out


def _apply_state_128(rgba128: bytearray, effect_id: str, state: str) -> bytearray:
    out = bytearray(rgba128)
    if state == "off":
        is_fade = effect_id == "emoji_3d_fade_off"
        alpha_mul = 0.52 if is_fade else 1.0
        for i in range(0, len(out), 4):
            a = out[i + 3]
            if a == 0:
                continue
            # Preserve sculptural 3D contrast in cool stone-gray relief
            luma = 0.299 * out[i] + 0.587 * out[i + 1] + 0.114 * out[i + 2]
            stone = int(_clamp((luma * 0.62) / 255.0) * 255.0)
            out[i] = max(14, int(stone * 0.96))
            out[i + 1] = max(16, int(stone * 0.99))
            out[i + 2] = max(20, min(255, int(stone * 1.06)))
            out[i + 3] = int(a * alpha_mul)
    elif state == "err" and effect_id in ("emoji_3d_stone_off", "emoji_3d_fade_off"):
        # Subtle warning crimson shift + bright crimson edge ring
        for y in range(128):
            for x in range(128):
                idx = (y * 128 + x) * 4
                a = out[idx + 3]
                if a == 0:
                    continue
                is_outer = False
                if x < 3 or x >= 125 or y < 3 or y >= 125:
                    is_outer = True
                else:
                    for nx, ny in ((x - 3, y), (x + 3, y), (x, y - 3), (x, y + 3)):
                        if out[(ny * 128 + nx) * 4 + 3] < 80:
                            is_outer = True
                            break
                if is_outer:
                    out[idx] = 239
                    out[idx + 1] = 48
                    out[idx + 2] = 56
                else:
                    out[idx] = min(255, int(out[idx] * 0.85 + 36))
                    out[idx + 1] = int(out[idx + 1] * 0.45)
                    out[idx + 2] = int(out[idx + 2] * 0.45)
    return out


def _downsample_area(rgba128: bytearray, size: int) -> bytearray:
    if size == 128:
        return bytearray(rgba128)
    out = bytearray(size * size * 4)
    scale = 128.0 / size
    for dy in range(size):
        sy0 = dy * scale
        sy1 = (dy + 1) * scale
        iy0 = int(sy0)
        iy1 = min(127, int(sy1 - 1e-6))
        for dx in range(size):
            sx0 = dx * scale
            sx1 = (dx + 1) * scale
            ix0 = int(sx0)
            ix1 = min(127, int(sx1 - 1e-6))
            wr = wg = wb = wa = wtot = 0.0
            for sy in range(iy0, iy1 + 1):
                wy = min(sy + 1.0, sy1) - max(float(sy), sy0)
                if wy <= 0:
                    continue
                for sx in range(ix0, ix1 + 1):
                    wx = min(sx + 1.0, sx1) - max(float(sx), sx0)
                    if wx <= 0:
                        continue
                    w = wx * wy
                    sidx = (sy * 128 + sx) * 4
                    a = rgba128[sidx + 3] / 255.0
                    wtot += w
                    wa += w * a
                    wr += w * rgba128[sidx] * a
                    wg += w * rgba128[sidx + 1] * a
                    wb += w * rgba128[sidx + 2] * a
            didx = (dy * size + dx) * 4
            if wa > 1e-5 and wtot > 0:
                out[didx] = max(0, min(255, int(round(wr / wa))))
                out[didx + 1] = max(0, min(255, int(round(wg / wa))))
                out[didx + 2] = max(0, min(255, int(round(wb / wa))))
                out[didx + 3] = max(0, min(255, int(round((wa / wtot) * 255.0))))
            else:
                out[didx] = out[didx + 1] = out[didx + 2] = out[didx + 3] = 0
    return out


def _blend_px(buf: bytearray, size: int, x: int, y: int, rgba: tuple[int, int, int, int]) -> None:
    if not (0 <= x < size and 0 <= y < size):
        return
    r, g, b, a = rgba
    if a <= 0:
        return
    idx = (y * size + x) * 4
    if a >= 255:
        buf[idx] = r
        buf[idx + 1] = g
        buf[idx + 2] = b
        buf[idx + 3] = 255
        return
    sa = a / 255.0
    da = buf[idx + 3] / 255.0
    oa = sa + da * (1.0 - sa)
    if oa <= 1e-6:
        return
    buf[idx] = int((r * sa + buf[idx] * da * (1.0 - sa)) / oa)
    buf[idx + 1] = int((g * sa + buf[idx + 1] * da * (1.0 - sa)) / oa)
    buf[idx + 2] = int((b * sa + buf[idx + 2] * da * (1.0 - sa)) / oa)
    buf[idx + 3] = int(oa * 255)


def _fill_rect(buf: bytearray, size: int, x0: int, y0: int, w: int, h: int, rgba: tuple[int, int, int, int]) -> None:
    for y in range(max(0, y0), min(size, y0 + h)):
        for x in range(max(0, x0), min(size, x0 + w)):
            _blend_px(buf, size, x, y, rgba)


def _draw_text(buf: bytearray, size: int, text: str, cx: int, cy: int, scale: int, color: tuple[int, int, int, int]) -> None:
    glyphs = [FONT_3X5[ch] for ch in text if ch in FONT_3X5]
    if not glyphs:
        return
    gap = scale
    total_w = sum(len(g[0]) * scale for g in glyphs) + gap * (len(glyphs) - 1)
    total_h = 5 * scale
    cur_x = cx - total_w // 2
    top_y = cy - total_h // 2
    for g in glyphs:
        gw = len(g[0])
        for ry, row in enumerate(g):
            for rx, bit in enumerate(row):
                if bit == "1":
                    _fill_rect(buf, size, cur_x + rx * scale, top_y + ry * scale, scale, scale, color)
        cur_x += gw * scale + gap


def _apply_experimental_onoff(buf: bytearray, size: int, effect_id: str, state: str) -> None:
    if effect_id not in ("exp_onoff_ribbon", "exp_onoff_corner_stamp"):
        return

    palette = {
        "on": (14, 138, 66, 255),
        "work": (217, 119, 6, 255),
        "off": (71, 85, 105, 255),
        "err": (185, 28, 28, 255),
    }
    label_map = {"on": "ON", "work": "CC", "off": "OFF", "err": "ERR"}
    fill = palette[state]
    dark = (18, 20, 24, 240)
    white = (255, 255, 255, 255)
    soft_white = (226, 232, 240, 255)
    txt_color = soft_white if state == "off" else white

    if effect_id == "exp_onoff_ribbon":
        if size == 16:
            _fill_rect(buf, size, 1, 13, 14, 3, dark)
            _fill_rect(buf, size, 2, 14, 12, 1, fill)
            return
        scale = 3 if size == 128 else 1
        bar_h = 22 if size == 128 else (10 if size == 48 else 8)
        y0 = size - bar_h
        _fill_rect(buf, size, 0, y0, size, bar_h, fill)
        _fill_rect(buf, size, 0, y0, size, 1 if size < 128 else 2, dark)
        _draw_text(buf, size, label_map[state], size // 2, y0 + bar_h // 2 + (1 if size == 128 else 0), scale, txt_color)
        return

    if size == 16:
        _fill_rect(buf, size, 11, 11, 5, 5, dark)
        _fill_rect(buf, size, 12, 12, 3, 3, fill)
        return

    lbl = "!" if state == "err" else label_map[state]
    if size == 128:
        scale = 3
        bw, bh = (46 if len(lbl) == 3 else 38), 26
        x0, y0 = size - bw - 2, size - bh - 2
        border = 2
    elif size == 48:
        scale = 1
        bw, bh = (18 if len(lbl) == 3 else 15), 11
        x0, y0 = size - bw - 1, size - bh - 1
        border = 1
    else:
        scale = 1
        bw, bh = (15 if len(lbl) == 3 else 12), 9
        x0, y0 = size - bw, size - bh
        border = 1

    for py in range(bh):
        for px in range(bw):
            if px in (0, bw - 1) and py in (0, bh - 1):
                continue
            is_edge = (px < border or px >= bw - border or py < border or py >= bh - border)
            _blend_px(buf, size, x0 + px, y0 + py, dark if is_edge else fill)
    _draw_text(buf, size, lbl, x0 + bw // 2, y0 + bh // 2, scale, txt_color)


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    return (
        struct.pack("!I", len(data))
        + tag
        + data
        + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def _encode_png(rgba: bytearray, size: int) -> bytes:
    raw = bytearray()
    stride = size * 4
    for y in range(size):
        raw.append(0)
        off = y * stride
        raw.extend(rgba[off:off + stride])
    ihdr = struct.pack("!IIBBBBB", size, size, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", zlib.compress(bytes(raw), 6))
        + _png_chunk(b"IEND", b"")
    )


_MASTER_CACHE: dict[str, bytearray] = {}


def _get_master_128(avatar_info: dict) -> bytearray:
    aid = avatar_info["id"]
    if aid not in _MASTER_CACHE:
        _MASTER_CACHE[aid] = _render_master_128(avatar_info)
    return _MASTER_CACHE[aid]


def render_avatar_png(avatar_info: dict, size: int, state: str, effect_id: str) -> bytes:
    base128 = _get_master_128(avatar_info)
    state128 = _apply_state_128(base128, effect_id, state)
    scaled = _downsample_area(state128, size)
    _apply_experimental_onoff(scaled, size, effect_id, state)
    return _encode_png(scaled, size)


def load_icon_config() -> dict:
    cfg_path = BASE / "icon_config.json"
    if cfg_path.exists():
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
    else:
        cfg = {"avatarId": "imp_violet_angry", "effectId": "emoji_3d_stone_off"}
    if cfg.get("avatarId") not in AVATAR_MAP:
        cfg["avatarId"] = "imp_violet_angry"
    eff = cfg.get("effectId", "emoji_3d_stone_off")
    eff = LEGACY_EFFECT_ALIAS.get(eff, eff)
    valid_effects = {e["id"] for e in EFFECTS}
    if eff not in valid_effects:
        eff = "emoji_3d_stone_off"
    cfg["effectId"] = eff
    return cfg


def main() -> None:
    cfg = load_icon_config()
    active_id = cfg["avatarId"]
    active_eff = cfg["effectId"]
    active_info = AVATAR_MAP[active_id]

    for sz in (16, 32, 48, 128):
        (ICONS_DIR / f"icon{sz}.png").write_bytes(render_avatar_png(active_info, sz, "on", active_eff))
        (ICONS_DIR / f"icon{sz}_work.png").write_bytes(render_avatar_png(active_info, sz, "work", active_eff))
        (ICONS_DIR / f"icon{sz}_off.png").write_bytes(render_avatar_png(active_info, sz, "off", active_eff))
        (ICONS_DIR / f"icon{sz}_err.png").write_bytes(render_avatar_png(active_info, sz, "err", active_eff))

    expected_packs = [
        PACKS_DIR / f"{info['id']}__{eff['id']}__{mode}.png"
        for info in AVATARS
        for eff in EFFECTS
        for mode in ("on", "work", "off", "err")
    ]
    cat_path = PACKS_DIR / "catalog.json"
    need_packs = (
        "--rebuild-packs" in sys.argv
        or not cat_path.exists()
        or any(not p.exists() for p in expected_packs)
    )

    if need_packs:
        for old_pack in PACKS_DIR.glob("*.png"):
            old_pack.unlink(missing_ok=True)
        catalog = []
        for info in AVATARS:
            aid = info["id"]
            for eff in EFFECTS:
                eid = eff["id"]
                for mode in ("on", "work", "off", "err"):
                    (PACKS_DIR / f"{aid}__{eid}__{mode}.png").write_bytes(
                        render_avatar_png(info, 128, mode, eid)
                    )
            catalog.append({
                "id": aid,
                "name": info["name"],
                "en": info["en"],
                "paletteLabel": PALETTES[info["palette"]]["label"],
                "expr": info["expr"],
                "tag": info["tag"],
            })
        cat_path.write_text(
            json.dumps({"avatars": catalog, "effects": EFFECTS}, ensure_ascii=True, indent=2),
            encoding="utf-8",
        )

    manifest = json.loads((BASE / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["manifest_version"] == 3
    ver = manifest["version"]

    zip_path = BASE.parent / f"YouTube-CC-Fixer-95-v{ver}.zip"
    include_files = [
        "manifest.json",
        "icon_config.json",
        "subtitle_core.js",
        "hook.js",
        "background.js",
        "content.js",
        "popup.html",
        "popup.js",
    ]
    for sz in (16, 32, 48, 128):
        include_files.extend([
            f"icons/icon{sz}.png",
            f"icons/icon{sz}_work.png",
            f"icons/icon{sz}_off.png",
            f"icons/icon{sz}_err.png",
        ])

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for rel in include_files:
            p = BASE / rel
            assert p.exists(), f"Missing extension file: {rel}"
            zf.write(p, rel)
    print(f"Built avatar [{active_id}] + effect [{active_eff}] & store-ready ZIP: {zip_path}")


if __name__ == "__main__":
    main()
