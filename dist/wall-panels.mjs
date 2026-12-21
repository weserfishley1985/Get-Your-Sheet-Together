import {panelLead} from './geometry.mjs';
import {wallFinishCells,getWalls,gableInfills,wallBlankHeight,validateOpening,openingHeadAt,openingRoofCrossings} from './walls.mjs';
import {standardizePanelLengths,measuredPanelInches} from './panel-lengths.mjs';
export const wallPanelDefaults={show:false,width:36,maxLength:20,allowance:0,color:'#82949e'};
const INCH_TOLERANCE=1e-6;

function addPoint(points,x,y){
 const previous=points[points.length-1];
 if(!previous||Math.abs(x-previous.x)>INCH_TOLERANCE||Math.abs(y-previous.y)>INCH_TOLERANCE)points.push({x,y});
}
function topProfile(wall,start,end){
 const points=[],segments=wall.profile?.segments;
 if(!segments)return [{x:0,y:wall.height*12},{x:(end-start)*12,y:wall.height*12}];
 for(const seg of segments){
  const lo=Math.max(start,seg.left),hi=Math.min(end,seg.right);
  if(hi<=lo)continue;
  const slope=(seg.topRight-seg.topLeft)/(seg.right-seg.left);
  for(const x of [lo,hi])addPoint(points,(x-start)*12,(seg.topLeft+(x-seg.left)*slope)*12);
 }
 return points;
}

// Measure the blank from the top of a masonry band. Insert the actual
// roof/band intersection before clamping, preserving triangular end cuts.
function aboveBand(profile,heightInches){
 const points=[];
 for(let i=0;i<profile.length;i++){
  const p=profile[i],a=profile[i-1],h=p.y-heightInches;
  if(a&&(a.y-heightInches)*h<0){
   addPoint(points,a.x+(p.x-a.x)*(heightInches-a.y)/(p.y-a.y),0);
  }
  addPoint(points,p.x,Math.max(0,h));
 }
 return points;
}

// Clip one opening to a strip and its installed roof line.
// An edited slope can cross the opening's head or sill between roof vertices.
function openingCuts(opening,start,installedWidthInches,profile){
 const left=Math.max(0,(opening.offset-start)*12),right=Math.min(installedWidthInches,(opening.offset+opening.width-start)*12);
 const sill=Math.max(0,opening.sill*12);
 const station=x=>start+x/12;
 const head=x=>openingHeadAt(opening,station(x))*12;
 if(right-left<=INCH_TOLERANCE||Math.max(head(left),head(right))-sill<=INCH_TOLERANCE)return [];
 const pieces=[];
 let piece=null;
 for(let i=1;i<profile.length;i++){
  const a=profile[i-1],b=profile[i];
  if(b.x-a.x<=INCH_TOLERANCE)continue;
  const lo=Math.max(left,a.x),hi=Math.min(right,b.x);
  if(hi-lo<=INCH_TOLERANCE)continue;
  const slope=(b.y-a.y)/(b.x-a.x),z=x=>a.y+(x-a.x)*slope;
  const xs=[lo,hi];
  // A sloping window head can cross the panel base within this strip.
  if(head(lo)*head(hi)<0)xs.push(lo+(hi-lo)*head(lo)/(head(lo)-head(hi)));
  for(const crossing of openingRoofCrossings(opening,station(lo),station(hi),z(lo)/12,z(hi)/12)){
   const x=(crossing-start)*12;
   if(x>lo+INCH_TOLERANCE&&x<hi-INCH_TOLERANCE)xs.push(x);
  }
  xs.sort((u,v)=>u-v);
  for(let k=1;k<xs.length;k++){
   const x0=xs[k-1],x1=xs[k],z0=z(x0),z1=z(x1);
   if((z0+z1)/2<=sill+INCH_TOLERANCE){piece=null;continue}
   const head0=head(x0),head1=head(x1);
   if(Math.max(head0,head1)<=sill+INCH_TOLERANCE){piece=null;continue;}
   const h0=Math.max(sill,Math.min(z0,head0)),h1=Math.max(sill,Math.min(z1,head1));
   const last=piece?.top.at(-1);
   if(!last||Math.abs(last.x-x0)>INCH_TOLERANCE||Math.abs(last.y-h0)>INCH_TOLERANCE||h0<=sill+INCH_TOLERANCE){
    piece={top:[],touchesRoof:false};pieces.push(piece);
   }
   addPoint(piece.top,x0,h0);addPoint(piece.top,x1,h1);
   if(Math.min(z0-head0,z1-head1)<=INCH_TOLERANCE)piece.touchesRoof=true;
  }
 }
 return pieces.map(({top,touchesRoof})=>{
  const x=top[0].x,right=top[top.length-1].x,edges=[];
  if(x<=INCH_TOLERANCE)edges.push('left');
  if(right>=installedWidthInches-INCH_TOLERANCE)edges.push('right');
  if(sill<=INCH_TOLERANCE)edges.push('bottom');
  if(touchesRoof)edges.push('top');
  const points=[];
  addPoint(points,x,sill);addPoint(points,right,sill);
  for(let i=top.length-1;i>=0;i--)addPoint(points,top[i].x,top[i].y);
  if(points.length>1&&Math.abs(points.at(-1).x-x)<=INCH_TOLERANCE&&Math.abs(points.at(-1).y-sill)<=INCH_TOLERANCE)points.pop();
  return {openingId:opening.id,kind:opening.kind,cutType:edges.length?'notch':'cutout',edges,
   headLeftInches:top[0].y,headRightInches:top.at(-1).y,
   xInches:x,yInches:sill,widthInches:right-x,heightInches:Math.max(...top.map(p=>p.y))-sill,points};
 });
}

