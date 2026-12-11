/**
 * 2. 計算：今の眉と目安のずれを mm で出す（Python 版 gaps.py と同じ計算）
 *
 * かたむきを直した向き（両目が水平）で、横の長さを比べて、黒目の定規（ruler.js）で mm に直す。
 * - 眉尻：今の眉のはしが、目安より外に出ていれば「はみ出し（切っていい）」、届いていなければ「足りない（描き足す）」
 * - 眉頭：今の眉のはしが、目安より鼻側に出ていれば「はみ出し（切っていい）」、届いていなければ「足りない（描き足す）」
 * - 高さ：眉尻が眉頭より下がっているか
 * 「今の眉のはし」は、MediaPipe が見立てた眉の点（灰色の枠）のはし。本当の毛のはしとは少しずれることがある。
 */
import { mid } from "./vec.js";
import { SIDE_NAMES } from "./brows.js";

export const SMALL_MM = 1.0; // これより小さいずれは「ほぼ合っている」とする（誤差のうち）

// 外側（耳のほう）は、写真で見て右眉（本人の右）は左向き、左眉は右向き
const OUTWARD = { right: -1.0, left: 1.0 };

/** 今の眉のはし（上のふちと下のふちの真ん中）。first=true で眉頭側、false で眉尻側。 */
function end(g, first) {
  const i = first ? 0 : g.brow_upper.length - 1;
  return mid(g.brow_upper[i], g.brow_lower[i]);
}

/**
 * 左右それぞれ、眉頭・眉尻のずれ（mm）と、眉尻の下がり（mm）を返す。
 * tail・head はプラスなら「はみ出し」、マイナスなら「足りない」。
 */
export function browGaps(straight, ruler) {
  const out = {};
  for (const [side, g] of Object.entries(straight)) {
    const s = OUTWARD[side];
    const curHead = end(g, true);
    const curTail = end(g, false);
    out[side] = {
      // 外向きにどれだけ先まで眉があるか
      tail: g.tail === null ? null : ruler.mm((curTail[0] - g.tail[0]) * s),
      // 鼻のほう（内向き）にどれだけ先まで眉があるか
      head: g.head === null ? null : ruler.mm((g.head[0] - curHead[0]) * s),
      // 写真の y は下がプラス。眉尻のほうが大きければ下がっている
      drop: ruler.mm(curTail[1] - curHead[1]),
    };
  }
  return out;
}

/** 画像に書く短いことば。 */
export function gapLabel(mm) {
  if (mm === null) return null;
  if (Math.abs(mm) < SMALL_MM) return "ほぼ合っている";
  return mm > 0 ? `${Math.abs(mm).toFixed(1)}mm はみ出し` : `${Math.abs(mm).toFixed(1)}mm 足りない`;
}

export function describeGaps(gaps) {
  const lines = ["今の眉と目安のずれ（灰色の枠のはしと、丸ポチを比べたもの）"];
  for (const [side, r] of Object.entries(gaps)) {
    lines.push(SIDE_NAMES[side]);
    for (const [key, label, outWord, inWord] of [
      ["head", "眉頭", "鼻のほうへはみ出している → 丸ポチより鼻側は切っていい", "丸ポチまで届いていない → 鼻のほうへ描き足す"],
      ["tail", "眉尻", "外へはみ出している → 丸ポチより外は切っていい", "丸ポチまで届いていない → 外へ描き足す"],
    ]) {
      const mm = r[key];
      if (mm === null) lines.push(`  ${label}: 目安が見つからない`);
      else if (Math.abs(mm) < SMALL_MM) lines.push(`  ${label}: ほぼ合っている（ずれ ${Math.abs(mm).toFixed(1)}mm）`);
      else lines.push(`  ${label}: ${Math.abs(mm).toFixed(1)}mm ${mm > 0 ? outWord : inWord}`);
    }
    const drop = r.drop;
    if (drop > SMALL_MM) lines.push(`  高さ: 眉尻が眉頭より ${drop.toFixed(1)}mm 下がっている（目安は、眉頭と同じ高さかそれより上）`);
    else if (drop < -SMALL_MM) lines.push(`  高さ: 眉尻が眉頭より ${(-drop).toFixed(1)}mm 上（目安どおり）`);
    else lines.push("  高さ: 眉頭と眉尻がほぼ同じ高さ（目安どおり）");
  }
  lines.push("※ 灰色の枠は MediaPipe の見立てなので、本当の毛のはしとは少しずれることがあります");
  return lines;
}
