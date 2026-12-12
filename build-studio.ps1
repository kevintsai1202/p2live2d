# 以本機素材打包不依賴伺服器的頭像編輯器。
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try{
 $page=Get-Content -Raw maker/editor.html
 $page=$page.Replace('__LICENSES__',((Get-Content -Raw maker/vendor/ORT_LICENSE)+"`n"+(Get-Content -Raw maker/vendor/YUNET_LICENSE)))
 # 將辨識模型與 WASM 內嵌至工作室，避免使用外部 CDN。
 $page=$page.Replace('__ORT__',(Get-Content -Raw maker/vendor/ort.wasm.min.js)).Replace('__YUNET__',(Get-Content -Raw maker/yunet.js))
 $page=$page.Replace('__WASM__',[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path maker/vendor/ort-wasm-simd.wasm))))
 $page=$page.Replace('__MODEL__',[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path maker/vendor/face_detection_yunet_2023mar.onnx))))
 $page=$page.Replace('__DETECT__',(Get-Content -Raw maker/detect.js)).Replace('__PLAYER__',(Get-Content -Raw maker/player.js))
 $page=$page.Replace('__SAMPLE__',[Convert]::ToBase64String([IO.File]::ReadAllBytes((Resolve-Path assets/demo.wav))))
 New-Item -ItemType Directory -Force output | Out-Null
 $page | Set-Content output/Studio.html -Encoding utf8NoBOM
}finally{Pop-Location}
