# p2live2d

上傳一張照片或角色圖，轉成會眨眼、對嘴、視線跟隨的 Live2D 風格頭像，並匯出成單一自包含的 JS 檔，嵌入任何網頁就能用。

Upload a photo or character image, turn it into a Live2D-style talking avatar (blinking, lip-sync, gaze tracking), and export it as a single self-contained JS file you can drop into any web page.

## [開啟線上工作室](https://live2d.aicut.mov/) · v0.2.2

線上版在瀏覽器內處理圖片與音檔，不需要上傳到伺服器。若需 SAM 3 精細分析，請使用下方的本機安裝方式。

首次開啟使用夜間模式，頁首可切換至淺色。瀏覽器若允許本機儲存，下次會沿用選擇。切換主題不改變角色或匯出的 JS。頁首也可前往主站、問卷和 GitHub。

靜態網站及直接開啟的 HTML 隱藏 SAM 3 按鈕。本機版使用下方指定的模型版本，每次啟動先檢查相依套件及檔案 SHA-256。按鈕在成功取得就緒狀態後顯示，上傳角色後才可操作。頁面回到前景及使用期間每隔 15 秒重新確認服務。健康檢查不會送出圖片或執行推論。

### 臉型與唇線校正

1. 展開「頭部轉向與頸部支點」，用九宮格試看斜上方。臉型保護預設 80，最大轉角預設 22°，角度為 2D 動作幅度換算值。若下巴仍偏移，先降到 15° 再試。
2. 在「五官校正」選嘴巴。拖動兩個紅點可分別修正嘴角，拖中央調位置。嘴巴角度正值向畫面右下傾斜，嘴角弧度則控制笑線。建議先跑完選用的 SAM 3，再微調。
3. 到「嘴部分層」勾選「預覽無嘴底圖」。清除範圍調到剛好蓋住原唇線，避免抹到鼻子或鬍鬚。這裡用鄰近像素估算底色，非生成式補繪。切換 U、O 可退出預覽並檢查嘴角。完全閉嘴會顯示原圖。
4. 校正值隨 avatar.js 保存。若網站仍顯示舊嘴型，請替換舊的匯出檔。

- 上傳後將滑鼠移到左、右或斜上方。九宮格可鎖定九個方向，按「恢復追蹤」回到滑鼠模式。
- 「頭部轉向與頸部支點」可調左右轉向、上下點頭、歪頭、透視、跟隨時間和頸軸。轉頭幅度是總開關，設成零後只剩眼球與表情動作。
- 在「頭髮物理與範圍校正」勾選顯示髮區。青色代表頭髮，橘點代表頸軸。用補選筆刷沿辮子塗抹，用固定區域筆刷保護衣領。切到移動頸軸工具後點選下巴下方。完成後取消勾選。重估髮區會清除筆刷與衣物保護設定。
- 髮絲採用三段阻尼彈簧。延遲時間是控制反應速度的參數，實際回穩時間也受回彈與阻尼影響。長髮可以提高髮尾擺幅。要檢查肩部穩定度，先關閉呼吸與微風。
- 快速模式估測與髮根相連的深色區，淺色或相連的衣物可能誤選。SAM 3 額外查找 hair 和 clothes，再將範圍存成兩張 128×128 權重圖。建議先分析後手動校正。
- 透過 128×128 網格做局部變形，使用同一張圖的可見像素。尚未補繪遮住的肩膀或側臉，沒有把瀏海、髮飾或耳環拆成個別獨立圖層。極端姿勢可能拉伸背景。匯出後由 JS 在 Canvas 即時執行，不依賴模型。
- 驗證方式為在具備 Playwright 與 Chrome 的環境執行 `python check_release.py "單人圖片路徑"`，檢查離線上傳、鎖定方向、髮區校正、參數匯出和獨立掛載。

## 快速開始

