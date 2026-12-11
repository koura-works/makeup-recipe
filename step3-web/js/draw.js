/**
 * 3. 写真に線を描く（Canvas。Python 版 draw.py と同じ見た目）
 *
 * 加工ではなく補助線。写真そのものは変えずに、上から線と点を重ねる。
 * - 灰色の細い線：今の眉の形（MediaPipe が見つけた眉の点）
 * - 緑：小鼻 → 目頭 → 眉頭 の線（眉頭はここから始める）
 * - 青：黒目の外側の端から真上の線（眉山はここ）
 * - オレンジ：小鼻 → 目尻 → 眉尻 の線（眉尻はここまで）
 */
import { dist } from "./vec.js";

const GREEN = "rgb(40, 200, 80)";
const BLUE = "rgb(60, 140, 255)";
const ORANGE = "rgb(255, 150, 30)";
const GRAY = "rgb(200, 200, 200)";
const WHITE = "rgb(255, 255, 255)";
// 日本語が書けるフォント（Windows・iPhone・Android の順に探してくれる）
const FONT_FAMILY = '"Hiragino Sans", "Yu Gothic", "Meiryo", "Noto Sans CJK JP", "Noto Sans JP", sans-serif';

const LABELS = { head: "眉頭", peak: "眉山", tail: "眉尻" };

function line(ctx, points, color, width, close = false) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const p of points.slice(1)) ctx.lineTo(p[0], p[1]);
  if (close) ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = "round";
  ctx.stroke();
}

function text(ctx, str, x, y, color, size, baseline, outline) {
  ctx.font = `${size}px ${FONT_FAMILY}`;
  ctx.textAlign = "center";
  ctx.textBaseline = baseline;
  ctx.lineWidth = outline * 2; // 白いふち（字が背景にまぎれないように）
  ctx.strokeStyle = WHITE;
  ctx.lineJoin = "round";
  ctx.strokeText(str, x, y);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

/**
 * canvas にはもう写真が描いてある前提で、その上に線を重ねる。
 * notes：{ right: { head: "2.0mm 足りない", tail: ... }, ... } のように渡すと、眉頭・眉尻の字の下に小さく書く。
 */
export function drawGuides(ctx, guides, notes = null) {
  // 写真の大きさに合わせて、線の太さ・点の大きさ・文字の大きさを決める（比率で考える）
  // （かたむいていても同じ大きさになるように、横の差ではなく両目尻の距離を使う）
  const faceW = dist(guides.left.eye_outer, guides.right.eye_outer);
  const lw = Math.max(1, Math.round(faceW / 150));
  const r = Math.max(2, Math.round(faceW / 60));
  const fontSize = Math.max(12, Math.round(faceW / 22));
  const small = Math.max(10, Math.round(fontSize * 0.7));
  const thin = Math.max(1, Math.floor(lw / 2));

  for (const [side, g] of Object.entries(guides)) {
    // 今の眉の形
    line(ctx, [...g.brow_upper, ...[...g.brow_lower].reverse()], GRAY, thin, true);

    for (const [key, color] of [["head", GREEN], ["tail", ORANGE]]) {
      if (g[key] !== null) line(ctx, [g.nose, g[key]], color, lw);
    }
    if (g.peak !== null) line(ctx, [g.iris_outer, g.peak], BLUE, lw);

    for (const [key, color] of [["head", GREEN], ["peak", BLUE], ["tail", ORANGE]]) {
      const p = g[key];
      if (p === null) continue;
      const [x, y] = p;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = thin;
      ctx.strokeStyle = WHITE;
      ctx.stroke();
      // 眉山の字は点の上、眉頭・眉尻の字は点の下に書く（重ならないように）
      if (key === "peak") text(ctx, LABELS[key], x, y - r * 2, color, fontSize, "alphabetic", thin);
      else text(ctx, LABELS[key], x, y + r * 2, color, fontSize, "top", thin);
      const note = notes?.[side]?.[key];
      if (note) text(ctx, note, x, y + r * 2 + fontSize * 1.2, color, small, "top", thin);
    }
  }
}
