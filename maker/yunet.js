// 模型只在工作室初始化一次，匯出播放器不依賴推論環境。
let detector,sourceImage;
// 使用內嵌的單執行緒 SIMD 核心，允許直接在 file:// 開啟。
async function createDetector(){
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 const url=URL.createObjectURL(new Blob([bytes('__WASM__')],{type:'application/wasm'}));
 ort.env.wasm.numThreads=1;
 ort.env.wasm.wasmPaths={'ort-wasm-simd.wasm':url};
 try{return await ort.InferenceSession.create(bytes('__MODEL__'),{executionProviders:['wasm']})}
 finally{URL.revokeObjectURL(url)}
}
// 在白底上等比縮放，將 BGR 三平面與 YuNet 的五點輸出換回播放器座標。
async function landmarks(square){
 const session=await (detector??=createDetector()),c=document.createElement('canvas');
 c.width=c.height=640;
 const g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,640,640);g.drawImage(square,0,0,640,640);
 const pixels=g.getImageData(0,0,640,640).data,N=640*640,data=new Float32Array(3*N);
 for(let i=0;i<N;i++)for(let k=0;k<3;k++)data[i+k*N]=pixels[i*4+2-k];
 const outputs=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',data,[1,3,640,640])});
 let best=null;
 for(const stride of [8,16,32]){
  const cls=outputs['cls_'+stride].data,obj=outputs['obj_'+stride].data,key=outputs['kps_'+stride].data,n=640/stride;
  for(let i=0;i<cls.length;i++){
   const score=Math.sqrt(cls[i]*obj[i]);
   if(!(score>(best?.score??.80)))continue;
   const [a,b,nose,l,r]=Array.from({length:5},(_,j)=>({
    x:(i%n+key[10*i+2*j])*stride*.8,y:(Math.floor(i/n)+key[10*i+2*j+1])*stride*.8
   }));
   const d=b.x-a.x,x=(l.x+r.x)/2,y=(l.y+r.y)/2,cy=(a.y+b.y)/2;
   if(d>12&&Math.abs(b.y-a.y)<d*.55&&r.x>l.x&&y>cy+.29*d&&y<cy+1.6*d&&a.x>0&&b.x<512&&cy>0&&y<512)
    best={score,a,b,x,y,cy,d,r:(r.x-l.x)/2};
  }
 }
 return best;
}
// 近景保留定位吻合的像素細節，遠景以眼距決定五官與下巴的尺寸。
async function locateAuto(square){
 const cfg=locate(square);cfg.radius=100;
 let face;
 try{face=await landmarks(square);if(face?.d<55)face=await zoomFace(square,face)}catch(error){console.warn(error);cfg.method='YuNet 無法啟動，改用像素估算'}
 if(!face){cfg.method??='卡通備援 · 請檢查五官';return cfg}
 const {a,b,d,x,y,r,score}=face;
 cfg.method='YuNet · 臉部信心 '+Math.round(score*100)+'%';
 // 大眼插畫的眼距常比人臉模型預估更寬。若兩顆深色瞳孔及唇線皆相符，沿用像素邊界。
 const aligned=cfg.confidence>200&&d>55&&[a,b].every((p,i)=>Math.hypot(cfg.eyes[i].x-p.x,cfg.eyes[i].y-p.y)<d*.34);
 if(!aligned&&![a,b].every((p,i)=>Math.hypot(cfg.eyes[i].x-p.x,cfg.eyes[i].y-p.y)<d*.18)){
  // 小臉的關鍵點靠近上眼瞼，將中心向下移入眼裂。
  cfg.eyes=[a,b].map(p=>({...p,y:p.y+(d<45?.075*d:0),w:d*.26,h:d*.15}));
  cfg.big=cfg.muzzle=cfg.glasses=false;
 }
 if(Math.hypot(cfg.mouth.x-x,cfg.mouth.y-y)>d*(aligned?.23:.14)||cfg.mouth.r>d*.68||cfg.mouth.r<d*.12){
  cfg.mouth={x,y,r:Math.max(3,Math.min((d<45?.29:.48)*d,r)),smile:.035*d};
  cfg.chin=Math.min(510,y+.47*d);
 }
 return cfg;
}
// 精細分析僅讀取本機服務。以原圖的等比縮放和留白換算遮罩範圍。
async function refine(){
 if(location.hostname!=='127.0.0.1'){
  $('status').textContent='請雙擊專案中的 Studio-SAM3.cmd，再於開啟的工作室上傳圖片。';return;
 }
 const key=revision,pic=sourceImage,start=Date.now(),c=document.createElement('canvas');
 const scale=Math.min(1,1536/Math.max(pic.width,pic.height));
 c.width=Math.round(pic.width*scale);c.height=Math.round(pic.height*scale);
 c.getContext('2d').drawImage(pic,0,0,c.width,c.height);
 analysing=true;$('sam').disabled=true;
 const progress=()=>{if(key===revision)$('status').textContent='SAM 3 本機分析中 · '+Math.floor((Date.now()-start)/1000)+' 秒'};
 progress();const timer=setInterval(progress,1000);
 try{
  const response=await fetch('/sam3',{method:'POST',body:await new Promise(resolve=>c.toBlob(resolve))});
  if(!response.ok)throw Error(response.status);
  const {parts,seconds}=await response.json();if(key!==revision)return;
  const cfg=structuredClone(instance.cfg),s=512/Math.max(c.width,c.height);
  // 統一為中心與半徑，拒絕將臉或頭髮誤用為眼睛。
  function box(name){
   if(!parts[name])return null;
   const [l,t,r,b]=parts[name].box;
   return {x:256+(l+r-c.width)*s/2,y:256+(t+b-c.height)*s/2,w:(r-l)*s/2,h:(b-t)*s/2};
  }
  const changes=[],d=Math.abs(cfg.eyes[1].x-cfg.eyes[0].x),pair=[box('eye'),box('other_eye')];
  if(pair.every(Boolean)){
   pair.sort((a,b)=>a.x-b.x);
   if(pair.every((p,i)=>p.w>.07*d&&p.w<.46*d&&p.h<.38*d&&Math.hypot(p.x-cfg.eyes[i].x,p.y-cfg.eyes[i].y)<.45*d)){
    cfg.eyes=pair.map(p=>({...p,w:p.w*1.1,h:p.h*1.1,color:eyelidColor(original,p)}));changes.push('雙眼');
   }
  }
  const m=box('mouth'),face=box('face');
  if(m&&m.w>.08*d&&m.w<.68*d&&m.h<.36*d&&Math.hypot(m.x-cfg.mouth.x,m.y-cfg.mouth.y)<.4*d){
   Object.assign(cfg.mouth,{x:m.x,y:m.y,r:Math.max(3,m.w)});changes.push('嘴巴');
  }
  if(face&&face.y+face.h>cfg.mouth.y+.2*d&&face.y+face.h<cfg.mouth.y+.95*d){
   cfg.chin=face.y+face.h;changes.push('下巴');
  }
  for(const [name,field] of [['hair','hair'],['clothes','cloth']]){
   if(!parts[name])continue;
   cfg[field]=await modelMap(parts[name],c.width,c.height);
   if(key!==revision)return;
   changes.push(name==='hair'?'頭髮':'衣物');
  }
  if(changes.includes('下巴'))cfg.pivotY=Math.min(510,Math.round(cfg.chin+.18*d));
  for(const [name,part] of Object.entries(parts)){
   const a=document.createElement('a');a.href='data:image/png;base64,'+part.png;a.download=name+'.png';a.textContent=name+' ↓ ';$('masks').append(a);
  }
  if(changes.length){cfg.method='SAM 3 · '+changes.join('、');rebuild(cfg)}
  $('status').textContent=(changes.length?cfg.method:'遮罩不確定，保留原定位')+' · '+seconds+' 秒';
 }catch(error){if(key===revision)$('status').textContent='本機分析失敗，保留原設定。請檢查啟動視窗。'}
 finally{clearInterval(timer);analysing=false;if(!$('save').disabled)$('sam').disabled=false}
}
$('sam').onclick=()=>{$('masks').replaceChildren();refine()};
// 小臉二次取樣，放大局部後再次估測，排除偏離原人臉的結果。
async function zoomFace(square,base){
 const side=base.d*5,cx=(base.a.x+base.b.x)/2,cy=base.cy;
 const crop=document.createElement('canvas');crop.width=crop.height=768;
 crop.getContext('2d').drawImage(square,(cx-side/2)*1.5,(cy-side/2)*1.5,side*1.5,side*1.5,0,0,768,768);
 const hit=await landmarks(crop);
 if(!hit)return base;
 const k=side/512;
 // 放大後的五官映射回原本 512 座標。
 const point=p=>({x:cx+(p.x-256)*k,y:cy+(p.y-256)*k});
 const a=point(hit.a),b=point(hit.b),m=point(hit);
 if(Math.hypot(m.x-base.x,m.y-base.y)>base.d*.45||hit.d*k<base.d*.72||hit.d*k>base.d*1.85)return base;
 return {...hit,...m,a,b,d:b.x-a.x,cy:(a.y+b.y)/2,r:hit.r*k};
}
// 以 128 方格紀錄頭髮範圍，與播放器網格對齊。
function packMap(bytes){return btoa(String.fromCharCode(...bytes))}
// 快速模式依臉部比例、色彩及從髮根連通的深色區域估測，排除白底與透明像素。
function quickHair(square,cfg){
 const c=document.createElement('canvas');c.width=c.height=128;
 const q=c.getContext('2d');q.drawImage(square,0,0,128,128);
 const rgba=q.getImageData(0,0,128,128).data,mask=new Uint8Array(16384),candidate=mask.slice(),queue=[];
 const [a,b]=cfg.eyes,cx=(a.x+b.x)/2,cy=(a.y+b.y)/2,d=Math.max(14,b.x-a.x);
 for(let idx=0;idx<mask.length;idx++){
  const x=(idx%128+.5)*4,y=((idx>>7)+.5)*4,u=Math.abs(x-cx)/d,v=(y-cy)/d;
  const r=rgba[4*idx],g=rgba[4*idx+1],blue=rgba[4*idx+2];
  if(rgba[4*idx+3]<100||u>2.1||v< -3||v>4.8||Math.min(r,g,blue)>220)continue;
  const upper=v<-.44||u>.94&&v<.48;
  const tail=!cfg.big&&u>.7&&u<1.85&&r+g+blue<300&&blue-r<50&&g-r<40;
  if(upper||tail)candidate[idx]=1;
  if(upper&&v<-.45){mask[idx]=255;queue.push(idx)}
 }
 for(let i=0;i<queue.length;i++){
  const k=queue[i];
  for(const j of [k-128,k+128,k-1,k+1]){
   if(candidate[j]&&!mask[j]&&Math.abs(j%128-k%128)<2){mask[j]=255;queue.push(j)}
  }
 }
 return packMap(mask);
}
// 把分割服務的黑白 PNG 還原至等比留白的畫布。
async function modelMap(part,w,h){
 const img=new Image();img.src='data:image/png;base64,'+part.png;await img.decode();
 const c=document.createElement('canvas');c.width=c.height=128;
 const q=c.getContext('2d'),k=128/Math.max(w,h);
 q.drawImage(img,(128-w*k)/2,(128-h*k)/2,w*k,h*k);
 const rgba=q.getImageData(0,0,128,128).data;
 return packMap(Uint8Array.from({length:16384},(_,i)=>rgba[4*i]));
}
