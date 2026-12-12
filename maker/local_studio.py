"""只在本機執行的選用 SAM 3 工作室。圖片只留在記憶體，不提供任意檔案存取。"""
import base64
import io
import hashlib
from functools import lru_cache
import json
import sys
import threading
import time
import webbrowser
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
busy = threading.Lock()


# 固定目前支援的 INT8 版本，避免將空檔或下載不完整的權重視為可用。
CHECKSUMS = {
    "decoder_int8.onnx": "d721e7b643bb3ee2c48a59d520401c035c702cfbb13cb7f50fa103f0beb27af8",
    "text_encoder_int8.onnx": "c0baf8a4165ecc4039bee9389903723e74a68d617d685a4f1dbfc21c58bb4121",
    "tokenizer.json": "6d9109cc838977f3ca94a379eec36aecc7c807e1785cd729660ca2fc0171fb35",
    "vision_encoder_int8.onnx": "1a688329a8be3ae32d5f0bbf20657faac5a38e257fa30e8f5469a7e513a0b51c",
}


@lru_cache(maxsize=1)
def validate_files(files):
    """僅在權重異動時重新驗證，健康檢查不執行推論。"""
    import cv2
    import portrait
    if 'CPUExecutionProvider' not in portrait.ort.get_available_providers():
        return False
    for path, _, _ in files:
        digest = hashlib.sha256()
        with path.open('rb') as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b''):
                digest.update(chunk)
        if digest.hexdigest() != CHECKSUMS[path.name]:
            return False
    return True


def sam_ready():
    """檢查後端相依套件及實際推論用的模型檔，失敗時保留快速模式。"""
    try:
        import portrait
        files = []
        for name in CHECKSUMS:
            path = portrait.ROOT / 'weights' / name
            stat = path.stat()
            files.append((path, stat.st_size, stat.st_mtime_ns))
        return validate_files(tuple(files))
    except Exception as error:
        print('SAM 3 尚未就緒', error, flush=True)
        return False


def analyse(payload):
    """從原始長寬比的圖計算二值遮罩與外接框，座標皆以該圖左上為原點。"""
    from PIL import Image
    import numpy as np
    from portrait import sam3
    start = time.perf_counter()
    with Image.open(io.BytesIO(payload), formats=['PNG']) as img:
        if max(img.size) > 1536:
            raise ValueError('image too large')
        rgb = Image.alpha_composite(Image.new('RGBA', img.size, 'white'), img.convert('RGBA')).convert('RGB')
    stats = {}
    masks = sam3(rgb, 'ort', stats, prompts=('face','eye','mouth','hair','clothes'))
    parts = {}
    for name, pixels in masks.items():
        # 保留最大連通區，避免少量離散像素把框拉到整張圖。
        import cv2
        count, labels, areas, _ = cv2.connectedComponentsWithStats(pixels.astype('uint8'))
        if count < 2 or stats[name+'_score'] < .30:
            continue
        # 頭髮和衣物可能被臉與手臂分成多塊，保留較大的分離區域。
        keep = areas[:, 4] >= max(4, areas[1:, 4].max() * .015)
        keep[0] = False
        region = keep[labels] if name in ('hair', 'clothes') else labels == (1 + np.argmax(areas[1:, 4]))
        mask = Image.fromarray(region)
        buf = io.BytesIO()
        mask.save(buf, format='PNG')
        parts[name] = dict(box=mask.getbbox(), score=stats[name+'_score'],
                           png=base64.b64encode(buf.getvalue()).decode('ascii'))
    return dict(parts=parts, seconds=round(time.perf_counter()-start, 1))


class Handler(BaseHTTPRequestHandler):
    """只允許同源編輯器呼叫，拒絕跨站和並行的模型要求。"""

    def do_GET(self):
        """只在本機服務標記可探測的功能，回覆不包含路徑和檔案內容。"""
        if self.headers.get('Host') != self.server.address:
            return self.send_error(404)
        if self.path == '/sam3/health':
            return self.send_body('application/json', json.dumps({'ready': sam_ready()}).encode())
        if self.path not in ('/', '/Studio.html'):
            return self.send_error(404)
        page = (ROOT/'output/Studio.html').read_bytes()
        self.send_body('text/html; charset=utf-8', page.replace(
            b'name="sam3-service" content="off"', b'name="sam3-service" content="on"', 1))

    def do_POST(self):
        """限定記憶體內的 PNG，發生錯誤時保留前端快速結果。"""
        if (self.path != '/sam3' or self.headers.get('Host') != self.server.address or
                self.headers.get('Origin') != 'http://'+self.server.address or
                self.headers.get('Content-Type') != 'image/png'):
            return self.send_error(403)
        length = self.headers.get('Content-Length','')
        if not length.isdigit() or not 0 < int(length) <= 12*1024*1024:
            return self.send_error(413)
        if not busy.acquire(blocking=False):
            return self.send_error(409)
        try:
            self.connection.settimeout(30)
            result = analyse(self.rfile.read(int(length)))
            self.send_body('application/json', json.dumps(result).encode())
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as error:
            print('分析未完成',error,flush=True)
            self.send_error(500)
        finally:
            busy.release()

    def send_body(self, content_type, data):
        """停用快取與跨網頁嵌入。"""
        self.send_response(200)
        self.send_header('Content-Type',content_type)
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0), Handler) as server:
        server.address='127.0.0.1:'+str(server.server_port)
        url='http://'+server.address+'/'
        print(url,flush=True)
        if '--no-browser' not in sys.argv:
            webbrowser.open(url)
        server.serve_forever()