const cellArea=cells=>cells.reduce((sum,c)=>sum+(c.right-c.left)*(c.top-c.bottom),0);

export function wallPanelLayout(state){
 const defaults={...wallPanelDefaults,...state.wallPanels},rows=[];
 for(const [index,wall] of [...getWalls(state),...gableInfills(state)].entries()){
  const settings=wall.panelSettings?{...wallPanelDefaults,...wall.panelSettings}:defaults;
  const {a,b,widthFeet}=wall;
  if(widthFeet<=0||wallBlankHeight(wall,0,widthFeet)<=0)continue;
  const unfit=new Set();
  for(const o of wall.openings){
   try{validateOpening(wall,o)}catch{unfit.add(o)}
  }
  const profileNeedsReview=Boolean(wall.profile?.needsReview);
  const {siding:cells,masonry:masonryCells}=wallFinishCells(wall);
  const band=wall.finish?.height||0;
  const coverage=settings.width/12,lead=panelLead(settings)/12,total=Math.ceil((widthFeet+lead)/coverage-1e-7),panels=[];
  if(total>12000)throw Error('Wall is too long for the selected coverage.');
  const at=x=>({x:a.x+(b.x-a.x)*x/widthFeet,y:a.y+(b.y-a.y)*x/widthFeet});
  for(let i=0;!settings.reference&&cells.length&&i<total;i++){
   const gridStartFeet=i*coverage-lead,start=Math.max(0,gridStartFeet),end=Math.min(widthFeet,(i+1)*coverage-lead);
   const strip=wallFinishCells(wall,start,end).siding;
   if(!strip.length)continue;
   const overlapping=wall.openings.filter(o=>o.offset<end&&o.offset+o.width>start);
   const profile=topProfile(wall,start,end),installedWidthInches=(end-start)*12;
   // Use the same low corner for top cuts and window cuts. Installed
   // mesh cells retain absolute heights above the finished floor.
   const bottom=(wall.baseHeight||0)+start*(wall.baseSlope||0);
   const base=Math.max(band,bottom);
   const profilePoints=base?aboveBand(profile,base*12):profile;
   const peakInches=profilePoints.reduce((max,p)=>Math.max(max,p.y),0),height=peakInches/12;
   const rawLengthInches=measuredPanelInches(peakInches+settings.allowance,1e-7);
   const cutouts=overlapping.flatMap(o=>openingCuts(base?{...o,sill:o.sill-base}:o,start,installedWidthInches,profilePoints));
   if(wall.infill){
    const x=(base-bottom)*12/wall.baseSlope;
    const rise=Math.min(profilePoints.at(-1).y,wall.baseSlope*(installedWidthInches-x));
    if(rise>INCH_TOLERANCE)cutouts.push({openingId:wall.id+'-base',kind:'Lower roof',cutType:'slope cut',edges:['bottom','right'],
     headLeftInches:0,headRightInches:rise,xInches:x,yInches:0,widthInches:installedWidthInches-x,heightInches:rise,
     points:[{x,y:0},{x:installedWidthInches,y:0},{x:installedWidthInches,y:rise}]});
   }
   panels.push({id:`${wall.id}:panel-${i+1}`,stripNumber:i+1,gridStartFeet,startFeet:start,endFeet:end,installedWidthInches,
    rawLengthInches,profilePoints,cutouts,cutReview:profileNeedsReview||overlapping.some(o=>unfit.has(o)),a:at(start),b:at(end),height,
    ...(base?{baseHeightFeet:base}:{}),cells:strip});
  }
  standardizePanelLengths(panels,{enabled:state.settings?.groupPanelLengths===true,maxLengthFeet:settings.maxLength});
  rows.push({...wall,settings,edge:index+1,cutReview:profileNeedsReview||unfit.size>0,panels,count:panels.length,length:panels.reduce((n,p)=>Math.max(n,p.length),0),
   area:settings.reference?0:cellArea(cells),cells,masonryCells,masonryArea:cellArea(masonryCells)});
 }
 return {settings:defaults,rows,count:rows.reduce((n,r)=>n+r.count,0),area:rows.reduce((n,r)=>n+r.area,0),
  masonryArea:rows.reduce((n,r)=>n+r.masonryArea,0),
  orderArea:rows.reduce((n,r)=>n+r.panels.reduce((sum,p)=>sum+p.length*r.settings.width/12,0),0),
  oversize:rows.reduce((n,r)=>n+r.panels.filter(p=>p.oversize).length,0)};
}
