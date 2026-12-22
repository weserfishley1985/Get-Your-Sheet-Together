import {FT,unproject} from './geometry.mjs';
import {inferAerialRoof} from './aerial-roof.mjs';
import {buildAerialModel} from './aerial-model.mjs';
import {scannedOutline} from './scanned-outline.mjs';
import {inspectScan,readScanSet,grayScan} from './scan-set.mjs';

// PDF.js can enlarge a subsampled scan and smooth the text differently
// depending on display zoom. Keep the 1x sampling rule for the analysis
// canvases only. Thin strokes in fractional scales must remain separate.
export function scanContext(canvas){
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 const draw=ctx.drawImage;
 ctx.drawImage=function(image,...args){
  const sw=args.length===8?args[2]:image.width,sh=args.length===8?args[3]:image.height;
  const dw=args.length>=4?args.at(-2):sw,dh=args.length>=4?args.at(-1):sh;
  const {a,b,c,d}=this.getTransform();
  const enlarged=Math.max(Math.abs(dw/sw)*Math.hypot(a,b),Math.abs(dh/sh)*Math.hypot(c,d))>4/3;
  const smooth=this.imageSmoothingEnabled;
  if(enlarged)this.imageSmoothingEnabled=false;
  try{return draw.call(this,image,...args);}
  finally{if(enlarged)this.imageSmoothingEnabled=smooth;}
 };
 return ctx;
}

export async function scanRoofSheets(doc,signal,onProgress){
 // Keep peak memory bounded. Other sheets can be traced one at a time.
 const limit=Math.min(doc.pages.length,16);
 const index=[];
 let best=null;
 for(let number=1;number<=limit;number++){
  signal.throwIfAborted();
  onProgress('Looking for a roof outline on scan '+number+' of '+limit+'…');
  const canvas=document.createElement('canvas');
  try{
   const ctx=scanContext(canvas);
   await doc.renderPage(number,canvas,{maxSide:2000,markup:false});
   signal.throwIfAborted();
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
   const result=scannedOutline(pixels);
   const page=doc.pages[number-1];
   if(!page.raster&&!page.dxf)index.push(inspectScan(grayScan(pixels),number,page.width));
   if(result&&result.score>.015&&(!best||result.score>best.score))best={...result,number};
  }catch{signal.throwIfAborted();}
  finally{canvas.width=canvas.height=0;}
 }
 if(best){
  const render=async number=>{
   signal.throwIfAborted();
   const c=document.createElement('canvas');
   try{
    const ctx=scanContext(c);
    await doc.renderPage(number,c,{maxSide:5000,markup:false});
    signal.throwIfAborted();
    return grayScan(ctx.getImageData(0,0,c.width,c.height));
   }finally{c.width=c.height=0;}
  };
  try{best.exterior=await readScanSet(index,best,render,onProgress);}
  catch{signal.throwIfAborted();} // A failed detail pass leaves the scaled outline available.
 }
 return best;
}

export function outlineFromCanvas(canvas){
 const {width,height}=canvas;
 return scannedOutline(canvas.getContext('2d').getImageData(0,0,width,height));
}

export function scanDimensions(points){
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
 const left=Math.min(...xs),top=Math.min(...ys);
 return {left,top,width:Math.max(...xs)-left,depth:Math.max(...ys)-top};
}

export function buildScanProject(base,review,newId){
 const {points,width,shape,pitch,eave,sheet}=review.scan;
 if(!Array.isArray(points)||points.length<3||points.length>36||points.some(p=>!Number.isFinite(p?.x)||!Number.isFinite(p?.y)))
  throw Error('Check the outline. Use 3 to 36 corners.');
 const box=scanDimensions(points),ratio=width/box.width;
 if(!(width>=4&&width<=500&&box.depth*ratio>=4&&box.depth*ratio<=500&&Number.isFinite(width)))
  throw Error('Check the scale. Both spans must be between 4 and 500 ft.');
 if(!(eave>=1&&eave<=200&&pitch>=0&&pitch<=24&&(shape==='flat'||pitch>0)))
  throw Error('Enter an eave height from 1 to 200 ft and a roof pitch up to 24/12.');
 const ring=points.map(p=>unproject({
  x:(p.x-box.left-box.width/2)*ratio*FT,y:(box.top+box.depth/2-p.y)*ratio*FT
 },base.origin));
 const draft=inferAerialRoof(ring,null,{shape,pitch,eave});
 if(!draft)throw Error('Cannot join these corners. Try Hip or square up the traced outline.');
 const model=buildAerialModel(base,draft,newId);
 const label='Scan · sheet '+sheet;
 const part=model.building.parts[0];
 part.name=model.quote.projectName=review.name||label;
 model.outlines[0].name=label;
 for(const face of model.faces)face.name=face.name.replace(/^Aerial /i,'Scan ');
 model.quote.notes=[label+' · '+width.toFixed(2)+' ft overall width.',draft.note,
  'Concept only. Walls follow the traced perimeter. Verify scale, roof intersections, mixed pitches, overhangs, porches and openings against the drawings before using quantities.'].join(' ');
 return model;
}

