"""メイクレシピ ステップ3：ブラウザ版を、この PC の中だけで開くための小さなサーバー

使い方（step3-web フォルダで）:
    python serve.py          … この PC のブラウザで http://localhost:8000 を開く
    python serve.py --lan    … 同じ Wi-Fi のスマホからも開けるようにする（終わったら Ctrl+C で止める）

なぜサーバーが要るのか：
- index.html をダブルクリックで開く（file://）と、ブラウザの決まりで、プログラム（JavaScript のモジュール）や
  WebAssembly・モデルを読めない。なので、小さなサーバーから「http://」で配る
- Python の http.server だけだと、Windows では .js や .wasm の種類（MIME タイプ）がまちがって伝わり、
  ページが動かないことがある。ここで正しい種類を決めておく
写真はブラウザの中だけで使うので、このサーバーには送られてこない（ページのファイルを配るだけ）。
"""
import argparse
import functools
import http.server
import socket
from pathlib import Path

HERE = Path(__file__).resolve().parent


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        ".html": "text/html; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".wasm": "application/wasm",
        ".task": "application/octet-stream",
        ".png": "image/png",
        "": "application/octet-stream",
    }

    def end_headers(self):
        # セキュリティのための決まり（AWS で公開するときも、同じものを CloudFront で付ける予定）
        self.send_header("X-Content-Type-Options", "nosniff")  # 種類をかってに読みかえさせない
        self.send_header("Referrer-Policy", "no-referrer")     # ほかのサイトに「どこから来たか」を伝えない
        self.send_header("Cache-Control", "no-store")          # 作っている間は、古いファイルが残らないように
        super().end_headers()


def lan_ip() -> str:
    """同じ Wi-Fi の中での、この PC の住所（IP アドレス）。実際には通信しない。"""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        try:
            s.connect(("10.255.255.255", 1))
            return s.getsockname()[0]
        except OSError:
            return "（分かりませんでした）"


def main():
    ap = argparse.ArgumentParser(description="メイクレシピのブラウザ版を開く")
    ap.add_argument("--lan", action="store_true", help="同じ Wi-Fi のスマホからも開けるようにする")
    ap.add_argument("--port", type=int, default=8000)
    args = ap.parse_args()

    host = "0.0.0.0" if args.lan else "127.0.0.1"
    handler = functools.partial(Handler, directory=str(HERE))
    with http.server.ThreadingHTTPServer((host, args.port), handler) as httpd:
        print(f"開きました: http://localhost:{args.port}")
        if args.lan:
            print(f"スマホからは: http://{lan_ip()}:{args.port}（同じ Wi-Fi のときだけ）")
        print("止めるときは Ctrl+C")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\n止めました")


if __name__ == "__main__":
    main()
