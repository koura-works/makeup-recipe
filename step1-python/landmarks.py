"""1. 顔の点を取る（MediaPipe Face Landmarker）

写真（RGB の numpy 配列）を渡すと、顔の点 478 個の (x, y) ピクセル座標と、顔の向きを返す。
点の番号は 2026-12-06 に試して確かめた（vault の「10 顔の点と眉の目安」に同じ表がある）。
「右」「左」は写っている本人から見た向き。写真では、本人の右目は画像の左側に写る。
"""
from pathlib import Path
import urllib.request

import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision

MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/face_landmarker/"
             "face_landmarker/float16/latest/face_landmarker.task")
MODEL_PATH = Path(__file__).parent / "models" / "face_landmarker.task"

# 点の番号（本人から見て右・左）
POINTS = {
    "right": {
        "eye_inner": 133,   # 目頭
        "eye_outer": 33,    # 目尻
        "nose_wing": 129,   # 小鼻（鼻の横のふくらみの外側）
        "iris_center": 468, # 黒目の中心
        "iris_outer": 471,  # 黒目の外側（耳に近い側）の端
        "iris_inner": 469,  # 黒目の内側（鼻に近い側）の端
        "brow_upper": [107, 66, 105, 63, 70],  # 今の眉の上のふち（眉頭 → 眉尻）
        "brow_lower": [55, 65, 52, 53, 46],    # 今の眉の下のふち（眉頭 → 眉尻）
    },
    "left": {
        "eye_inner": 362,
        "eye_outer": 263,
        "nose_wing": 358,
        "iris_center": 473,
        "iris_outer": 474,
        "iris_inner": 476,
        "brow_upper": [336, 296, 334, 293, 300],
        "brow_lower": [285, 295, 282, 283, 276],
    },
}


def ensure_model(path: Path = MODEL_PATH) -> Path:
    """学習済みモデル（約 3.7MB）が無ければダウンロードする。顔写真は送らない。"""
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        print(f"モデルをダウンロードします: {MODEL_URL}")
        urllib.request.urlretrieve(MODEL_URL, path)
    return path


def get_landmarks(rgb: np.ndarray, model_path: Path = MODEL_PATH):
    """顔の点 (478, 2) のピクセル座標と、顔の向きの行列（4x4）を返す。
    顔が見つからなければ (None, None)。"""
    h, w = rgb.shape[:2]
    options = vision.FaceLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(ensure_model(model_path))),
        num_faces=1,
        # 顔の向き（どれだけ横を向いているか）も出してもらう（ステップ2）
        output_facial_transformation_matrixes=True,
    )
    image = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
    with vision.FaceLandmarker.create_from_options(options) as landmarker:
        result = landmarker.detect(image)
    if not result.face_landmarks:
        return None, None
    # MediaPipe は 0〜1 の割合で返すので、画像の幅・高さをかけてピクセルにする
    pts = np.array([[p.x * w, p.y * h] for p in result.face_landmarks[0]])
    matrices = result.facial_transformation_matrixes
    matrix = np.array(matrices[0]) if matrices else None
    return pts, matrix
