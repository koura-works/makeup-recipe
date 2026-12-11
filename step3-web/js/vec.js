// 点の計算の小さな道具（Python では numpy がやっていたこと）
// 点は [x, y] の配列で表す。写真の y は下向きがプラス。

export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const scale = (a, k) => [a[0] * k, a[1] * k];
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 番号のリストで点を取り出す（numpy の pts[[1, 2, 3]] と同じ）。 */
export const pick = (pts, indexes) => indexes.map((i) => pts[i]);

export const deg2rad = (d) => (d * Math.PI) / 180;
export const rad2deg = (r) => (r * 180) / Math.PI;
