"""メイクレシピ ステップ3：ブラウザ版に要る MediaPipe の部品を、vendor フォルダに入れる

使い方（step3-web フォルダで、1回だけ）:
    python get_vendor.py

入れるもの（全部で約 19MB。git には入れない）:
- vendor/mediapipe/ … MediaPipe Tasks for Web（@mediapipe/tasks-vision）のプログラムと WebAssembly
- vendor/models/face_landmarker.task … 顔の点の学習済みモデル（Python 版と同じもの）

なぜ外のサイト（CDN）から直接読まずに、ここに置くのか：
- ページが読むものを全部「自分の場所」だけにできる（index.html の CSP で、ほかのサイトとの通信を止められる）
- 版を固定して、ダウンロードしたものが本物か（こわれたり、すり替えられたりしていないか）をハッシュで確かめられる
  （MediaPipe の部品は npm が公開しているハッシュと、モデルはステップ1 から使っているものと同じハッシュかを見る）
顔写真はここでは使わない・送らない。
"""
import base64
import hashlib
import io
import shutil
import sys
import tarfile
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
VENDOR = HERE / "vendor"

# npm の @mediapipe/tasks-vision。版を固定して、npm が公開しているハッシュ（integrity）で確かめる
VERSION = "1.3.0"
TARBALL = f"https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-{VERSION}.tgz"
INTEGRITY = "sha512-o6WLaHNBATRfbPJxK/gtsE8qpl4FWyyXNnDBERwRWymZ7Ep+/IcDdvj9hq0OYxotTgW1g8c2HCPRJwkFRVD1qA=="
# 中から取り出すファイル（パッケージの中の場所 → vendor/mediapipe の中の場所）
FILES = {
    "package/vision_bundle.mjs": "vision_bundle.mjs",
    "package/wasm/vision_wasm_internal.js": "wasm/vision_wasm_internal.js",
    "package/wasm/vision_wasm_internal.wasm": "wasm/vision_wasm_internal.wasm",
    "package/LICENSE": "LICENSE",
}

MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/face_landmarker/"
             "face_landmarker/float16/latest/face_landmarker.task")
MODEL_PATH = VENDOR / "models" / "face_landmarker.task"
# モデルは「いちばん新しい版（latest）」の場所しか無いので、ステップ1 から使っているものの SHA-256 を書いておき、
# 同じものかを確かめる（2026-12-11 に、ステップ1 のモデルとダウンロードしたものが同じ値なのを確かめた）
MODEL_SHA256 = "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff"
PYTHON_MODEL = HERE.parent / "step1-python" / "models" / "face_landmarker.task"


def get_mediapipe():
    out = VENDOR / "mediapipe"
    if all((out / dst).exists() for dst in FILES.values()):
        print(f"MediaPipe {VERSION} はもう入っています: {out}")
        return
    print(f"ダウンロードします: {TARBALL}")
    data = urllib.request.urlopen(TARBALL).read()
    digest = "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
    if digest != INTEGRITY:
        sys.exit("ハッシュが合いません。ダウンロードしたファイルが本物ではないかもしれないので、止めます")
    print("ハッシュが合いました（npm が公開しているものと同じ）")
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as tar:
        for src, dst in FILES.items():
            # 決めたファイルだけを、決めた場所に書く（パッケージの中の名前のまま書かない）
            member = tar.getmember(src)
            path = out / dst
            path.parent.mkdir(parents=True, exist_ok=True)
            with tar.extractfile(member) as f, open(path, "wb") as w:
                shutil.copyfileobj(f, w)
            print(f"  入れました: {path.relative_to(HERE)}")


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def get_model():
    if MODEL_PATH.exists() and sha256(MODEL_PATH.read_bytes()) == MODEL_SHA256:
        print(f"モデルはもう入っています: {MODEL_PATH.relative_to(HERE)}")
        return
    if PYTHON_MODEL.exists():
        # ステップ1 の Python で使っているモデルがあれば、それをそのまま使う（同じ結果になるように）
        data = PYTHON_MODEL.read_bytes()
        where = "ステップ1 のモデル"
    else:
        print(f"モデルをダウンロードします: {MODEL_URL}")
        data = urllib.request.urlopen(MODEL_URL).read()
        where = "ダウンロードしたモデル"
    if sha256(data) != MODEL_SHA256:
        sys.exit(f"{where}のハッシュが、書いておいた値と合いません。モデルが新しくなったか、"
                 "本物ではないかもしれないので、止めます（入れていません）")
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    MODEL_PATH.write_bytes(data)
    print(f"{where}を入れました（ハッシュが合いました）: {MODEL_PATH.relative_to(HERE)}")


if __name__ == "__main__":
    get_mediapipe()
    get_model()
    print("用意ができました。次は python serve.py でページを開きます")
