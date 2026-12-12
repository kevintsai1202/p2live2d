// 對等比置中的單人圖做多尺度深色瞳孔搜尋。臉部和眼睛以成對幾何關係篩選。
function locate(pic){
 const n=512,buf=document.createElement('canvas');buf.width=buf.height=n;
 const c=buf.getContext('2d');c.fillStyle='white';c.fillRect(0,0,n,n);c.drawImage(pic,0,0,n,n);
 const rgba=c.getImageData(0,0,n,n).data,gray=new Float32Array(n*n),sum=new Float64Array(513*513);
 for(let y=0;y<n;y++){
  let row=0;
  for(let x=0;x<n;x++){
   const i=y*n+x;gray[i]=.28*rgba[i*4]+.6*rgba[i*4+1]+.12*rgba[i*4+2];
   row+=gray[i];sum[(y+1)*513+x+1]=row+sum[y*513+x+1];
  }
 }
 // 積分圖讓每次比較亮度只需四次取樣。
 function avg(x,y,w,h){
  const a=Math.max(0,Math.round(x-w)),b=Math.max(0,Math.round(y-h)),u=Math.min(n,Math.round(x+w)),v=Math.min(n,Math.round(y+h));
  return (sum[513*v+u]-sum[513*b+u]-sum[513*v+a]+sum[513*b+a])/((u-a)*(v-b));
 }
 const points=[];
 for(const r of [4,6,8,10,13,16,20,24,29]){
  const step=Math.max(1,Math.round(r*.21));
  for(let y=65;y<355;y+=step)for(let x=80;x<433;x+=step){
   const mid=avg(x,y,r*.72,r*.68);if(mid>128)continue;
   const l=avg(x-1.42*r,y,.37*r,.51*r),rr=avg(x+1.42*r,y,.37*r,.51*r);
   const below=avg(x,y+r*1.53,r*.86,r*.38);
   const s=(.4*Math.min(l,rr)+.23*(l+rr)+.14*below-mid)*Math.pow(r,.25);
   if(s>65)points.push({x,y,r,s});
  }
 }
 points.sort((a,b)=>b.s-a.s);
 const peaks=[];
 for(const a of points){
  if(!peaks.some(p=>Math.hypot(p.x-a.x,p.y-a.y)<Math.max(p.r,a.r)*.82))peaks.push(a);
  if(peaks.length>=180)break;
 }
 let best=0,L,R;
 for(const a of peaks)for(const b of peaks){
  const d=b.x-a.x,r=(a.r+b.r)/2;
  if(d<32||d>206||Math.abs(a.y-b.y)>.18*d||d/r<4||d/r>17)continue;
  const score=(Math.min(a.s,b.s)*.7+(a.s+b.s)*.15)*Math.exp(-Math.abs(a.y-b.y)/d*3-Math.abs(a.r-b.r)/r*.45-Math.abs(a.x+b.x-512)/410-Math.abs(d/r-7)*.022);
  if(score>best){L=a;R=b;best=score}
 }
 if(!L){L={x:201,y:214,r:15};R={x:311,y:214,r:15}}
 const glasses=lenses(gray,avg);
 if(glasses){
  [L,R]=glasses.map(g=>{
   let peak=-Infinity,pt;
   for(let y=Math.round(g.y-g.h*.28);y<=g.y+g.h*.09;y++)for(let x=Math.round(g.x-g.w*.17);x<=g.x+g.w*.17;x++){
    const r=g.w*.12,v=avg(x,y,r,r);
    const s=avg(x,y,g.w*.3,g.h*.22)-v-.7*Math.abs(x-g.x);
    if(s>peak){peak=s;pt={x,y,r}}
   }
   return pt;
  });
 }

 const d=R.x-L.x,mid=(L.x+R.x)/2,ey=(L.y+R.y)/2;
 const big=!glasses&&(L.r+R.r)/2>d*.165;
 // 比較瞳孔正上方的亮度；深色眼框與鼻吻特徵都要包含在搜尋範圍。
 const muzzle=!glasses&&!big&&avg(mid,ey+.5*d,d*.14,d*.079)<83&&avg(mid,ey+.28*d,d*.12,3)>85;
 // 以兩側眼距決定搜尋範圍，量測水平暗線和上下唇的明暗差。
 let mouth={x:mid,y:ey+.8*d,r:d*.32,smile:0,score:0};
 for(let y=Math.floor(ey+(big?.20:.285)*d);y<Math.min(498,ey+(big?.61:1.14)*d);y++){
  for(const len of [.12,.18,.24,.32,.42,.51])for(const bend of [-.10,0,.06,.13,.21]){
   const r=d*len;if(big&&len>.32)continue;
   let val=0;
   for(let i=-8;i<=8;i++){
    const u=i/8,xx=mid+u*r,yy=y-bend*r*u*u,k=Math.max(.65,.009*d),delta=Math.max(2,.042*d);
    const v=avg(xx,yy,r/13+.5,k);
    const top=avg(xx,yy-delta,r/13+.5,k),bottom=avg(xx,yy+delta,r/13+.5,k);
    val+=Math.min(115,.5*(top+bottom)-v);
   }
     const under=avg(mid,y+d*.1,r*.75,d*.048);
   const over=avg(mid,y-d*.1,r*.75,d*.048);
   const score=val*Math.pow(len,.55)*Math.exp(-1.45*Math.abs((y-ey)/d-.81))*(under<95?.42:1)*(over<90?.6:1);
   if(score>mouth.score)mouth={x:mid,y,r,smile:bend*r,score};
  }
 }
 // 推估眼皮遮蓋尺寸和臉部活動範圍。
 const eyes=[L,R].map((a,i)=>{
  const sign=i?1:-1;
  let x=a.x,y=a.y,w=d*.275,h=d*.18;
  if(glasses){
    const g=glasses[i];x=.6*a.x+.4*g.x;y+=g.h*.045;w=g.w*.38;h=g.h*.259;
  }else if(big){
    x+=sign*d*.032;y=ey-d*.015;w=d*.254;h=d*.216;
  }else if(muzzle){
    x+=sign*d*.018;y=ey-d*.145;w=d*.31;h=d*.29;
  }else{
    x+=sign*d*.035;
    // 由瞳孔周圍深色垂直範圍抓上下眼瞼。
    let top=0,bot=0;
    while(top<d*.31&&avg(a.x,a.y-top,a.r*.55,1)<125)top++;
    while(bot<d*.23&&avg(a.x,a.y+bot,a.r*.55,1)<125)bot++;
    h=Math.max(h,(top+bot)*.55);y+=(bot-top)/2;
  }
  return {x,y,w,h};
 });
 const chin=Math.min(490,mouth.y+Math.max(d*.45,(mouth.y-ey)*.62));
 return {big,muzzle,glasses,eyes,mouth,chin,confidence:Math.round(best),turn:60,gaze:65,blink:4,breath:40,opening:75,follow:true,remove:false};
}
// 以深色鏡框圍住的兩個亮區尋找鏡片，避免把髮絲、鬍鬚當眼睛。
function lenses(gray,avg){
 const seen=new Uint8Array(gray.length),pool=[];
 for(let start=0;start<gray.length;start++){
  if(seen[start]||gray[start]<72)continue;
  const q=[start];seen[start]=1;
  let x0=512,x1=0,y0=512,y1=0;
  for(let k=0;k<q.length;k++){
   const i=q[k],x=i%512,y=i>>9;
   x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);
   for(const j of [i-1,i+1,i-512,i+512])if(!seen[j]&&gray[j]>=72){seen[j]=1;q.push(j)}
  }
  const w=x1-x0,h=y1-y0,x=(x0+x1)/2,y=(y0+y1)/2;
  if(w>=24&&w<112&&h>=18&&h/w>.43&&h/w<1.08&&y>70&&y<315&&q.length>w*h*.38)pool.push({x,y,w,h});
 }
 for(const a of pool)for(const b of pool){
  const d=b.x-a.x;
  if(Math.abs(a.y-b.y)>a.h*.2||d<a.w*1.1||d>a.w*1.85||Math.abs(1-a.w/b.w)>.21||Math.abs(a.x+b.x-512)>130)continue;
  if(avg((a.x+b.x)/2,a.y-a.h*.33,d*.07,2)>115)continue;
  return [a,b];
 }
}
