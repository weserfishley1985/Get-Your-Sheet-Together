import {FT,project,distance,planeData} from './geometry.mjs';
import {getPanelProfile,selectedPan} from './panel-catalog.mjs';
import {fitSteppedProfile} from './scan-wall-fit.mjs';

// Return piecewise straight wall tops at the actual intersections with the
// linked roof surfaces. Coordinates along a wall and its heights are in feet.
function roofWallProfile(wall, faces, returns=[]) {
 const dx=(wall.b.x-wall.a.x)/(wall.widthFeet*FT), dy=(wall.b.y-wall.a.y)/(wall.widthFeet*FT);
 const pt=x=>({x:wall.a.x+x*FT*dx,y:wall.a.y+x*FT*dy});
 const eps=1e-6, breaks=[0,wall.widthFeet], spans=[];
 for(const face of faces){
  const points=face.points.map(p=>({x:((p.x-wall.a.x)*dx+(p.y-wall.a.y)*dy)/FT,y:((p.y-wall.a.y)*dx-(p.x-wall.a.x)*dy)/FT}));
  const crossings=[];
  for(let i=0;i<points.length;i++){
   const a=points[i],b=points[(i+1)%points.length];
   const ay=Math.abs(a.y)<eps?0:a.y,by=Math.abs(b.y)<eps?0:b.y;
   // A wall coinciding with the exterior roof boundary still meets the roof.
   if(!ay&&!by&&Math.abs(a.x-b.x)>eps)spans.push({lo:Math.min(a.x,b.x),hi:Math.max(a.x,b.x),face});
   if((ay>0)!==(by>0))crossings.push(a.x+(b.x-a.x)*ay/(ay-by));
  }
  crossings.sort((a,b)=>a-b);
  for(let i=1;i<crossings.length;i+=2)if(crossings[i]-crossings[i-1]>eps)spans.push({lo:crossings[i-1],hi:crossings[i],face});
 }
 for(const {lo,hi} of spans)for(const x of [lo,hi])if(x>eps&&x<wall.widthFeet-eps)breaks.push(x);
 breaks.sort((a,b)=>a-b);
 const xs=breaks.filter((x,i)=>!i||x-breaks[i-1]>eps),segments=[];
 if(wall.stepped&&wall.fitSteppedWalls){
  const fitted=fitSteppedProfile(wall,spans,xs,pt,returns);
  if(fitted)return fitted;
 }
 let needsReview=false;
 for(let i=1;i<xs.length;i++){
  const left=xs[i-1],right=xs[i],mid=(left+right)/2;
  const hits=[...new Set(spans.filter(s=>mid>s.lo&&mid<s.hi).map(s=>s.face))];
  let topLeft=wall.height,topRight=wall.height;
  if(wall.stepped&&hits.length&&hits.length<=6){
   // Overlapping eaves on offset gables terminate a wall at the lower roof.
   // Split at true crossings rather than bridging two different roof lines.
   const cuts=[left,right];
   for(let h=0;h<hits.length;h++)for(let j=0;j<h;j++){
    const delta=x=>hits[h].height(pt(x))-hits[j].height(pt(x));
    const a=delta(left),b=delta(right);
    if(a*b<0)cuts.push(left+(right-left)*a/(a-b));
   }
   cuts.sort((a,b)=>a-b);
   const z=x=>Math.min(...hits.map(f=>f.height(pt(x))))/FT;
   for(let j=1;j<cuts.length;j++){
    const l=cuts[j-1],r=cuts[j];
    if(r-l<=eps)continue;
    const topLeft=z(l),topRight=z(r);
    if(segments.length&&Math.abs(topLeft-segments.at(-1).topRight)>1/12)needsReview=true;
    if(hits.some(f=>f.height(pt(l))/FT>topLeft+1/12||f.height(pt(r))/FT>topRight+1/12))needsReview=true;
    segments.push({left:l,right:r,topLeft,topRight});
   }
   continue;
  }else if(hits.length&&hits.every(f=>Math.abs(f.height(pt(left))-hits[0].height(pt(left)))<1e-5&&Math.abs(f.height(pt(right))-hits[0].height(pt(right)))<1e-5)){
   topLeft=hits[0].height(pt(left))/FT;topRight=hits[0].height(pt(right))/FT;
  }else needsReview=true;
  if(segments.length&&Math.abs(topLeft-segments.at(-1).topRight)>.001)needsReview=true;
  segments.push({left,right,topLeft,topRight});
 }
 return {segments,needsReview};
}

