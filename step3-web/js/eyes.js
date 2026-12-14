/**
 * 2. 計算：コスプレの目のメイク（平行四辺形のテンプレート）の位置を出す
 *
 * 眉と同じ考え方で、顔の点（目頭・目尻・まぶたのふち）から形の位置を計算する。
 * 加工ではなく補助線。写真はそのままで、「ここに描く」を重ねるだけ。
 *
 * 形は2つ選べる（くわしくは下のそれぞれの説明）：
 *   - 平行四辺形（目のまわり・一重向け）… 角 1〜4 はラインのいちばん外のはし（目のふちの外）
 *   - はね上げ（キャットアイ）… 角 ①〜④（①④ はまぶたのふちの上、②③ は目の外）
 *
 * 形は写真のピクセルではなく「目の物差し」で覚える：
 *   - 目頭を 0、目尻を 1 とする横の目盛り（その目の幅が 1）
 *   - それに直角で、上がプラスの縦の目盛り（両目の幅の平均が 1）
 * なので、別の写真にも同じ形を当てはめられ、左右の目は自然に左右反対の形になる。
 * 顔が少し横を向くと奥の目の幅は縮んで写るので、目の外の角（②・③）も横だけ縮む。
 * （顔を立体として回す「やり方B」は、まだ作っていない。正面の写真で使う）
 */
import { POINTS } from "./landmarks.js";
import { add, sub, scale, dist, pick } from "./vec.js";

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

/** はね上げ（キャットアイ）の始めの形（2026-12-14 の最初の版。①②③④ の番号はこの形だけのもの）。①④ はまぶたのふちの上の位置（0＝目頭、1＝目尻）、②③ は目の物差しの座標。 */
export function defaultShape() {
  return {
    c1: 0.2,          // ① 上のまぶたのふちの、目頭から 2割のところから描き始める
    c4: 0.45,         // ④ 下のまぶたのふちの、まん中あたりから描き始める
    c2: [1.30, 0.17], // ② 目尻から、目の幅の 3割外・少し上（はね上げ）
    c3: [1.20, 0.01], // ③ 目尻から、目の幅の 2割外（下のラインのはし）
  };
}

/** 角を動かせる範囲（とんでもない場所に行かないように）。 */
const LIMITS = { t1: [0, 0.85], t4: [0, 0.9], x: [0.6, 2.2], y: [-0.8, 0.9] };
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));

/** まぶたのふちの折れ線（目頭 → 目尻）。点ごとに 0〜1 の位置（長さの割合）をつける。 */
function lidLine(pts, indexes) {
  const p = pick(pts, indexes);
  const len = [0];
  for (let i = 1; i < p.length; i++) len.push(len[i - 1] + dist(p[i - 1], p[i]));
  const total = len[len.length - 1] || 1;
  return { p, t: len.map((l) => l / total) };
}

/** 折れ線の上の、位置 t（0〜1）の点。 */
function pointAt(lid, t) {
  for (let i = 1; i < lid.p.length; i++) {
    if (t <= lid.t[i]) {
      const k = (t - lid.t[i - 1]) / (lid.t[i] - lid.t[i - 1] || 1);
      return add(lid.p[i - 1], scale(sub(lid.p[i], lid.p[i - 1]), k));
    }
  }
  return lid.p[lid.p.length - 1];
}

/** 折れ線の t0〜t1 の部分を、点のならび（[点, 位置] の組）で返す。 */
function part(lid, t0, t1 = 1) {
  const out = [[pointAt(lid, t0), t0]];
  for (let i = 0; i < lid.p.length; i++) {
    if (lid.t[i] > t0 && lid.t[i] < t1) out.push([lid.p[i], lid.t[i]]);
  }
  out.push([pointAt(lid, t1), t1]);
  return out;
}

/** 点 q にいちばん近い、折れ線の上の位置 t（0〜1）。角を指で動かしたときに使う。 */
function nearestT(lid, q) {
  let best = { d: Infinity, t: 0 };
  for (let i = 1; i < lid.p.length; i++) {
    const a = lid.p[i - 1];
    const ab = sub(lid.p[i], a);
    const k = Math.min(1, Math.max(0, dot(sub(q, a), ab) / (dot(ab, ab) || 1)));
    const d = dist(q, add(a, scale(ab, k)));
    if (d < best.d) best = { d, t: lid.t[i - 1] + k * (lid.t[i] - lid.t[i - 1]) };
  }
  return best.t;
}

