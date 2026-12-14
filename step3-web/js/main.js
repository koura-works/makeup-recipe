/**
 * メイクレシピ ステップ3：ブラウザの中だけで、写真 → 顔の点 → 眉の線・目のメイク
 *
 * Python 版（step1-python/main.py）と同じ流れを、ページの上でやる。
 * 写真はこのブラウザの中で読んで、計算して、描くだけ。どこにも送らない
 * （index.html の「Content-Security-Policy」で、ほかのサイトへの通信をブラウザに止めてもらっている）。
 *
 * 「目のメイク（コスプレ）」は、ブラウザ版だけにある（Python 版は無い）。
 * 平行四辺形の形を目に重ねて、色・太さを選び、角を指やマウスで動かせる。
 */
import { loadLandmarker, getLandmarks, POINTS } from "./landmarks.js";
import { describePose, turnDeg } from "./align.js";
import { browGuides, describe } from "./brows.js";
import { Ruler } from "./ruler.js";
import { browGaps, describeGaps, gapLabel } from "./gaps.js";
import { drawGuides } from "./draw.js";
import { defaultShape, eyeFrames, placeShape, moveCorner, describeShape, defaultPara, placePara, movePara, describePara } from "./eyes.js";
import { drawEyeMakeup } from "./eyedraw.js";
import { sub } from "./vec.js";

// スマホの写真（4800万画素など）は大きすぎて、iPhone の Safari では canvas に描けないことがある。
// なので、長いほうの辺をここまで小さくしてから使う。mm は黒目との比で出すので、小さくしても変わらない
const MAX_SIDE = 4000;
// 黒目の定規が無いときの目の幅（mm）の目安。大人の目の横幅はだいたい 28〜30mm
const EYE_MM_FALLBACK = 28;
// 角の丸の大きさ（画面の上での px）と、指で触れたとみなす広さ
const HANDLE_CSS_PX = 9;
const HIT_CSS_PX = 26;

const $ = (id) => document.getElementById(id);
const status = $("status");
// 写真まるごとは、画面に出さない canvas に置いておく（ここには線を描かない）。
// 画面には、顔のまわり（眉）か両目のまわり（目のメイク）だけを切り出して、その上に線を描く
const photo = document.createElement("canvas");
const photoCtx = photo.getContext("2d", { willReadFrequently: true });
const view = $("photo");
const viewCtx = view.getContext("2d");

let landmarkerPromise = null;
let current = null;  // 今の写真の計算結果
let mode = "brow";   // "brow"（眉の目安）か "eye"（目のメイク）
let dragging = null; // 動かしている角 { side, key }
// 目のメイクの形（目の物差しで覚えるので、別の写真に変えても同じ形を当てはめられる）
// cat：はね上げ（キャットアイ）、para：平行四辺形（目のまわり）
const newShapes = () => ({ cat: defaultShape(), para: defaultPara() });
const shapes = { right: newShapes(), left: newShapes() };
const template = () => $("eye-template").value;

function setStatus(msg, isError = false) {
  status.textContent = msg;
  status.classList.toggle("error", isError);
}