1. 從 [v0.2.2 下載 Studio.html](https://github.com/kevintsai1202/p2live2d/releases/download/v0.2.2/Studio.html)，存到電腦後以桌面 Chrome 開啟。快速模式可離線使用。
2. 上傳自己的單人正面 PNG、JPEG 或 WebP。YuNet 在瀏覽器定位人臉，卡通與動物可使用像素備援。小臉或斜臉請用五官校正微調。
3. 移動滑鼠、眨眼、選 A 或 E 調整上唇、露齒和舌頭。展開五官校正可調虹膜大小。按試聽或匯入自己的音檔。
4. 匯出 avatar.js，放到網頁旁，加入以下內容。點角色可試播。檔案含圖片、設定與合成示範語音，請確認素材可分享。使用者匯入的音訊不會打包。

```html
<div id="guide" style="width:280px"></div>
<script src="./avatar.js" data-target="#guide"></script>
```

可在使用者點擊事件中呼叫 `TalkingAvatar.current.play('./voice.mp3')`，移除時呼叫 `TalkingAvatar.current.destroy()`。若省略 data-target，可自行呼叫 `TalkingAvatar.mount('#guide')`。

這是 Canvas 2D 局部變形。虹膜取自原圖，眼白以周邊顏色估算，口腔、牙齒、舌頭為程式繪製。極端視角、眼鏡、高光或遮擋可能有殘影。對嘴依聲音強度和頻譜估算。未輸出 Cubism 模型或 PSD。

## 從原始碼建置

在專案根目錄執行 PowerShell 7 的 `./build-studio.ps1`，會產生 output/Studio.html。瀏覽器端內嵌 [YuNet 2023mar](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet) 和 [ONNX Runtime Web 1.17.3](https://www.npmjs.com/package/onnxruntime-web/v/1.17.3)，授權見 maker/vendor。匯出的 JS 不帶推論引擎。

### 選用 SAM 3 精細定位

Windows 使用 Python 3.11 並在建置後執行以下指令。

```powershell
py -3.11 -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt
```

請先確認 [SAM 3 授權](https://github.com/facebookresearch/sam3) 和[第三方量化模型來源](https://huggingface.co/danilobukvic/sam3-text-onnx/tree/fe8f8e123bfa42d4e57d14fa2f4928a4c60f4665)。將 vision_encoder_int8.onnx、text_encoder_int8.onnx、decoder_int8.onnx 及 tokenizer.json 放在根目錄的 weights 資料夾。雙擊 Studio-SAM3.cmd，再在開啟的頁面上傳圖片並按精細分析。PNG 只會傳到本機 127.0.0.1，CPU 推論可能耗時數分鐘。可下載二值遮罩，工作室以通過檢查的遮罩外接框更新五官。按 Ctrl+C 關閉服務。

## 目標功能

- 上傳照片／角色圖（自己的照片、VTuber 角色、吉祥物都可以）
- 拆分零件：眼睛、嘴巴、頭髮、臉部輪廓（素材分け／描き足し）
- 動態效果：眨眼（まばたき）、對嘴（リップシンク）、視線跟隨、頭部傾斜（回転デフォーマ）、頭髮物理（物理演算）
- 匯出單一 JS 檔：圖片與音訊內嵌，`TalkingAvatar.mount(target)` 一行嵌入，無外部相依

## 參考文件

- [Live2D 專門術語 16 選介紹頁](docs/live2d-terms/index.html)：16 個術語的中文對照、GIF 示範與對 AI 下指令的範例句（來源：X @videoai_otaku 2026-12-11）
- [中文對照表](docs/live2d-terms/對照表.md)

## 狀態

v0.2.2 已加入頭部網格、頸部固定、髮絲物理、臉型保護與嘴角校正。完整補繪仍在規劃中。

## 部署至 Cloudflare

在專案根目錄執行下列 PowerShell 7 指令。僅把建置好的公開版 HTML 放進靜態資產目錄，不要將測試圖或匯出檔放入該目錄。wrangler.toml 僅使用 live2d.aicut.mov 自訂網域。頁首連結可在新分頁開啟 [aicut.mov 主站](https://aicut.mov/) 和 [課前問卷](https://aicut.mov/survey/)。

```powershell
./build-studio.ps1
New-Item -ItemType Directory -Force output/site | Out-Null
Copy-Item output/Studio.html output/site/index.html
npx wrangler@4.173.1 deploy
```