/**
 * 片方の目の「目の物差し」。
 * ex：目頭 → 目尻の向き（長さ1）、ey：それに直角で上の向き（長さ1）、
 * w：この目の幅（px。横の目盛り）、h：両目の幅の平均（px。縦の目盛り）。
 */
function eyeFrame(pts, side, avgW) {
  const idx = POINTS[side];
  const inner = pts[idx.eye_inner];
  const outer = pts[idx.eye_outer];
  const w = dist(inner, outer);
  const ex = scale(sub(outer, inner), 1 / (w || 1));
  let ey = [ex[1], -ex[0]];
  // 上まぶたのまん中が下まぶたのまん中より「上」になる向きを、上とする（左右の目で向きが逆になるため）
  if (dot(sub(pts[idx.upper_lid[4]], pts[idx.lower_lid[4]]), ey) < 0) ey = scale(ey, -1);
  return {
    inner, outer, ex, ey, w, h: avgW,
    iris: pts[idx.iris_center],
    upper: lidLine(pts, idx.upper_lid),
    lower: lidLine(pts, idx.lower_lid),
    /** 目の物差しの座標 [x, y] → 写真の点 */
    toImage: ([x, y]) => add(inner, add(scale(ex, x * w), scale(ey, y * avgW))),
    /** 写真の点 → 目の物差しの座標 [x, y] */
    fromImage: (q) => {
      const d = sub(q, inner);
      return [dot(d, ex) / (w || 1), dot(d, ey) / (avgW || 1)];
    },
  };
}

/** 両目の物差しを作る。 */
export function eyeFrames(pts) {
  const wr = dist(pts[POINTS.right.eye_inner], pts[POINTS.right.eye_outer]);
  const wl = dist(pts[POINTS.left.eye_inner], pts[POINTS.left.eye_outer]);
  const avg = (wr + wl) / 2;
  return { right: eyeFrame(pts, "right", avg), left: eyeFrame(pts, "left", avg) };
}

/**
 * 形（shape）を、写真の上の点にする。parallel=true なら ③ は ①②④ から決める（平行四辺形にそろえる）。
 * 返すもの：角①〜④・目尻と、描くための線（上のライン・下のライン・まぶたのふち全体）。
 * 線は [点, 太さの割合(0〜1)] のならび。太さは描くときに mm から決める。
 */
export function placeShape(frame, shape, parallel = true) {
  const ease = (s) => s * s * (3 - 2 * s); // なめらかに太くする
  const c1 = pointAt(frame.upper, shape.c1);
  const c4 = pointAt(frame.lower, shape.c4);
  const c2 = frame.toImage(shape.c2);
  // parallel のときは、③ を「② から、① → ④ と同じだけずらした所」に置く。
  // そうすると ①②③④ が本当の平行四辺形になる（② と ③ をつなぐ辺が、① と ④ をつなぐ辺と平行で同じ長さ）
  const c3 = parallel ? add(c2, sub(c4, c1)) : frame.toImage(shape.c3);

  // 上のライン：① から上まぶたのふちにそって目尻まで、だんだん太く。目尻から ② へ向けて細くなって、先がとがる
  // （[点, 太さの割合, まぶたの上の位置]。位置は、はね上げの上のふちをどこから出すかに使う）
  const upper = part(frame.upper, shape.c1).map(([p, t]) => {
    const s = (t - shape.c1) / (1 - shape.c1 || 1);
    return [p, 0.35 + 0.65 * ease(Math.min(1, Math.max(0, s))), t];
  });
  upper.push([c2, 0, null]);

  // 下のライン：④ から下まぶたのふちにそって目尻の手前まで、だんだん太く。そこから ③ へ
  const LOWER_END = 0.9; // 目尻のきわ（上のラインとくっつくところ）は通らない
  const t4 = Math.min(shape.c4, LOWER_END - 0.05);
  const lower = part(frame.lower, t4, LOWER_END).map(([p, t]) => {
    const s = (t - t4) / (LOWER_END - t4 || 1);
    return [p, 0.3 + 0.7 * ease(Math.min(1, Math.max(0, s)))];
  });
  lower.push([c3, 1]);

  // アイシャドウを置く場所：上まぶたのふち全体（目頭 → 目尻 → ②）
  const lid = part(frame.upper, 0).map(([p, t]) => [p, 0.45 + 0.55 * t]);
  lid.push([c2, 0.25]);

  return { kind: "cat", handles: { c1, c2, c3, c4 }, c1, c2, c3, c4, outer: frame.outer, upper, lower, lid, ey: frame.ey, ex: frame.ex };
}

