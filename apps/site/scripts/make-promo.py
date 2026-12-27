#!/usr/bin/env python3
"""
自动生成 jotanytime 官网宣传视频（故事化叙事版）。

叙事主线：忙到漏事的痛 → 一句话接住 → 说了时间自动建好 → 回头整理
           → 到点提醒完成 → 免费试用 30 天马上开始

输入：apps/desktop/build/icon.png（品牌图形真源）、apps/site/shots/*.png（真实界面）
输出：apps/site/media/promo.mp4（H.264 / yuv420p / 静音，网页自动循环播放）
      apps/site/media/promo-poster.jpg（首屏封面）

设计原则：不虚构界面，真实截图 + 与桌面端一致的交互组件；先讲人的处境，再讲产品怎么救场。

用法：python3 apps/site/scripts/make-promo.py
"""

from __future__ import annotations

import io
import math
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[3]
SITE = ROOT / "apps" / "site"
MEDIA = SITE / "media"
ICON = ROOT / "apps" / "desktop" / "build" / "icon.png"
SHOT_TODAY = SITE / "shots" / "today.png"
SHOT_INBOX = SITE / "shots" / "inbox.png"

W, H = 1280, 720
FPS = 24
DURATION = 28.0
TOTAL = int(FPS * DURATION)

FONT_REG = "/System/Library/Fonts/Hiragino Sans GB.ttc"
FONT_BOLD = "/System/Library/Fonts/STHeiti Medium.ttc"
FONT_MONO = "/System/Library/Fonts/SFNSMono.ttf"

# 与官网一致的配色
BG = (255, 255, 255)
FG = (22, 24, 29)
MUTED = (95, 102, 115)
BORDER = (230, 232, 238)
CARD = (246, 247, 250)
ACCENT = (47, 107, 255)
ACCENT_SOFT = (238, 242, 255)
AMBER = (217, 119, 6)
AMBER_SOFT = (255, 247, 232)
GREEN = (22, 163, 74)
GREEN_SOFT = (236, 253, 245)
DANGER = (220, 38, 38)
DANGER_SOFT = (254, 242, 242)
STRESS_BG = (238, 240, 246)
STRESS_FG = (52, 58, 72)

_FONT_CACHE: dict[tuple[str, int], ImageFont.FreeTypeFont] = {}


def font(size: int, bold: bool = False, mono: bool = False) -> ImageFont.FreeTypeFont:
    path = FONT_MONO if mono else (FONT_BOLD if bold else FONT_REG)
    key = (path, size)
    if key not in _FONT_CACHE:
        _FONT_CACHE[key] = ImageFont.truetype(path, size)
    return _FONT_CACHE[key]


def clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def ease(x: float) -> float:
    x = clamp(x)
    return 1 - (1 - x) ** 3


def ease_out_back(x: float) -> float:
    x = clamp(x)
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2


def progress(t: float, start: float, end: float) -> float:
    return clamp((t - start) / max(1e-6, end - start))


def rgba(color: tuple[int, int, int], alpha: int) -> tuple[int, int, int, int]:
    return (*color, int(clamp(alpha, 0, 255)))


def round_rect(
    img: Image.Image,
    box: tuple[float, float, float, float],
    radius: int,
    fill: tuple[int, ...],
    outline: tuple[int, ...] | None = None,
    width: int = 1,
    shadow: bool = False,
) -> None:
    b = tuple(int(v) for v in box)
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    if shadow:
        d.rounded_rectangle(
            (b[0], b[1] + 12, b[2], b[3] + 12),
            radius=radius,
            fill=(28, 39, 79, 22),
        )
        layer = layer.filter(ImageFilter.GaussianBlur(14))
        img.alpha_composite(layer)
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
    d.rounded_rectangle(b, radius=radius, fill=fill, outline=outline, width=width)
    img.alpha_composite(layer)


def draw_text(
    img: Image.Image,
    xy: tuple[float, float],
    text: str,
    size: int,
    color: tuple[int, ...] = FG,
    bold: bool = False,
    anchor: str | None = None,
    alpha: int = 255,
    mono: bool = False,
) -> None:
    if alpha <= 0 or not text:
        return
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.text(
        (int(xy[0]), int(xy[1])),
        text,
        font=font(size, bold, mono),
        fill=rgba(color[:3], min(alpha, color[3] if len(color) > 3 else 255)),
        anchor=anchor,
    )
    img.alpha_composite(layer)


