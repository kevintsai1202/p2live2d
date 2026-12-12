// 匯出時序列化整個函式。所有狀態都屬於單一掛載點，不修改宿主頁的樣式。
function mountAvatar(host,asset,initial,options={}){
 const root=typeof host==='string'?document.querySelector(host):host;
 if(!root)throw Error('找不到頭像容器');
 const cfg=structuredClone(initial),canvas=document.createElement('canvas'),size=768,K=size/512;
 canvas.width=canvas.height=size;canvas.style.cssText='display:block;width:100%;height:auto;aspect-ratio:1;touch-action:pan-y';
 canvas.setAttribute('aria-label','互動說話頭像');root.append(canvas);
 const ctx=canvas.getContext('2d'),layer=document.createElement('canvas'),image=new Image();
 layer.width=layer.height=size;
 const pen=layer.getContext('2d',{willReadFrequently:true});
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),target=[0,0],head=[0,0],eyes=[0,0];
 let dirty=true,previous='',request,disposed=false,time=0,blink=-1000,next=performance.now()+2800,manual='',debug=false;
 let voice,analyser,signal,freq,audio,objectURL,level=0,shape='閉嘴',height=0,width=1,serial=0;
 const poses={'閉嘴':[1,0],A:[1,1],I:[1,.26],U:[.52,.41],E:[.93,.59],O:[.63,.89]};
 // 按頭像畫面位置計算方向，眼球比頸部更快到位。
 function look(x=0,y=0){target[0]=clamp(x,-1,1);target[1]=clamp(y,-1,1)}
 function pointer(e){
  if(!cfg.follow||debug)return;
  const r=canvas.getBoundingClientRect(),[a,b]=cfg.eyes;
  look((e.clientX-r.left-r.width*(a.x+b.x)/1024)/(.52*r.width),
       (e.clientY-r.top-r.height*(a.y+b.y)/1024)/(.52*r.height));
 }
 function center(){look()}
 const zone=options.zone||document;
 zone.addEventListener('pointermove',pointer);zone.addEventListener('pointerleave',center);window.addEventListener('blur',center);
 // 分析播放中的音量與頻譜，不必解碼整個檔案。
 function listen(){
  if(manual)return manual;
  if(!analyser||!audio||audio.paused)return '閉嘴';
  analyser.getFloatTimeDomainData(signal);analyser.getByteFrequencyData(freq);
  let energy=0,weight=0,total=0;
  for(const s of signal)energy+=s*s;
  for(let i=1;i<freq.length;i++){const q=freq[i]**3;weight+=i*q;total+=q}
  const rms=Math.sqrt(energy/signal.length),hz=weight/(total||1)*voice.sampleRate/signal.length;
  level=clamp(Math.sqrt(rms*9),0,1);
  return rms<.008?'閉嘴':hz>1800?'I':hz<600?(level>.65?'O':'U'):level>.71?'A':'E';
 }
 // 頁面點擊事件中呼叫；外站音檔必須允許跨域讀取。
 async function play(src){
  stop();manual='';const key=serial;
  voice??=new AudioContext();await voice.resume();if(key!==serial||disposed)return;
  audio=new Audio();audio.crossOrigin='anonymous';
  audio.src=src instanceof Blob?(objectURL=URL.createObjectURL(src)):src;
  analyser=voice.createAnalyser();analyser.fftSize=1024;analyser.smoothingTimeConstant=.35;
  signal=new Float32Array(1024);freq=new Uint8Array(512);
  voice.createMediaElementSource(audio).connect(analyser).connect(voice.destination);
  audio.onended=()=>{if(serial===key)stop()};
  try{await audio.play()}catch(err){if(serial===key){stop();throw err}}
 }
 function stop(){
  serial++;if(audio){audio.pause();audio.removeAttribute('src');audio.load();audio=null}
  if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null}
  analyser?.disconnect();analyser=null;manual='';level=0;
 }
