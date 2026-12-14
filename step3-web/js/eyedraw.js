/**
 * 3. 写真に描く：コスプレの目のメイク（平行四辺形）を重ねる
 *
 * 加工ではなく補助線。写真そのもの（目の大きさ・肌）は変えずに、上から色と線を重ねるだけ。
 * 太さは mm で決めて、黒目の定規（ruler.js）でピクセルに直す。
 */
import { add, scale } from "./vec.js";

const FONT_FAMILY = '"Hiragino Sans", "Yu Gothic", "Meiryo", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';

/** 線（[点, 太さの割合] のならび）を、dir の向きに太らせた帯にしてぬる。 */
function band(ctx, items, widthPx, dir) {
  ctx.beginPath();
  items.forEach(([p], i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  for (let i = items.length - 1; i >= 0; i--) {
    const [p, k] = items[i];
    const q = add(p, scale(dir, widthPx * k));
    ctx.lineTo(q[0], q[1]);
  }
  ctx.closePath();
  ctx.fill();
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

/**
 * 折れ線（[点, 太さ(px)] のならび）を、なめらかな曲線（Catmull-Rom）にして細かい点にする。太さはあいだを直線でつなぐ。
 * 顔の点は数が少なくて角ばっているので、そのまま太らせると、角のところで線のふちがガタガタになる。
 */
function smooth(items, per = 6) {
  if (items.length < 3) return items;
  const P = (i) => items[Math.max(0, Math.min(items.length - 1, i))][0];
  const out = [];
  for (let i = 0; i < items.length - 1; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    for (let j = 0; j < per; j++) {
      const t = j / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const c = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      out.push([[c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])], items[i][1] + (items[i + 1][1] - items[i][1]) * t]);
    }
  }
  out.push(items[items.length - 1]);
  return out;
}

/**
 * 線の向きに直角な向き（法線）に太らせたときの、外がわのふちの点。side の向き（上なら ey）に太らせる。
 * 「まっすぐ上」に太らせると、線がかたむいているところ（目頭側・目尻側）では細く、真ん中だけ太く見えて山ができるため。
 * 法線は、となりの点との向きから決めて、少しならして（角でふちが折れないように）使う。
 */
function offsetEdge(items, side) {
  const n = items.length;
  const normals = items.map((_, i) => {
    const a = items[Math.max(0, i - 1)][0];
    const b = items[Math.min(n - 1, i + 1)][0];
    let v = [-(b[1] - a[1]), b[0] - a[0]];
    const len = Math.hypot(v[0], v[1]) || 1;
    v = [v[0] / len, v[1] / len];
    return dot(v, side) < 0 ? [-v[0], -v[1]] : v;
  });
  return items.map(([p, w], i) => {
    let sx = 0;
    let sy = 0;
    for (let j = Math.max(0, i - 6); j <= Math.min(n - 1, i + 6); j++) {
      sx += normals[j][0];
      sy += normals[j][1];
    }
    const len = Math.hypot(sx, sy) || 1;
    return add(p, [(sx / len) * w, (sy / len) * w]);
  });
}

/** 線（[点, 太さ(px)] のならび）を、線の向きに直角に side の側へ太らせた帯にしてぬる。 */
function normalBand(ctx, items, side) {
  const pts = smooth(items);
  const top = offsetEdge(pts, side);
  ctx.beginPath();
  pts.forEach(([p], i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  for (let i = top.length - 1; i >= 0; i--) ctx.lineTo(top[i][0], top[i][1]);
  ctx.closePath();
  ctx.fill();
}

/**
 * 平行四辺形の上のライン（3 → まつげの生えぎわ → 目尻 → はねの先 1）をぬる。
 * items は [点, 太さ(px)] のならびで、最後が 1（はねの先）。
 * - 目尻までは、まつげの生えぎわの線に直角に太らせる（normalBand と同じ）
 * - はねの下のふちは、目尻から 1 までまっすぐ（目尻の延長線の向き）。S字のときは wingPath の曲線
 * - はねの上のふちは、1 から見て、ラインの上のふち（目尻側の半分）に「接する」点まで、まっすぐつなぐ。
 *   こうすると、はねの角度や太さを変えても、目尻のところで上のふちが折れたり、へこんだりしない
 */
function paraUpper(ctx, items, ex, ey, wingPath = []) {
  const tip = items[items.length - 1][0];
  const pts = smooth(items.slice(0, -1));
  const top = offsetEdge(pts, ey);
  let best = top.length - 1;
  let bestSlope = -Infinity;
  for (let i = Math.floor(top.length / 2); i < top.length; i++) {
    const d = [top[i][0] - tip[0], top[i][1] - tip[1]];
    const back = -dot(d, ex); // 1 から目頭の向きにどれだけ離れているか
    if (back <= 0) continue;
    const slope = dot(d, ey) / back;
    if (slope >= bestSlope) {
      bestSlope = slope;
      best = i;
    }
  }
  // S字のはねの上のふち：ラインの上のふちの、3〜目尻の 55% のところから、目の形にそって進み、目尻の近くで反りが反対になって（S字）1 へ上がる。
  // 1 には、はねの下のふちと同じ向きで入るので、先がきれいにとがる
  let topWing = null;
  if (wingPath.length) {
    const j = Math.max(1, Math.min(top.length - 2, Math.round(top.length * 0.55)));
    const A = top[j];
    const unit = (v) => {
      const l = Math.hypot(v[0], v[1]) || 1;
      return [v[0] / l, v[1] / l];
    };
    const t0 = unit([top[j + 1][0] - top[j - 1][0], top[j + 1][1] - top[j - 1][1]]);
    const last = wingPath[wingPath.length - 1];
    const t1 = unit([tip[0] - last[0], tip[1] - last[1]]);
    const D = Math.hypot(tip[0] - A[0], tip[1] - A[1]);
    const B = add(A, scale(t0, 0.4 * D));
    const C = add(tip, scale(t1, -0.35 * D));
    topWing = { j, pts: [] };
    for (let i = 1; i < 24; i++) {
      const s = i / 24;
      const u = 1 - s;
      topWing.pts.push(add(add(scale(A, u * u * u), scale(B, 3 * u * u * s)), add(scale(C, 3 * u * s * s), scale(tip, s * s * s))));
    }
  }
  ctx.beginPath();
  pts.forEach(([p], i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  for (const q of wingPath) ctx.lineTo(q[0], q[1]); // S字のはねの下のふち（まっすぐのときは無い）
  ctx.lineTo(tip[0], tip[1]);
  if (topWing) {
    for (let i = topWing.pts.length - 1; i >= 0; i--) ctx.lineTo(topWing.pts[i][0], topWing.pts[i][1]);
    for (let i = topWing.j; i >= 0; i--) ctx.lineTo(top[i][0], top[i][1]);
  } else {
    for (let i = best; i >= 0; i--) ctx.lineTo(top[i][0], top[i][1]);
  }
  ctx.closePath();
  ctx.fill();
}
// はね上げの上のふちは、上まぶたのふちのこの位置（0＝目頭・1＝目尻）より目尻側から出す
const WING_FROM = 0.8;

/**
 * 上のライン（はね上げつき）をぬる。
 * e.upper は [点, 太さの割合] のならびで、最後が ②（はね上げの先）。
 * - 上のふち：まぶたにそった線の上のはしのうち、目尻側（WING_FROM より外）で ② から見て「いちばん上に見える点」までだけ使い、
 *   そこから ② までまっすぐつなぐ（目尻でへこんで、トゲのように見えないように）
 * - 下のふち：まぶたのふちを目尻まで行き、そこから ② へ、少し下にふくらむ曲線でつなぐ（はね上げが自然に反って見えるように）
 */
function upperWing(ctx, e, widthPx) {
  const lid = e.upper.slice(0, -1);
  const tip = e.upper[e.upper.length - 1][0];
  const top = lid.map(([p, k]) => add(p, scale(e.ey, widthPx * k)));
  // ② から見て、いちばん上に見える点（そこより目尻側の点は、② とつないだ線の下にかくれる）
  let best = lid.length - 1;
  let bestSlope = -Infinity;
  top.forEach((q, i) => {
    if (lid[i][2] < WING_FROM) return; // 目頭側まで見ると、はね上げが大きな三角になりすぎる
    const d = [q[0] - tip[0], q[1] - tip[1]];
    const back = -dot(d, e.ex); // ② から目頭の向きにどれだけ離れているか
    if (back <= 0) return;
    const slope = dot(d, e.ey) / back;
    if (slope >= bestSlope) {
      bestSlope = slope;
      best = i;
    }
  });
  const corner = lid[lid.length - 1][0];
  const len = Math.hypot(tip[0] - corner[0], tip[1] - corner[1]);
  const ctrl = add(scale(add(corner, tip), 0.5), scale(e.ey, -0.1 * len));

  ctx.beginPath();
  lid.forEach(([p], i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  ctx.quadraticCurveTo(ctrl[0], ctrl[1], tip[0], tip[1]);
  for (let i = best; i >= 0; i--) ctx.lineTo(top[i][0], top[i][1]);
  ctx.closePath();
  ctx.fill();
}

/**
 * ctx には、もう写真が描いてある前提。
 * eyes：{ right: placeShape の結果, left: ... }
 * style：{ color, opacity(0〜1), upperMm（上のラインの真ん中）, wingMm（はね。平行四辺形だけ）, lowerMm, shadow: { on, color, mm } }
 * pxPerMm：1mm が何ピクセルか
 * handleR：角の丸の半径（px）。0 なら丸を描かない（保存する画像には丸を入れない）
 */
export function drawEyeMakeup(ctx, eyes, style, pxPerMm, handleR = 0) {
  // 重なったところが濃くならないように、別の紙（canvas）に色を置いてから、濃さを決めて写真に重ねる
  const layer = document.createElement("canvas");
  layer.width = ctx.canvas.width;
  layer.height = ctx.canvas.height;
  const lc = layer.getContext("2d");
  lc.setTransform(ctx.getTransform());

  const upperW = style.upperMm * pxPerMm;
  const wingW = (style.wingMm ?? style.upperMm) * pxPerMm;
  const lowerW = style.lowerMm * pxPerMm;

  // アイシャドウ（まぶたのふちから上へ。上のほうはぼかす）
  if (style.shadow.on) {
    const sh = document.createElement("canvas");
    sh.width = layer.width;
    sh.height = layer.height;
    const sc = sh.getContext("2d");
    sc.setTransform(ctx.getTransform());
    sc.fillStyle = style.shadow.color;
    const h = style.shadow.mm * pxPerMm;
    for (const e of Object.values(eyes)) band(sc, e.lid, h, e.ey);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = style.opacity * 0.6;
    // ぼかしの大きさ：画面の canvas の大きさに合わせる（transform の倍率をかける）
    const zoom = Math.hypot(ctx.getTransform().a, ctx.getTransform().b) || 1;
    ctx.filter = `blur(${Math.max(1, h * 0.25 * zoom).toFixed(1)}px)`;
    ctx.drawImage(sh, 0, 0);
    ctx.restore();
  }

  lc.fillStyle = style.color;
  lc.strokeStyle = style.color;
  lc.lineCap = "round";
  lc.lineJoin = "round";
  for (const e of Object.values(eyes)) {
    if (e.kind === "para") {
      // 上のライン 3 → 1（線に直角に、上の側へ太る）。太さは「真ん中」と「はね」の2つの段階を、点ごとの割合で足し合わせる
      const upper = e.upperLine.map(([p, kMid, kWing]) => [p, kMid * upperW + kWing * wingW]);
      paraUpper(lc, upper, e.ex, e.ey, e.wingPath || []);
      // 下のライン 1 → 2 → 4（線に直角に、下の側へ太る）
      normalBand(lc, e.lowerLine.map(([p, k]) => [p, k * lowerW]), scale(e.ey, -1));
      // 目頭：上まぶたのふちを 0（目頭の先）までのばして、うめる。色と太さは目頭だけのもの
      if (style.inner?.on && e.innerLine?.length) {
        lc.fillStyle = style.inner.color;
        paraUpper(lc, e.innerLine.map(([p, k]) => [p, k * style.inner.mm * pxPerMm]), scale(e.ex, -1), e.ey);
        lc.fillStyle = style.color;
      }
      continue;
    }
    upperWing(lc, e, upperW);                       // 上のライン（上へ太る。はね上げつき）
    band(lc, e.lower, lowerW, scale(e.ey, -1));     // 下のライン（下へ太る）
    lc.lineWidth = lowerW;                          // ② と ③ をつなぐ線
    lc.beginPath();
    lc.moveTo(e.c2[0], e.c2[1]);
    lc.lineTo(e.c3[0], e.c3[1]);
    lc.stroke();
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = style.opacity;
  ctx.drawImage(layer, 0, 0);
  ctx.restore();

  if (handleR > 0) {
    for (const e of Object.values(eyes)) {
      if (e.ellipse) drawEllipse(ctx, e.ellipse, handleR);
      if (e.extension) drawExtension(ctx, e.extension, handleR);
      if (e.innerGuide && style.inner?.on) drawExtension(ctx, e.innerGuide, handleR);
      if (e.guide) drawGuide(ctx, e.guide, handleR);
      for (const [key, p] of Object.entries(e.handles)) {
        if (key === "p0" && !style.inner?.on) continue; // 目頭をぬらないときは 0 の丸も出さない
        drawHandle(ctx, p, key.slice(1), handleR);
      }
    }
  }
}

/** 平行四辺形の補助線（白い点線。角を動かすときの目安。保存する画像には入れない）。 */
function drawGuide(ctx, pts, r) {
  ctx.save();
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1])));
  ctx.closePath();
  ctx.setLineDash([r * 0.6, r * 0.5]);
  ctx.lineWidth = Math.max(1, r / 6);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
  ctx.stroke();
  ctx.restore();
}

/** 黄色の細い点線の補助線。まっすぐのはね：目尻の延長線（はねの角度はこの線から測る）。S字のはね：黒目の上の生えぎわの高さの横線。 */
function drawExtension(ctx, [a, b], r) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.setLineDash([r * 0.3, r * 0.4]);
  ctx.lineWidth = Math.max(1, r / 8);
  ctx.strokeStyle = "rgba(255, 220, 90, 0.95)";
  ctx.stroke();
  ctx.restore();
}

/** 目の楕円（補助線。水色の細い点線）。平行四辺形は、この楕円をもとに外へ広げて置く。 */
function drawEllipse(ctx, el, r) {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(el.c[0], el.c[1], el.a, el.b, Math.atan2(el.ex[1], el.ex[0]), 0, Math.PI * 2);
  ctx.setLineDash([r * 0.3, r * 0.4]);
  ctx.lineWidth = Math.max(1, r / 8);
  ctx.strokeStyle = "rgba(140, 220, 255, 0.9)";
  ctx.stroke();
  ctx.restore();
}

/** 動かせる角の丸（白い丸に番号）。 */
function drawHandle(ctx, p, label, r) {
  ctx.beginPath();
  ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.fill();
  ctx.lineWidth = Math.max(1, r / 5);
  ctx.strokeStyle = "rgb(192, 96, 122)";
  ctx.stroke();
  ctx.font = `bold ${Math.round(r * 1.2)}px ${FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgb(192, 96, 122)";
  ctx.fillText(label, p[0], p[1] + r * 0.05);
}
