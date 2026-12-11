/**
 * 2. 計算：黒目の定規で、ピクセルを mm に直す（Python 版 ruler.py と同じ計算）
 *
 * 黒目（虹彩）の横の直径は、大人ならだれでもだいたい 11.7mm（±0.5mm くらい）で、人による差が小さい。
 * 「この写真では黒目が 40ピクセル」なら「11.7mm ＝ 40ピクセル」として、ほかの長さも mm に直せる。
 * 左右の黒目の大きさの差や、両目の間の長さを見て、「この写真の mm はあてにしてよいか」も出す。
 * 点はかたむきを直した向き（align.js でまっすぐにしたもの）で測る。
 */
import { POINTS } from "./landmarks.js";
import { dist } from "./vec.js";

export const IRIS_MM = 11.7;          // 黒目の横の直径（大人の平均）
export const IRIS_MM_SPREAD = 0.5;    // 人による差（だいたい）
export const MIN_IRIS_PX = 20;        // これより小さく写っていると、1ピクセルで 5% 以上ずれる
export const MAX_LR_DIFF = 0.10;      // 左右の黒目の大きさが 10% より大きくちがったら、どちらかのふちがずれている
export const EYES_MM_RANGE = [54, 72]; // 黒目の中心どうしの間（大人はだいたいこの中）

/** 黒目の横の直径（ピクセル）。外側の端と内側の端の距離。 */
export function irisWidthPx(pts, side) {
  const idx = POINTS[side];
  return dist(pts[idx.iris_outer], pts[idx.iris_inner]);
}

/** この写真の「ものさし」。px を渡すと mm にする。 */
export class Ruler {
  constructor(straightPts) {
    const p = straightPts;
    this.rightPx = irisWidthPx(p, "right");
    this.leftPx = irisWidthPx(p, "left");
    this.irisPx = (this.rightPx + this.leftPx) / 2; // 左右の平均を使う（ぶれを小さくする）
    // 黒目の幅が 0 に近いと割り算ができないので、ものさしは「無し」にする（mm は出さない）
    this.ok = this.irisPx >= 1.0;
    this.pxPerMm = this.ok ? this.irisPx / IRIS_MM : null;
    this.lrDiff = this.ok ? Math.abs(this.rightPx - this.leftPx) / this.irisPx : 0.0;
    if (!this.ok) {
      this.eyesMm = this.innerMm = this.error = NaN;
      return;
    }
    this.eyesMm = this.mm(dist(p[POINTS.left.iris_center], p[POINTS.right.iris_center]));
    this.innerMm = this.mm(dist(p[POINTS.left.eye_inner], p[POINTS.right.eye_inner]));
    // この写真の mm の誤差のめやす（割合）：人による黒目の差 ＋ 左右の黒目の差の半分
    this.error = IRIS_MM_SPREAD / IRIS_MM + this.lrDiff / 2;
  }

  mm(px) {
    return this.ok ? px / this.pxPerMm : NaN;
  }

  warnings() {
    if (!this.ok) return [];
    const w = [];
    if (this.irisPx < MIN_IRIS_PX) {
      w.push(`黒目が小さく写っています（${this.irisPx.toFixed(0)}ピクセル）。顔をもっと大きく写すと mm が正確になります`);
    }
    if (this.lrDiff > MAX_LR_DIFF) {
      w.push(`左右の黒目の大きさが ${(this.lrDiff * 100).toFixed(0)}% ちがいます（横向き・光の反射・まぶたのかかりなどで、ふちがずれているかも）`);
    }
    const [lo, hi] = EYES_MM_RANGE;
    if (!(lo <= this.eyesMm && this.eyesMm <= hi)) {
      w.push(`黒目と黒目の間が ${this.eyesMm.toFixed(0)}mm と出ました（大人はだいたい ${lo}〜${hi}mm）。mm の数字がずれているかもしれません`);
    }
    return w;
  }

  describe() {
    if (!this.ok) {
      return ["※ 黒目の大きさが取れなかったので、mm は出せません（明るい場所で、目を開けて撮り直してください）"];
    }
    return [
      `ものさし: 黒目の横の直径 ${IRIS_MM}mm ＝ ${this.irisPx.toFixed(1)}ピクセル（1mm ≒ ${this.pxPerMm.toFixed(1)}ピクセル）`,
      `  左右の黒目: 右 ${this.rightPx.toFixed(1)}・左 ${this.leftPx.toFixed(1)}ピクセル（差 ${(this.lrDiff * 100).toFixed(0)}%）`,
      `  この写真の mm の誤差のめやす: ±${(this.error * 100).toFixed(0)}% くらい`,
      `黒目の中心どうしの間: ${this.eyesMm.toFixed(1)}mm ／ 目頭どうしの間: ${this.innerMm.toFixed(1)}mm`,
      ...this.warnings().map((w) => `※ ${w}`),
    ];
  }
}