// 眼球與嘴型皆在播放器內建立，匯出後無需模型或外部圖片。
 Object.assign(cfg,{lift:cfg.lift??14,teeth:cfg.teeth??(cfg.big?0:30),tongue:cfg.tongue??36});
 const eyeCache=new WeakMap();
 // 取眼裂中央數列的明度，從左右眼白向內找虹膜，保留高光與原始紋理。
 function eyeLayers(e){
  const key=[e.x,e.y,e.w,e.h,e.iris].join(',');
  if(eyeCache.get(e)?.key===key)return eyeCache.get(e);
  const patch=document.createElement('canvas'),W=patch.width=Math.ceil(2*e.w*K),H=patch.height=Math.ceil(2*e.h*K);
  const q=patch.getContext('2d');
  q.drawImage(image,(e.x-e.w)*K,(e.y-e.h)*K,e.w*2*K,e.h*2*K,0,0,W,H);
  const src=q.getImageData(0,0,W,H),data=src.data;
  const light=Array.from({length:W},(_,i)=>{
   let total=0;
   for(let j=-2;j<=2;j++){
    const k=4*(Math.floor(H*(.5+j*.072))*W+i);
    total+=.3*data[k]+.6*data[k+1]+.1*data[k+2];
   }
   return total/5;
  });
  const band=light.slice(Math.floor(W*.15),Math.ceil(W*.85));
  const threshold=Math.min(...band)*.52+Math.max(...band)*.48;
  let left=Math.floor(W*.15),right=W-1-left;
  while(left<W*.48&&light[left]>threshold)left++;
  while(right>W*.52&&light[right]>threshold)right--;
  // 以深色區域的重心減少高光造成的偏差。
  let mass=0,moment=0;
  for(let i=Math.floor(W*.13);i<W*.87;i++){
   const weight=Math.max(0,threshold-light[i]);
   mass+=weight;moment+=weight*(i+.5);
  }
  // 卡通大眼用中央深色區估測瞳孔，排除兩邊的粗眼線。
  if(cfg.muzzle||cfg.big){
   mass=moment=0;
   for(let i=Math.ceil(W*.2);i<W*.8;i++){
    const weight=light[i]<150?1:0;
    moment+=(i+.5)*weight;mass+=weight;
   }
  }
  const cx=clamp(mass?moment/mass:(left+right+1)/2,W*.38,W*.62),cy=H*(cfg.muzzle?.59:cfg.big?.56:.52);
  const rx=(cfg.muzzle?W*.23:cfg.big?W*.245:clamp((right-left+2)/2,W*.24,W*.32))*(e.iris??100)/100;
  const ry=cfg.muzzle?H*.345:cfg.big?H*.28:Math.min(H*.46,Math.max(rx,H*.39));
  const base=document.createElement('canvas');base.width=W;base.height=H;
  const clean=q.getImageData(0,0,W,H);
  // 只補虹膜遮住的眼白，以左右鄰近的亮部色階延伸，避開鏡框。
  const sample=side=>{
   let pos=Math.floor(W*(side<0?.18:.82)),peak=-1;
   for(let i=Math.floor(cx+side*W*.21);i>=W*.09&&i<W*.91;i+=side){
    if(light[i]>peak){peak=light[i];pos=i}
   }
   return pos;
  };
  const L=sample(-1),R=sample(1);
  // 沒有眼白的實心眼保留外緣，只移動中央的反光和瞳孔細節。
  const dark=4*(Math.floor(cy)*W+Math.floor(cx));
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
   const idx=4*(j*W+i),u=(i+.5-cx)/rx,v=(j+.5-cy)/ry;
   const alpha=clamp((1-Math.hypot(u,v))*Math.min(rx,ry)+.5,0,1);
   data[idx+3]*=alpha;
   // 補白區稍大於移動紋理，清除原虹膜最外圈抗鋸齒像素。
   const erase=clamp(((cfg.big?1.05:1.36)-Math.hypot(u,v))*6,0,1);
   if(!erase)continue;
   const row=Math.floor(clamp(j,H*.35,H*.65)),mix=clamp((u+1)/2,0,1);
   for(let k=0;k<3;k++){
    const l=data[4*(row*W+L)+k],r=data[4*(row*W+R)+k];
    const fill=cfg.muzzle?255:cfg.big?data[dark+k]:l*(1-mix)+r*mix;
    clean.data[idx+k]+=erase*(fill-clean.data[idx+k]);
   }
  }
  q.putImageData(src,0,0);base.getContext('2d').putImageData(clean,0,0);
  const result={key,base,patch};eyeCache.set(e,result);return result;
 }
 // 底層補白，虹膜平移，眼皮最後蓋上。視線回正直接使用原圖。
 function gazeLayer(e,b){
  const amount=cfg.gaze*.01*(1-b)*(cfg.glasses?.72:cfg.big?.5:1);
  const dx=eyes[0]*e.w*.29*amount,dy=eyes[1]*e.h*.18*amount;
  if(Math.abs(dx)+Math.abs(dy)<.015)return;
  const {base,patch}=eyeLayers(e);
  pen.save();pen.translate(e.x,e.y);pen.beginPath();
  pen.ellipse(0,cfg.muzzle?e.h*.07:0,e.w*(cfg.muzzle?.7:.89),e.h*(cfg.muzzle?.73:.81),0,0,Math.PI*2);pen.clip();
  pen.drawImage(base,-e.w,-e.h,2*e.w,2*e.h);
  pen.drawImage(patch,dx-e.w,dy-e.h,2*e.w,2*e.h);
  pen.restore();
 }
 // 上下唇各自取樣原圖，從口縫向外遞減位移，固定嘴角及下巴。
 function lips(x,w,seam,gap,up,down,lift){
  for(let dx=-w;dx<w;dx+=.75){
   const sy=seam(dx),d=gap(dx),a=d*lift,b=d-a;
   pen.drawImage(image,(x+dx)*K,(sy-up)*K,K,up*K,x+dx,sy-up,1,up-a);
   pen.drawImage(image,(x+dx)*K,sy*K,K,down*K,x+dx,sy+b,1,down-b);
  }
 }
 // 以開口路徑裁切舌頭，舌尖跟隨下唇升降。
 function tongue(x,y,w,H){
  if(!cfg.tongue)return;
  pen.fillStyle='#df827e';pen.beginPath();pen.ellipse(x,y,w*.73,H*cfg.tongue*.01,0,0,7);pen.fill();
 }
 // 上齒固定在上唇下方，圓唇時減少露齒。
 function teeth(x,w,r,H,upper){
  if(!cfg.teeth)return;
  const depth=Math.min(H*.52,r*.19)*cfg.teeth/52*clamp((width-.58)/.32,0,1);
  if(depth<.1)return;
  pen.beginPath();pen.moveTo(x-w,upper(-w)-r);pen.lineTo(x+w,upper(w)-r);
  for(let u=w;u>=-w;u-=.5)pen.lineTo(x+u,upper(u)+depth*(1-(u/w)**2));
  pen.fillStyle='#fff4e4';pen.fill();
 }
 // 依口型合成口腔與各部位，閉嘴時保留原畫。
 function mouth(){
  if(height<.018)return;
  const {x,y,r,smile}=cfg.mouth,w=r*width,lift=cfg.lift*.01;
  const H=height*cfg.opening*.01*Math.min(r*.98,Math.max(4,(cfg.chin-y)*.46));
  const seam=u=>y-smile*(cfg.muzzle?Math.abs(u/r):(u/r)**2);
  const gap=u=>H*Math.pow(Math.max(0,1-(u/w)**2),width<.8?.6:1.1);
  const upper=u=>seam(u)-gap(u)*lift;
  lips(x,w,seam,gap,Math.max(H*lift+1,r*.35),Math.max(H+1,(cfg.chin-y)*.87),lift);
  pen.save();pen.beginPath();
  for(let u=-w;u<w;u+=.5)pen.lineTo(x+u,upper(u)-.3);
  for(let u=w;u>=-w;u-=.5)pen.lineTo(x+u,upper(u)+gap(u)+.3);
  pen.closePath();pen.fillStyle='#652331';pen.strokeStyle='#411a1e';pen.lineWidth=Math.max(.65,r*.046);
  pen.fill();pen.stroke();pen.clip();
  tongue(x,y+H*(1-lift),w,H);teeth(x,w,r,H,upper);pen.restore();
 }
 // 上下眼皮以眼周色合攏，保留鏡框外緣。
 function eyelid(e,b){
  if(b<.03)return;
  const {x,y,color}=e,w=e.w*1.05,h=e.h*1.05;
  pen.save();pen.translate(x,y);pen.globalAlpha=Math.min(1,b*5);
  const edge=(-1.12+1.4*b)*h;
  // 暫存眼皮並羽化外緣，避免在鏡片下留下明顯的矩形。
  const pad=Math.max(3,h*.36),off=document.createElement('canvas');
  off.width=Math.ceil(2*(w+pad)*K);off.height=Math.ceil(2*(h+pad)*K);
  const q=off.getContext('2d');q.scale(K,K);q.translate(w+pad,h+pad);
  q.beginPath();q.rect(-w-pad,-h-pad,2*(w+pad),2*(h+pad));
  q.moveTo(-w,0);q.quadraticCurveTo(0,edge*2,w,0);q.quadraticCurveTo(0,(.28+1.14*(1-b))*2*h,-w,0);
  q.fillStyle=color;q.fill('evenodd');
  q.globalCompositeOperation='destination-in';
  q.filter='blur('+Math.max(.8,h*.14)+'px)';
  q.beginPath();q.roundRect(-w,-h,w*2,h*2,Math.min(w,h)*.59);q.fill();
  pen.drawImage(off,-w-pad,-h-pad,off.width/K,off.height/K);
  pen.strokeStyle=cfg.muzzle?'#25140c':'#402322';
  pen.beginPath();pen.moveTo(-w*.93,0);pen.quadraticCurveTo(0,edge*2,w*.93,0);pen.lineCap='round';pen.lineWidth=Math.max(1,w*.11);pen.stroke();pen.restore();
 }
 // 反向取樣臉部深度。雙線性插值避免小幅轉向時跳動，輪廓處位移歸零。
 function turn(b){
  if(debug)return;
  const [a,z]=cfg.eyes,cx=(a.x+z.x)/2,cy=(a.y+z.y)/2,d=z.x-a.x;
  // 以雙眼和下巴限定變形區，頸部以下不隨滑鼠旋轉。
  const radius=(cfg.radius??100)/100,rx=Math.max(15,d*1.36*radius),ry=Math.max(12,cfg.chin-cy),dx=head[0]*cfg.turn*.0013*d,dy=head[1]*cfg.turn*.001*d;
  if(Math.abs(dx)+Math.abs(dy)<.005)return;
  const l=Math.max(0,Math.floor((cx-rx-2)*K)),t=Math.max(0,Math.floor((cy-ry-2)*K));
  const W=Math.min(size-l,Math.ceil((2*rx+4)*K)),H=Math.min(size-t,Math.ceil((2*ry+4)*K));
  const raw=pen.getImageData(l,t,W,H),src=raw.data,out=ctx.createImageData(W,H),dst=out.data;
  for(let j=0;j<H;j++){
   const y=(j+t)/K,yy=((y-cy)/ry)**2;
   for(let i=0;i<W;i++){
    const x=(i+l)/K,depth=Math.max(0,1-yy-((x-cx)/rx)**2),f=depth*depth;
    const roll=head[0]*cfg.turn*.00055;
    let u=i-(dx-roll*(y-cfg.chin))*f*K,v=j-(dy+roll*(x-cx))*f*K;
    u=clamp(u,0,W-1.001);v=clamp(v,0,H-1.001);
    const m=u|0,n=v|0,fx=u-m,fy=v-n,p=4*(n*W+m),q=4*(j*W+i);
    for(let k=0;k<4;k++){
     const h=p+k,h2=h+4*W;
     dst[q+k]=(src[h]*(1-fx)+src[h+4]*fx)*(1-fy)+(src[h2]*(1-fx)+src[h2+4]*fx)*fy;
    }
   }
  }
  pen.putImageData(out,l,t);
 }
 // 每幀先畫表情，再疊加視線及呼吸。編輯定位時固定底圖。
 function draw(now){
  if(disposed)return;
  const dt=clamp(now-time,1,100);time=now;
  if(cfg.blink>0&&now>next){blink=now;next=now+1000*cfg.blink}
  const p=(now-blink)/205,b=p>=0&&p<=1?Math.sin(Math.PI*p):0;
  for(let i=0;i<2;i++){
   head[i]+=(target[i]-head[i])*(1-Math.exp(-dt/175));eyes[i]+=(target[i]-eyes[i])*(1-Math.exp(-dt/55));
  }
  shape=listen();const s=poses[shape],ease=1-Math.exp(-dt/43);
  height+=(s[1]*(manual?1:.38+.62*level)-height)*ease;width+=(s[0]-width)*ease;
  // 呼吸只需重繪最終變換，靜止時重用已生成的臉部像素。
  const signature=JSON.stringify([cfg,debug,b,height.toFixed(3),width.toFixed(3),...head.map(x=>x.toFixed(3)),...eyes.map(x=>x.toFixed(3))]);
  dirty=signature!==previous;previous=signature;
  if(dirty){
  pen.clearRect(0,0,512,512);pen.drawImage(image,0,0,512,512);
  mouth();if(!debug)cfg.eyes.forEach(e=>{gazeLayer(e,b);eyelid(e,b)});turn(b);
  }
  ctx.resetTransform();ctx.clearRect(0,0,size,size);
  if(!debug){
   const breath=cfg.breath*.0001*Math.sin(now*.0016);
   ctx.translate(size*.5,size);ctx.scale(1,1+breath);ctx.translate(-size*.5,-size);
  }
  ctx.drawImage(layer,0,0);
  if(debug){
   ctx.scale(K,K);ctx.lineWidth=1.5;
   for(const e of [...cfg.eyes,cfg.mouth]){
    ctx.beginPath();ctx.ellipse(e.x,e.y,e.w||e.r,e.h||e.r*.46,0,0,7);ctx.strokeStyle=e.r?'#e64075':'#009cbe';ctx.stroke();
   }
  }
  request=requestAnimationFrame(draw);
 }
 // 解除事件、音訊與動畫，可重複掛載。
 function destroy(){
  disposed=true;stop();voice?.close();cancelAnimationFrame(request);
  zone.removeEventListener('pointermove',pointer);zone.removeEventListener('pointerleave',center);
  window.removeEventListener('blur',center);canvas.remove();
 }
 image.src=asset;
 const ready=image.decode().then(()=>{pen.scale(K,K);draw(performance.now())});
 return {ready,play,stop,look,destroy,canvas,cfg,blink(){blink=performance.now()},pose(name){manual=poses[name]?name:''},
  edit(on){debug=on;center()},get playing(){return !!audio&&!audio.paused},get state(){return {head:[...head],eyes:[...eyes],shape,height}}};
}
