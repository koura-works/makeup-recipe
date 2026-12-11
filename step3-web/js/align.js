/**
 * 2. 計算の前に、顔の向きをそろえる（Python 版 align.py と同じ計算）
 *
 * - 首のかたむき：両目の黒目の中心を結んだ線が水平になるように、顔の点を回す
 * - 横向き：MediaPipe が出す「顔の向き」から、左右にどれだけ向いているかを見る（直せないので注意を出すだけ）
 *
 * 写真（ピクセル）ではなく、顔の点（数字）のほうを回す。
 * 回した点で眉の目安を計算して、描くときだけ元の向きに戻す。
 */
import { POINTS } from "./landmarks.js";
import { sub, mid, deg2rad, rad2deg } from "./vec.js";

export const TURN_LIMIT_DEG = 8.0; // これより横を向いていたら「正面を向いてください」と出す

/** 両目を結んだ線のかたむき（度）。写真で見て右下がりならプラス。 */
export function tiltDeg(pts) {
  const r = pts[POINTS.right.iris_center]; // 本人の右目＝写真の左側
  const l = pts[POINTS.left.iris_center];  // 本人の左目＝写真の右側
  const d = sub(l, r);
  // 写真の y は下向きがプラスなので、右の目が下にあるほど角度がプラスになる
  return rad2deg(Math.atan2(d[1], d[0]));
}

/** 両目の真ん中（ここを中心に回す）。 */
export function eyeCenter(pts) {
  return mid(pts[POINTS.right.iris_center], pts[POINTS.left.iris_center]);
}

/** 点（[x, y]）か、点のならび（[[x, y], ...]）を、center のまわりに deg 度回す（写真で見て時計回りがプラス）。 */
export function rotate(p, deg, center) {
  if (p == null) return null;
  if (typeof p[0] !== "number") return p.map((q) => rotate(q, deg, center));
  const t = deg2rad(deg);
  const x = p[0] - center[0];
  const y = p[1] - center[1];
  return [x * Math.cos(t) - y * Math.sin(t) + center[0], x * Math.sin(t) + y * Math.cos(t) + center[1]];
}

/** かたむきを直した向き（まっすぐ）と、元の写真の向きを行き来する。 */
export class Aligner {
  constructor(pts) {
    this.tilt = tiltDeg(pts);
    this.center = eyeCenter(pts);
  }
  /** 元の写真の点 → まっすぐにした点（両目が水平）。 */
  straighten(p) {
    return rotate(p, -this.tilt, this.center);
  }
  /** まっすぐにした点 → 元の写真の点（描くときに使う）。 */
  back(p) {
    return rotate(p, this.tilt, this.center);
  }
}

/** 顔の向きの行列（4x4。行ごと）から、左右に向いている角度（度）を出す。0 なら正面。行列が無いときは null。 */
export function turnDeg(matrix) {
  if (!matrix) return null;
  const r = matrix;
  return rad2deg(Math.atan2(-r[2][0], Math.hypot(r[0][0], r[1][0])));
}

export function describePose(tilt, turn) {
  const lines = [];
  if (Math.abs(tilt) < 0.5) {
    lines.push("顔のかたむき: ほぼ水平（直さなくてよい）");
  } else {
    const way = tilt > 0 ? "右下がり" : "左下がり";
    lines.push(`顔のかたむき: 写真で見て${way}に ${Math.abs(tilt).toFixed(1)}度 → 両目が水平になるように直してから計算しました`);
  }
  if (turn != null) {
    if (Math.abs(turn) > TURN_LIMIT_DEG) {
      lines.push(`※ 顔が横を ${Math.abs(turn).toFixed(0)}度 向いています。正面を向いて撮り直すと、線と数字が正確になります`);
    } else {
      lines.push(`顔の横向き: ${Math.abs(turn).toFixed(0)}度（${TURN_LIMIT_DEG.toFixed(0)}度までなら正面とみなす）`);
    }
  }
  return lines;
}
