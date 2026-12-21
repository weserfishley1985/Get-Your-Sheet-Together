import {readCoverOverhang,readEaveDimension} from './scan-print.mjs';
import {applySchedules,readSchedules,scheduleGrids} from './scan-schedule.mjs';
import {scanWallScore,scanWalls} from './scan-walls.mjs';
import {scanOpenings} from './scan-openings.mjs';
import {scanFaces} from './scan-faces.mjs';
import {scanPosts} from './scan-posts.mjs';
import {scanScale,readSlopeMarks} from './scan-symbols.mjs';
import {elevationBands,elevationChoices,readElevation,orientViews} from './scan-elevations.mjs';
import {roofGraph,fitRoofHeights} from './scan-exterior.mjs';
import {measureOverhangs,roofRegistration} from './scan-overhangs.mjs';
import {scanChimneys,fitChimneys} from './scan-chimneys.mjs';

export function grayScan({width,height,data}){
 const d=new Uint8Array(width*height);
 for(let i=0;i<d.length;i++)d[i]=data[i*4+1];
 return {width,height,data:d};
}
export function inspectScan(gray,number,paperWidth){
 return {number,paperWidth,width:gray.width,floor:scanWallScore(gray),bands:elevationBands(gray),
  grid:scheduleGrids(gray,true),overhangNote:readCoverOverhang(gray,true),detail:readEaveDimension(gray)?.inches};
}

function bounds(pts){
 const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
 const x=Math.min(...xs),y=Math.max(...ys);
 return {x,y,width:Math.max(...xs)-x,depth:y-Math.min(...ys)};
}

export async function readScanSet(index,choice,render,onProgress){
 const fs=index.filter(a=>a.number!==choice.number&&a.floor>.5).sort((a,b)=>b.floor-a.floor)[0];
 const rs=index.find(a=>a.number===choice.number);
 if(!fs||!rs||!rs.paperWidth)return null;
 onProgress('Measuring the printed scales and roof pitch symbols…');
 let roof=await render(rs.number);
 const roofScale=scanScale(roof);
 if(!roofScale)return null;
 const rf=rs.paperWidth/72*roofScale/roof.width;
 const outline=choice.points.map(p=>({x:p.x*roof.width/rs.width,y:p.y*roof.width/rs.width}));
 const rings=scanFaces(roof,outline);
 if(rings.length<2||rings.length>64||rings.some(r=>!r.hatch))return null;
 const marks=readSlopeMarks(roof,rings);
 const squares=scanChimneys(roof,outline,rf);
 roof=null;
 if(marks.some(a=>!a))return null;
 onProgress('Tracing the floor plan and checking the exterior wall openings…');
 const floor=await render(fs.number),floorScale=scanScale(floor);
 if(!floorScale)return null;
 const result=scanWalls(floor);
 if(!result||result.score<.5)return null;
 const ff=fs.paperWidth/72*floorScale/floor.width;
 const floorBox=bounds(result.points),roofBox=bounds(rings.flat());
 const width=floorBox.width*ff,depth=floorBox.depth*ff;
 const dx=(roofBox.width*rf-width)/2,dy=(roofBox.depth*rf-depth)/2;
 if(Math.min(width,depth)<8||Math.max(width,depth)>500||Math.min(dx,dy)<-.5||Math.max(dx,dy)>8)return null;
 const floorPoint=p=>({x:(p.x-floorBox.x)*ff,y:(floorBox.y-p.y)*ff});
 const points=result.points.map(floorPoint);
 const posts=scanPosts(floor,result.points,ff).map(p=>({...floorPoint(p),width:p.width*ff}));
 let shift={x:0,y:0};
 const roofPoint=p=>({x:(p.x-roofBox.x)*rf-dx+shift.x,y:(roofBox.y-p.y)*rf-dy+shift.y});
 let graph=roofGraph(rings,marks,roofPoint);
 if(!graph)return null;
 shift=roofRegistration(graph,points);
 if(shift.x||shift.y)graph=roofGraph(rings,marks,roofPoint);
 if(!graph)return null;
 onProgress('Matching front, rear and side elevations with the traced roof…');
 const printed=[],inspected=new Set();
 function detail(page,sheet){
  inspected.add(sheet);
  const eave=readEaveDimension(page);
  if(eave)printed.push({sheet,inches:eave.inches,type:'section'});
 }
 const bands=elevationChoices(index,width,depth,floorScale),views=[];
 let prev=null,page=null;
 for(const band of bands){
  if(prev!==band.number){
   page=await render(band.number);
   if(!inspected.has(band.number))detail(page,band.number);
  }
  prev=band.number;
  const view=readElevation(page,band,page.width/index.find(s=>s.number===band.number).width,band.lateral?depth:width);
  if(view)views.push(view);
 }
 page=null;
 if(views.filter(v=>!v.lateral).length!==2)return null;
 const ground=scanOpenings(floor,result.points,ff);
 const garage=ground.find(o=>o.kind==='Garage door');
 const side=garage&&points[garage.wallIndex].x>width/2?'right':'left';
 orientViews(views,graph,width,depth,side);
 const fit=fitRoofHeights(graph,views,width,points);
 if(!fit||!fit.measured)return null;
 const openings=scanOpenings(floor,result.points,ff,views);
 if(!openings.length||openings.length>200)return null;
 onProgress('Matching roof penetrations to elevations…');
 const chimneys=fitChimneys(squares,roofPoint,graph,views,width,depth,{floor,ff,floorBox});
 for(const view of views)delete view.image;
 onProgress('Reading schedule marks, opening sizes and printed overhang dimensions…');
 const tables=openings.some(o=>o.confidence==='low')?
  index.filter(p=>p.grid>=6).sort((a,b)=>b.grid-a.grid).slice(0,3):[];
 const covers=index.filter(p=>p.overhangNote).slice(0,3);
 const sections=index.filter(p=>p.detail&&!inspected.has(p.number)).slice(0,3);
 const entries=[];
 for(const item of new Set([...tables,...covers,...sections])){
  // These sheets are supplementary. A damaged sheet must not discard a
  // successful roof, floor and elevation match. Always propagate cancellation.
  let image;
  try{image=item===fs?floor:await render(item.number);}
  catch(error){if(error?.name==='AbortError')throw error;continue;}
  if(sections.includes(item))detail(image,item.number);
  if(covers.includes(item)){
   const inches=readCoverOverhang(image);
   if(inches)printed.push({sheet:item.number,inches,type:'stud'});
  }
  if(tables.includes(item))entries.push(...readSchedules(image,item.number));
 }
 applySchedules(floor,result.points,ff,openings,entries);
 onProgress('Measuring roof offsets from walls and posts…');
 const overhangs=measureOverhangs(graph,points,posts);
 overhangs.printed=printed;
 return {graph,points,posts,openings,views,width,depth,overhangs,chimneys,anchor:fit.anchor,source:{floor:fs.number,roof:rs.number}};
}