def text_width(text: str, size: int, bold: bool = False) -> int:
    box = font(size, bold).getbbox(text)
    return box[2] - box[0]


def pill(
    img: Image.Image,
    x: float,
    y: float,
    text: str,
    fg: tuple[int, int, int],
    bg: tuple[int, int, int],
    size: int = 16,
    pad_x: int = 14,
    height: int = 32,
    alpha: int = 255,
) -> float:
    w = text_width(text, size, True) + pad_x * 2
    if alpha > 0:
        round_rect(img, (x, y, x + w, y + height), height // 2, rgba(bg, alpha))
        draw_text(img, (x + pad_x, y + height / 2), text, size, (*fg, alpha), True, anchor="lm")
    return x + w


def circle(
    img: Image.Image,
    cx: float,
    cy: float,
    r: float,
    fill: tuple[int, ...],
    outline: tuple[int, ...] | None = None,
    width: int = 1,
) -> None:
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=fill, outline=outline, width=width)
    img.alpha_composite(layer)


def load_assets() -> tuple[Image.Image, Image.Image, Image.Image]:
    icon = Image.open(ICON).convert("RGBA")
    today = Image.open(SHOT_TODAY).convert("RGBA")
    inbox = Image.open(SHOT_INBOX).convert("RGBA")
    return icon, today, inbox


def base_canvas(t: float) -> Image.Image:
    # 前 4 秒冷灰压迫感，随后逐渐转亮为清爽白底，形成「松一口气」的情绪转折
    k = ease(progress(t, 3.6, 5.0))
    bg = tuple(int(STRESS_BG[i] * (1 - k) + BG[i] * k) for i in range(3))
    img = Image.new("RGBA", (W, H), (*bg, 255))
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx = 280 + 180 * math.sin(t * 0.28)
    glow = (226, 232, 246, 110) if t < 4 else (238, 242, 255, 110)
    d.ellipse((cx - 340, -240, cx + 340, 230), fill=glow)
    layer = layer.filter(ImageFilter.GaussianBlur(70))
    img.alpha_composite(layer)
    return img


def scene_header(img: Image.Image, step: str, title: str, sub: str, alpha: int = 255) -> None:
    draw_text(img, (88, 54), step, 16, (*ACCENT, alpha), True)
    draw_text(img, (88, 86), title, 38, (*FG, alpha), True)
    draw_text(img, (88, 142), sub, 18, (*MUTED, alpha))
    round_rect(img, (88, H - 42, W - 88, H - 39), 2, (230, 232, 238, alpha))


def progress_bar(img: Image.Image, t: float) -> None:
    p = clamp(t / DURATION)
    round_rect(img, (88, H - 42, 88 + (W - 176) * p, H - 39), 2, (*ACCENT, 255))


def step_dots(img: Image.Image, active: int, alpha: int = 255) -> None:
    for i in range(4):
        cx = W - 116 - (3 - i) * 24
        c = ACCENT if i == active else BORDER
        circle(img, cx, 68, 5 if i == active else 4, (*c, alpha))


def mic_button(img: Image.Image, cx: float, cy: float, t: float, active: bool) -> None:
    if active:
        for k in range(3):
            phase = (t * 1.4 + k / 3) % 1.0
            r = 24 + phase * 26
            a = int(90 * (1 - phase))
            circle(img, cx, cy, r, (*ACCENT, a))
    circle(img, cx, cy, 23, (*ACCENT, 255))
    round_rect(img, (cx - 5, cy - 10, cx + 5, cy + 3), 5, (255, 255, 255, 255))
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.arc((cx - 9, cy - 4, cx + 9, cy + 9), 0, 180, fill=(255, 255, 255, 255), width=2)
    d.line((cx, cy + 9, cx, cy + 13), fill=(255, 255, 255, 255), width=2)
    d.line((cx - 5, cy + 13, cx + 5, cy + 13), fill=(255, 255, 255, 255), width=2)
    img.alpha_composite(layer)


