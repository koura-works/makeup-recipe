"""2. 計算：黒目の定規で、ピクセルを mm に直す（ステップ2）

写真の中の長さはピクセルなので、顔が近いと大きく、遠いと小さくなる。
黒目（虹彩）の横の直径は、大人ならだれでもだいたい 11.7mm（±0.5mm くらい）で、人による差が小さい。
顔が近くても遠くても、黒目も同じ割合で大きく・小さくなるので、
「この写真では黒目が 40ピクセル」なら「11.7mm ＝ 40ピクセル」として、ほかの長さも mm に直せる。

いちばんの弱点は、黒目が写真の中で小さいこと。黒目が 40ピクセルなら、ふちが 1ピクセルずれるだけで 2.5% ずれる。
なので、左右の黒目の大きさの差や、両目の間の長さを見て、「この写真の mm はあてにしてよいか」も出す。

点はかたむきを直した向き（align.py でまっすぐにしたもの）で測る。
"""
import numpy as np

from landmarks import POINTS

IRIS_MM = 11.7           # 黒目の横の直径（大人の平均）
IRIS_MM_SPREAD = 0.5     # 人による差（だいたい）
MIN_IRIS_PX = 20         # これより小さく写っていると、1ピクセルで 5% 以上ずれる
MAX_LR_DIFF = 0.10       # 左右の黒目の大きさが 10% より大きくちがったら、どちらかのふちがずれている
EYES_MM_RANGE = (54, 72)  # 黒目の中心どうしの間（大人はだいたいこの中）


def iris_width_px(pts: np.ndarray, side: str) -> float:
    """黒目の横の直径（ピクセル）。外側の端と内側の端の距離。"""
    idx = POINTS[side]
    return float(np.linalg.norm(pts[idx["iris_outer"]] - pts[idx["iris_inner"]]))


class Ruler:
    """この写真の「ものさし」。px を渡すと mm にする。"""

    def __init__(self, straight_pts: np.ndarray):
        self.right_px = iris_width_px(straight_pts, "right")
        self.left_px = iris_width_px(straight_pts, "left")
        self.iris_px = (self.right_px + self.left_px) / 2   # 左右の平均を使う（ぶれを小さくする）
        # 黒目の幅が 0 に近いと割り算ができないので、ものさしは「無し」にする（mm は出さない）
        self.ok = self.iris_px >= 1.0
        self.px_per_mm = self.iris_px / IRIS_MM if self.ok else None
        self.lr_diff = abs(self.right_px - self.left_px) / self.iris_px if self.ok else 0.0
        if not self.ok:
            self.eyes_mm = self.inner_mm = self.error = float("nan")
            return

        p = straight_pts
        self.eyes_mm = self.mm(np.linalg.norm(p[POINTS["left"]["iris_center"]] - p[POINTS["right"]["iris_center"]]))
        self.inner_mm = self.mm(np.linalg.norm(p[POINTS["left"]["eye_inner"]] - p[POINTS["right"]["eye_inner"]]))

        # この写真の mm の誤差のめやす（割合）：人による黒目の差 ＋ 左右の黒目の差の半分
        self.error = IRIS_MM_SPREAD / IRIS_MM + self.lr_diff / 2

    def mm(self, px: float) -> float:
        if not self.ok:
            return float("nan")
        return float(px) / self.px_per_mm

    def warnings(self) -> list[str]:
        if not self.ok:
            return []
        w = []
        if self.iris_px < MIN_IRIS_PX:
            w.append(f"黒目が小さく写っています（{self.iris_px:.0f}ピクセル）。顔をもっと大きく写すと mm が正確になります")
        if self.lr_diff > MAX_LR_DIFF:
            w.append(f"左右の黒目の大きさが {self.lr_diff * 100:.0f}% ちがいます（横向き・光の反射・まぶたのかかりなどで、ふちがずれているかも）")
        lo, hi = EYES_MM_RANGE
        if not lo <= self.eyes_mm <= hi:
            w.append(f"黒目と黒目の間が {self.eyes_mm:.0f}mm と出ました（大人はだいたい {lo}〜{hi}mm）。mm の数字がずれているかもしれません")
        return w

    def describe(self) -> str:
        if not self.ok:
            return "  ※ 黒目の大きさが取れなかったので、mm は出せません（明るい場所で、目を開けて撮り直してください）"
        lines = [
            f"  ものさし: 黒目の横の直径 {IRIS_MM}mm ＝ {self.iris_px:.1f}ピクセル（1mm ≒ {self.px_per_mm:.1f}ピクセル）",
            f"    左右の黒目: 右 {self.right_px:.1f}・左 {self.left_px:.1f}ピクセル（差 {self.lr_diff * 100:.0f}%）",
            f"    この写真の mm の誤差のめやす: ±{self.error * 100:.0f}% くらい",
            f"  黒目の中心どうしの間: {self.eyes_mm:.1f}mm ／ 目頭どうしの間: {self.inner_mm:.1f}mm",
        ]
        lines += [f"  ※ {w}" for w in self.warnings()]
        return "\n".join(lines)