/** 文字の行を、見出しつきの箱にして結果の欄に足す。（innerHTML は使わない：写真の名前などが HTML として動かないように） */
function addSection(title, lines, box = $("report")) {
  const sec = document.createElement("section");
  const h = document.createElement("h2");
  h.textContent = title;
  const pre = document.createElement("pre");
  pre.textContent = lines.join("\n");
  sec.append(h, pre);
  box.append(sec);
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
  $("eye-report").replaceChildren();
  $("result").hidden = true;
  current = null;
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

  // 写真を canvas に置く（大きすぎたら小さくする）
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  photo.width = Math.round(img.naturalWidth * k);
  photo.height = Math.round(img.naturalHeight * k);
  photoCtx.drawImage(img, 0, 0, photo.width, photo.height);

  setStatus("顔の点を探しています…");
  const landmarker = await landmarkerPromise;
  const { pts, matrix } = getLandmarks(landmarker, photo);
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

  const frames = eyeFrames(pts);
  current = {
    original, notes, ruler, frames,
    pxPerMm: ruler.ok ? ruler.pxPerMm : (frames.right.h / EYE_MM_FALLBACK),
    faceCrop: cropAround(pts, 0.25),
    eyeCrops: {
      both: eyeCropAround(pts, frames.right.h, ["right", "left"]),
      right: eyeCropAround(pts, frames.right.h, ["right"]),
      left: eyeCropAround(pts, frames.right.h, ["left"]),
    },
  };
  $("result").hidden = false;
  setMode(mode); // 前に選んでいた見方のまま描く
  updateEyeReport();

  if (gaps) addSection("今の眉と目安のずれ", describeGaps(gaps).slice(1));
  addSection("顔の向き", describePose(aligner.tilt, turnDeg(matrix)));
  addSection("ものさし（黒目）", ruler.describe());
  addSection("眉頭・眉山・眉尻の位置（ピクセル）", describe(original));
  setStatus("できました。写真はこのブラウザの外には送っていません");
}

/** 点が全部入る四角に、まわりを足して、写真からはみ出さないようにした切り出しの範囲。 */
function box(points, mx, myTop, myBottom = myTop) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const sx = Math.max(0, Math.floor(Math.min(...xs) - mx));
  const sy = Math.max(0, Math.floor(Math.min(...ys) - myTop));
  const sw = Math.min(photo.width, Math.ceil(Math.max(...xs) + mx)) - sx;
  const sh = Math.min(photo.height, Math.ceil(Math.max(...ys) + myBottom)) - sy;
  return { sx, sy, sw, sh };
}

/** 顔のまわり（眉の目安を見るとき）。 */
function cropAround(pts, margin) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const m = margin * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  return box(pts, m, m);
}

/** 目と眉のまわり（目のメイクを見るとき。スマホでも角を動かしやすいように、大きく見せる）。sides：["right", "left"] など */
function eyeCropAround(pts, eyeW, sides) {
  const ids = [];
  for (const side of sides) {
    const s = POINTS[side];
    ids.push(...s.upper_lid, ...s.lower_lid, ...s.brow_upper);
  }
  // 横：はね上げが目の外に出るので、目の幅 1つ分あける。縦：眉の少し上から、目の下に目の幅 0.8 つ分
  return box(ids.map((i) => pts[i]), eyeW * 1.0, eyeW * 0.3, eyeW * 0.8);
}

/** 画面の 1px が、写真の何ピクセルか（角の丸の大きさや、指で触れる広さを決める）。 */
function photoPxPerCssPx() {
  const w = view.getBoundingClientRect().width;
  return w > 0 ? view.width / w : 1;
}

/** 片方の目の形を、写真の上の点にする。 */
function placeOne(side) {
  const frame = current.frames[side];
  return template() === "para"
    ? placePara(frame, shapes[side].para, Number($("eye-curve").value) / 100, $("eye-wing-style").value)
    : placeShape(frame, shapes[side].cat, $("eye-parallel").checked);
}

/** 今の目のメイクの形を、写真の上の点にする。 */
function placedEyes() {
  return {
    right: placeOne("right"),
    left: placeOne("left"),
  };
}

/** 画面のメイクの設定を読む。 */
function eyeStyle() {
  return {
    color: $("eye-color").value,
    opacity: Number($("eye-opacity").value) / 100,
    upperMm: Number($("eye-upper").value),
    wingMm: Number($("eye-wing").value),
    lowerMm: Number($("eye-lower").value),
    shadow: { on: $("eye-shadow").checked, color: $("eye-shadow-color").value, mm: Number($("eye-shadow-mm").value) },
    inner: { on: template() === "para" && $("eye-inner").checked, color: $("eye-inner-color").value, mm: Number($("eye-inner-mm").value) },
  };
}

/** 今、画面に切り出している範囲。 */
function viewCrop() {
  return mode === "brow" ? current.faceCrop : current.eyeCrops[$("eye-zoom").value];
}