def task_row(
    img: Image.Image,
    x: float,
    y: float,
    w: float,
    title: str,
    tag: str = "",
    when: str = "",
    checked: bool = False,
    highlight: bool = False,
    alpha: int = 255,
    show_check_anim: float = 1.0,
) -> None:
    h = 64
    fill = (*ACCENT_SOFT, alpha) if highlight else (*CARD, alpha)
    round_rect(img, (x, y, x + w, y + h), 12, fill)
    cx, cy = x + 30, y + h / 2
    circle(img, cx, cy, 11, (*GREEN, alpha) if checked else (255, 255, 255, alpha), (*ACCENT, alpha), 2)
    if checked:
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        d = ImageDraw.Draw(layer)
        a = int(alpha * clamp(show_check_anim))
        d.line((cx - 5, cy, cx - 1, cy + 4, cx + 6, cy - 5), fill=(255, 255, 255, a), width=2)
        img.alpha_composite(layer)
    else:
        circle(img, cx, cy, 4, (*BORDER, alpha))
    color = (140, 147, 158) if checked else FG
    draw_text(img, (x + 56, cy), title, 19, (*color, alpha), bold=False, anchor="lm")
    right = x + w - 18
    if when:
        tw = text_width(when, 14) + 20
        round_rect(img, (right - tw, cy - 14, right, cy + 14), 8, (*ACCENT_SOFT, alpha))
        draw_text(img, (right - tw / 2, cy), when, 14, (*ACCENT, alpha), True, anchor="mm")
        right -= tw + 10
    if tag:
        tw = text_width(tag, 14) + 20
        round_rect(img, (right - tw, cy - 14, right, cy + 14), 8, (*(232, 234, 240), alpha))
        draw_text(img, (right - tw / 2, cy), tag, 14, (*MUTED, alpha), False, anchor="mm")


def compose_bar(
    img: Image.Image,
    x: float,
    y: float,
    w: float,
    h: float,
    text: str,
    caret: bool = False,
    alpha: int = 255,
    t: float = 0.0,
) -> tuple[float, float]:
    round_rect(
        img,
        (x, y, x + w, y + h),
        16,
        (*(255, 255, 255), alpha),
        (*BORDER, alpha),
        1,
        shadow=True,
    )
    mic_button(img, x + 52, y + h / 2, t, True)
    tx = x + 96
    draw_text(img, (tx, y + h / 2), text, 21, (*FG, alpha), anchor="lm")
    if caret:
        cx = tx + text_width(text, 21) + 3
        round_rect(img, (cx, y + h / 2 - 13, cx + 2, y + h / 2 + 13), 1, (*ACCENT, alpha))
    return tx, y + h / 2


def draw_window_shot(
    img: Image.Image,
    shot: Image.Image,
    box: tuple[float, float, float, float],
    crop_box: tuple[int, int, int, int] | None = None,
    alpha: int = 255,
) -> None:
    x0, y0, x1, y1 = box
    src = shot.crop(crop_box) if crop_box else shot
    tw, th = int(x1 - x0), int(y1 - y0)
    sw, sh = src.size
    scale = min(tw / sw, th / sh)
    nw, nh = int(sw * scale), int(sh * scale)
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)
    layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle(
        (int(x0), int(y0) + 10, int(x1), int(y1) + 10),
        radius=14,
        fill=(28, 39, 79, 26),
    )
    layer = layer.filter(ImageFilter.GaussianBlur(14))
    img.alpha_composite(layer)

    frame = Image.new("RGBA", img.size, (0, 0, 0, 0))
    fd = ImageDraw.Draw(frame)
    bx0, by0 = int(x0 + (tw - nw) / 2), int(y0 + (th - nh) / 2)
    fd.rounded_rectangle((bx0 - 1, by0 - 1, bx0 + nw + 1, by0 + nh + 1), radius=12, fill=(*BORDER, alpha))
    frame.paste(resized, (bx0, by0))
    mask = Image.new("L", (nw, nh), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, nw, nh), radius=11, fill=255)
    shot_layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
    shot_layer.paste(resized, (bx0, by0), mask)
    frame.alpha_composite(shot_layer)
    img.alpha_composite(frame)


# ---------------------------------------------------------------------------
# 6 幕故事分镜（28 秒）
# ---------------------------------------------------------------------------