/**
 * 指・マウスで角を動かしたとき：写真の点 q を、形の値（①④ はふちの上の位置、②③ は目の物差し）に直す。
 */
export function moveCorner(frame, key, q) {
  if (key === "c1") return clamp(nearestT(frame.upper, q), LIMITS.t1);
  if (key === "c4") return clamp(nearestT(frame.lower, q), LIMITS.t4);
  const [x, y] = frame.fromImage(q);
  return [clamp(x, LIMITS.x), clamp(y, LIMITS.y)];
}

/**
 * 練習で鏡を見ながら描けるように、形を mm と角度で文にする。
 * pxPerMm：黒目の定規（ruler.js）。無いときは null（そのときは目の幅に対する割合で出す）。
 */
export function describeShape(frame, placed, pxPerMm, sideName) {
  const unit = pxPerMm ? (px) => `${(px / pxPerMm).toFixed(1)}mm` : (px) => `目の幅の ${Math.round((100 * px) / frame.w)}%`;
  const wing = sub(placed.c2, placed.outer);
  const along = dot(wing, frame.ex);
  const up = dot(wing, frame.ey);
  const angle = (Math.atan2(up, along) * 180) / Math.PI;
  const lines = [];
  if (pxPerMm) lines.push(`${sideName}の目の幅: ${unit(frame.w)}`);
  lines.push(`はね上げ（目尻 → ②）: ${unit(Math.hypot(along, up))}、目頭と目尻を結んだ線から ${Math.abs(angle).toFixed(0)}度 ${angle >= 0 ? "上" : "下"}`);
  lines.push(`下のラインのはし（目尻 → ③）: ${unit(dist(placed.c3, placed.outer))}`);
  lines.push(`② と ③ の間: ${unit(dist(placed.c2, placed.c3))}`);
  return lines;
}

/* ------------------------------------------------------------------
 * 平行四辺形（目のまわり・一重向け）
 * 2026-12-14 にユーザーが自分の絵（コスプレの目元を描いたもの）に番号を書いて決めた形。
 * 角は、目のふち（目頭・目尻）そのものではなく、ラインの「いちばん外のはし」にある：
 *   1 … 目尻より外（上のラインのしっぽの先。下のラインもここに集まる）
 *   3 … 黒目の上の、まつげの生えぎわ（上のラインの内のはし）
 *   2 … 目尻より少し内側で、下まぶたのふちより少し下（下のラインが通る所）
 *   4 … 目頭の近くで、少し下（下のラインの内のはし）
 * 上のライン：3 → まつげの生えぎわ → 目尻 → 1。
 * 下のライン：1 → 2 → 下まぶたより少し下を通って → 4。
 * 外の辺 1-2 と内の辺 3-4 が平行になるようにすると、目が目尻側へかたむいた平行四辺形に見える。
 * 内の辺 3-4 は線にしない（点線の補助線だけ）。
 *
 * 角は「目の楕円」の物差しで覚える（ユーザーの考え：目の形は楕円なので、楕円をもとに外へ広げれば、だれの目でも同じ形にできる）：
 *   まぶたのふちの点に楕円を当てはめ、楕円のまん中を 0、横の半径（目頭 → 目尻の向き）と縦の半径（上の向き）をそれぞれ 1 とする。
 *   なので、目の開きがせまい目（一重など）では、形も自然に上下にうすくなる。
 * ------------------------------------------------------------------ */

