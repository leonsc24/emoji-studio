import {gzipSync,strToU8} from 'fflate';
const k=v=>({a:0,k:v}), rd=v=>Math.round(v*1000)/1000;
const tr=(p,a,s)=>({p:k(p),a:k(a),s:k(s),r:k(0),o:k(100)});
const gt=()=>({ty:'tr',...tr([0,0],[0,0],[100,100]),sk:k(0),sa:k(0)});
function equal(a,b){if(!a||a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true;}
// Adaptive median-cut palette. Preserve rare saturated/dark detail as well as large regions.
function quantize(data,limit){
 const hist=new Map();
 for(let i=0;i<data.length;i+=4){if(data[i+3]<16)continue;const key=(data[i]>>3)*1024+(data[i+1]>>3)*32+(data[i+2]>>3);let h=hist.get(key);if(!h)hist.set(key,h=[0,0,0,0]);h[0]+=data[i];h[1]+=data[i+1];h[2]+=data[i+2];h[3]++;}
 const pts=Array.from(hist,([key,p])=>({key,c:p.slice(0,3).map(v=>v/p[3]),n:p[3]}));
 function stats(p){const lo=[255,255,255],hi=[0,0,0];let n=0;for(const v of p){n+=Math.sqrt(v.n);for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],v.c[j]);hi[j]=Math.max(hi[j],v.c[j]);}}const ranges=hi.map((v,j)=>v-lo[j]),axis=ranges.indexOf(Math.max(...ranges));return {p,axis,score:p.length>1?ranges[axis]*Math.sqrt(n):0};}
 let boxes=pts.length?[stats(pts)]:[];
 while(boxes.length<limit){boxes.sort((a,b)=>b.score-a.score);const b=boxes.shift();if(!b||b.score===0){if(b)boxes.unshift(b);break;}b.p.sort((a,c)=>a.c[b.axis]-c.c[b.axis]);const sum=b.p.reduce((s,v)=>s+Math.sqrt(v.n),0);let m=0,i=0;for(;i<b.p.length-1;i++){m+=Math.sqrt(b.p[i].n);if(m>=sum/2)break;}i=Math.min(b.p.length-1,i+1);boxes.push(stats(b.p.slice(0,i)),stats(b.p.slice(i)));}
 const pal=boxes.map(b=>{const n=b.p.reduce((s,v)=>s+Math.sqrt(v.n),0);return [0,1,2].map(j=>Math.round(b.p.reduce((s,v)=>s+v.c[j]*Math.sqrt(v.n),0)/n));});
 const lut=new Map();for(const p of pts){let best=Infinity,ix=0;for(let j=0;j<pal.length;j++){const c=pal[j],d=2*(c[0]-p.c[0])**2+3*(c[1]-p.c[1])**2+(c[2]-p.c[2])**2;if(d<best){best=d;ix=j;}}lut.set(p.key,ix);}
 const ids=new Int32Array(data.length/4);ids.fill(-1);
 for(let j=0;j<ids.length;j++){const i=j*4;if(data[i+3]<16)continue;const p=lut.get((data[i]>>3)*1024+(data[i+1]>>3)*32+(data[i+2]>>3));const a=Math.max(1,Math.round(data[i+3]/85));ids[j]=p*3+a-1;}
 const colors=pal.flatMap(c=>[85,170,255].map(a=>[...c,a]));return {ids,colors};
}
// Directed unit edges keep the colored area on the right. Opposite winding for holes.
function boundaries(ids,w,h){
 const stride=w+1,sets=new Map(),at=(x,y)=>x<0||y<0||x>=w||y>=h?-1:ids[y*w+x];
 function edge(c,x,y,d){let m=sets.get(c);if(!m)sets.set(c,m=new Map());const v=y*stride+x;m.set(v,(m.get(v)||0)|(1<<d));}
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const c=at(x,y);if(c<0)continue;
 if(at(x,y-1)!==c)edge(c,x,y,0);if(at(x+1,y)!==c)edge(c,x+1,y,1);if(at(x,y+1)!==c)edge(c,x+1,y+1,2);if(at(x-1,y)!==c)edge(c,x,y+1,3);}
 const delta=[1,stride,-1,-stride],out=new Map();
 for(const [c,m] of sets){const loops=[];while(m.size){const start=m.keys().next().value;let v=start,d=[0,1,2,3].find(i=>m.get(v)&(1<<i));const p=[];let steps=0;
 do{if(++steps>4*w*h+4)throw Error('Open or invalid vector contour');p.push([v%stride,Math.floor(v/stride)]);const mask=m.get(v)&~(1<<d);if(mask)m.set(v,mask);else m.delete(v);v+=delta[d];if(v===start)break;const next=m.get(v)||0;d=[(d+1)%4,d,(d+3)%4,(d+2)%4].find(i=>next&(1<<i));if(d===undefined)throw Error('Broken vector contour');}while(true);
 const corners=p.filter((b,i)=>{const a=p[(i+p.length-1)%p.length],c=p[(i+1)%p.length];return (b[0]-a[0])*(c[1]-b[1])!==(b[1]-a[1])*(c[0]-b[0]);});if(corners.length>=3)loops.push(corners);}
 out.set(c,loops);}return out;
}
function path(v){const z=v.map(()=>[0,0]);return {ty:'sh',d:1,ks:k({i:z,o:z,v,c:true})};}
function fill(c){return {ty:'fl',c:k(c.slice(0,3).map(v=>rd(v/255)).concat(1)),o:k(rd(c[3]*100/255)),r:1};}
function contours(data,w,h,palette){
 const {ids,colors}=quantize(data,palette),loops=boundaries(ids,w,h);let count=0,vertices=0;
 const groups=[];for(const [c,ps] of loops){if(!ps.length)continue;count+=ps.length;vertices+=ps.reduce((n,p)=>n+p.length,0);groups.push({ty:'gr',it:[...ps.map(path),fill(colors[c]),gt()]});}
 return {groups,count,vertices,ids,colors,loops};
}
// Exact rectangles are useful for small, genuinely pixel-art sprites.
function rectangles(data,w,h,bits=8){
 const colors=new Map(),levels=(1<<bits)-1,q=v=>Math.round(Math.round(v*levels/255)*255/levels);
 const key=i=>data[i+3]<16?-1:((q(data[i])*16777216+q(data[i+1])*65536+q(data[i+2])*256+Math.max(1,Math.round(data[i+3]/17))*17)>>>0);
 let active=new Map(),count=0;
 function finish(r){if(!colors.has(r.c))colors.set(r.c,[]);colors.get(r.c).push(r);count++;}
 for(let y=0;y<h;y++){const next=new Map();for(let x=0;x<w;){const c=key((y*w+x)*4);let e=x+1;while(e<w&&key((y*w+e)*4)===c)e++;if(c!==-1){const id=x+':'+e+':'+c,r=active.get(id)||{x,y,w:e-x,h:0,c};r.h++;next.set(id,r);}x=e;}for(const [id,r] of active)if(!next.has(id))finish(r);active=next;}for(const r of active.values())finish(r);
 return {count,vertices:count*4,groups:Array.from(colors,([c,rs])=>({ty:'gr',it:[...rs.map(r=>({ty:'rc',d:1,p:k([r.x+r.w/2,r.y+r.h/2]),s:k([r.w,r.h]),r:k(0)})),fill([c>>>24,(c>>>16)&255,(c>>>8)&255,c&255]),gt()]}))};
}
function sample(data,w,h,nw,nh){if(w===nw&&h===nh)return data;const out=new Uint8ClampedArray(nw*nh*4);for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){const i=(Math.min(h-1,Math.floor((y+.5)*h/nh))*w+Math.min(w-1,Math.floor((x+.5)*w/nw)))*4;out.set(data.subarray(i,i+4),(y*nw+x)*4);}return out;}
function coalesce(frames){const out=[];for(const f of frames){if(f.end<=f.start)continue;if(out.length&&equal(out.at(-1).data,f.data))out.at(-1).end=f.end;else out.push({...f});}return out;}
function temporal(frames,n){if(frames.length<=n)return frames;const op=frames.at(-1).end;let out=[];for(let i=0;i<n;i++){const start=Math.round(i*op/n),end=Math.round((i+1)*op/n);if(end<=start)continue;const probe=Math.floor((start+end-1)/2);const f=frames.find(x=>x.end>probe)||frames.at(-1);out.push({start,end,data:f.data});}out=coalesce(out);if(out.length===1&&frames.length>1){const j=frames.findIndex(f=>!equal(f.data,frames[0].data));if(j>0){const split=Math.max(1,Math.min(op-1,frames[j].start));out=[{...frames[0],start:0,end:split},{...frames[j],start:split,end:op}];}}return out;}
function crop(frames,w,h,trim){if(!trim)return {frames,w,h};let x0=w,y0=h,x1=-1,y1=-1;for(const f of frames)for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(f.data[(y*w+x)*4+3]>=16){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}if(x1<0)throw Error('No visible artwork.');const nw=x1-x0+1,nh=y1-y0+1;if(nw===w&&nh===h)return {frames,w,h};return {w:nw,h:nh,frames:frames.map(f=>{const data=new Uint8ClampedArray(nw*nh*4);for(let y=0;y<nh;y++)data.set(f.data.subarray(((y+y0)*w+x0)*4,((y+y0)*w+x0+nw)*4),y*nw*4);return {...f,data};})};}
function buildJson(frames,w,h,margin,palette,mode){
 let count=0,vertices=0;const layers=[],scale=rd(100*(512-2*margin)/Math.max(w,h));let previous='';
 for(const f of frames){if(f.end<=f.start)continue;const r=mode==='rect'?rectangles(f.data,w,h,palette):contours(f.data,w,h,palette);const signature=JSON.stringify(r.groups);
 if(layers.length&&signature===previous){layers.at(-1).op=f.end;continue;}previous=signature;count+=r.count;vertices+=r.vertices;if(count>5000||vertices>48000)return null;
 layers.push({ddd:0,ind:layers.length+1,ty:4,nm:'Frame '+(layers.length+1),sr:1,ks:tr([256,256,0],[w/2,h/2,0],[scale,scale,100]),ao:0,shapes:r.groups,ip:f.start,op:f.end,st:0,bm:0});}
 const op=frames.at(-1)?.end;if(!layers.length||!op||op>180)throw Error('Invalid timeline.');
 return {json:{tgs:1,v:'5.7.4',fr:60,ip:0,op,w:512,h:512,ddd:0,assets:[],layers},count,vertices};
}
// Draw the exported shape data, not the original GIF. This is a subset preview, not rlottie.
function drawLayer(ctx,layer){ctx.save();const {p,a,s}=layer.ks;ctx.translate(p.k[0],p.k[1]);ctx.scale(s.k[0]/100,s.k[1]/100);ctx.translate(-a.k[0],-a.k[1]);for(const g of layer.shapes){const fl=g.it.find(s=>s.ty==='fl');if(!fl)continue;const c=fl.c.k;ctx.fillStyle='rgba('+c.slice(0,3).map(v=>Math.round(v*255)).join(',')+','+fl.o.k/100+')';ctx.beginPath();for(const sh of g.it){if(sh.ty==='rc'){const [x,y]=sh.p.k,[w,h]=sh.s.k;ctx.rect(x-w/2,y-h/2,w,h);}else if(sh.ty==='sh'){const v=sh.ks.k.v;if(!v.length)continue;ctx.moveTo(...v[0]);for(let j=1;j<v.length;j++)ctx.lineTo(...v[j]);ctx.closePath();}}ctx.fill('nonzero');}ctx.restore();}
function renderFrame(canvas,json,t){const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.clearRect(0,0,canvas.width,canvas.height);ctx.save();ctx.scale(canvas.width/512,canvas.height/512);for(const l of json.layers)if(t>=l.ip&&t<l.op)drawLayer(ctx,l);ctx.restore();return ctx;}
function validate(json,moving){
 if(json.tgs!==1||json.w!==512||json.h!==512||json.fr!==60||json.ip!==0||json.op<1||json.op>180||!json.layers.length)throw Error('Invalid TGS metadata');
 let end=0;for(const l of json.layers){if(l.ip!==end||l.op<=l.ip||l.ty!==4)throw Error('Invalid frame intervals');end=l.op;}if(end!==json.op)throw Error('Incomplete animation timeline');
 if(typeof document!=='undefined'){const canvas=document.createElement('canvas');canvas.width=canvas.height=96;let first=null,changed=false,visible=false;
 for(const l of json.layers){const ctx=renderFrame(canvas,json,l.ip),a=ctx.getImageData(0,0,96,96).data;if(a.some((x,i)=>i%4===3&&x>16))visible=true;if(!first)first=a;else if(!equal(first,a))changed=true;}
 if(!visible)throw Error('Export is empty');if(moving&&!changed)throw Error('Export lost all visible motion');}
 else if(moving&&json.layers.length<2)throw Error('Export lost all motion');
}

