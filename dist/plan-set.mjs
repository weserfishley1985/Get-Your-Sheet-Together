import {plannerFileKind} from './file-import.mjs';
import {readPlanPdf} from './plan-reader.mjs';
import {readNativeSet} from './native-reader.mjs';
import {readPlanDxf} from './plan-dxf.mjs';
import {openTiff} from './plan-tiff.mjs';
import {unpackPlans} from './plan-archive.mjs';

const containers=new Set(['zip','gzip','zlib']);
const budget=64*1024*1024;
const kindOf=async file=>plannerFileKind(new Uint8Array(await file.slice(0,1024).arrayBuffer()),file.size,file.name,file.type);

export async function collectPlanFiles(input,{signal,onProgress}={}) {
  const files=input.sheets||[input],plans=[];
  // Pass directly selected native sets straight to a worker. Keep archive
  // expansion on the original (smaller) budget, even for RVT files.
  if(files.length<=8&&input.size<=256*1024*1024&&files.every(f=>/\.(?:rvt|dwg)$/i.test(f.name))){
    const direct=await Promise.all(files.map(async file=>({file,kind:await kindOf(file)})));
    if(direct.every(p=>p.kind==='dwg'||p.kind==='rvt'))return direct;
  }
  if(files.length>32 || input.size>budget)throw Error('Choose up to 32 files totaling at most 64 MB.');
  let left=budget,slots=32;
  for(const file of files){
    signal?.throwIfAborted();
    const kind=await kindOf(file),packed=containers.has(kind);
    if(packed)onProgress?.('Unpacking '+file.name+' in this browser…');
    const items=packed?await unpackPlans(file,kind,{signal,maxBytes:left,maxFiles:slots}):[file];
    for(const item of items){
      signal?.throwIfAborted();
      left-=item.size;
      if(--slots<0 || left<0)throw Error('Select up to 32 drawing files totaling at most 64 MB after extraction.');
      if(packed && /(^|\/)(?:__MACOSX\/|\._|\.DS_Store$|Thumbs\.db$)|\.(?:txt|md|json|csv|xlsx?|docx?)$/i.test(item.name))continue;
      let format;
      try{format=packed?await kindOf(item):kind;}
      catch(e){throw Error(item.name+' · '+e.message);}
      if(containers.has(format))throw Error('Extract nested archives before importing the drawing sheets.');
      if(format==='project')throw Error('Open a saved project separately. For a new build, select just the original drawings.');
      plans.push({file:item,kind:format});
    }
  }
  if(!plans.length)throw Error('No drawing sheets found. Choose the original floor, roof or elevation plans.');
  if(plans.some(p=>p.kind==='rvt')&&plans.some(p=>!['dwg','rvt'].includes(p.kind)))
    throw Error('Select Revit with its RVT and DWG links only. Import other sheets separately.');
  const order=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
  return plans.sort((a,b)=>order.compare(a.file.name,b.file.name));
}

async function imageSource(file,kind){
  const blob=file.slice(0,file.size,'image/'+kind);
  const url=URL.createObjectURL(blob);
  try{
    const img=new Image();
    img.src=url;
    await img.decode();
    const width=img.naturalWidth,height=img.naturalHeight;
    if(!width||!height||width*height>80000000)throw Error('Export a drawing below 80 megapixels.');
    return {width,height,async decode(){return createImageBitmap(blob);}};
  }catch(e){
    throw Error(e.name==='EncodingError'?'The browser could not decode this image. Export it as PNG or JPEG.':e.message);
  }finally{URL.revokeObjectURL(url);}
}

async function imageDoc(file,kind,signal){
  const frames=kind==='tiff'?openTiff(new Uint8Array(await file.arrayBuffer())):[await imageSource(file,kind)];
  // Raster pixels are not paper points. Never convert them to real lengths without calibration.
  const pages=frames.map(({width,height},i)=>({number:i+1,width,height,lines:[],annotations:[],raster:true}));
  async function renderPage(n,canvas,{maxSide=2200}={}){
    signal?.throwIfAborted();
    const frame=frames[n-1],scale=Math.min(1,Math.min(maxSide,5000)/Math.max(frame.width,frame.height));
    const pixels=await frame.decode();
    let bitmap;
    try{
      bitmap=kind==='tiff'?await createImageBitmap(new ImageData(pixels.data,pixels.width,pixels.height)):pixels;
      signal?.throwIfAborted();
      canvas.width=Math.max(1,Math.round(frame.width*scale));
      canvas.height=Math.max(1,Math.round(frame.height*scale));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      return {scale,width:canvas.width,height:canvas.height};
    }finally{bitmap?.close();}
  }
  return {pages,renderPage,destroy(){}};
}

// One document for one building. Maintain original page indices for both rendering and vector lookup.
export async function readPlanSet(input,{signal,onProgress,placements}={}){
  const plans=await collectPlanFiles(input,{signal,onProgress});
  const docs=[],pages=[],lookup=[];
  const destroy=()=>Promise.allSettled(docs.splice(0).map(d=>Promise.resolve().then(()=>d.destroy?.())));
  let characters=0,lines=0,points=0;
  try{
    const native=plans.filter(({kind})=>kind==='dwg'||kind==='rvt');
    let imported=[];
    if(native.length){
      imported=await readNativeSet(native,{signal,onProgress,placements});
      docs.push(...imported.map(item=>item.doc));
    }
    const queue=plans.filter(row=>!native.includes(row)).concat(imported);
    queue.sort((a,b)=>a.file.name.localeCompare(b.file.name,undefined,{numeric:true}));
    for(const {file,kind,doc:prepared} of queue){
      signal?.throwIfAborted();
      onProgress?.('Reading '+file.name+'…');
      const doc=prepared?prepared:kind==='pdf'?await readPlanPdf(file,{signal,onProgress:(i,n)=>onProgress?.(file.name+' · Sheet '+i+' of '+n+'…')}):
        kind==='dxf'?readPlanDxf(new Uint8Array(await file.arrayBuffer())):await imageDoc(file,kind,signal);
      if(!prepared)docs.push(doc);
      signal?.throwIfAborted();
      for(const page of doc.pages){
        points+=page.dxf?.pointCount||0;
        if(points>450000)throw Error('Too many CAD vertices. Choose fewer drawing sheets.');
        lines+=page.lines.length;
        for(const line of page.lines)characters+=line.text.length;
        if(pages.length>=250 || lines>150000 || characters>3000000)throw Error('This set is too large. Choose only the relevant floor, roof and elevation sheets, up to 250 pages.');
        lookup.push({doc,original:page.number});
        pages.push({...page,number:pages.length+1,sourceFile:file.name,sourcePage:page.number});
      }
    }
    async function paths(n){
      signal?.throwIfAborted();
      const {doc,original}=lookup[n-1];
      return doc.paths?doc.paths(original):[];
    }
    async function renderPage(n,canvas,options){
      signal?.throwIfAborted();
      const {doc,original}=lookup[n-1];
      return doc.renderPage(original,canvas,options);
    }
    return {pages,paths,renderPage,destroy};
  }catch(error){await destroy();throw error;}
}
