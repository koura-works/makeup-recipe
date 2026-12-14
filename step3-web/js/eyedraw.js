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
 * style：{ color, opacity(0〜1), upperMm, lowerMm, shadow: { on, color, mm } }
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
      band(lc, e.upperLine, upperW, e.ey);            // 上のライン 1 → 3（上へ太る）
      band(lc, e.lowerLine, lowerW, scale(e.ey, -1)); // 下のライン 2 → 4（下へ太る）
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
      if (e.guide) drawGuide(ctx, e.guide, handleR);
      for (const [key, p] of Object.entries(e.handles)) drawHandle(ctx, p, key.slice(1), handleR);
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