/**
 * 始めの形。3・2・4 は目の楕円の座標 [横, 縦]（ユーザーの絵から読んだ値）。
 * 1（はねの先）だけは、目尻からの「向きと長さ」で覚える：
 *   angle … 目尻の延長線（下まぶたのふちを目尻からそのまま外へのばした線）から何度上か（マイナスは下）
 *   len … 目尻から 1 までの長さ（その目の幅が 1）
 */
export function defaultPara() {
  return {
    p1: { angle: 0, len: 0.44 }, // 目尻の延長線の上、目尻から目の幅の 44% 外（はねの先）
    p1s: [2.0, 1.0],             // 「S字」のはねの先（目の楕円の座標）：楕円のいちばん上（黒目の上の生えぎわ）と同じ高さで、目尻より外
    p3: [-0.08, 1.3],   // 楕円のいちばん上（黒目の上の生えぎわ）より少し目頭側で、少し上
    p2: [1.06, -0.78], // 目尻の真下あたりで、下まぶたのふちより少し下
    p4: [-1.08, -0.28], // 目頭のあたり（目頭と同じ高さ）
    p0: { angle: 15, len: 0.12 }, // 0（目頭の先）：目頭から鼻の側へ、目の幅の 12%。目尻と目頭を結んだ線より 15度 下へ（見本写真で、目頭から鼻の側の顔の点 244 へ向かう向きが 11〜17度だった）
  };
}

/** 角を動かせる範囲（とんでもない場所に行かないように）。angle は度、len は目の幅が 1 */
const PARA_LIMITS = { u: [-2.2, 2.6], v: [-3.5, 3], angle: [-45, 75], len: [0.03, 0.8], innerAngle: [-20, 60], innerLen: [0.02, 0.35] };

/** 目尻の延長線を測るのに使う、下まぶたのふちの位置（0＝目頭・1＝目尻）。目尻のすぐそばの点はゆれやすいので、少しはなれた所から目尻へ引く */
const EXT_FROM = 0.75;

/** 目頭のぬりを始める、上まぶたのふちの位置（0＝目頭・1＝目尻）。ここから目頭まで、だんだん太くする */
const INNER_FROM = 0.3;

/**
 * 目尻の延長線：下まぶたのふちを、目尻からそのまま外へのばした向き（長さ1）。
 * up は、その線に直角で上の向き（はねの角度を測る向き）。
 * うまく取れないとき（目尻の外へ向かないとき）は、目頭 → 目尻の向きにする。
 */
export function eyeExtension(frame) {
  let d = sub(frame.outer, pointAt(frame.lower, EXT_FROM));
  const n = Math.hypot(d[0], d[1]);
  d = n > 0 ? scale(d, 1 / n) : frame.ex;
  if (dot(d, frame.ex) < 0.5) d = frame.ex; // 60度より外れたら、点がおかしいとみなす
  let up = [d[1], -d[0]];
  if (dot(up, frame.ey) < 0) up = scale(up, -1);
  return { dir: d, up };
}

/** 1（はねの先）の写真の上の点：目尻から、延長線を angle 度まわした向きへ len だけ。 */
function wingTip(frame, p1) {
  const { dir, up } = eyeExtension(frame);
  const r = (p1.angle * Math.PI) / 180;
  const v = add(scale(dir, Math.cos(r)), scale(up, Math.sin(r)));
  return add(frame.outer, scale(v, p1.len * frame.w));
}

/** 写真の点 → 1（はねの先）の向きと長さ。 */
function wingFromImage(frame, q) {
  const { dir, up } = eyeExtension(frame);
  const d = sub(q, frame.outer);
  return {
    angle: (Math.atan2(dot(d, up), dot(d, dir)) * 180) / Math.PI,
    len: Math.hypot(d[0], d[1]) / (frame.w || 1),
  };
}

/**
 * 0（目頭の先）の写真の上の点：目頭から、目尻と目頭を結んだ線をそのまま鼻の側へのばした向きを、angle 度だけ下へまわした向きへ len だけ。
 * angle はプラスが下（鼻の方へ下がる）。len は目の幅が 1。
 */
function innerTip(frame, p0) {
  const r = (p0.angle * Math.PI) / 180;
  const v = add(scale(frame.ex, -Math.cos(r)), scale(frame.ey, -Math.sin(r)));
  return add(frame.inner, scale(v, p0.len * frame.w));
}