/** 画面に描く。handles=false にすると、角の丸を描かない（保存する画像用）。 */
function render(handles = true) {
  if (!current) return;
  const c = viewCrop();
  if (view.width !== c.sw || view.height !== c.sh) {
    view.width = c.sw;
    view.height = c.sh;
  }
  viewCtx.setTransform(1, 0, 0, 1, 0, 0);
  viewCtx.drawImage(photo, c.sx, c.sy, c.sw, c.sh, 0, 0, c.sw, c.sh);
  viewCtx.translate(-c.sx, -c.sy); // ここから先は、写真まるごとの座標で描ける
  if (mode === "brow") {
    drawGuides(viewCtx, current.original, current.notes);
  } else {
    const r = handles ? HANDLE_CSS_PX * photoPxPerCssPx() : 0;
    drawEyeMakeup(viewCtx, placedEyes(), eyeStyle(), current.pxPerMm, r);
  }
  viewCtx.setTransform(1, 0, 0, 1, 0, 0);
}

/** 目のメイクの形を、鏡を見ながら描けるように mm と角度で出す。 */
function updateEyeReport() {
  const out = $("eye-report");
  out.replaceChildren();
  if (!current) return;
  const eyes = placedEyes();
  const pxPerMm = current.ruler.ok ? current.pxPerMm : null;
  const innerOn = $("eye-inner").checked;
  // 目頭をのばさないときは、0（目頭の先）の行を出さない
  const describeOne = template() === "para"
    ? (...a) => describePara(...a).filter((line) => innerOn || !line.startsWith("0（"))
    : describeShape;
  addSection("右目（写真の左側）", describeOne(current.frames.right, eyes.right, pxPerMm, "右"), out);
  addSection("左目（写真の右側）", describeOne(current.frames.left, eyes.left, pxPerMm, "左"), out);
  const s = eyeStyle();
  addSection("太さ（まつげの生えぎわから）", [
    template() === "para"
      ? `上のライン: 真ん中で ${s.upperMm}mm、目尻からのはねで ${s.wingMm}mm（3 に向かって細く、はねの先 1 も少し細く）`
      : `上のライン: 目尻のところで ${s.upperMm}mm（目頭側は細く、はね上げの先はとがらせる）`,
    template() === "para" ? `下のライン: 2 のところで ${s.lowerMm}mm（目尻と 4 に向かって細く）` : `下のライン: ${s.lowerMm}mm`,
    ...(s.inner.on ? [`目頭: 目頭のところで ${s.inner.mm}mm（上まぶたのふちから続けて、0 に向かってとがらせる）`] : []),
    s.shadow.on ? `アイシャドウ: まぶたのふちから ${s.shadow.mm}mm 上まで（上はぼかす）` : "アイシャドウ: なし",
    pxPerMm ? "mm は黒目の定規で出した目安です" : "※ 黒目の定規が使えないので、太さは目の幅を 28mm として描いています",
  ], out);
}

function setMode(m) {
  mode = m;
  dragging = null;
  const eye = m === "eye";
  $("mode-brow").classList.toggle("on", !eye);
  $("mode-eye").classList.toggle("on", eye);
  $("mode-brow").setAttribute("aria-selected", String(!eye));
  $("mode-eye").setAttribute("aria-selected", String(eye));
  $("brow-legend").hidden = eye;
  $("report").hidden = eye;
  $("eye-panel").hidden = !eye;
  $("eye-report").hidden = !eye;
  view.classList.toggle("editing", eye);
  render();
  render(); // 切り出す大きさが変わったあとの画面に合わせて、角の丸をもう一度
}

/** 指・マウスの位置を、写真まるごとの座標にする。 */
function eventToPhoto(e) {
  const rect = view.getBoundingClientRect();
  const k = view.width / rect.width;
  const c = viewCrop();
  return [(e.clientX - rect.left) * k + c.sx, (e.clientY - rect.top) * k + c.sy];
}

