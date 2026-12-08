"""3. 写真に線を描く

加工ではなく補助線。写真そのものは変えずに、上から線と点を重ねる。
- 灰色の細い線：今の眉の形（MediaPipe が見つけた眉の点）
- 緑：小鼻 → 目頭 → 眉頭 の線（眉頭はここから始める）
- 青：黒目の外側の端から真上の線（眉山はここ）
- オレンジ：小鼻 → 目尻 → 眉尻 の線（眉尻はここまで）
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

GREEN = (40, 200, 80)
BLUE = (60, 140, 255)
ORANGE = (255, 150, 30)
GRAY = (200, 200, 200)

# 日本語が書けるフォント（Windows → Linux の順に探す。無ければ英語で書く）
FONT_CANDIDATES = [
    "C:/Windows/Fonts/meiryo.ttc",
    "C:/Windows/Fonts/YuGothM.ttc",
    "C:/Windows/Fonts/msgothic.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
]


def _font(size: int):
    for path in FONT_CANDIDATES:
        if Path(path).exists():
            return ImageFont.truetype(path, size), True
    return ImageFont.load_default(size), False


def _pt(p):
    return (float(p[0]), float(p[1]))


def draw_guides(image: Image.Image, guides: dict, notes: dict | None = None) -> Image.Image:
    """notes：{"right": {"head": "2.0mm 足りない", "tail": ...}, ...} のように渡すと、
    眉頭・眉尻の字の下に小さく書く（ステップ2 のはみ出し・足りない）。"""
    out = image.convert("RGB").copy()
    d = ImageDraw.Draw(out)
    # 写真の大きさに合わせて、線の太さ・点の大きさ・文字の大きさを決める（比率で考える）
    # （かたむいていても同じ大きさになるように、横の差ではなく両目尻の距離を使う）
    face_w = float(((guides["left"]["eye_outer"] - guides["right"]["eye_outer"]) ** 2).sum() ** 0.5)
    lw = max(1, round(face_w / 150))
    r = max(2, round(face_w / 60))
    font_size = max(12, round(face_w / 22))
    font, has_jp = _font(font_size)
    small, _ = _font(max(10, round(font_size * 0.7)))
    labels = {"head": "眉頭", "peak": "眉山", "tail": "眉尻"} if has_jp else \
             {"head": "head", "peak": "peak", "tail": "tail"}

    for side, g in guides.items():
        # 今の眉の形
        outline = [_pt(p) for p in g["brow_upper"]] + [_pt(p) for p in g["brow_lower"][::-1]]
        d.line(outline + [outline[0]], fill=GRAY, width=max(1, lw // 2))

        for key, start, color in [("head", g["nose"], GREEN), ("tail", g["nose"], ORANGE)]:
            if g[key] is not None:
                d.line([_pt(start), _pt(g[key])], fill=color, width=lw)
        if g["peak"] is not None:
            d.line([_pt(g["iris_outer"]), _pt(g["peak"])], fill=BLUE, width=lw)

        for key, color in [("head", GREEN), ("peak", BLUE), ("tail", ORANGE)]:
            p = g[key]
            if p is None:
                continue
            x, y = _pt(p)
            d.ellipse([x - r, y - r, x + r, y + r], fill=color, outline=(255, 255, 255), width=max(1, lw // 2))
            # 眉山の字は点の上、眉頭・眉尻の字は点の下に書く（重ならないように）
            above = key == "peak"
            d.text((x, y - r * 2 if above else y + r * 2), labels[key], fill=color, font=font,
                   anchor="ms" if above else "mt",
                   stroke_width=max(1, lw // 2), stroke_fill=(255, 255, 255))
            note = (notes or {}).get(side, {}).get(key)
            if note and has_jp:  # 日本語のフォントが無いときは書かない（画面の文字で見る）
                d.text((x, y + r * 2 + font_size * 1.2), note, fill=color, font=small, anchor="mt",
                       stroke_width=max(1, lw // 2), stroke_fill=(255, 255, 255))
    return out
