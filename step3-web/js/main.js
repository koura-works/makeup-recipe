/**
 * メイクレシピ ステップ3：ブラウザの中だけで、写真 → 顔の点 → 眉の線
 *
 * Python 版（step1-python/main.py）と同じ流れを、ページの上でやる。
 * 写真はこのブラウザの中で読んで、計算して、描くだけ。どこにも送らない
 * （index.html の「Content-Security-Policy」で、ほかのサイトへの通信をブラウザに止めてもらっている）。
 */
import { loadLandmarker, getLandmarks } from "./landmarks.js";
import { describePose, turnDeg } from "./align.js";
import { browGuides, describe } from "./brows.js";
import { Ruler } from "./ruler.js";
import { browGaps, describeGaps, gapLabel } from "./gaps.js";
import { drawGuides } from "./draw.js";

// スマホの写真（4800万画素など）は大きすぎて、iPhone の Safari では canvas に描けないことがある。
// なので、長いほうの辺をここまで小さくしてから使う。mm は黒目との比で出すので、小さくしても変わらない
const MAX_SIDE = 4000;

const $ = (id) => document.getElementById(id);
const status = $("status");
// 計算と線を描くのは、画面に出さない大きな canvas（写真まるごと）。画面には顔のまわりだけを切り出して大きく見せる
const canvas = document.createElement("canvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const view = $("photo");

let landmarkerPromise = null;

function setStatus(msg, isError = false) {
  status.textContent = msg;
  status.classList.toggle("error", isError);
}

/** 文字の行を、見出しつきの箱にして結果の欄に足す。（innerHTML は使わない：写真の名前などが HTML として動かないように） */
function addSection(title, lines) {
  const sec = document.createElement("section");
  const h = document.createElement("h2");
  h.textContent = title;
  const pre = document.createElement("pre");
  pre.textContent = lines.join("\n");
  sec.append(h, pre);
  $("report").append(sec);
}

/** 写真のファイルを読んで、画像にする。スマホの写真の向き（回す情報）は、ブラウザが直してくれる。 */
async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function run(file) {
  $("report").replaceChildren();
  $("result").hidden = true;
  setStatus("写真を読んでいます…");

  let img;
  try {
    img = await loadImage(file);
  } catch {
    const heic = /\.(heic|heif)$/i.test(file.name) || /hei[cf]/i.test(file.type);
    setStatus(heic
      ? "この写真（HEIC）は、このブラウザでは開けません。iPhone の Safari で開くか、JPG にしてから選んでください"
      : "写真を開けませんでした。JPG か PNG の写真を選んでください", true);
    return;
  }

  // 写真を canvas に描く（大きすぎたら小さくする）
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  canvas.width = Math.round(img.naturalWidth * k);
  canvas.height = Math.round(img.naturalHeight * k);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  setStatus("顔の点を探しています…");
  const landmarker = await landmarkerPromise;
  const { pts, matrix } = getLandmarks(landmarker, canvas);
  if (pts === null) {
    // 結果の欄は閉じたまま（前の写真や「画像を保存」が出てこないように）、前の写真も消しておく
    view.width = view.height = 0;
    setStatus("顔が見つかりませんでした（眉から、あごまで入るように、正面・明るい場所で、顔を大きく撮った写真で試してください）", true);
    return;
  }

  // 計算（Python 版と同じ順番）
  const { original, straight, aligner } = browGuides(pts);
  const ruler = new Ruler(aligner.straighten(pts)); // mm はかたむきを直した向きで測る
  let notes = null;
  let gaps = null;
  if (ruler.ok) { // ものさしが無いときは、mm のずれは出さない（線だけ引く）
    gaps = browGaps(straight, ruler);
    notes = {};
    for (const [side, r] of Object.entries(gaps)) {
      notes[side] = { head: gapLabel(r.head), tail: gapLabel(r.tail) };
    }
  }

  drawGuides(ctx, original, notes);
  showFace(pts);
  $("result").hidden = false;

  if (gaps) addSection("今の眉と目安のずれ", describeGaps(gaps).slice(1));
  addSection("顔の向き", describePose(aligner.tilt, turnDeg(matrix)));
  addSection("ものさし（黒目）", ruler.describe());
  addSection("眉頭・眉山・眉尻の位置（ピクセル）", describe(original));
  setStatus("できました。写真はこのブラウザの外には送っていません");
}

/** 顔のまわり（顔の点が全部入る四角に、まわりを少し足したもの）を切り出して、画面に出す。 */
function showFace(pts) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const m = 0.25 * Math.max(x1 - x0, y1 - y0);
  const sx = Math.max(0, Math.floor(x0 - m));
  const sy = Math.max(0, Math.floor(y0 - m));
  const sw = Math.min(canvas.width, Math.ceil(x1 + m)) - sx;
  const sh = Math.min(canvas.height, Math.ceil(y1 + m)) - sy;
  view.width = sw;
  view.height = sh;
  view.getContext("2d").drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
}

/** 線を引いた画像を、この端末に保存する（ダウンロード。どこにも送らない）。 */
function save() {
  view.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "brow.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, "image/png");
}

for (const id of ["pick", "camera"]) {
  $(id).addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // 同じ写真をもう一度選んでも動くように
    if (!file) return;
    try {
      await run(file);
    } catch (err) {
      console.error(err);
      setStatus("うまく動きませんでした: " + err.message, true);
    }
  });
}
$("save").addEventListener("click", save);

// ページを開いたらすぐ MediaPipe の用意を始める（写真を選ぶまでの間に読み終わるように）
setStatus("準備しています…（はじめは少し時間がかかります）");
landmarkerPromise = loadLandmarker();
landmarkerPromise.then(
  () => setStatus("写真を選ぶか、カメラで撮ってください"),
  (err) => {
    console.error(err);
    setStatus("準備に失敗しました。先に get_vendor.py を動かしたか確かめてください: " + err.message, true);
  },
);
