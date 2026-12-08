"""2. 計算：今の眉と目安のずれを mm で出す（ステップ2）

かたむきを直した向き（両目が水平）で、横の長さを比べて、黒目の定規（ruler.py）で mm に直す。
- 眉尻：今の眉のはしが、目安より外に出ていれば「はみ出し（切っていい）」、届いていなければ「足りない（描き足す）」
- 眉頭：今の眉のはしが、目安より鼻側に出ていれば「はみ出し（切っていい）」、届いていなければ「足りない（描き足す）」
- 高さ：眉尻が眉頭より下がっているか

「今の眉のはし」は、MediaPipe が見立てた眉の点（灰色の枠）のはし。本当の毛のはしとは少しずれることがある。
眉山は、今の眉の点が上のふちに5つしかなく、山の場所が細かく分からないので、まだ比べない。
"""
import numpy as np

from ruler import Ruler

SMALL_MM = 1.0  # これより小さいずれは「ほぼ合っている」とする（誤差のうち）

# 外側（耳のほう）は、写真で見て右眉（本人の右）は左向き、左眉は右向き
OUTWARD = {"right": -1.0, "left": 1.0}


def _end(g, i):
    """今の眉のはし（上のふちと下のふちの真ん中）。i=0 で眉頭側、i=-1 で眉尻側。"""
    return (g["brow_upper"][i] + g["brow_lower"][i]) / 2


def brow_gaps(straight: dict, ruler: Ruler) -> dict:
    """左右それぞれ、眉頭・眉尻のずれ（mm）と、眉尻の下がり（mm）を返す。
    tail・head はプラスなら「はみ出し」、マイナスなら「足りない」。"""
    out = {}
    for side, g in straight.items():
        s = OUTWARD[side]
        cur_head, cur_tail = _end(g, 0), _end(g, -1)
        res = {"head": None, "tail": None}
        if g["tail"] is not None:
            # 外向きにどれだけ先まで眉があるか
            res["tail"] = ruler.mm((cur_tail[0] - g["tail"][0]) * s)
        if g["head"] is not None:
            # 鼻のほう（内向き）にどれだけ先まで眉があるか
            res["head"] = ruler.mm((g["head"][0] - cur_head[0]) * s)
        # 写真の y は下がプラス。眉尻のほうが大きければ下がっている
        res["drop"] = ruler.mm(cur_tail[1] - cur_head[1])
        out[side] = res
    return out


def gap_label(mm: float | None) -> str | None:
    """画像に書く短いことば。"""
    if mm is None:
        return None
    if abs(mm) < SMALL_MM:
        return "ほぼ合っている"
    return f"{abs(mm):.1f}mm はみ出し" if mm > 0 else f"{abs(mm):.1f}mm 足りない"


def describe_gaps(gaps: dict) -> str:
    names = {"right": "右眉（写真の左側）", "left": "左眉（写真の右側）"}
    lines = ["今の眉と目安のずれ（灰色の枠のはしと、丸ポチを比べたもの）"]
    for side, r in gaps.items():
        lines.append(f"  {names[side]}")
        for key, label, out_word, in_word in [
            ("head", "眉頭", "鼻のほうへはみ出している → 丸ポチより鼻側は切っていい",
             "丸ポチまで届いていない → 鼻のほうへ描き足す"),
            ("tail", "眉尻", "外へはみ出している → 丸ポチより外は切っていい",
             "丸ポチまで届いていない → 外へ描き足す"),
        ]:
            mm = r[key]
            if mm is None:
                lines.append(f"    {label}: 目安が見つからない")
            elif abs(mm) < SMALL_MM:
                lines.append(f"    {label}: ほぼ合っている（ずれ {abs(mm):.1f}mm）")
            else:
                lines.append(f"    {label}: {abs(mm):.1f}mm {out_word if mm > 0 else in_word}")
        drop = r["drop"]
        if drop > SMALL_MM:
            lines.append(f"    高さ: 眉尻が眉頭より {drop:.1f}mm 下がっている（目安は、眉頭と同じ高さかそれより上）")
        elif drop < -SMALL_MM:
            lines.append(f"    高さ: 眉尻が眉頭より {-drop:.1f}mm 上（目安どおり）")
        else:
            lines.append("    高さ: 眉頭と眉尻がほぼ同じ高さ（目安どおり）")
    lines.append("  ※ 灰色の枠は MediaPipe の見立てなので、本当の毛のはしとは少しずれることがあります")
    return "\n".join(lines)