export function getWalls(state){
 const walls=[],roofData=new Map(),byId=new Map((state.faces||[]).map(f=>[f.id,f]));
 const overrides=new Map((state.wallPanels?.overrides||[]).map(v=>[v.wallId,v]));
 const finishes=new Map((state.wallFinishes||[]).map(f=>[f.wallId,f]));
 const parts=state.building?.parts||(state.building?.footprint?[state.building]:[]);
 for(const [i,part] of parts.entries()){
  let roofs;
  if(Array.isArray(part.roofFaceIds))roofs=part.roofFaceIds.filter(id=>byId.has(id)).map(id=>{
   if(!roofData.has(id)){
    const f=byId.get(id);
    roofData.set(id,{...planeData(f,state.origin),type:f.type,edges:f.edges});
   }
   return roofData.get(id);
  });
  const footprint=part.footprint;
  const rectangle=footprint.length===4 && footprint[0].lng<footprint[1].lng && footprint[1].lat<footprint[2].lat &&
   Math.abs(footprint[0].lat-footprint[1].lat)<1e-10 && Math.abs(footprint[2].lat-footprint[3].lat)<1e-10 &&
   Math.abs(footprint[0].lng-footprint[3].lng)<1e-10 && Math.abs(footprint[1].lng-footprint[2].lng)<1e-10;
  const elevations=['South','East','North','West'];
  for(let edge=0;edge<footprint.length;edge++){
   const wallName=rectangle?elevations[edge]+' wall':'wall '+(edge+1);
   walls.push({id:`${part.id||'building-'+i}:${edge}`,name:part.wallNames?.[edge]||`${part.name||'Main house'} / ${wallName}`,
    a:footprint[edge],b:footprint[(edge+1)%footprint.length],height:part.wallHeight,
    roofs:part.porchWalls?.includes(edge)?undefined:roofs,...(part.stepped?{stepped:true}:{}),
    ...(part.fitSteppedWalls?{fitSteppedWalls:true}:{})});
  }
 }
 walls.push(...(state.walls||[]));
 const returns=parts.some(part=>part.fitSteppedWalls)?(state.walls||[]).filter(r=>r.baseHeight>0)
  .map(r=>({...r,a:project(r.a,state.origin),b:project(r.b,state.origin)})):[];
 return walls.map(({roofs,...wall})=>{
  const a=project(wall.a,state.origin),b=project(wall.b,state.origin);
  const result={...wall,a,b,widthFeet:distance(a,b)/FT,openings:(state.wallOpenings||[]).filter(o=>o.wallId===wall.id)};
  if(finishes.has(wall.id))result.finish=finishes.get(wall.id);
  const custom=overrides.get(wall.id);
  if(custom?.reference){
   result.panelSettings={...state.wallPanels,profileId:undefined,panelType:'No siding',reference:true,show:false,color:'#727d86'};
  }else if(custom){
   const profile=getPanelProfile(custom.profileId,'wall');
   const {overrides:ignore,...base}=state.wallPanels;
   const {wallId,...spec}=custom;
   result.panelSettings={...base,...spec,panelType:profile.name,
    panStyle:selectedPan(profile,spec.width,spec.panStyle)?.id};
  }
  if(roofs&&result.widthFeet>0)result.profile=roofWallProfile(result,roofs,returns);
  // A raised gable has its peak at midspan. Read both cheek directions
  // from the low end so each panel uses the lower left corner as datum.
  const {widthFeet:w,peakHeight:peak,baseHeight:base=0,endBaseHeight:end=base}=result;
  if(base!==end&&w>0){
   if(base>end){
    result.a=b;result.b=a;result.outward=-1;
    if(result.endHeight!==undefined)[result.height,result.endHeight]=[result.endHeight,result.height];
   }
   result.infill=true;
   result.baseHeight=Math.min(base,end);
   result.endBaseHeight=Math.max(base,end);
   result.baseSlope=Math.abs(end-base)/w;
  }
  const {height:h,endHeight:k=h}=result;
  if(peak!==undefined)result.profile={needsReview:false,segments:[
   {left:0,right:w/2,topLeft:h,topRight:peak},
   {left:w/2,right:w,topLeft:peak,topRight:k}
  ]};
  else if(h!==k)result.profile={needsReview:false,segments:[{left:0,right:w,topLeft:h,topRight:k}]};
  return result;
 });
}
// A shorter gable can terminate against the upper part of a recessed
// exterior wall. Continue that wall only where a rising rake actually meets
// the upper roof. The lower roof provides the sloped bottom of the siding.
export function gableInfills(state){
 const returns=[];
 for(const part of state.building?.parts||[]){
  if(!part.stepped||!part.roofFaceIds?.length)continue;
  const faces=state.faces.filter(f=>part.roofFaceIds.includes(f.id));
  if(faces.reduce((n,f)=>n+f.points.length,0)>1000||part.footprint.length>72)continue;
  const data=faces.map(face=>planeData(face,state.origin));
  const points=part.footprint.map(p=>project(p,state.origin));
  const n=points.length;
  for(let i=0;i<n;i++){
   const before=points[(i+n-1)%n],a=points[i],after=points[(i+1)%n];
   if((a.x-before.x)*(after.y-a.y)-(a.y-before.y)*(after.x-a.x)>=0)continue;
   for(const prior of [before,after]){
    const d=distance(a,prior),dx=(a.x-prior.x)/d,dy=(a.y-prior.y)/d;
    const along=p=>((p.x-a.x)*dx+(p.y-a.y)*dy)/FT;
    const side=p=>((p.y-a.y)*dx-(p.x-a.x)*dy)/FT;
    const point=x=>({x:a.x+x*dx*FT,y:a.y+x*dy*FT});
    const matches=[];
    for(const [j,lower] of data.entries()){
     const ps=lower.points;
     for(let k=0;k<ps.length;k++){
      const p=ps[k],q=ps[(k+1)%ps.length];
      if(faces[j].edges[k]!=='Rake'||Math.max(Math.abs(side(p)),Math.abs(side(q)))>2/12)continue;
      const w=Math.max(along(p),along(q));
      if(w<1||Math.min(along(p),along(q))>.04)continue;
      const bottom=x=>lower.height(point(x))/FT;
      if(bottom(w)<=bottom(0)+.25)continue;
      const row={a,b:point(w),widthFeet:w,height:part.wallHeight,stepped:true,openings:[],infill:true,
       id:part.id+':infill-'+i+(prior===before?'a':'b'),name:part.name+' / Gable infill '+(returns.length+1)};
      const profile=roofWallProfile(row,data.filter(f=>f!==lower));
      const seg=profile.segments;
      if(!seg.length||profile.needsReview||seg[0].topLeft-bottom(0)<.5||
         Math.abs(seg.at(-1).topRight-bottom(w))>2/12)continue;
      if(seg.some(s=>s.topLeft<bottom(s.left)-.05||s.topRight<bottom(s.right)-.05))continue;
      row.profile={segments:seg,needsReview:true};
      row.baseHeight=bottom(0);
      row.baseSlope=(bottom(w)-row.baseHeight)/w;
      row.outward=prior===before?1:-1;
      matches.push(row);
     }
    }
    if(matches.length===1)returns.push(matches[0]);
   }
  }
 }
 return returns;
}
function wallSpans(wall){
 return wall.profile?.segments||[{left:0,right:wall.widthFeet,topLeft:wall.height,topRight:wall.height}];
}
function topAt(segment,x){
 return segment.topLeft+(segment.topRight-segment.topLeft)*(x-segment.left)/(segment.right-segment.left);
}
export function wallBlankHeight(wall,start,end){
 let peak=0;
 for(const seg of wallSpans(wall)){
  const left=Math.max(start,seg.left),right=Math.min(end,seg.right);
  if(right>left)peak=Math.max(peak,topAt(seg,left),topAt(seg,right));
 }
 return peak;
}
// Stations and heights are feet from the wall start and finished floor.
export function openingHeadAt(opening,station){
 const {offset,width,sill,height,endHeight=height}=opening;
 return sill+height+(endHeight-height)*(station-offset)/width;
}
export function openingCorners(opening){
 const {offset,width,sill,height,endHeight=height}=opening;
 return [[offset,sill],[offset+width,sill],[offset+width,sill+endHeight],[offset,sill+height]];
}
export function wallCellCorners(cell){
 const {left,right,bottom,bottomLeft=bottom,bottomRight=bottom,topLeft,topRight}=cell;
 return [[left,bottomLeft],[right,bottomRight],[right,topRight],[left,topLeft]];
}
export function validateOpening(wall,opening,others=[]){
 const {offset,width,height,sill,endHeight=height}=opening,end=offset+width;
 if(wall.infill)throw Error('Choose a wall with a level base for doors or windows.');
 if(wall.baseHeight&&sill<wall.baseHeight-1e-6)throw Error('The sill must be at or above the raised wall base, '+wall.baseHeight+' ft above the floor.');
 if(![offset,width,height,endHeight,sill].every(Number.isFinite)||offset<0||width<=0||height<=0||endHeight<=0||sill<0||end>wall.widthFeet+1e-6||wallSpans(wall).some(seg=>{
  const left=Math.max(seg.left,offset),right=Math.min(seg.right,end);
  return right>left&&[left,right].some(x=>openingHeadAt(opening,x)>topAt(seg,x)+1e-6);
 }))throw Error('The opening must fit within the wall. Check its offset, width, jamb heights, and sill height.');
 if(others.some(other=>{
  if(other.wallId!==wall.id)return false;
  const left=Math.max(offset,other.offset),right=Math.min(end,other.offset+other.width);
  if(right-left<=1e-6)return false;
  const [lower,upper]=sill<=other.sill?[opening,other]:[other,opening];
  return Math.max(openingHeadAt(lower,left),openingHeadAt(lower,right))>upper.sill+1e-6;
 }))throw Error('This opening overlaps another door or window.');
}

