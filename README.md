# p2live2d

上傳一張照片或角色圖，轉成會眨眼、對嘴、視線跟隨的 Live2D 風格頭像，並匯出成單一自包含的 JS 檔，嵌入任何網頁就能用。

Upload a photo or character image, turn it into a Live2D-style talking avatar (blinking, lip-sync, gaze tracking), and export it as a single self-contained JS file you can drop into any web page.

## 目標功能

- 上傳照片／角色圖（自己的照片、VTuber 角色、吉祥物都可以）
- 拆分零件：眼睛、嘴巴、頭髮、臉部輪廓（素材分け／描き足し）
- 動態效果：眨眼（まばたき）、對嘴（リップシンク）、視線跟隨、頭部傾斜（回転デフォーマ）、頭髮物理（物理演算）
- 匯出單一 JS 檔：圖片與音訊內嵌，`TalkingAvatar.mount(target)` 一行嵌入，無外部相依

## 參考文件

- [Live2D 專門術語 16 選介紹頁](docs/live2d-terms/index.html)：16 個術語的中文對照、GIF 示範與對 AI 下指令的範例句（來源：X @videoai_otaku 2026-12-11）
- [中文對照表](docs/live2d-terms/對照表.md)

## 狀態

規劃中，尚未開始實作。
