import {gzipSync,strToU8} from 'fflate';
const k=v=>({a:0,k:v}), rd=v=>Math.round(v*1000)/1000;
const tr=(p,a,s)=>({p:k(p),a:k(a),s:k(s),r:k(0),o:k(100)});
const gt={ty:'tr',...tr([0,0],[0,0],[100,100]),sk:k(0),sa:k(0)};
function shapes(data,w,h,bits){
 const colors=new Map(),levels=(1<<bits)-1,q=v=>Math.round(Math.round(v*levels/255)*255/levels);
 const key=i=>data[i+3]<16?-1:((q(data[i])*16777216+q(data[i+1])*65536+q(data[i+2])*256+Math.max(1,Math.round(data[i+3]/17))*17)>>>0);
 let active=new Map(),count=0;
 function finish(r){if(!colors.has(r.c))colors.set(r.c,[]);colors.get(r.c).push(r);count++;}
 for(let y=0;y<h;y++){const next=new Map();for(let x=0;x<w;){const c=key((y*w+x)*4);let e=x+1;while(e<w&&key((y*w+e)*4)===c)e++;
 if(c!==-1){const id=x+':'+e+':'+c,r=active.get(id)||{x,y,w:e-x,h:0,c};r.h++;next.set(id,r);}x=e;}
 for(const [id,r] of active)if(!next.has(id))finish(r);active=next;}
 for(const r of active.values())finish(r);
 return {count,groups:Array.from(colors,([c,rs])=>({ty:'gr',it:[...rs.map(r=>({ty:'rc',d:1,p:k([r.x+r.w/2,r.y+r.h/2]),s:k([r.w,r.h]),r:k(0)})),{ty:'fl',c:k([rd((c>>>24)/255),rd(((c>>>16)&255)/255),rd(((c>>>8)&255)/255),1]),o:k(rd((c&255)*100/255)),r:1},gt]}))};
}
function equal(a,b){if(!a||a.length!==b.length)return false;for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;return true;}
function sample(data,w,h,nw,nh){if(w===nw&&h===nh)return data;const out=new Uint8ClampedArray(nw*nh*4);for(let y=0;y<nh;y++)for(let x=0;x<nw;x++){const i=(Math.min(h-1,Math.floor((y+.5)*h/nh))*w+Math.min(w-1,Math.floor((x+.5)*w/nw)))*4;out.set(data.subarray(i,i+4),(y*nw+x)*4);}return out;}
function crop(frames,w,h,trim){if(!trim)return {frames,w,h};let x0=w,y0=h,x1=-1,y1=-1;for(const f of frames)for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(f.data[(y*w+x)*4+3]>=16){x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}
 if(x1<0)throw Error('No visible artwork.');const nw=x1-x0+1,nh=y1-y0+1;if(nw===w&&nh===h)return {frames,w,h};
 return {w:nw,h:nh,frames:frames.map(f=>{const data=new Uint8ClampedArray(nw*nh*4);for(let y=0;y<nh;y++)data.set(f.data.subarray(((y+y0)*w+x0)*4,((y+y0)*w+x0+nw)*4),y*nw*4);return {...f,data};})};}
export function makeTgs(frames,w,h,margin,bits){let prev=null,count=0;const layers=[],scale=rd(100*(512-2*margin)/Math.max(w,h));
 for(const f of frames){if(f.end<=f.start)continue;if(equal(prev,f.data)&&layers.length){layers[layers.length-1].op=f.end;continue;}prev=f.data;
 const {count:n,groups}=shapes(f.data,w,h,bits);count+=n;if(count>24000)return null;
 layers.push({ddd:0,ind:layers.length+1,ty:4,sr:1,ks:tr([256,256,0],[w/2,h/2,0],[scale,scale,100]),ao:0,shapes:groups,ip:f.start,op:f.end,st:0,bm:0});}
 const op=frames.at(-1)?.end;if(!layers.length||!op||op>180)throw Error('Invalid timeline.');
 const json={v:'5.7.4',tgs:1,fr:60,ip:0,op,w:512,h:512,ddd:0,assets:[],layers};
 const bytes=gzipSync(strToU8(JSON.stringify(json)),{level:9});return {bytes,json,count};}
async function decode(file,o,cancel){
 if(!/\.gif$/i.test(file.name))throw Error('TGS tracing accepts animated GIFs. Choose WEBM for other media.');
 if(typeof ImageDecoder==='undefined'||!await ImageDecoder.isTypeSupported('image/gif'))throw Error('GIF frame decoding requires a current Chromium browser (Chrome on Android).');
 const decoder=new ImageDecoder({type:'image/gif',data:await file.arrayBuffer(),preferAnimation:true});
 const frames=[];let w,h,elapsed=0;const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true}),limit=Math.min(180,Math.floor(o.seconds*60));
 try{await decoder.tracks.ready;const track=decoder.tracks.selectedTrack;if(!track||track.frameCount<2)throw Error('No animated GIF frames.');
 for(let i=0;i<track.frameCount&&Math.round(elapsed*60)<limit;i++){
 if(cancel())throw Error('Cancelled');const {image}=await decoder.decode({frameIndex:i,completeFramesOnly:true});
 try{const sw=image.displayWidth,sh=image.displayHeight;if(sw*sh>4096*4096)throw Error('Source dimensions too large.');
 const region=o.crop==='full'?sw:Math.max(1,Math.floor(sw/2)),sx=o.crop==='right'?sw-region:0;
 if(!w){const s=Math.min(1,128/Math.max(region,sh));w=Math.max(1,Math.round(region*s));h=Math.max(1,Math.round(sh*s));canvas.width=w;canvas.height=h;}
 ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,w,h);ctx.drawImage(image,sx,0,region,sh,0,0,w,h);
 const start=Math.round(elapsed*60);elapsed+=Math.max(.01,(image.duration||100000)/1e6);const end=Math.min(limit,Math.round(elapsed*60));if(end>start)frames.push({start,end,data:ctx.getImageData(0,0,w,h).data});
 }finally{image.close();}}
 }finally{decoder.close();}
 if(!frames.length)throw Error('No frames decoded.');return crop(frames,w,h,o.trim);}
export async function traceTgs(file,o,log,cancel){
 const {frames,w,h}=await decode(file,o,cancel);log('[vector] '+frames.length+' timed frames · '+w+'×'+h+' source trace');
 const cap=Math.max(w,h),sizes=[...new Set([cap,96,80,64,48,40,32,24].filter(n=>n<=cap))];
 for(const size of sizes){const nw=Math.max(1,Math.round(w*size/cap)),nh=Math.max(1,Math.round(h*size/cap)),fs=frames.map(f=>({...f,data:sample(f.data,w,h,nw,nh)}));
 for(const bits of [8,5,3]){if(cancel())throw Error('Cancelled');await new Promise(r=>setTimeout(r,0));const result=makeTgs(fs,nw,nh,Math.round(o.margin*5.12),bits);if(!result){log('[vector] '+nw+'×'+nh+' · too many shapes');continue;}
 log('[vector] '+nw+'×'+nh+' · '+bits+'-bit/channel · '+(result.bytes.length/1024).toFixed(1)+' KB');
 if(result.bytes.length<=64000)return {...result,w:nw,h:nh,bits,duration:result.json.op/60};
 }}
 throw Error('Animation too complex for 64 KB TGS. Try a shorter clip or WEBM.');}