view.addEventListener("pointerdown", (e) => {
  if (mode !== "eye" || !current) return;
  const q = eventToPhoto(e);
  const hit = HIT_CSS_PX * photoPxPerCssPx();
  let best = null;
  const eyes = placedEyes();
  for (const side of ["right", "left"]) {
    for (const [key, p] of Object.entries(eyes[side].handles)) {
      if (key === "p0" && !$("eye-inner").checked) continue; // 目頭をぬらないときは、0 はつかめない
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d <= hit && (!best || d < best.d)) best = { side, key, d };
    }
  }
  if (!best) return;
  dragging = best;
  view.setPointerCapture(e.pointerId);
  view.classList.add("dragging");
  e.preventDefault();
});

view.addEventListener("pointermove", (e) => {
  if (!dragging || !current) return;
  const { side } = dragging;
  let { key } = dragging;
  let q = eventToPhoto(e);
  const tpl = template();
  if (tpl === "cat" && key === "c3" && $("eye-parallel").checked) {
    // 平行四辺形にそろえているときは、③ を動かすと ② がいっしょに動く（③ は ② から決まるため）
    const placed = placedEyes()[side];
    q = sub(q, sub(placed.c4, placed.c1));
    key = "c2";
  }
  const wingS = tpl === "para" && key === "p1" && $("eye-wing-style").value === "s";
  const value = tpl === "para"
    ? movePara(current.frames[side], shapes[side].para, key, q, $("eye-wing-style").value)
    : moveCorner(current.frames[side], key, q);
  if (wingS) key = "p1s"; // S字のはねの先は、別の値（目の楕円の座標）で覚える
  shapes[side][tpl][key] = value;
  if ($("eye-sync").checked) {
    const other = side === "right" ? "left" : "right";
    shapes[other][tpl][key] = typeof value === "object" ? structuredClone(value) : value;
  }
  if (tpl === "para" && key === "p0") {
    $("eye-inner-angle").value = Math.round(value.angle); // 0 を動かすと、目頭の向きのつまみもついてくる
    updateOutputs();
  }
  if (tpl === "para" && key === "p1" && !wingS) {
    $("eye-angle").value = Math.round(value.angle); // 1 を動かすと、はねの角度のつまみもついてくる
    updateOutputs();
  }
  render();
  e.preventDefault();
});

for (const type of ["pointerup", "pointercancel"]) {
  view.addEventListener(type, () => {
    if (!dragging) return;
    dragging = null;
    view.classList.remove("dragging");
    updateEyeReport();
  });
}

/** 線を引いた画像を、この端末に保存する（ダウンロード。どこにも送らない）。角の丸は入れない。 */
function save() {
  render(false);
  view.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = mode === "brow" ? "brow.png" : "eye-makeup.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }, "image/png");
  render();
}