def scene_pain(img: Image.Image, t: float) -> None:
    """幕一：把用户真实的「漏事」痛感摆到台前，先共情再给解法。"""
    a = int(255 * ease(progress(t, 0, 0.45)))
    draw_text(img, (88, 62), "你不是记性差，是脑子不该当记事本", 34, (*STRESS_FG, a), True)
    draw_text(img, (88, 118), "太忙的时候，再重要的念头也会一转身就忘", 18, (*MUTED, a))

    items = [
        (0.35, "09:12  开会时想起「给王总回电话」", "转身进了下一个会，忘了", DANGER_SOFT, DANGER),
        (1.15, "备忘录 87 条", "想找「周五交方案」，翻不到", (255, 255, 255), MUTED),
        (1.95, "「周五前交方案」", "啊……已经周六了", DANGER_SOFT, DANGER),
    ]
    for i, (start, title, note, bg, tone) in enumerate(items):
        pa = int(255 * ease(progress(t, start, start + 0.45)))
        if pa <= 0:
            continue
        slide = (1 - ease(progress(t, start, start + 0.5))) * 26
        y = 190 + i * 112 + slide
        round_rect(img, (88, y, W - 88, y + 92), 14, (*bg, pa), (*BORDER, pa), 1, shadow=True)
        circle(img, 124, y + 46, 14, (*tone, pa))
        draw_text(img, (124, y + 46), "!" if tone == DANGER else "?", 17, (255, 255, 255, pa), True, anchor="mm")
        draw_text(img, (156, y + 34), title, 19, (*STRESS_FG, pa), True, anchor="lm")
        draw_text(img, (156, y + 66), note, 15, (*tone, pa), anchor="lm")

    ta = int(255 * ease(progress(t, 2.8, 3.4)))
    if ta > 0:
        draw_text(img, (W / 2, 578), "你缺的不是自律，是一个在念头出现那一秒就接住它的地方。", 19, (*STRESS_FG, ta), True, anchor="mm")


def scene_catch(img: Image.Image, t: float) -> None:
    """幕二：一句话随手记，先接住，就不会丢。"""
    lt = t - 4.0
    a = int(255 * ease(progress(lt, 0, 0.5)))
    scene_header(
        img,
        "01 / 先接住",
        "腾不出手时，说一句就行",
        "开会、开车、走路、做饭——不用当场想清楚分类和日期",
        a,
    )
    step_dots(img, 0, a)
    phrase = "记一下，下周跟客户聊聊续约"
    n = int(len(phrase) * ease(progress(lt, 0.55, 2.35)))
    x, y, w, h = 120, 218, 1040, 108
    compose_bar(img, x, y, w, h, phrase[:n], caret=0.55 < lt < 2.45, alpha=a, t=t)

    pa = int(255 * ease(progress(lt, 2.35, 2.9)))
    if pa > 0:
        slide = (1 - ease(progress(lt, 2.35, 3.0))) * 26
        yy = 372 + slide
        round_rect(img, (x, yy, x + w, yy + 92), 16, (*CARD, pa), (*BORDER, pa), 1, shadow=True)
        draw_text(img, (x + 30, yy + 46), "已存进", 16, (*MUTED, pa), anchor="lm")
        pill(img, x + 104, yy + 30, "收件箱", ACCENT, ACCENT_SOFT, 17, 16, 34, pa)
        pill(img, x + 226, yy + 30, "跟客户聊续约", FG, (232, 234, 240), 17, 16, 34, pa)
        draw_text(img, (x + w - 30, yy + 46), "未定时间 · 回头整理", 15, (*GREEN, pa), True, anchor="rm")

    ta = int(255 * ease(progress(lt, 3.4, 3.9)))
    if ta > 0:
        pill(img, x + w - 268, 502, "✓ 先记下来，就不会丢", GREEN, GREEN_SOFT, 16, 16, 38, ta)
        draw_text(img, (x, 524), "没想清楚放哪、哪天做，完全没关系；回头再整理。", 16, (*MUTED, ta))


