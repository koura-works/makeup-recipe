"""2. 計算の前に、顔の向きをそろえる（ステップ2）

- 首のかたむき：両目の黒目の中心を結んだ線が水平になるように、顔の点を回す
- 横向き：MediaPipe が出す「顔の向き」から、左右にどれだけ向いているかを見る（直せないので注意を出すだけ）

写真（ピクセル）を回すのではなく、顔の点（数字）のほうを回す。
写真を回すと、はしが切れたり、ぼやけたり、MediaPipe をもう一度動かしたりしないといけないが、
点を回すだけなら計算が1回で済み、元の写真もそのまま使える。
回した点で眉の目安を計算して、描くときだけ元の向きに戻す。
"""
import math

import numpy as np

from landmarks import POINTS

TURN_LIMIT_DEG = 8.0  # これより横を向いていたら「正面を向いてください」と出す


def tilt_deg(pts: np.ndarray) -> float:
    """両目を結んだ線のかたむき（度）。写真で見て右下がりならプラス。"""
    r = pts[POINTS["right"]["iris_center"]]  # 本人の右目＝写真の左側
    l = pts[POINTS["left"]["iris_center"]]   # 本人の左目＝写真の右側
    d = l - r
    # 写真の y は下向きがプラスなので、右の目が下にあるほど角度がプラスになる
    return math.degrees(math.atan2(d[1], d[0]))


def eye_center(pts: np.ndarray) -> np.ndarray:
    """両目の真ん中（ここを中心に回す）。"""
    return (pts[POINTS["right"]["iris_center"]] + pts[POINTS["left"]["iris_center"]]) / 2


def rotate(pts: np.ndarray, deg: float, center: np.ndarray) -> np.ndarray:
    """点を center のまわりに deg 度だけ回す（写真で見て時計回りがプラス）。"""
    t = math.radians(deg)
    rot = np.array([[math.cos(t), -math.sin(t)],
                    [math.sin(t),  math.cos(t)]])
    return (np.asarray(pts) - center) @ rot.T + center


class Aligner:
    """かたむきを直した向き（まっすぐ）と、元の写真の向きを行き来する。"""

    def __init__(self, pts: np.ndarray):
        self.tilt = tilt_deg(pts)
        self.center = eye_center(pts)

    def straighten(self, pts):
        """元の写真の点 → まっすぐにした点（両目が水平）。"""
        return rotate(pts, -self.tilt, self.center)

    def back(self, pts):
        """まっすぐにした点 → 元の写真の点（描くときに使う）。"""
        if pts is None:
            return None
        return rotate(pts, self.tilt, self.center)


def turn_deg(matrix) -> float | None:
    """MediaPipe の「顔の向き」の行列から、左右に向いている角度（度）を出す。
    0 なら正面。行列が無いときは None。"""
    if matrix is None:
        return None
    r = np.asarray(matrix)[:3, :3]
    return math.degrees(math.atan2(-r[2, 0], math.hypot(r[0, 0], r[1, 0])))


def describe_pose(tilt: float, turn: float | None) -> str:
    lines = []
    if abs(tilt) < 0.5:
        lines.append("  顔のかたむき: ほぼ水平（直さなくてよい）")
    else:
        way = "右下がり" if tilt > 0 else "左下がり"
        lines.append(f"  顔のかたむき: 写真で見て{way}に {abs(tilt):.1f}度 → 両目が水平になるように直してから計算しました")
    if turn is not None:
        if abs(turn) > TURN_LIMIT_DEG:
            lines.append(f"  ※ 顔が横を {abs(turn):.0f}度 向いています。正面を向いて撮り直すと、線と数字が正確になります")
        else:
            lines.append(f"  顔の横向き: {abs(turn):.0f}度（{TURN_LIMIT_DEG:.0f}度までなら正面とみなす）")
    return "\n".join(lines)
