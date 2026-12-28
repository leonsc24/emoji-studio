import {FFmpeg} from '@ffmpeg/ffmpeg';
import {toBlobURL} from '@ffmpeg/util';
import {zipSync} from 'fflate';
import {traceTgs,previewTgs} from './tgs.js';
const $=id=>document.getElementById(id);
const files=[];let encoder=null, busy=false, cancelled=false, capture=null, coreAssets=null;
const supported=/\.(gif|mp4|mov|webm|webp|png|jpe?g)$/i;
const log=s=>{const el=$('log');el.textContent+= '\n'+s; if(el.textContent.length>18000)el.textContent=el.textContent.slice(-16000);el.scrollTop=el.scrollHeight;};
const status=s=>$('status').textContent=s;
const progress=n=>$('progress').style.width=Math.min(100,Math.max(0,n))+'%';
const kb=n=>(n/1024).toFixed(1)+' KB';
function removeOutput(f){f.vector=null;if(f.outputURL)URL.revokeObjectURL(f.outputURL);f.outputURL=null;f.bytes=null;f.detail='';}
function render(){
 $('count').textContent=files.length+' files';$('queue').replaceChildren();
 if(!files.length){let p=document.createElement('p');p.textContent='No animations selected.';$('queue').append(p);}
 files.forEach((f,i)=>{
  const row=document.createElement('div');row.className='item';
  const media=document.createElement(f.vector?'canvas':(f.outputURL&&!f.name?.endsWith('.tgs'))||/\.(mp4|mov|webm)$/i.test(f.file.name)?'video':'img');media.className='thumb';if(!busy){if(f.vector)previewTgs(media,f.vector);else media.src=f.outputURL||f.url;}
  if(media.tagName==='VIDEO'){media.muted=true;media.loop=true;media.autoplay=true;media.playsInline=true;media.preload='metadata';}
  const info=document.createElement('div'),name=document.createElement('div'),detail=document.createElement('div');name.className='filename';name.textContent=f.file.name;detail.className='small '+(f.bytes?'ok':f.error?'bad':'');detail.textContent=f.detail||kb(f.file.size)+' · Ready';info.append(name,detail);
  const actions=document.createElement('div');
  if(f.bytes){const a=document.createElement('a');a.className='button secondary';a.href=f.outputURL;a.download=f.name;a.textContent=f.name.endsWith('.tgs')?'TGS':'WEBM';actions.append(a);}
  const x=document.createElement('button');x.className='secondary';x.textContent='×';x.setAttribute('aria-label','Remove '+f.file.name);x.disabled=busy;x.onclick=()=>{removeOutput(f);URL.revokeObjectURL(f.url);files.splice(i,1);render();};actions.append(x);
  row.append(media,info,actions);$('queue').append(row);
 });
 $('run').disabled=busy||!files.length;$('clear').disabled=busy||!files.length;$('zip').disabled=busy||!files.some(f=>f.bytes);$('stop').disabled=!busy;$('files').disabled=busy;
 for(const id of ['format','fps','seconds','scale','margin','crop','trim'])$(id).disabled=busy;
}
function add(list){if(busy)return;for(const file of list){if(!supported.test(file.name)){log('[skip] Unsupported: '+file.name);continue;}if(file.size>50*1024*1024){log('[skip] 50 MB input limit: '+file.name);continue;}if(files.length>=150){log('[skip] Queue limit: 150 files');break;}files.push({file,url:URL.createObjectURL(file)});}render();}
$('drop').onclick=()=>{if(!busy)$('files').click();};$('drop').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('drop').click();}};
$('files').onchange=e=>{add(e.target.files);e.target.value='';};
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('over');};$('drop').ondragleave=()=>$('drop').classList.remove('over');$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');add(e.dataTransfer.files);};
$('clear').onclick=()=>{for(const f of files){removeOutput(f);URL.revokeObjectURL(f.url);}files.length=0;render();progress(0);status('Ready.');};
function resetEncoder(){if(encoder){try{encoder.terminate();}catch{}encoder=null;}capture=null;}
function errorText(e){return e instanceof Error?e.message:String(e?.message??e??'Unknown error');}
function fatal(e){return /memory access out of bounds|startsWith|RuntimeError|Aborted|unreachable|wasm trap|worker.*terminat/i.test(errorText(e));}
async function load(){
 if(encoder?.loaded)return encoder;
 status('Loading browser encoder…');log('[engine] Loading FFmpeg WebAssembly. No files are uploaded.');
 const ff=new FFmpeg();encoder=ff;
 ff.on('log',({message})=>{if(capture&&typeof message==='string'){capture.push(message);if(capture.length>500)capture.shift();}});
 const core='https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.13.0/dist/esm';
 try{
  if(!coreAssets){const coreURL=await toBlobURL(core+'/ffmpeg-core.js','text/javascript');try{const wasmURL=await toBlobURL(core+'/ffmpeg-core.wasm','application/wasm');coreAssets={coreURL,wasmURL};}catch(e){URL.revokeObjectURL(coreURL);throw e;}}
  if(cancelled)throw Error('Cancelled');
  await ff.load(coreAssets);
 }catch(e){if(encoder===ff)resetEncoder();throw e;}
 log('[engine] Ready. · v0.1.2 · FFmpeg WASM 0.13.0');return ff;
}
async function exec(ff,args){const lines=[];capture=lines;try{const code=await ff.exec(args);return {code,lines};}finally{capture=null;}}
async function del(ff,p){try{await ff.deleteFile(p);}catch{}}
async function probe(ff,p){
 const out='probe.json',lines=[];await del(ff,out);capture=lines;let code;
 try{
  code=await ff.ffprobe(['-v','error','-show_streams','-show_format','-of','json',p,'-o',out]);
  // Validate newly generated metadata, including compatibility with older probe status behavior.
  // Validate the newly generated metadata, not just the status code.
  let data;try{data=JSON.parse(await ff.readFile(out,'utf8'));}catch(e){throw Error('Could not inspect '+p+' (exit '+code+'): '+(lines.slice(-5).join(' ').slice(0,450)||e.message));}
  if(!Array.isArray(data.streams)||!data.format||!data.streams.some(s=>s.codec_type==='video'&&s.width>0&&s.height>0))throw Error('Invalid media metadata for '+p+' (exit '+code+')');
  if(code!==0&&code!==-1)throw Error('Media inspection failed (exit '+code+'): '+lines.slice(-5).join(' ').slice(0,450));
  return data;
 }finally{capture=null;await del(ff,out);}
}
function parseRate(value){const [n,d]=String(value||'').split('/').map(Number);return d>0&&n>0?n/d:0;}
function check(data,size){const v=data.streams.find(s=>s.codec_type==='video'),fps=parseRate(v?.avg_frame_rate)||parseRate(v?.r_frame_rate),dur=Number(data.format.duration);
 if(!v||v.codec_name!=='vp9'||v.width!==100||v.height!==100||!fps||fps>30.001||!Number.isFinite(dur)||dur>3||data.streams.some(s=>s.codec_type==='audio')||size>256000)throw Error('Output did not pass Telegram format checks');
 return {fps,dur};
}
function opts(){return {format:$('format').value,fps:Number($('fps').value),seconds:Number($('seconds').value),scale:$('scale').value,margin:Number($('margin').value),trim:$('trim').checked,crop:$('crop').value};}
function outputName(f,i,crop){return String(i+1).padStart(3,'0')+'-'+f.file.name.replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,80)+(crop==='full'?'':'-'+crop)+'.webm';}
async function convert(ff,f,o,i){
 const ext=f.file.name.split('.').pop().toLowerCase(),input='input.'+ext,out='output.webm';
 await ff.writeFile(input,new Uint8Array(await f.file.arrayBuffer()));
 try{
  const source=await probe(ff,input),v=source.streams.find(s=>s.codec_type==='video');if(!v)throw Error('No video stream');
  if(v.width*v.height>4096*4096)throw Error('Source resolution too large for mobile conversion');
  const still=['png','jpg','jpeg'].includes(ext);
  const duration=still?Math.min(1,o.seconds):o.seconds;
  const inputArgs=['-threads','1',...(still?['-loop','1','-framerate',String(o.fps)]:[]),...(ext==='gif'?['-ignore_loop','1']:[]),...(ext==='webm'&&['vp8','vp9'].includes(v.codec_name)?['-c:v',v.codec_name==='vp9'?'libvpx-vp9':'libvpx']:[]),'-i',input];
  let filters=['format=rgba'];let w=v.width,h=v.height;
  if(o.crop!=='full'){const half=Math.max(1,Math.floor(w/2));filters.push('crop='+half+':'+h+':'+(o.crop==='right'?w-half:0)+':0:exact=1');w=half;}
  if(o.trim){const scan=await exec(ff,[...inputArgs,'-t',String(duration),'-filter_threads','1','-vf',filters.concat(['alphaextract','cropdetect=limit=1:round=2:reset=0:skip=0']).join(','),'-an','-f','null','-']);
   const matches=scan.lines.join('\n').match(/crop=\d+:\d+:\d+:\d+/g);if(scan.code===0&&matches?.length){const boxes=matches.map(x=>x.slice(5).split(':').map(Number)).filter(([cw,ch,x,y])=>cw>0&&ch>0&&x>=0&&y>=0&&x+cw<=w&&y+ch<=h);if(boxes.length){const x=Math.max(0,Math.min(...boxes.map(b=>b[2]))-2),y=Math.max(0,Math.min(...boxes.map(b=>b[3]))-2),r=Math.min(w,Math.max(...boxes.map(b=>b[2]+b[0]))+2),b=Math.min(h,Math.max(...boxes.map(b=>b[3]+b[1]))+2);if(r>x&&b>y){filters.push('crop='+(r-x)+':'+(b-y)+':'+x+':'+y+':exact=1');log('[trim] '+w+'×'+h+' → '+(r-x)+'×'+(b-y));}}}else log('[trim] No reliable bounds; keeping source region.');}
  const side=100-o.margin*2;
  filters.push('fps='+o.fps,'scale='+side+':'+side+':force_original_aspect_ratio=decrease:force_divisible_by=2:flags='+o.scale,'setsar=1','pad=100:100:(ow-iw)/2:(oh-ih)/2:color=black@0','format=yuva420p');
  for(const crf of [23,32,40,48,55,63]){
   if(cancelled)throw Error('Cancelled');
   await del(ff,out);log('[encode] VP9 · quality '+crf);
   const res=await exec(ff,[...inputArgs,'-t',String(duration),'-map','0:v:0','-filter_threads','1','-vf',filters.join(','),'-an','-sn','-dn','-c:v','libvpx-vp9','-pix_fmt','yuva420p','-b:v','0','-crf',String(crf),'-deadline','good','-cpu-used','5','-threads','1','-row-mt','0','-lag-in-frames','0','-auto-alt-ref','0','-y',out]);
   if(res.code!==0)throw Error('Encoding failed: '+res.lines.slice(-4).join(' ').slice(0,400));
   const bytes=await ff.readFile(out);if(bytes.length>256000){log('[size] '+kb(bytes.length)+' exceeds limit; retrying.');continue;}
   const metadata=await probe(ff,out);const validated=check(metadata,bytes.length);
   f.bytes=bytes;f.name=outputName(f,i,o.crop);f.outputURL=URL.createObjectURL(new Blob([bytes],{type:'video/webm'}));f.detail='✓ '+kb(bytes.length)+' · '+validated.dur.toFixed(2)+'s · '+validated.fps.toFixed(0)+' FPS';return;
  }throw Error('Could not fit within 256 KB. Try shorter duration or lower FPS.');
 }finally{await del(ff,input);await del(ff,out);}
}
$('run').onclick=async()=>{
 if(busy)return;busy=true;cancelled=false;progress(0);render();const settings=opts();
 try{
  if(settings.format==='webm')await load();else log('[engine] Adaptive contour tracing · v0.3.0');
  for(let i=0;i<files.length&&!cancelled;i++){
   const f=files[i];removeOutput(f);f.error=false;f.detail='Converting…';status('Converting '+(i+1)+' / '+files.length);log('[file] '+f.file.name);render();
   for(let attempt=0;attempt<2&&!cancelled;attempt++){
    try{
     if(settings.format==='tgs'){const r=await traceTgs(f.file,settings,log,()=>cancelled);f.vector=r.json;f.bytes=r.bytes;f.name=outputName(f,i,settings.crop).replace(/\.webm$/,'.tgs');f.outputURL=URL.createObjectURL(new Blob([r.bytes],{type:'application/x-tgsticker'}));f.detail='✓ '+kb(r.bytes.length)+' · '+r.duration.toFixed(2)+'s · 60 FPS · '+r.w+'×'+r.h+' trace · '+r.json.layers.length+' timed layers';}else{const ff=await load();await convert(ff,f,attempt===0?settings:{...settings,trim:false},i);}
     f.error=false;log('[ok] '+f.name+' · '+f.detail);break;
    }catch(e){
     if(cancelled)break;
     const message=errorText(e);log('[error] '+message);
     if(settings.format==='webm'&&fatal(e)){
      resetEncoder();log('[recovery] Discarded crashed encoder.');
      if(attempt===0){log('[retry] Fresh encoder; skip optional crop scan.');continue;}
     }
     f.error=true;f.detail=message;break;
    }
   }
   if(cancelled){f.detail='Cancelled';break;}
   progress((i+1)/files.length*100);render();
  }
  status(cancelled?'Cancelled.':files.filter(f=>f.bytes).length+' / '+files.length+' files ready.');
 }catch(e){status(cancelled?'Cancelled.':'Encoder unavailable. Try again in Chrome.');log('[error] '+errorText(e));resetEncoder();}
 finally{busy=false;render();}
};
$('stop').onclick=()=>{cancelled=true;status('Cancelling…');resetEncoder();};
$('zip').onclick=()=>{const entries=Object.fromEntries(files.filter(f=>f.bytes).map(f=>[f.name,f.bytes]));const url=URL.createObjectURL(new Blob([zipSync(entries,{level:0})],{type:'application/zip'}));const a=document.createElement('a');a.href=url;a.download='telegram-emojis.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);};
render();
if('serviceWorker' in navigator&&import.meta.env.PROD)navigator.serviceWorker.register(new URL('./sw.js',location.href)).catch(()=>{});
