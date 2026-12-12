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
  if(!cfg.follow||debug||locked)return;
  const r=canvas.getBoundingClientRect(),[a,b]=cfg.eyes;
  look((e.clientX-r.left-r.width*(a.x+b.x)/1024)/(.52*r.width),
       (e.clientY-r.top-r.height*(a.y+b.y)/1024)/(.52*r.height));
 }
 function center(){if(!locked)look()}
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
 // 原圖只在校正改變時重新取樣。以嘴角連線為水平軸，建立無嘴底圖。
 let lipCache,showBase=false;
 const m=cfg.mouth;
 m.angle??=0;m.clean??=100;
 // 依嘴角弧度修正唇縫，動態口型可變窄，清底範圍始終使用原寬。
 function lipCurve(t){return -m.smile*(cfg.muzzle?Math.abs(t):t*t)}
 // 以唇線上下兩側像素漸變填補，保留周圍皮膚、法令紋及透明度。
 function prepareLips(){
  const {x,y,r,angle,smile,clean}=m,key=[x,y,r,angle,smile,clean].join();
  if(lipCache?.key===key)return lipCache;
  const scale=clean*.01,extent=r*(cfg.muzzle?1.02:cfg.big?1.4:1.21)*scale+1,pad=extent+Math.abs(smile)*2+4;
  const size=Math.ceil(2*pad*K),center=size/2,base=document.createElement('canvas');
  base.width=base.height=size;
  const q=base.getContext('2d'),rot=angle*Math.PI/180;
  q.translate(center,center);q.rotate(-rot);q.drawImage(image,-x*K,-y*K);
  const src=q.getImageData(0,0,size,size),pixels=src.data;
  const clear=q.createImageData(size,size),rgba=clear.data;
  for(let i=0;i<size;i++){
   const u=(i+.5-center)/K,t=u/extent;
   if(Math.abs(t)>=1)continue;
   const mid=center+K*lipCurve(clamp(u/r,-1,1));
   const reach=Math.max(2,K*r*scale*(cfg.glasses?.215:cfg.muzzle?.22:cfg.big?.56:.39))*(1-.55*t*t);
   const lo=clamp(Math.floor(mid-reach),0,size-1),hi=clamp(Math.ceil(mid+reach),0,size-1);
   for(let j=lo;j<=hi;j++){
    const v=(j-mid)/reach,idx=4*(j*size+i),f=clamp(.5+.5*v,0,1);
    const a=4*(lo*size+i),b=4*(hi*size+i);
    for(let k=0;k<3;k++)rgba[idx+k]=pixels[a+k]*(1-f)+pixels[b+k]*f;
    rgba[idx+3]=pixels[idx+3]*smooth((1-Math.abs(v))*4)*smooth((1-Math.abs(t))*12);
   }
  }
  q.putImageData(clear,0,0);
  return lipCache={key,base,center,rot};
 }
 // 沿開口外緣繪製唇色，縮口時兩個嘴角一起移動。
 function lips(w,H,upper,gap){
  if(cfg.muzzle||cfg.big)return;
  pen.save();pen.lineCap='round';
  for(const sign of [-1,1]){
   pen.beginPath();
   for(let i=-24;i<=24;i++){
    const u=w*i/24;
    pen.lineTo(u,upper(u)+(sign>0?gap(u):0)+sign*.035*w*(1-(i/24)**2));
   }
   pen.lineWidth=Math.max(.5,Math.min(.115*w,H*.36));
   pen.strokeStyle=sign>0?'rgba(201,94,85,.52)':'rgba(157,67,61,.52)';pen.stroke();
  }
  pen.restore();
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
 // 牙齒、舌頭與口腔共用嘴角座標。閉嘴時完整還原原圖。
 function mouth(){
  if(!showBase&&height<.018)return;
  const {x,y,r}=m,{base,center,rot}=prepareLips();
  pen.save();pen.translate(x,y);pen.rotate(rot);
  pen.globalAlpha=showBase?1:smooth(height/.13);
  pen.drawImage(base,-center/K,-center/K,2*center/K,2*center/K);
  pen.globalAlpha=1;
  if(showBase){pen.restore();return}
  const w=r*width,lift=cfg.lift*.01;
  const H=height*cfg.opening*.01*Math.min(r*.98,Math.max(4,(cfg.chin-y)*.46));
  const gap=u=>H*Math.pow(Math.max(0,1-(u/w)**2),width<.8?.6:1.1);
  const upper=u=>lipCurve(u/w)*width-gap(u)*lift;
  // 動物的笑線連到鼻吻，窄口時用兩側短線銜接原來的嘴角。
  if(cfg.muzzle){
   pen.strokeStyle='#1a1111';pen.lineWidth=Math.max(.7,r*.12);pen.lineCap='round';
   for(const side of [-1,1]){
    pen.beginPath();pen.moveTo(side*w,upper(side*w));
    pen.quadraticCurveTo(side*(r+w)/2,lipCurve(1)+r*.05,side*r*1.02,lipCurve(1)-r*.015);
    pen.stroke();
   }
  }
  lips(w,H,upper,gap);
  pen.beginPath();
  for(let i=-32;i<=32;i++){const u=w*i/32;pen.lineTo(u,upper(u)-.2)}
  for(let i=32;i>=-32;i--){const u=w*i/32;pen.lineTo(u,upper(u)+gap(u)+.2)}
  pen.closePath();pen.fillStyle='#652331';pen.strokeStyle='#411a1e';pen.lineWidth=Math.max(.55,r*.038);
  pen.fill();pen.stroke();pen.clip();
  tongue(0,H*(1-lift),w,H);teeth(0,w,r,H,upper);pen.restore();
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
 // 以 128×128 的權重圖記錄髮絲與衣物，僅存入可攜式字串。
 const N=128,step=size/N,spring=[0,0,0],speed=[0,0,0];
 const [first,last]=cfg.eyes,span=Math.max(14,last.x-first.x);
 const settings={guard:80,maxAngle:22,yaw:100,pitch:78,tilt:50,perspective:70,response:165,
  pivotX:(first.x+last.x)/2,pivotY:Math.min(510,cfg.chin+.18*span),
  hairFollow:80,delay:150,swing:35,bounce:30,damping:65,wind:10};
 for(const [k,v] of Object.entries(settings))cfg[k]??=Math.round(v);
 let previousHair,previousCloth,gridKey='',mesh,overlay,paintMode=false,locked=false,wind=0;
 // 平滑插值使頭頸交界在移動時保持連續。
 function smooth(t){t=clamp(t,0,1);return t*t*(3-2*t)}
 // 建立逆向變形網格，節點保存頭頸權重、表面深度與髮尾分段。
 function buildMesh(){
  const [a,z]=cfg.eyes,cx=(a.x+z.x)/2,cy=(a.y+z.y)/2,d=Math.max(14,z.x-a.x);
  const key=[cx,cy,d,cfg.chin,cfg.radius,cfg.pivotX,cfg.pivotY].join('|');
  if(key===gridKey&&mesh.hair===cfg.hair&&mesh.cloth===cfg.cloth)return;
  gridKey=key;
  const hair=atob(cfg.hair||''),cloth=atob(cfg.cloth||'');
  overlay=document.createElement('canvas');overlay.width=overlay.height=N;
  const q=overlay.getContext('2d'),mask=q.createImageData(N,N);
  const nodes=[],weights=new Float32Array(N*N);
  // 羽化邊界，避免在頭髮與衣服接觸的地方出現斷層。
  for(let i=0;i<N*N;i++){
   weights[i]=(hair.charCodeAt(i)||0)/255;
   mask.data.set([10,200,187,Math.round(165*weights[i])],4*i);
  }
  q.putImageData(mask,0,0);
  const blur=document.createElement('canvas');blur.width=blur.height=N;
  const g=blur.getContext('2d');g.filter='blur('+Math.max(.9,d*.023)+'px)';g.drawImage(overlay,0,0);
  const soft=g.getImageData(0,0,N,N).data;
  let bottom=0;
  for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
   const x=i*4,y=j*4,u=(x-cx)/d,v=(y-cy)/d,idx=Math.min(j,N-1)*N+Math.min(i,N-1);
   // 頸軸只決定旋轉中心。將固定線對齊網格，避免上下格點插值穿透到脖子。
   const jaw=Math.floor(cfg.chin/4)*4;
   const neck=smooth((jaw-y)/(.56*d)),side=smooth((2.38*cfg.radius/100-Math.abs(u))/.65);
   const border=smooth(Math.min(x,512-x,y,512-y)/Math.min(.42*d,32));
   const body=(cloth.charCodeAt(idx)||0)/255;
   const root=neck*side*border*(1-body);
   // 只讓髮區及相鄰少數格點參與，防止模糊後的極小權重拖動衣角。
   // 頸部中央排除髮絲羽化的殘餘位移，兩側保留長髮和辮子。
   const sideHair=smooth((Math.abs(u)-.50)/.32);
   const h=smooth(soft[4*idx+3]/165)*border*(1-body)*(neck+(1-neck)*sideHair);
   // 臉型保護與轉頭共用同一條固定線，避免下顎權重再次拉動頸部。
   const core=smooth((1.46-Math.abs(u))/.47)*smooth((v+1.65)/.8)*neck*border*(1-body);
   const face=Math.max(0,1-(u/1.32)**2-(v/1.55)**2)*root;
   const length=clamp((v+.75)/1.9,0,1);
   const weight=Math.max(root,h*.64);
   if(weight>.0001||core>0)bottom=j;
   nodes.push({x,y,u,core,face,h,length,weight,dx:0,dy:0});
  }
  mesh={nodes,d,cx,cy,hair:cfg.hair,cloth:cfg.cloth,H:Math.min(size,(bottom+1)*step)};
 }
 // 三段串聯的阻尼彈簧。分小步積分，低幀率或切回分頁也不會發散。
 function physics(dt,now){
  const freq=1800/Math.max(35,cfg.delay)*(1+cfg.bounce*.005);
  const drag=.23+cfg.damping*.011-cfg.bounce*.001;
  for(let left=dt;left>0;left-=5){
   const t=Math.min(left,5)*.001;
   for(let j=0;j<3;j++){
    const goal=j?spring[j-1]:head[0];
    speed[j]+=((goal-spring[j])*freq*freq-2*drag*freq*speed[j])*t;
    spring[j]+=speed[j]*t;
   }
  }
  wind=cfg.wind*.0005*Math.sin(now*.002);
 }
 // 分離頸軸旋轉、五官透視、髮根跟隨與髮尾延遲，再以網格插值取樣。
 function turn(){
  buildMesh();
  if(debug||!cfg.turn)return;
  // 將水平、垂直合成角度限制在同一圓內，避免斜向時兩軸同時過量。
  const {nodes,d,H}=mesh,guard=cfg.guard*.01;
  const amount=Math.hypot(head[0]*cfg.yaw*.01,head[1]*cfg.pitch*.01);
  const power=Math.min(cfg.turn*.01,cfg.maxAngle/(35*Math.max(.01,amount)));
  const X=head[0]*power,Y=head[1]*power;
  const yaw=X*cfg.yaw*.01,pitch=Y*cfg.pitch*.01,roll=X*cfg.tilt*.00185;
  const cos=1-Math.cos(roll),sin=Math.sin(roll),follow=cfg.hairFollow*.01;
  let motion=0;
  for(const n of nodes){
   if(!n.weight&&!n.core)continue;
   const {x,y,u,face,weight,h,length}=n;
   const delay=spring[0]*(1-length)+spring[1]*length*(1-length)+spring[2]*length*length-head[0];
   const sway=h*power*(clamp(delay,-1,1)*cfg.swing*.0035+wind)*(.32+length)*follow;
   const rx=x-cfg.pivotX,ry=Math.min(y-cfg.pivotY,0);
   const blend=n.core*guard;
   const base=weight*(1-h*(1-follow)*.65)*(1-blend)+blend;
   const depth=face*cfg.perspective*.01*(1-.68*guard);
   const drift=sway*(1-blend);
   n.dx=K*(base*(rx*cos-ry*sin+d*.12*yaw)+d*(depth*(yaw*.177+u*yaw*yaw*.075)+drift));
   n.dy=K*(base*(rx*sin+ry*cos+d*.11*pitch)+d*(depth*pitch*.09+drift*u*.13));
   motion=Math.max(motion,Math.abs(n.dx),Math.abs(n.dy));
  }
  if(motion<.015)return;
  const raw=pen.getImageData(0,0,size,H),src=raw.data,out=pen.createImageData(size,H),dst=out.data;
  dst.set(src);
  // 每個格子共用四角位移。透明邊緣使用預乘色，避免黑框。
  for(let y=0;y<H;y++){
   const row=Math.floor(y/step)*(N+1),f=(y%step)/step;
   for(let col=0;col<N;col++){
    const k=row+col,a=nodes[k],b=nodes[k+1],c=nodes[k+N+1],e=nodes[k+N+2];
    if(!(a.weight+b.weight+c.weight+e.weight+a.core+b.core+c.core+e.core))continue;
    const dx=a.dx+(c.dx-a.dx)*f,dy=a.dy+(c.dy-a.dy)*f;
    const sx=(b.dx+(e.dx-b.dx)*f-dx)/step,sy=(b.dy+(e.dy-b.dy)*f-dy)/step;
    for(let j=0;j<step;j++){
     const x=col*step+j,U=clamp(x-dx-j*sx,0,size-1.001),V=clamp(y-dy-j*sy,0,H-1.001);
     const l=U|0,t=V|0,fx=U-l,fy=V-t,p=4*(t*size+l),r=p+4*size,q=4*(y*size+x);
     const A=(1-fx)*(1-fy)*src[p+3],B=fx*(1-fy)*src[p+7],C=(1-fx)*fy*src[r+3],D=fx*fy*src[r+7];
     const alpha=A+B+C+D;
     dst[q+3]=alpha;
     if(alpha)for(let channel=0;channel<3;channel++){
      dst[q+channel]=(A*src[p+channel]+B*src[p+channel+4]+C*src[r+channel]+D*src[r+channel+4])/alpha;
     }
    }
   }
  }
  pen.putImageData(out,0,0);
 }
 // 顯示髮絲權重與頸部軸心，只用於工作室校正。
 function guides(){
  ctx.drawImage(overlay,0,0,512,512);
  ctx.strokeStyle='#ed5d20';ctx.beginPath();
  ctx.arc(cfg.pivotX,cfg.pivotY,6,0,Math.PI*2);ctx.stroke();
  ctx.fillStyle='#ed5d20';ctx.fillRect(cfg.pivotX-2,cfg.pivotY-2,4,4);
 }
 // 每幀先畫表情，再疊加視線及呼吸。編輯定位時固定底圖。
 function draw(now){
  if(disposed)return;
  const dt=clamp(now-time,1,100);time=now;
  if(cfg.blink>0&&now>next){blink=now;next=now+1000*cfg.blink}
  const p=(now-blink)/205,b=p>=0&&p<=1?Math.sin(Math.PI*p):0;
  for(let i=0;i<2;i++){
   head[i]+=(target[i]-head[i])*(1-Math.exp(-dt/cfg.response));eyes[i]+=(target[i]-eyes[i])*(1-Math.exp(-dt/55));
  }
  physics(dt,now);
  shape=listen();const s=poses[shape],ease=1-Math.exp(-dt/43);
  height+=(s[1]*(manual?1:.38+.62*level)-height)*ease;width+=(s[0]-width)*ease;
  // 呼吸只需重繪最終變換，靜止時重用已生成的臉部像素。
  const {hair,cloth,...params}=cfg;
  const signature=JSON.stringify([params,debug,paintMode,showBase,b,wind.toFixed(3),...spring.map(x=>x.toFixed(3)),height.toFixed(3),width.toFixed(3),...head.map(x=>x.toFixed(3)),...eyes.map(x=>x.toFixed(3))]);
  dirty=signature!==previous||previousHair!==hair||previousCloth!==cloth;
  previous=signature;previousHair=hair;previousCloth=cloth;
  if(dirty){
  pen.clearRect(0,0,512,512);pen.drawImage(image,0,0,512,512);
  mouth();if(!debug)cfg.eyes.forEach(e=>{gazeLayer(e,b);eyelid(e,b)});turn();
  }
  ctx.resetTransform();ctx.clearRect(0,0,size,size);
  if(!debug){
   const breath=cfg.breath*.0001*Math.sin(now*.0016);
   ctx.translate(size*.5,size);ctx.scale(1,1+breath);ctx.translate(-size*.5,-size);
  }
  ctx.drawImage(layer,0,0);
  if(debug){
   ctx.scale(K,K);ctx.lineWidth=1.5;
   if(paintMode)guides();else if(!showBase)for(const e of [...cfg.eyes,cfg.mouth]){
    ctx.beginPath();ctx.ellipse(e.x,e.y,e.w||e.r,e.h||e.r*.46,(e.angle||0)*Math.PI/180,0,7);ctx.strokeStyle=e.r?'#e64075':'#009cbe';ctx.stroke();
    if(e.r){
     ctx.save();ctx.translate(e.x,e.y);ctx.rotate(e.angle*Math.PI/180);
     ctx.fillStyle='#c11c56';
     for(const side of [-1,1]){ctx.beginPath();ctx.arc(side*e.r,-e.smile,2.5,0,7);ctx.fill()}
     ctx.restore();
    }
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
  cleanPreview(on){showBase=on},
  edit(on,paint=false){debug=on;paintMode=paint;locked=false;center()},
  preview(x,y){locked=x!=null;look(x??0,y??0)},get playing(){return !!audio&&!audio.paused},get state(){return {head:[...head],hair:[...spring],eyes:[...eyes],shape,height}}};
}