/** 写真の点 → 0（目頭の先）の向きと長さ。 */
function innerFromImage(frame, q) {
  const d = sub(q, frame.inner);
  return {
    angle: (Math.atan2(-dot(d, frame.ey), -dot(d, frame.ex)) * 180) / Math.PI,
    len: Math.hypot(d[0], d[1]) / (frame.w || 1),
  };
}

/** 小さな連立方程式（M x = y）をとく（ガウスの消去法）。 */
function solve(M, y) {
  const n = y.length;
  const a = M.map((row, i) => [...row, y[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    if (Math.abs(a[p][c]) < 1e-12) return null;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((row, i) => row[n] / row[i]);
}

/**
 * 目の楕円：上下のまぶたのふちの点に、楕円を当てはめる（最小二乗法）。
 * 楕円の向きは、目頭と目尻を結んだ線にそろえる（かたむきは顔の点から決まるので、ここでは回さない）。
 * うまく当てはまらないときは、目頭と目尻を横のはし、まぶたのいちばん上と下を縦のはしにする。
 */
export function eyeEllipse(frame) {
  const o = scale(add(frame.inner, frame.outer), 0.5); // 目頭と目尻のまん中を原点に
  const pts = [...frame.upper.p, ...frame.lower.p.slice(1, -1)].map((q) => {
    const d = sub(q, o);
    return [dot(d, frame.ex), dot(d, frame.ey)];
  });
  // A x² + C y² + D x + E y = 1
  const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  const y = [0, 0, 0, 0];
  for (const [x, yy] of pts) {
    const f = [x * x, yy * yy, x, yy];
    for (let i = 0; i < 4; i++) {
      y[i] += f[i];
      for (let j = 0; j < 4; j++) M[i][j] += f[i] * f[j];
    }
  }
  const s = solve(M, y);
  let cx, cy, a, b;
  if (s && s[0] > 0 && s[1] > 0) {
    const [A, C, D, E] = s;
    cx = -D / (2 * A);
    cy = -E / (2 * C);
    const G = 1 + (D * D) / (4 * A) + (E * E) / (4 * C);
    a = Math.sqrt(G / A);
    b = Math.sqrt(G / C);
  }
  const ok = a > 0.3 * frame.w && a < 0.8 * frame.w && b > 0.03 * frame.w && b < 0.6 * frame.w && Math.abs(cx) < 0.3 * frame.w;
  if (!ok) {
    const ys = pts.map((p) => p[1]);
    const top = Math.max(...ys);
    const bottom = Math.min(...ys);
    cx = 0;
    cy = (top + bottom) / 2;
    a = frame.w / 2;
    b = Math.max(1e-3, (top - bottom) / 2);
  }
  const c = add(o, add(scale(frame.ex, cx), scale(frame.ey, cy)));
  return {
    c, a, b, ex: frame.ex, ey: frame.ey, fitted: ok,
    /** 楕円の座標 [横, 縦] → 写真の点 */
    toImage: ([u, v]) => add(c, add(scale(frame.ex, u * a), scale(frame.ey, v * b))),
    /** 写真の点 → 楕円の座標 [横, 縦] */
    fromImage: (q) => {
      const d = sub(q, c);
      return [dot(d, frame.ex) / a, dot(d, frame.ey) / b];
    },
  };
}

/**
 * 平行四辺形（目のまわり）を、写真の上の点にする。
 * curve：下のラインの 1 → 2 のところの曲がり方（-0.3〜0.3）。顔は立体なので、まっすぐより少し曲げると自然に見える。
 *   プラスは目から遠い側（外・下）へふくらむ、マイナスは目の側へへこむ、0 はまっすぐ。
 */
export function placePara(frame, shape, curve = 0, wing = "straight") {
  const ease = (v) => v * v * (3 - 2 * v);
  const k = (t, t0, t1) => ease(Math.min(1, Math.max(0, (t - t0) / (t1 - t0 || 1))));
  const lerp = (a, b, v) => a + (b - a) * v;
  const el = eyeEllipse(frame);
  const P1 = wing === "s" ? el.toImage(shape.p1s) : wingTip(frame, shape.p1);
  const P3 = el.toImage(shape.p3);
  const P2 = el.toImage(shape.p2);
  const P4 = el.toImage(shape.p4);
  // ふちからのはなれ（上がプラス。目の幅の平均が 1）
  const offFrom = (lid, t, P) => dot(sub(P, pointAt(lid, t)), frame.ey) / frame.h;
  const offLid = (lid, t, d) => add(pointAt(lid, t), scale(frame.ey, d * frame.h));

  // 上のライン：3（細い）→ まつげの生えぎわ → 真ん中（「真ん中の太さ」）→ 目尻（「はねの太さ」）→ 1（はねの先。少し細く）
  // 太さは2つの段階で決める。点ごとに [点, 真ん中の太さの割合, はねの太さの割合] を持ち、描くときに mm から足し合わせる。
  //   3 から 3〜目尻の半分まで：真ん中の太さへだんだん太く（3 では 35%）
  //   3〜目尻の 75% から目尻まで：真ん中の太さから、はねの太さへなめらかに変える
  //   目尻から 1：はねの太さから、先で 40% まで細く
  // 3 がふちからはなれているときは、目尻に向かってだんだんふちにもどす
  const t3 = Math.min(0.9, nearestT(frame.upper, P3));
  const d3 = offFrom(frame.upper, t3, P3);
  const upperLine = [[P3, 0.35, 0]];
  for (const [, t] of part(frame.upper, t3, 1)) {
    if (t <= t3) continue;
    const s = (t - t3) / (1 - t3 || 1); // 3 から目尻までの何割か
    const toWing = ease(Math.min(1, Math.max(0, (s - 0.75) / 0.25)));
    const grow = 0.35 + 0.65 * ease(Math.min(1, s / 0.5));
    upperLine.push([offLid(frame.upper, t, d3 * (1 - k(t, t3, 1))), grow * (1 - toWing), toWing]);
  }
  // 「S字」のはね：はねの下のふちを、目尻から真横（目頭 → 目尻の向き）に出て、ゆるく反りながら 1 へ上がる曲線にする。
  // はねの上のふちは、描くときに、上のラインの上のふちから 1 へなめらかにつなぐ（eyedraw.js）
  const wingPath = [];
  if (wing === "s") {
    const C = frame.outer;
    const L = dist(C, P1);
    const lx = Math.max(0, dot(sub(P1, C), frame.ex));
    const c1 = add(C, scale(frame.ex, 0.45 * lx));
    const c2 = sub(P1, scale(sub(P1, C), 0.3)); // 1 には、目尻から 1 へ向かう向きで入る
    for (let i = 1; i < 16; i++) {
      const s = i / 16;
      const u = 1 - s;
      wingPath.push(add(add(scale(C, u * u * u), scale(c1, 3 * u * u * s)), add(scale(c2, 3 * u * s * s), scale(P1, s * s * s))));
    }
    if (!L) wingPath.length = 0;
  }
  upperLine.push([P1, 0, 0.4]);

  // 下のライン：1（細い）→ 2（いちばん太い）→ 下まぶたより少し下を通って → 4（細い）
  // 2 から 4 までは、ふちからのはなれを 2 の分から 4 の分へなめらかに変える
  const t2 = Math.max(0.1, nearestT(frame.lower, P2));
  const d2 = offFrom(frame.lower, t2, P2);
  const d4 = offFrom(frame.lower, 0, P4);
  // 1 → 2 は、ゆるい曲線（2次ベジェ曲線）を細かい点にして通る
  const len12 = dist(P1, P2);
  let n = len12 ? [-(P2[1] - P1[1]) / len12, (P2[0] - P1[0]) / len12] : [0, 0]; // 1 → 2 に直角の向き
  const m12 = scale(add(P1, P2), 0.5);
  if (dot(n, sub(m12, el.c)) < 0) n = scale(n, -1); // 目のまん中から遠い側をプラスに
  const ctrl = add(m12, scale(n, 2 * curve * len12)); // 曲線のまん中が curve × 長さ だけずれるように
  const lowerLine = [];
  for (let i = 0; i <= 12; i++) {
    const s = i / 12;
    const p = add(add(scale(P1, (1 - s) * (1 - s)), scale(ctrl, 2 * s * (1 - s))), scale(P2, s * s));
    lowerLine.push([p, 0.3 + 0.7 * ease(s)]);
  }
  for (const [, t] of part(frame.lower, 0, t2).reverse()) {
    if (t >= t2 || t <= 0) continue;
    lowerLine.push([offLid(frame.lower, t, lerp(d4, d2, t / t2)), 0.35 + 0.65 * k(t, 0, t2)]);
  }
  lowerLine.push([P4, 0.3]);

  // 目頭：上まぶたのふちを、目頭から 0（目頭の先）までのばして、そのあいだをうめる。
  // 上まぶたのふちの目頭側 3割（細く始めて、目頭でいちばん太い）→ 0（とがる）。下のふちは 目頭 → 0 のまっすぐ
  const P0 = shape.p0 ? innerTip(frame, shape.p0) : null;
  const innerLine = [];
  if (P0) {
    for (const [p, t] of part(frame.upper, 0, INNER_FROM).reverse()) innerLine.push([p, 0.2 + 0.8 * ease(1 - t / INNER_FROM)]);
    innerLine.push([P0, 0]);
  }

  // アイシャドウを置く場所：上まぶたのふち全体
  const lid = part(frame.upper, 0).map(([p, t]) => [p, 0.45 + 0.55 * t]);
  const ext = eyeExtension(frame);
  return {
    kind: "para",
    wingStyle: wing,
    wingPath, // S字のはねの下のふち（目尻と 1 のあいだの点）
    // 補助線（保存する画像には入れない）。まっすぐ：目尻の延長線（1 より少し先まで）。S字：黒目の上の生えぎわの高さの横線
    extension: wing === "s"
      ? [el.toImage([0, 1]), el.toImage([Math.max(1.6, shape.p1s[0] + 0.3), 1])]
      : [frame.outer, add(frame.outer, scale(ext.dir, Math.max(0.45, shape.p1.len + 0.1) * frame.w))],
    // 補助線（保存する画像には入れない）：目尻と目頭を結んだ線を、目頭から鼻の側へそのままのばした線（0 の角度はここから測る）
    innerGuide: P0 ? [frame.inner, add(frame.inner, scale(frame.ex, -(shape.p0.len + 0.08) * frame.w))] : null,
    innerLine, // 目頭のぬり（[点, 太さの割合]。最後が 0）
    handles: P0 ? { p0: P0, p1: P1, p2: P2, p3: P3, p4: P4 } : { p1: P1, p2: P2, p3: P3, p4: P4 },
    guide: [P1, P3, P4, P2], // 補助線（平行四辺形のまわり。保存する画像には入れない）
    ellipse: el,             // 補助線（目の楕円。保存する画像には入れない）
    upperLine, lowerLine, lid,
    outer: frame.outer, inner: frame.inner, ey: frame.ey, ex: frame.ex,
  };
}

/** 平行四辺形（目のまわり）の角を動かしたとき。新しい値（目の楕円の座標）を返す。 */
export function movePara(frame, shape, key, q, wing = "straight") {
  if (key === "p0") {
    const { angle, len } = innerFromImage(frame, q);
    return { angle: clamp(angle, PARA_LIMITS.innerAngle), len: clamp(len, PARA_LIMITS.innerLen) };
  }
  if (key === "p1" && wing !== "s") {
    const { angle, len } = wingFromImage(frame, q);
    return { angle: clamp(angle, PARA_LIMITS.angle), len: clamp(len, PARA_LIMITS.len) };
  }
  const [u, v] = eyeEllipse(frame).fromImage(q);
  return [clamp(u, PARA_LIMITS.u), clamp(v, PARA_LIMITS.v)];
}

/** 平行四辺形（目のまわり）を、鏡を見ながら描けるように文にする。 */
export function describePara(frame, placed, pxPerMm, sideName) {
  const unit = pxPerMm ? (px) => `${(px / pxPerMm).toFixed(1)}mm` : (px) => `目の幅の ${Math.round((100 * px) / frame.w)}%`;
  const h = placed.handles;
  const el = placed.ellipse;
  const along = (p, from) => dot(sub(p, from), frame.ex); // 目頭 → 目尻の向きにどれだけか
  const upFrom = (p, from) => dot(sub(p, from), frame.ey); // 上へどれだけか
  // 目尻から内側（目頭の向き）か外か
  const inOut = (p) => {
    const a = along(p, placed.outer);
    return `目尻から ${unit(Math.abs(a))} ${a > 0 ? "外" : "内側"}`;
  };
  const updown = (name, px) => (Math.abs(px) < 0.02 * frame.w ? `${name}と同じ高さ` : `${name}より ${unit(Math.abs(px))} ${px > 0 ? "上" : "下"}`);
  const t3 = nearestT(frame.upper, h.p3);
  const t2 = nearestT(frame.lower, h.p2);
  const d3 = upFrom(h.p3, pointAt(frame.upper, t3));
  const d2 = -upFrom(h.p2, pointAt(frame.lower, t2));
  const x4 = along(h.p4, placed.inner);
  // 外の辺 1-2 と内の辺 3-4 のかたむき（目頭と目尻を結んだ線から何度か）
  const tilt = (a, b) => {
    const d = sub(a, b); // 下の角 → 上の角
    return (Math.atan2(dot(d, frame.ey), dot(d, frame.ex)) * 180) / Math.PI;
  };
  const diff = Math.abs(tilt(h.p1, h.p2) - tilt(h.p3, h.p4));
  const lines = [];
  if (pxPerMm) lines.push(`${sideName}の目の幅: ${unit(frame.w)}`);
  lines.push(`目の楕円: 横 ${unit(2 * el.a)}・縦 ${unit(2 * el.b)}${el.fitted ? "" : "（うまく当てはまらなかったので、目頭・目尻とまぶたの上下から決めた）"}`);
  if (placed.wingStyle === "s") {
    const top = el.toImage([0, 1]); // 黒目の上の生えぎわ（目の楕円のいちばん上）
    lines.push(`1（はねの先）: ${inOut(h.p1)}、${updown("目尻", upFrom(h.p1, placed.outer))}、${updown("黒目の上の生えぎわ", upFrom(h.p1, top))}`);
  } else {
    const wing = wingFromImage(frame, h.p1);
    const ang = Math.round(wing.angle);
    const base = (Math.atan2(dot(sub(h.p1, placed.outer), frame.ey), dot(sub(h.p1, placed.outer), frame.ex)) * 180) / Math.PI;
    lines.push(`1（はねの先）: 目尻から ${unit(dist(h.p1, placed.outer))}、${ang === 0 ? "目尻の延長線の上" : `目尻の延長線から ${Math.abs(ang)}度 ${ang > 0 ? "上" : "下"}`}（目頭と目尻を結んだ線からは ${Math.round(base)}度）`);
  }
  lines.push(`3（上のラインの内のはし）: ${inOut(h.p3)}、${Math.abs(d3) < 0.02 * frame.w ? "まつげの生えぎわの上" : `まつげの生えぎわから ${unit(Math.abs(d3))} ${d3 > 0 ? "上" : "下"}`}`);
  lines.push(`2（下のラインの外の角）: ${inOut(h.p2)}、下まぶたのふちから ${unit(Math.abs(d2))} ${d2 >= 0 ? "下" : "上"}`);
  lines.push(`4（下のラインの内のはし）: 目頭から ${unit(Math.abs(x4))} ${x4 < 0 ? "外（鼻の側）" : "内側"}、${updown("目頭", upFrom(h.p4, placed.inner))}`);
  if (h.p0) {
    const inner = innerFromImage(frame, h.p0);
    const ia = Math.round(inner.angle);
    lines.push(`0（目頭の先）: 目頭から ${unit(dist(h.p0, placed.inner))} 鼻の側、${ia === 0 ? "目尻と目頭を結んだ線のまま" : `目尻と目頭を結んだ線から ${Math.abs(ia)}度 ${ia > 0 ? "下" : "上"}`}`);
  }
  lines.push(`外の辺 1-2 と内の辺 3-4 のかたむきの差: ${diff.toFixed(0)}度${diff <= 5 ? "（ほぼ平行）" : "（平行にするなら、どちらかの角を動かす）"}`);
  return lines;
}
