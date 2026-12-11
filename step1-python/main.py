"""メイクレシピ ステップ1・2：写真1枚 → 顔の点 → 眉の線を引いた画像

使い方（step1-python フォルダで）:
    python main.py                 … photos フォルダの写真を全部やる
    python main.py ../photos/a.jpg … 1枚だけやる
結果は output フォルダに「元の名前_brow.png」で保存する。顔写真はこの PC の外に出さない。
"""
import argparse
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from pillow_heif import register_heif_opener

from landmarks import get_landmarks
from align import describe_pose, turn_deg
from brows import brow_guides, describe
from gaps import brow_gaps, describe_gaps, gap_label
from ruler import Ruler
from draw import draw_guides

HERE = Path(__file__).resolve().parent
PHOTOS = HERE.parent / "photos"
OUTPUT = HERE.parent / "output"
EXTS = {".jpg", ".jpeg", ".png", ".heic", ".heif"}

# iPhone の写真（HEIC）も Pillow で開けるようにする
register_heif_opener()


def load(path: Path) -> Image.Image:
    # スマホの写真は「横向きで保存して、回す情報だけ付ける」ことがあるので、先に正しい向きに直す
    return ImageOps.exif_transpose(Image.open(path)).convert("RGB")


def run(path: Path, out_dir: Path) -> bool:
    print(f"\n== {path.name}")
    image = load(path)
    pts, matrix = get_landmarks(np.asarray(image))
    if pts is None:
        print("  顔が見つかりませんでした（眉から、あごまで入るように、正面・明るい場所で、顔を大きく撮った写真で試してください）")
        return False
    guides, straight, aligner = brow_guides(pts)
    print(describe_pose(aligner.tilt, turn_deg(matrix)))
    ruler = Ruler(aligner.straighten(pts))  # mm はかたむきを直した向きで測る
    print(ruler.describe())
    print(describe(guides))
    notes = None
    if ruler.ok:  # ものさしが無いときは、mm のずれは出さない（線だけ引く）
        gaps = brow_gaps(straight, ruler)
        print(describe_gaps(gaps))
        notes = {side: {k: gap_label(r[k]) for k in ("head", "tail")} for side, r in gaps.items()}
    out_dir.mkdir(parents=True, exist_ok=True)
    out = out_dir / f"{path.stem}_brow.png"
    draw_guides(image, guides, notes).save(out)
    print(f"  保存しました: {out}")
    return True


def main():
    ap = argparse.ArgumentParser(description="顔写真に眉の目安の線を引く")
    ap.add_argument("images", nargs="*", type=Path, help="写真（省略すると photos フォルダの全部）")
    ap.add_argument("--out", type=Path, default=OUTPUT, help="保存先（省略すると output フォルダ）")
    args = ap.parse_args()

    images = args.images or sorted(p for p in PHOTOS.iterdir() if p.suffix.lower() in EXTS)
    if not images:
        print(f"写真がありません。{PHOTOS} に JPG・PNG・HEIC（iPhone の写真）を置いてください")
        sys.exit(1)
    ok = sum(run(p, args.out) for p in images)
    print(f"\n{ok}/{len(images)} 枚できました")


if __name__ == "__main__":
    main()
