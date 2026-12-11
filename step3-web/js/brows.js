/**
 * 2. 計算して線の位置を出す（眉頭・眉山・眉尻）（Python 版 brows.py と同じ計算）
 *
 * - 眉頭：小鼻 → 目頭 を結んだ線を伸ばして、今の眉の真ん中の高さで止める
 * - 眉尻：小鼻 → 目尻 を結んだ線を伸ばして、今の眉の真ん中の高さで止める
 * - 眉山：黒目の外側の端から真上に上がって、今の眉の上のふちで止める
 * 「眉の高さ」は今の眉の点をつないだ折れ線で、端より外は、端の1区間をまっすぐ伸ばして使う。
 *
 * 首がかたむいていると「真上」がずれるので、先に両目が水平になるように点を回して（align.js）、
 * まっすぐにした顔で計算する。描くときだけ、元の写真の向きに戻す。
 */
import { Aligner } from "./align.js";
import { POINTS } from "./landmarks.js";
import { add, sub, scale, mid, pick } from "./vec.js";

/** 折れ線の両はしを、はしの1区間の向きのまま長く伸ばす。 */
function extend(poly, factor = 10.0) {
  const n = poly.length;
  const head = add(poly[0], scale(sub(poly[0], poly[1]), factor));
  const tail = add(poly[n - 1], scale(sub(poly[n - 1], poly[n - 2]), factor));
  return [head, ...poly, tail];
}

/** origin から through を通って先へ伸ばした線が、折れ線と最初に交わる点。 */
function rayHit(origin, through, poly) {
  const d = sub(through, origin);
  let best = null;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i];
    const e = sub(poly[i + 1], a);
    const den = d[0] * -e[1] - d[1] * -e[0];
    if (Math.abs(den) < 1e-9) continue;
    const rhs = sub(a, origin);
    const t = (rhs[0] * -e[1] - rhs[1] * -e[0]) / den;
    const s = (d[0] * rhs[1] - d[1] * rhs[0]) / den;
    if (t > 1.0 && s >= 0.0 && s <= 1.0 && (best === null || t < best.t)) {
      best = { t, p: add(origin, scale(d, t)) };
    }
  }
  return best === null ? null : best.p;
}

/** 縦の線 x = 一定 が、折れ線と交わる点（いちばん上）。 */
function verticalHit(x, poly) {
  let top = null;
  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i];
    const b = poly[i + 1];
    const lo = Math.min(a[0], b[0]);
    const hi = Math.max(a[0], b[0]);
    if (lo <= x && x <= hi && b[0] !== a[0]) {
      const s = (x - a[0]) / (b[0] - a[0]);
      const p = add(a, scale(sub(b, a), s));
      if (top === null || p[1] < top[1]) top = p;
    }
  }
  return top;
}

/**
 * 眉の目安を計算する。
 * 返すもの：{ original: 元の写真の向きの目安, straight: まっすぐにした向きの目安, aligner: 向きを行き来する道具 }
 * 描くときは original、mm やはみ出しを測るときは straight（両目が水平なので、横の長さがそのまま測れる）を使う。
 */
export function browGuides(pts) {
  const aligner = new Aligner(pts);
  const straight = guides(aligner.straighten(pts));
  const original = {};
  for (const [side, g] of Object.entries(straight)) {
    original[side] = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, aligner.back(v)]));
  }
  return { original, straight, aligner };
}

/** 左右それぞれの眉頭・眉山・眉尻の位置（ピクセル）と、線を描くための点を返す（ステップ1 と同じ計算）。 */
function guides(pts) {
  const out = {};
  for (const [side, idx] of Object.entries(POINTS)) {
    const upper = pick(pts, idx.brow_upper);
    const lower = pick(pts, idx.brow_lower);
    const middle = upper.map((u, i) => mid(u, lower[i])); // 今の眉の真ん中の線
    const nose = pts[idx.nose_wing];
    const inner = pts[idx.eye_inner];
    const outer = pts[idx.eye_outer];
    const irisOuter = pts[idx.iris_outer];

    out[side] = {
      head: rayHit(nose, inner, extend(middle)),
      peak: verticalHit(irisOuter[0], extend(upper)),
      tail: rayHit(nose, outer, extend(middle)),
      nose, eye_inner: inner, eye_outer: outer, iris_outer: irisOuter,
      brow_upper: upper, brow_lower: lower,
    };
  }
  return out;
}

export const SIDE_NAMES = { right: "右眉（写真の左側）", left: "左眉（写真の右側）" };

/** 結果を文字で見せる（ピクセルの位置）。 */
export function describe(g) {
  const lines = [];
  for (const [side, s] of Object.entries(g)) {
    lines.push(SIDE_NAMES[side]);
    for (const [key, label] of [["head", "眉頭"], ["peak", "眉山"], ["tail", "眉尻"]]) {
      const p = s[key];
      lines.push(`  ${label}: ` + (p === null ? "見つからない" : `x=${p[0].toFixed(0)}, y=${p[1].toFixed(0)}`));
    }
  }
  return lines;
}