def scene_auto(img: Image.Image, t: float) -> None:
    """幕三：说了时间，创建时就自动建好日程——最强爽点。"""
    lt = t - 9.0
    a = int(255 * ease(progress(lt, 0, 0.5)))
    scene_header(
        img,
        "02 / 说了时间，直接建好",
        "连日期都不用点",
        "语音或文字里带了时间，创建时就自动排进计划；不用切页面、不用手选",
        a,
    )
    step_dots(img, 1, a)
    phrase = "给我创建下周五的和客户见面日程"
    n = int(len(phrase) * ease(progress(lt, 0.45, 2.35)))
    x, y, w = 120, 218, 1040
    compose_bar(img, x, y, w, 100, phrase[:n], caret=0.45 < lt < 2.45, alpha=a, t=t)

    ha = int(255 * ease(progress(lt, 2.25, 2.75)))
    if ha > 0:
        draw_text(img, (x, y + 122), "自动识别：", 15, (*MUTED, ha), anchor="lm")
        pill(img, x + 104, y + 106, "下周五 → 计划", ACCENT, ACCENT_SOFT, 14, 12, 28, ha)

    ra = int(255 * ease(progress(lt, 2.75, 3.3)))
    if ra > 0:
        slide = (1 - ease(progress(lt, 2.75, 3.5))) * 24
        draw_text(img, (x, 392 + slide), "下周五  ·  1  ·  已自动创建", 16, (*GREEN, ra), True)
        task_row(img, x, 422 + slide, w, "和客户见面", "计划", "下周五", False, True, ra)
        draw_text(img, (x, 524), "文字也行：「明天下午三点交报告」→ 自动落计划 明天 15:00", 16, (*MUTED, ra))


