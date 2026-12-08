"""2. 計算して線の位置を出す（眉頭・眉山・眉尻）

ステップ1 は比率だけで考える。全部「顔の点どうしの関係」なので、写真の大きさが変わっても線の位置は変わらない。
- 眉頭：小鼻 → 目頭 を結んだ線を伸ばして、今の眉の真ん中の高さで止める
- 眉尻：小鼻 → 目尻 を結んだ線を伸ばして、今の眉の真ん中の高さで止める
- 眉山：黒目の外側の端から真上に上がって、今の眉の上のふちで止める
「眉の高さ」は今の眉の点をつないだ折れ線で、端より外は、端の1区間をまっすぐ伸ばして使う。

ステップ2：首がかたむいていると「真上」がずれるので、先に両目が水平になるように点を回して（align.py）、
まっすぐにした顔で計算する。描くときだけ、元の写真の向きに戻す。
"""
import numpy as np

from align import Aligner
from landmarks import POINTS


def _extend(poly: np.ndarray, factor: float = 10.0) -> np.ndarray:
    """折れ線の両はしを、はしの1区間の向きのまま長く伸ばす。"""
    head = poly[0] + (poly[0] - poly[1]) * factor
    tail = poly[-1] + (poly[-1] - poly[-2]) * factor
    return np.vstack([head, poly, tail])


def _ray_hit(origin, through, poly):
    """origin から through を通って先へ伸ばした線が、折れ線と最初に交わる点。"""
    d = through - origin
    best = None
    for a, b in zip(poly[:-1], poly[1:]):
        e = b - a
        den = d[0] * (-e[1]) - d[1] * (-e[0])
        if abs(den) < 1e-9:
            continue
        rhs = a - origin
        t = (rhs[0] * (-e[1]) - rhs[1] * (-e[0])) / den
        s = (d[0] * rhs[1] - d[1] * rhs[0]) / den
        if t > 1.0 and 0.0 <= s <= 1.0 and (best is None or t < best[0]):
            best = (t, origin + d * t)
    return None if best is None else best[1]


def _vertical_hit(x: float, poly: np.ndarray):
    """縦の線 x = 一定 が、折れ線と交わる点（いちばん上）。"""
    hits = []
    for a, b in zip(poly[:-1], poly[1:]):
        lo, hi = sorted([a[0], b[0]])
        if lo <= x <= hi and b[0] != a[0]:
            s = (x - a[0]) / (b[0] - a[0])
            hits.append(a + (b - a) * s)
    return min(hits, key=lambda p: p[1]) if hits else None


def brow_guides(pts: np.ndarray) -> tuple[dict, dict, Aligner]:
    """眉の目安を計算する。
    返すもの：(元の写真の向きの目安, まっすぐにした向きの目安, 向きを行き来する道具)
    描くときは1つめ、mm やはみ出しを測るときは2つめ（両目が水平なので、横の長さがそのまま測れる）を使う。"""
    aligner = Aligner(pts)
    straight = _guides(aligner.straighten(pts))
    original = {side: {k: aligner.back(v) for k, v in g.items()} for side, g in straight.items()}
    return original, straight, aligner


def _guides(pts: np.ndarray) -> dict:
    """左右それぞれの眉頭・眉山・眉尻の位置（ピクセル）と、線を描くための点を返す（ステップ1 と同じ計算）。"""
    guides = {}
    for side, idx in POINTS.items():
        upper = pts[idx["brow_upper"]]
        lower = pts[idx["brow_lower"]]
        middle = (upper + lower) / 2  # 今の眉の真ん中の線
        nose = pts[idx["nose_wing"]]
        inner = pts[idx["eye_inner"]]
        outer = pts[idx["eye_outer"]]
        iris_outer = pts[idx["iris_outer"]]

        head = _ray_hit(nose, inner, _extend(middle))
        tail = _ray_hit(nose, outer, _extend(middle))
        peak = _vertical_hit(iris_outer[0], _extend(upper))

        guides[side] = {
            "head": head, "peak": peak, "tail": tail,
            "nose": nose, "eye_inner": inner, "eye_outer": outer,
            "iris_outer": iris_outer,
            "brow_upper": upper, "brow_lower": lower,
        }
    return guides


def describe(guides: dict) -> str:
    """結果を文字で見せる（ピクセルの位置。mm に直すのはステップ2）。"""
    names = {"right": "右眉（写真の左側）", "left": "左眉（写真の右側）"}
    lines = []
    for side, g in guides.items():
        lines.append(names[side])
        for key, label in [("head", "眉頭"), ("peak", "眉山"), ("tail", "眉尻")]:
            p = g[key]
            lines.append(f"  {label}: " + ("見つからない" if p is None else f"x={p[0]:.0f}, y={p[1]:.0f}"))
    return "\n".join(lines)
