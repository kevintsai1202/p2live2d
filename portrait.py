"""工作室選用的 SAM 3 量化 CPU 推論，權重另備。"""
import gc
from pathlib import Path
from time import perf_counter
import numpy as np
from PIL import Image
from tokenizers import Tokenizer
import onnxruntime as ort

ROOT = Path(__file__).resolve().parent
# 以文字提示搜尋五類可見部位。
PROMPTS = ('face','eye','mouth','hair','clothes')

def runner(name, engine):
    """載入同一份動態量化模型，限定 CPU，依原始輸入名稱傳值。"""
    path = str(ROOT / "weights" / (name + "_int8.onnx"))
    if engine == "ort":
        opt = ort.SessionOptions()
        opt.intra_op_num_threads = 6
        session = ort.InferenceSession(path, opt, providers=["CPUExecutionProvider"])
        return lambda data: session.run(None, data)
    raise ValueError('僅支援 ONNX Runtime CPU')


def sam3(image, engine, stats, prompts=PROMPTS):
    """同一張圖只編碼一次，依提示取出各部位的遮罩。"""
    start = perf_counter()
    vision = runner('vision_encoder', engine)
    tok = Tokenizer.from_file(str(ROOT / "weights/tokenizer.json"))
    tok.enable_padding(length=32, pad_id=49407, pad_token="<|endoftext|>")
    tok.enable_truncation(max_length=32)
    stats["load"] = perf_counter() - start
    print("load", stats, flush=True)
    start = perf_counter()
    pixels = np.asarray(image.resize((1008, 1008), Image.Resampling.BILINEAR), np.float32)
    feats = vision({"pixel_values": ((pixels / 127.5 - 1).transpose(2, 0, 1)[None]).copy()})
    stats["encode"] = perf_counter() - start
    print("vision", [f.shape for f in feats], stats, flush=True)
    # 先釋放大型視覺模型，避免解碼時佔用過多系統記憶體。
    start = perf_counter()
    del vision
    gc.collect()
    start = perf_counter()
    text, decode = [runner(n, engine) for n in ("text_encoder","decoder")]
    stats["load"] += perf_counter() - start
    masks = {}
    for prompt in prompts:
        start = perf_counter()
        tokens = tok.encode(prompt)
        att = np.array([tokens.attention_mask], np.int64)
        embedding = text({"input_ids": np.array([tokens.ids], np.int64), "attention_mask": att})[0]
        planes, pred_boxes, logits = decode({**{f"fpn_hidden_state_{i}": feats[i] for i in range(3)},
                                    "fpn_position_encoding_2": feats[6],
                                    "text_features": embedding, "attention_mask": att})
        best = int(logits[0].argmax())
        if prompt == "eye":
            # 分別取兩側最高分的眼睛候選，保留分數供人工檢查。
            xs = (pred_boxes[0,:,0]+pred_boxes[0,:,2])/2
            for side, group in [("eye", xs < 0.5), ("other_eye", xs >= 0.5)]:
                idx = int(np.where(group, logits[0], -np.inf).argmax())
                stats[side+"_score"] = float(1/(1+np.exp(-logits[0,idx])))
                masks[side] = np.asarray(Image.fromarray(planes[0,idx]).resize(image.size, Image.Resampling.BILINEAR)) > 0
            stats[prompt] = perf_counter() - start
            continue
        stats[prompt + "_score"] = float(1 / (1 + np.exp(-logits[0, best])))
        masks[prompt] = np.asarray(Image.fromarray(planes[0, best]).resize(
            image.size, Image.Resampling.BILINEAR)) > 0
        stats[prompt] = perf_counter() - start
        print(prompt, stats, flush=True)
    return masks