def scene_tidy(img: Image.Image, inbox: Image.Image, t: float) -> None:
    """幕四：有空再回头整理，把零散念头变成清楚计划。"""
    lt = t - 15.0
    a = int(255 * ease(progress(lt, 0, 0.5)))
    scene_header(
        img,
        "03 / 回头整理",
        "有空两分钟，理得清清楚楚",
        "把收件箱里的事归到项目、定下计划与截止，心里一下就踏实了",
        a,
    )
    step_dots(img, 2, a)

    draw_window_shot(img, inbox, (88, 204, 690, 640), crop_box=(0, 0, 1180, 1200), alpha=a)
    draw_text(img, (100, 656), "收件箱：还没安排时间的事", 14, (*MUTED, a))

    x, w = 728, 464
    round_rect(img, (x, 204, x + w, 640), 18, (*CARD, a), (*BORDER, a), 1, shadow=True)
    draw_text(img, (x + 26, 238), "给王总回电话，确认周五评审时间", 18, (*FG, a), True)
    draw_text(img, (x + 26, 276), "安排完成时间", 14, (*MUTED, a))
    opts = ["今天", "明天", "下周五", "指定日期"]
    selected = progress(lt, 2.0, 2.4) > 0.5
    for i, label in enumerate(opts):
        ox = x + 26 + (i % 2) * 212
        oy = 306 + (i // 2) * 58
        on = selected and label == "下周五"
        round_rect(
            img,
            (ox, oy, ox + 198, oy + 46),
            10,
            (*(ACCENT_SOFT if on else (255, 255, 255)), a),
            (*(ACCENT if on else BORDER), a),
            2 if on else 1,
        )
        draw_text(img, (ox + 18, oy + 23), label, 16, (*(ACCENT if on else FG), a), on, anchor="lm")

    pa = int(255 * ease(progress(lt, 2.4, 3.0)))
    if pa > 0:
        slide = (1 - ease(progress(lt, 2.4, 3.1))) * 16
        yy = 448 + slide
        draw_text(img, (x + 26, yy), "安排好了", 14, (*GREEN, pa), True)
        pill(img, x + 26, yy + 30, "计划 · 1月8日", ACCENT, ACCENT_SOFT, 15, 14, 32, pa)
        pill(img, x + 178, yy + 30, "截止 · 1月10日", AMBER, AMBER_SOFT, 15, 14, 32, pa)
        draw_text(img, (x + 26, yy + 92), "逾期自动标红并浮到计划顶部", 14, (*MUTED, pa))
        draw_text(img, (x + 26, yy + 122), "当天自动出现在「今天」，不会忘", 14, (*MUTED, pa))


def scene_done(img: Image.Image, today: Image.Image, t: float) -> None:
    """幕五：到点提醒、勾选完成、多端同步。"""
    lt = t - 20.0
    a = int(255 * ease(progress(lt, 0, 0.5)))
    scene_header(
        img,
        "04 / 到点完成",
        "该做的事，自己会出现在眼前",
        "本地优先，断网也能记；联网自动同步，到点提醒，做完归档进日志",
        a,
    )
    step_dots(img, 3, a)
    draw_window_shot(img, today, (88, 204, 1192, 640), crop_box=(0, 0, 2200, 900), alpha=a)

    done = min(5, int(progress(lt, 1.2, 3.6) * 6))
    pa = int(255 * ease(progress(lt, 0.9, 1.4)))
    if pa > 0:
        round_rect(img, (860, 168, 1192, 214), 14, (*(255, 255, 255), pa), (*BORDER, pa), 1, shadow=True)
        draw_text(img, (880, 191), f"今天  {done}/5 已完成", 16, (*FG, pa), True, anchor="lm")
        round_rect(img, (1056, 186, 1172, 196), 5, (*CARD, pa))
        round_rect(img, (1056, 186, 1056 + 116 * done / 5, 196), 5, (*GREEN, pa))

    ta = int(255 * ease(progress(lt, 3.4, 3.9)))
    if ta > 0:
        pill(img, 88, 656, "✓ 多端已同步 · 完成自动归档", GREEN, GREEN_SOFT, 15, 16, 36, ta)
        draw_text(img, (1192, 674), "Windows · macOS · Android", 15, (*MUTED, ta), anchor="rm")


def scene_end(img: Image.Image, icon: Image.Image, t: float) -> None:
    """幕六：情绪落点 + 行动号召。"""
    lt = t - 25.0
    a = int(255 * ease(progress(lt, 0, 0.5)))
    s = int(84 * ease_out_back(progress(lt, 0, 0.55)))
    if s > 4:
        ic = icon.resize((s, s), Image.Resampling.LANCZOS)
        layer = Image.new("RGBA", img.size, (0, 0, 0, 0))
        layer.paste(ic, (int((W - s) / 2), int(180 - s / 2)))
        img.alpha_composite(layer)
    draw_text(img, (W / 2, 300), "脑子用来想事，别用来记事。", 42, (*FG, a), True, anchor="mm")
    draw_text(img, (W / 2, 370), "jotanytime · 随手记，回头整理，落计划", 22, (*ACCENT, a), True, anchor="mm")
    pa = int(255 * ease(progress(lt, 0.7, 1.3)))
    pill(img, W / 2 - 230, 438, "免费试用 30 天 · jotanytime.com", ACCENT, ACCENT_SOFT, 18, 22, 50, pa)
    draw_text(img, (W / 2, 544), "Windows · macOS · Android · 本地优先，多端同步", 16, (*MUTED, pa), anchor="mm")


def render_frame(frame: int, icon: Image.Image, today: Image.Image, inbox: Image.Image) -> Image.Image:
    t = frame / FPS
    img = base_canvas(t)
    if t < 4.0:
        scene_pain(img, t)
    elif t < 9.0:
        scene_catch(img, t)
    elif t < 15.0:
        scene_auto(img, t)
    elif t < 20.0:
        scene_tidy(img, inbox, t)
    elif t < 25.0:
        scene_done(img, today, t)
    else:
        scene_end(img, icon, t)
    if t >= 4.0:
        progress_bar(img, t)
    return img.convert("RGB")


def main() -> int:
    MEDIA.mkdir(parents=True, exist_ok=True)
    icon, today, inbox = load_assets()
    out_mp4 = MEDIA / "promo.mp4"
    out_poster = MEDIA / "promo-poster.jpg"

    cmd = [
        "ffmpeg",
        "-y",
        "-loglevel", "error",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24",
        "-s", f"{W}x{H}",
        "-r", str(FPS),
        "-i", "-",
        "-an",
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "23",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(out_mp4),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    assert proc.stdin is not None
    try:
        for f in range(TOTAL):
            im = render_frame(f, icon, today, inbox)
            if f == int(2.6 * FPS):
                im.save(out_poster, quality=88, optimize=True)
            proc.stdin.write(im.tobytes())
            if f % 120 == 0:
                print(f"rendered {f}/{TOTAL}", file=sys.stderr)
    finally:
        proc.stdin.close()
    rc = proc.wait()
    if rc != 0:
        print(f"ffmpeg failed: {rc}", file=sys.stderr)
        return rc
    print(f"OK: {out_mp4} ({out_mp4.stat().st_size / 1024 / 1024:.2f} MB)")
    print(f"OK: {out_poster}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
