import {nativeDrawing} from './plan-dxf.mjs';

export async function readNativeSet(plans,{signal,onProgress,placements}={}){
  const revit=plans.some(p=>p.kind==='rvt'),label=revit?'Revit':'AutoCAD';
  if(plans.length>8||plans.reduce((sum,p)=>sum+p.file.size,0)>256*1024*1024)
    throw Error('Select up to 8 native drawings totaling at most 256 MB.');
  if(!/^https?:$/.test(globalThis.location?.protocol))throw Error('Open the hosted planner to use native '+label+' import.');
  if(typeof Worker==='undefined')throw Error('Use a current browser with worker support for '+label+' files.');
  signal?.throwIfAborted();
  const files=[];
  for(const {file,kind} of plans){
    signal?.throwIfAborted();
    files.push({name:file.name,kind,bytes:new Uint8Array(await file.arrayBuffer())});
  }
  signal?.throwIfAborted();
  const root=/\/(?:dist|share)\/(?:index\.html)?$/.test(location.pathname)?'../share/':'./share/';
  const url=new URL(root+'native/reader.mjs?v=4',location.href);
  const worker=new Worker(url,{type:'module',name:label+' plan reader'});
  let cancel,timer;
  try{
    const data=await new Promise((resolve,reject)=>{
      cancel=()=>reject(signal.reason||new DOMException('Cancelled','AbortError'));
      signal?.addEventListener('abort',cancel,{once:true});
      timer=setTimeout(()=>reject(Error('The '+label+' reader timed out. Select a smaller model with only the required exterior.')),Math.min(240000,120000+30000*(files.length-1)));
      worker.onerror=event=>{event.preventDefault();reject(Error('The '+label+' reader stopped. Check your connection, available memory and file version.'));};
      worker.onmessage=({data})=>{
        if(data.message)onProgress?.(data.message);
        else if(data.error)reject(Error(data.error));
        else resolve(data.result);
      };
      worker.postMessage({files,placements},files.map(f=>f.bytes.buffer));
    });
    signal?.throwIfAborted();
    return data.map(({packet,name,kind})=>({file:{name},kind,doc:nativeDrawing(packet,kind)}));
  }finally{
    clearTimeout(timer);signal?.removeEventListener('abort',cancel);worker.terminate();
  }
}