/** スライダーの横の数字を出す。 */
function updateOutputs() {
  $("eye-upper-out").textContent = `${$("eye-upper").value}mm`;
  $("eye-wing-out").textContent = `${$("eye-wing").value}mm`;
  const a = Number($("eye-angle").value);
  $("eye-angle-out").textContent = a === 0 ? "延長線の上" : `${a > 0 ? "上へ" : "下へ"} ${Math.abs(a)}度`;
  $("eye-lower-out").textContent = `${$("eye-lower").value}mm`;
  $("eye-opacity-out").textContent = `${$("eye-opacity").value}%`;
  $("eye-shadow-out").textContent = `高さ ${$("eye-shadow-mm").value}mm`;
  const ia = Number($("eye-inner-angle").value);
  $("eye-inner-angle-out").textContent = ia === 0 ? "線のまま" : `${ia > 0 ? "下へ" : "上へ"} ${Math.abs(ia)}度`;
  $("eye-inner-out").textContent = `${$("eye-inner-mm").value}mm`;
  const c = Number($("eye-curve").value);
  $("eye-curve-out").textContent = c === 0 ? "まっすぐ" : `${c > 0 ? "外へ" : "目の側へ"} ${Math.abs(c)}`;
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
$("mode-brow").addEventListener("click", () => setMode("brow"));
$("mode-eye").addEventListener("click", () => setMode("eye"));
$("eye-zoom").addEventListener("change", () => setMode("eye"));
$("eye-template").addEventListener("change", () => {
  $("eye-parallel-row").hidden = template() !== "cat"; // 「平行四辺形にそろえる」は、はね上げの形だけ
  $("eye-curve-row").hidden = template() !== "para"; // 「1 → 2 のカーブ」は、平行四辺形の形だけ
  $("eye-wing-row").hidden = template() !== "para"; // はねの太さ・角度も、平行四辺形の形だけ
  $("eye-wing-style-row").hidden = template() !== "para";
  $("eye-inner-row").hidden = template() !== "para"; // 目頭も、平行四辺形の形だけ
  $("eye-inner-angle-row").hidden = template() !== "para" || !$("eye-inner").checked;
  $("eye-angle-row").hidden = template() !== "para" || $("eye-wing-style").value === "s"; // 角度は「まっすぐ」のはねだけ
  $("eye-upper-label").textContent = template() === "para" ? "上のラインの太さ（真ん中）" : "上のラインの太さ";
  $("eye-hint-para").hidden = template() !== "para"; // 説明も、選んだ形のものだけ出す（角の番号の意味が形ごとにちがうため）
  $("eye-hint-cat").hidden = template() !== "cat";
  render();
  updateEyeReport();
});
$("eye-preset").addEventListener("change", () => {
  $("eye-color").value = $("eye-preset").value;
  render();
});
// はねの形（まっすぐ／S字）を変えたとき
$("eye-wing-style").addEventListener("change", () => {
  $("eye-angle-row").hidden = template() !== "para" || $("eye-wing-style").value === "s";
  render();
  updateEyeReport();
});
// はねの角度：両目の 1 を、目尻のまわりで回す（長さはそのまま）。左右は自然に左右反対になる
$("eye-angle").addEventListener("input", () => {
  for (const side of ["right", "left"]) shapes[side].para.p1.angle = Number($("eye-angle").value);
  updateOutputs();
  render();
});
$("eye-angle").addEventListener("change", updateEyeReport);
// 目頭の向き：両目の 0 を、目頭のまわりで回す（長さはそのまま）
$("eye-inner-angle").addEventListener("input", () => {
  for (const side of ["right", "left"]) shapes[side].para.p0.angle = Number($("eye-inner-angle").value);
  updateOutputs();
  render();
});
$("eye-inner-angle").addEventListener("change", updateEyeReport);
$("eye-inner").addEventListener("change", () => {
  $("eye-inner-angle-row").hidden = template() !== "para" || !$("eye-inner").checked;
  updateEyeReport();
});
for (const id of ["eye-inner", "eye-inner-color", "eye-inner-mm", "eye-parallel", "eye-curve", "eye-color", "eye-upper", "eye-wing", "eye-lower", "eye-opacity", "eye-shadow", "eye-shadow-color", "eye-shadow-mm"]) {
  $(id).addEventListener("input", () => {
    updateOutputs();
    render();
  });
  $(id).addEventListener("change", updateEyeReport);
}
$("eye-reset").addEventListener("click", () => {
  shapes.right[template()] = newShapes()[template()];
  shapes.left[template()] = newShapes()[template()];
  if (template() === "para") {
    $("eye-curve").value = $("eye-curve").defaultValue; // カーブも始めの値に
    $("eye-angle").value = shapes.right.para.p1.angle; // はねの角度も始めの値に
    $("eye-inner-angle").value = shapes.right.para.p0.angle; // 目頭の向きも始めの値に
    updateOutputs();
  }
  render();
  updateEyeReport();
});
// 画面の大きさが変わったら（スマホを横にした など）、角の丸の大きさを合わせ直す
window.addEventListener("resize", () => render());
updateOutputs();
// 使い方の説明は、広い画面（PC）では始めから開いておく。スマホでは、写真とつまみの間が長くならないようにたたんでおく
$("eye-help").open = window.matchMedia("(min-width: 701px)").matches;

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