// A changed roof can cut through a window. Split both the wall and the cut
// sheet wherever the two straight lines intersect inside the shared span.
export function openingRoofCrossings(opening,left,right,roofLeft,roofRight){
 const crossings=[];
 const addCrossing=(a,b)=>{
  if(a*b<0)crossings.push(left+(right-left)*a/(a-b));
 };
 addCrossing(roofLeft-opening.sill,roofRight-opening.sill);
 addCrossing(roofLeft-openingHeadAt(opening,left),roofRight-openingHeadAt(opening,right));
 return crossings;
}

export function wallCells(wall,start=0,end=wall.widthFeet){
 return splitWallCells(wall,start,end,0).siding;
}

// Feet above the finished floor. A null height covers the whole wall to
// its roof line. The original wallCells still gives the entire net wall.
export function wallFinishCells(wall,start=0,end=wall.widthFeet){
 const finish=wall.finish;
 if(finish?.material!=='masonry')return splitWallCells(wall,start,end,0);
 if(finish.height===null)return {siding:[],masonry:wallCells(wall,start,end)};
 return splitWallCells(wall,start,end,finish.height);
}

// Split at roof kinks, jambs and crossings of the roof or opening heads
// with the top of the masonry. Heights vary linearly between breaks, so
// the cell averages give exact areas and each opening is deducted once.
function splitWallCells(wall,start,end,band){
 const siding=[],masonry=[];
 const baseAt=x=>(wall.baseHeight||0)+x*(wall.baseSlope||0);
 for(const seg of wallSpans(wall)){
  const lo=Math.max(seg.left,start),hi=Math.min(seg.right,end);if(hi-lo<1e-8)continue;
  const holes=wall.openings.filter(o=>o.offset<hi&&o.offset+o.width>lo).sort((a,b)=>a.sill-b.sill);
  const breaks=new Set([lo,hi]);
  const splitBand=(left,right,h0,h1)=>{
   if((h0-band)*(h1-band)<0)breaks.add(left+(right-left)*(band-h0)/(h1-h0));
  };
  if(band)splitBand(lo,hi,topAt(seg,lo),topAt(seg,hi));
  if(band&&wall.infill)splitBand(lo,hi,baseAt(lo),baseAt(hi));
  for(const o of holes){
   for(const x of [o.offset,o.offset+o.width])if(x>lo&&x<hi)breaks.add(x);
   const left=Math.max(lo,o.offset),right=Math.min(hi,o.offset+o.width);
   if(band)splitBand(left,right,openingHeadAt(o,left),openingHeadAt(o,right));
   for(const x of openingRoofCrossings(o,left,right,topAt(seg,left),topAt(seg,right)))breaks.add(x);
  }
  const xs=[...breaks].sort((a,b)=>a-b);
  for(let i=1;i<xs.length;i++){
   const left=xs[i-1],right=xs[i],mid=(left+right)/2;
   const h0=topAt(seg,left),h1=topAt(seg,right);
   let bottomLeft=baseAt(left),bottomRight=baseAt(right);
   const put=(cells,bottomLeft,bottomRight,topLeft,topRight)=>{
    if(Math.max(topLeft-bottomLeft,topRight-bottomRight)<=1e-8)return;
    cells.push({left,right,bottomLeft,bottomRight,bottom:(bottomLeft+bottomRight)/2,
     top:(topLeft+topRight)/2,topLeft,topRight});
   };
   const add=cap=>{
    const topLeft=Math.max(bottomLeft,Math.min(h0,cap)),topRight=Math.max(bottomRight,Math.min(h1,cap));
    if(!band)return put(siding,bottomLeft,bottomRight,topLeft,topRight);
    const l=Math.max(bottomLeft,Math.min(topLeft,band)),r=Math.max(bottomRight,Math.min(topRight,band));
    put(masonry,bottomLeft,bottomRight,l,r);
    put(siding,l,r,topLeft,topRight);
   };
   for(const o of holes)if(mid>o.offset&&mid<o.offset+o.width){
    add(o.sill);
    bottomLeft=Math.max(bottomLeft,openingHeadAt(o,left));
    bottomRight=Math.max(bottomRight,openingHeadAt(o,right));
   }
   add(Infinity);
  }
 }
 return {siding,masonry};
}
export function wallPoint(wall,x,z){const t=x/wall.widthFeet;return {x:wall.a.x+(wall.b.x-wall.a.x)*t,y:z*FT,z:-(wall.a.y+(wall.b.y-wall.a.y)*t)}}

/** Visible installed panel edges on a wall, measured in feet from the wall start and floor. */
export function wallPanelSeams(row) {
 const seams=new Map();
 for(const panel of row.panels){
  for(const cell of panel.cells){
  for(const [station,bottom,top] of [[cell.left,cell.bottomLeft??cell.bottom,cell.topLeft],[cell.right,cell.bottomRight??cell.bottom,cell.topRight]]){
    if(Math.abs(station-panel.startFeet)>1e-7 && Math.abs(station-panel.endFeet)>1e-7)continue;
    if(top-bottom<=1e-7)continue;
    const key=Math.round(station*1e7);
    if(!seams.has(key))seams.set(key,{station,spans:[]});
    seams.get(key).spans.push([bottom,top]);
   }
  }
 }
 const lines=[];
 for(const {station,spans} of seams.values()){
  spans.sort((a,b)=>a[0]-b[0]);
  let [bottom,top]=spans[0];
  for(const [nextBottom,nextTop] of spans.slice(1)){
   if(nextBottom<=top+1e-7)top=Math.max(top,nextTop);
   else{lines.push({station,bottom,top});bottom=nextBottom;top=nextTop;}
  }
  lines.push({station,bottom,top});
 }
 return lines;
}
