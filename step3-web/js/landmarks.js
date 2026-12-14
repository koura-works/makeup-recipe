/**
 * 1. 顔の点を取る（MediaPipe Face Landmarker の JavaScript 版）
 *
 * 写真（canvas）を渡すと、顔の点 478 個の [x, y] ピクセル座標と、顔の向きを返す。
 * Python 版（step1-python/landmarks.py）と同じ点の番号を使う。
 * 「右」「左」は写っている本人から見た向き。写真では、本人の右目は画像の左側に写る。
 *
 * MediaPipe の部品（プログラムと学習済みモデル）は、外のサイトからではなく、
 * このページと同じ場所（vendor フォルダ）から読む。写真はブラウザの外に出ない。
 */
import { FaceLandmarker, FilesetResolver } from "../vendor/mediapipe/vision_bundle.mjs";

// 点の番号（本人から見て右・左）。vault の「10 顔の点と眉の目安」に同じ表がある
export const POINTS = {
  right: {
    eye_inner: 133,   // 目頭
    eye_outer: 33,    // 目尻
    nose_wing: 129,   // 小鼻（鼻の横のふくらみの外側）
    iris_center: 468, // 黒目の中心
    iris_outer: 471,  // 黒目の外側（耳に近い側）の端
    iris_inner: 469,  // 黒目の内側（鼻に近い側）の端
    brow_upper: [107, 66, 105, 63, 70], // 今の眉の上のふち（眉頭 → 眉尻）
    brow_lower: [55, 65, 52, 53, 46],   // 今の眉の下のふち（眉頭 → 眉尻）
    upper_lid: [133, 173, 157, 158, 159, 160, 161, 246, 33], // 上のまぶたのふち（目頭 → 目尻。2026-12-14 見本写真で確かめた）
    lower_lid: [133, 155, 154, 153, 145, 144, 163, 7, 33],   // 下のまぶたのふち（目頭 → 目尻）
  },
  left: {
    eye_inner: 362,
    eye_outer: 263,
    nose_wing: 358,
    iris_center: 473,
    iris_outer: 474,
    iris_inner: 476,
    brow_upper: [336, 296, 334, 293, 300],
    brow_lower: [285, 295, 282, 283, 276],
    upper_lid: [362, 398, 384, 385, 386, 387, 388, 466, 263],
    lower_lid: [362, 382, 381, 380, 374, 373, 390, 249, 263],
  },
};

const WASM_DIR = new URL("../vendor/mediapipe/wasm", import.meta.url).href;
const MODEL_URL = new URL("../vendor/models/face_landmarker.task", import.meta.url).href;

let landmarker = null;

/** MediaPipe を用意する（最初の1回だけ。モデルを読むので少し時間がかかる）。 */
export async function loadLandmarker() {
  if (landmarker) return landmarker;
  const fileset = await FilesetResolver.forVisionTasks(WASM_DIR);
  landmarker = await FaceLandmarker.createFromOptions(fileset, {
    // CPU で動かす。写真1枚なら十分速く、GPU が使えないパソコンやスマホでも同じように動く
    baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
    runningMode: "IMAGE",
    numFaces: 1,
    // 顔の向き（どれだけ横を向いているか）も出してもらう（ステップ2）
    outputFacialTransformationMatrixes: true,
  });
  return landmarker;
}

/**
 * 顔の点（478 個の [x, y] ピクセル）と、顔の向きの行列（4x4。行ごとの配列）を返す。
 * 顔が見つからなければ { pts: null, matrix: null }。
 */
export function getLandmarks(lm, canvas) {
  const result = lm.detect(canvas);
  if (!result.faceLandmarks || result.faceLandmarks.length === 0) {
    return { pts: null, matrix: null };
  }
  const w = canvas.width;
  const h = canvas.height;
  // MediaPipe は 0〜1 の割合で返すので、画像の幅・高さをかけてピクセルにする
  const pts = result.faceLandmarks[0].map((p) => [p.x * w, p.y * h]);
  const m = result.facialTransformationMatrixes?.[0];
  return { pts, matrix: m ? toRows(m) : null };
}

/** MediaPipe の行列（1列に並んだ16個の数）を、Python と同じ「行ごと」の形にする。 */
function toRows(m) {
  // JavaScript 版の data は「列ごと」に並んでいる（列優先）。Python 版の行列と比べて確かめた
  const rows = [];
  for (let r = 0; r < m.rows; r++) {
    const row = [];
    for (let c = 0; c < m.columns; c++) row.push(m.data[c * m.rows + r]);
    rows.push(row);
  }
  return rows;
}