export function makeTgs(frames,w,h,margin,palette=24,mode='contour'){
 const r=buildJson(frames,w,h,margin,palette,mode);if(!r)return null;const raw=JSON.stringify(r.json);
 // Guard against huge decompressed animations, not just compressed file size.
 if(raw.length>900000)return null;
 return {...r,bytes:gzipSync(strToU8(raw),{level:9})};
}
async function decode(file,o,cancel){
 const ext=file.name.split('.').pop().toLowerCase(),type={gif:'image/gif',webp:'image/webp',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg'}[ext];
 if(!type)throw Error('TGS tracing accepts GIF, WEBP, PNG and JPEG images.');
 if(typeof ImageDecoder==='undefined'||!await ImageDecoder.isTypeSupported(type))throw Error('Image decoding requires current Chrome.');
 const decoder=new ImageDecoder({type,data:await file.arrayBuffer(),preferAnimation:true}),frames=[];let w,h,elapsed=0;
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true}),limit=Math.max(1,Math.min(180,Math.floor(o.seconds*60)));
 try{await decoder.tracks.ready;const track=decoder.tracks.selectedTrack;if(!track||!track.frameCount)throw Error('No image frames.');
 for(let i=0;i<track.frameCount&&Math.round(elapsed*60)<limit;i++){
 if(cancel())throw Error('Cancelled');const {image}=await decoder.decode({frameIndex:i,completeFramesOnly:true});
 try{const sw=image.displayWidth,sh=image.displayHeight;if(sw*sh>4096*4096)throw Error('Source dimensions too large.');
 const region=o.crop==='full'?sw:Math.max(1,Math.floor(sw/2)),sx=o.crop==='right'?sw-region:0;
 if(!w){const s=Math.min(1,256/Math.max(region,sh));w=Math.max(1,Math.round(region*s));h=Math.max(1,Math.round(sh*s));canvas.width=w;canvas.height=h;}
 ctx.imageSmoothingEnabled=o.scale!=='neighbor';ctx.clearRect(0,0,w,h);ctx.drawImage(image,sx,0,region,sh,0,0,w,h);
 const start=Math.round(elapsed*60);elapsed+=track.frameCount===1?Math.min(1,o.seconds):Math.max(.01,(image.duration||100000)/1e6);
 const end=Math.min(limit,Math.round(elapsed*60));if(end>start)frames.push({start,end,data:ctx.getImageData(0,0,w,h).data});
 }finally{image.close();}}
 }finally{decoder.close();}
 if(!frames.length)throw Error('No frames decoded.');return crop(coalesce(frames),w,h,o.trim);
}
export async function traceTgs(file,o,log,cancel){
 const {frames,w,h}=await decode(file,o,cancel),moving=frames.length>1,cap=Math.max(w,h),margin=Math.round(o.margin*5.12);
 log('[vector] '+frames.length+' distinct timed frames · '+w+'×'+h+' source');
 const sizes=[...new Set([cap,192,160,128,112,96,80,64].filter(n=>n<=cap))];
 const frameLimits=[...new Set([frames.length,24,16,12,8,6,4].filter(n=>n<=frames.length))];
 async function attempt(fs,nw,nh,mode,palette){if(cancel())throw Error('Cancelled');await new Promise(r=>setTimeout(r,0));const result=makeTgs(fs,nw,nh,margin,palette,mode);if(!result||result.bytes.length>64000)return null;
 try{validate(result.json,moving);}catch(e){log('[reject] '+e.message);return null;}
 log('[verified locally] '+nw+'×'+nh+' · '+result.json.layers.length+' timed layers · '+mode+' · '+(result.bytes.length/1024).toFixed(1)+' KB');
 return {...result,w:nw,h:nh,bits:palette,duration:result.json.op/60};}
 // Preserve exact pixel art when it fits. Otherwise spend the budget on spatial detail.
 if(cap<=128&&frames.length<=12){const r=await attempt(frames,w,h,'rect',8);if(r)return r;}
 for(const size of sizes){const nw=Math.max(1,Math.round(w*size/cap)),nh=Math.max(1,Math.round(h*size/cap)),base=coalesce(frames.map(f=>({...f,data:sample(f.data,w,h,nw,nh)})));
 for(const n of frameLimits){const fs=temporal(base,n);for(const p of [32,24,16,12]){const r=await attempt(fs,nw,nh,'contour',p);if(r)return r;}}
 log('[vector] '+nw+'×'+nh+' exceeds budget; trying next spatial resolution');}
 throw Error('Cannot preserve recognizable detail and motion under the TGS limit. Try a shorter clip or WEBM.');
}
export function previewTgs(canvas,json){canvas.width=canvas.height=96;const start=performance.now();function tick(now){if(!canvas.isConnected)return;renderFrame(canvas,json,Math.floor((now-start)*.06)%json.op);requestAnimationFrame(tick);}requestAnimationFrame(tick);}
