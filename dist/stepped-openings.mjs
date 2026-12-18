import {drawingScale,linesOn} from './cad-measurements.mjs';
import {wallFrames} from './stepped-walls.mjs';

// A schedule supplies type and nominal size, a tagged break in the exterior
// framing supplies the station, and the matching elevation supplies the sill.
// Paper coordinates are displayed PDF points, building coordinates are feet.
const tag=/^[WD]\d{1,3}[A-Z]?$/;
const near=(a,b,t)=>Math.abs(a-b)<=t;
const inch=n=>Math.round(n*12)/12;
const mid=l=>(l.x+l.right)/2;
const centerY=l=>l.y-l.height*.4;
const median=nums=>nums.sort((a,b)=>a-b)[Math.floor(nums.length/2)];
function sheet(page){
  // Bold or outlined CAD text can be plotted repeatedly at the same point.
  const labels=new Map();
  for(const l of linesOn(page)){
    if(l.axis!=='x'||!Number.isFinite(l.right))continue;
    labels.set([l.text,Math.round(l.x),Math.round(l.y)].join('/'),l);
  }
  const lines=[...labels.values()];
  return {number:page.number,lines,tags:lines.filter(l=>tag.test(l.text))};
}

function schedule(sheets){
  const byTag=new Map();
  for(const {lines,tags,number} of sheets){
    if(lines.length>5000 || tags.length>500)continue;
    const headers=lines.filter(l=>/^(?:NUMBER|MARK)\b/.test(l.text));
    for(const h of headers.slice(0,8)){
      const columns=lines.filter(l=>near(l.y,h.y,h.height*.4) && l.x>=h.x && l.x<h.x+23*h.height)
        .sort((a,b)=>a.x-b.x).map(l=>l.text).join(' ');
      if(!/^(?:NUMBER|MARK) LABEL QTY\.? FLOOR SIZE\b/.test(columns))continue;
      const ids=tags.filter(l=>near(l.x,h.x,h.height) && l.y>h.y).sort((a,b)=>a.y-b.y);
      let previous=h.y;
      for(const id of ids){
        if(id.y-previous>h.height*3)break;
        previous=id.y;
        const row=lines.filter(l=>near(l.y,id.y,h.height*.4) && l.x>id.x+h.height && l.x<id.x+30*h.height)
          .sort((a,b)=>a.x-b.x).map(l=>l.text).join(' ');
        // Unit labels encode feet and inches on each axis. Cross-check
        // against the rough opening, which may include additional clearance.
        const m=/^(\d{4,6})[A-Z]* (\d{1,3}) (\d{1,2}) \1[A-Z]*\b/.exec(row);
        const rough=/\b(\d+(?:\.\d+)?)"\s*[X×]\s*(\d+(?:\.\d+)?)"/.exec(row);
        if(!m || !rough || !Number(m[2]) || /\b(?:IN|INT|INTERIOR)\b/.test(row))continue;
        const sizes=[],inches=code=>Number(code.slice(0,-1))*12+Number(code.at(-1));
        for(const split of [2,3]){
          if(m[1].length-split<2 || m[1].length-split>3)continue;
          const w=inches(m[1].slice(0,split)),h=inches(m[1].slice(split));
          if(w>0 && h>0 && +rough[1]>=w && +rough[1]<=w+8 && +rough[2]>=h && +rough[2]<=h+4)sizes.push([w,h]);
        }
        if(sizes.length!==1)continue;
        const [[width,height]]=sizes;
        const kind=id.text.startsWith('W')?'Window':/\b(?:GARAGE|OVERHEAD|SECTIONAL)\b/.test(row)?'Garage door':'Door';
        const exterior=kind!=='Door' || /\b(?:EX|EXT|EXTERIOR)\b/.test(row);
        const spec={width:width/12,height:height/12,count:+m[2],floor:+m[3],kind,number,exterior};
        const existing=byTag.get(id.text);
        if(!byTag.has(id.text))byTag.set(id.text,spec);
        else if(existing && ['width','height','count','floor','kind'].some(k=>spec[k]!==existing[k]))byTag.set(id.text,null);
      }
    }
  }
  return byTag;
}

// Project framing intervals along each directed wall. The exterior face is
// to the right when walking the footprint counterclockwise.
function wallGaps(frames,p,q,origin){
  const {left,bottom,scale}=origin;
  const length=Math.hypot(q.x-p.x,q.y-p.y);
  const dx=(q.x-p.x)/length,dy=(q.y-p.y)/length;
  function project(x,y){
    const u=(x-left)/scale-p.x,v=(bottom-y)/scale-p.y;
    return {along:u*dx+v*dy,inward:v*dx-u*dy};
  }
  const spans=[];
  for(const r of frames){
    const a=project(r.left,r.top),b=project(r.right,r.bottom);
    const start=Math.max(0,Math.min(a.along,b.along)),end=Math.min(length,Math.max(a.along,b.along));
    if(end>start && near(Math.min(a.inward,b.inward),0,.06) && Math.max(a.inward,b.inward)<1)spans.push({start,end});
  }
  const gaps=[];
  let last=null;
  for(const {start,end} of spans.sort((a,b)=>a.start-b.start)){
    if(last!==null && start-last>.5)gaps.push({at:(last+start)/2,width:start-last});
    last=Math.max(last||0,end);
  }
  return {gaps,project,dx,dy,length};
}

const levels=/^(SECOND|2ND|UPPER|THIRD|3RD) FLOOR PLAN$/;
async function positions(doc,sheets,byTag,{footprint,bounds,width,depth}){
  const result=[];
  for(const s of sheets){
    const isFirst=s.number===bounds.number;
    const title=s.lines.find(l=>levels.test(l.text));
    if(!isFirst && !title)continue;
    const floor=isFirst?1:/^(THIRD|3RD)/.test(title.text)?3:2;
    const scale=isFirst?bounds.scale:drawingScale(s.lines);
    if(!scale || s.tags.length>500)continue;
    const tags=s.tags.filter(l=>byTag.get(l.text)?.floor===floor);
    if(!tags.length)continue;
    const frames=wallFrames(await doc.paths(s.number),scale,bounds.stud);
    if(!frames.length || frames.length>1000)continue;
    let origin=bounds;
    if(!isFirst){
      const left=Math.min(...frames.map(r=>r.left)),bottom=Math.max(...frames.map(r=>r.bottom));
      const right=Math.max(...frames.map(r=>r.right)),top=Math.min(...frames.map(r=>r.top));
      if(!near((right-left)/scale,width,.12) || !near((bottom-top)/scale,depth,.12))continue;
      origin={left,bottom,scale};
    }
    for(const [wallIndex,p] of footprint.entries()){
      const q=footprint[(wallIndex+1)%footprint.length];
      const {gaps,project,dx,dy,length}=wallGaps(frames,p,q,origin);
      const side=dx>0?'South':dx<0?'North':dy>0?'East':'West';
      const start=dx>0?p.x:dx<0?width-p.x:dy>0?p.y:depth-p.y;
      for(const {at,width:span} of gaps){
        const matches=tags.filter(l=>{
          const pt=project(mid(l),centerY(l));
          return near(pt.inward,0,1.25) && near(pt.along,at,.2) && near(byTag.get(l.text).width,span,.1);
        });
        if(matches.length!==1)continue;
        const id=matches[0].text,spec=byTag.get(id);
        const offset=Math.round((at-spec.width/2)*48)/48;
        if(offset<0 || offset+spec.width>length+.001)continue;
        if(result.some(r=>r.id===id && r.wallIndex===wallIndex && near(r.offset,offset,.05)))continue;
        result.push({id,spec,wallIndex,side,offset,station:start+at,number:s.number});
        if(result.length>200)return [];
      }
    }
  }
  return result;
}

const elevation=/^(FRONT|REAR|LEFT|RIGHT|SOUTH|NORTH|EAST|WEST) (?:EXTERIOR )?ELEVATION$/;
const sides={FRONT:'South',REAR:'North',LEFT:'West',RIGHT:'East',SOUTH:'South',NORTH:'North',EAST:'East',WEST:'West'};
// Each matching tag predicts where the left edge of this elevation lies.
// Require agreement at multiple stations, especially on mixed-scale sheets.
function register(rows,tags,scales){
  const fits=[];
  for(const scale of scales){
    const pairs=[];
    for(const l of tags)for(const r of rows)if(l.text===r.id){
      pairs.push({l,r,x:mid(l)-r.station*scale});
      if(pairs.length>2000)return;
    }
    pairs.sort((a,b)=>a.x-b.x);
    let start=0,best=[],ambiguous=false;
    for(let i=0;i<pairs.length;i++){
      while(pairs[i].x-pairs[start].x>scale*.16)start++;
      if(i-start+1>best.length){best=pairs.slice(start,i+1);ambiguous=false;}
      else if(i-start+1===best.length && pairs[start].x-best[0].x>scale*.2)ambiguous=true;
    }
    if(ambiguous)continue;
    const unique=best.filter(p=>!best.some(q=>p!==q && (p.r===q.r || p.l===q.l)));
    if(unique.length>=2 || (scales.length===1 && pairs.length===1))fits.push({scale,pairs:unique});
  }
  fits.sort((a,b)=>b.pairs.length-a.pairs.length);
  if(fits.length && fits[0].pairs.length!==fits[1]?.pairs.length)return fits[0];
}

function measure(view,lines,paths,rows,tags,number,views){
  const scales=[...new Set(lines.map(l=>drawingScale([l])).filter(Boolean))];
  if(!scales.length || scales.length>10)return [];
  const fit=register(rows,tags,scales);
  if(!fit)return [];
  const {pairs,scale}=fit;
  const thresholds=pairs.filter(p=>p.r.spec.kind!=='Window' && p.r.spec.floor===1)
    .map(({l,r})=>centerY(l)+r.spec.height*scale/2);
  const x0=Math.min(...pairs.map(p=>mid(p.l))),x1=Math.max(...pairs.map(p=>mid(p.l)));
  const datums=lines.filter(l=>/^(TOP OF SLAB|FINISH(?:ED)? FLOOR|FLOOR LVL\.?)$/.test(l.text) &&
    l.y<view.y && l.y>view.y-scale*12);
  if(!thresholds.length && (!datums.length || datums.length>8))return [];
  const estimated=median(thresholds);
  if(thresholds.some(y=>!near(y,estimated,scale*.1)))return [];
  const floors=paths.filter(p=>p.length===2 && near(p[0].y,p[1].y,.1) &&
    (thresholds.length?near(p[0].y,estimated,scale*.1):datums.some(l=>near(p[0].y,l.y+l.height*.45,scale*.15))) &&
    Math.min(p[0].x,p[1].x)<=x0 && Math.max(p[0].x,p[1].x)>=x1).map(p=>p[0].y);
  if(!floors.length || Math.max(...floors)-Math.min(...floors)>scale*.08)return [];
  const floor=median(floors);
  if(pairs.length>=2)views.push({side:rows[0].side,number,x:median(pairs.map(p=>p.x)),y:floor,scale});
  const result=[];
  for(const {l,r} of pairs){
    const {height,width,kind,number:table}=r.spec;
    const sill=inch((floor-centerY(l))/scale-height/2);
    if(sill<0 || (kind!=='Window' && Math.abs(sill)>.1))continue;
    result.push({id:r.id,wallIndex:r.wallIndex,offset:r.offset,width,height,kind,sill:kind==='Window'?sill:0,
      source:r.id+' · Schedule sheet '+table+' · Floor plan '+r.number+' · '+view.text+' sheet '+number});
  }
  return result;
}

export async function readSteppedOpenings(doc,wallInfo){
  const sheets=doc.pages.map(sheet),views=[];
  const byTag=schedule(sheets),notes=[],observed=new Map();
  const incomplete=()=>({openings:[],notes:['Check the opening schedules, framing gaps and elevation tags. No openings could be confirmed.']});
  if(!doc.paths || !byTag.size || byTag.size>200)return incomplete();
  const placed=await positions(doc,sheets,byTag,wallInfo);
  if(!placed.length || placed.length>200)return incomplete();
  for(const {number,lines,tags} of sheets){
    const titles=lines.filter(l=>elevation.test(l.text));
    if(!titles.length || titles.length>12 || !tags.length || tags.length>500)continue;
    const paths=await doc.paths(number);
    for(const t of titles){
      const side=sides[elevation.exec(t.text)[1]];
      const rows=placed.filter(r=>r.side===side);
      const labels=tags.filter(l=>titles.filter(h=>h.y>l.y).sort((a,b)=>
        Math.hypot(mid(a)-mid(l),a.y-l.y)-Math.hypot(mid(b)-mid(l),b.y-l.y))[0]===t);
      for(const row of measure(t,lines,paths,rows,labels,number,views)){
        const key=[row.id,row.wallIndex,row.offset].join('/');
        if(!observed.has(key))observed.set(key,row);
        else if(observed.get(key)?.sill!==row.sill)observed.set(key,null);
      }
    }
  }
  const openings=[...observed.values()].filter(Boolean);
  if(!openings.length || openings.length>200)return incomplete();
  const mismatches=[...byTag].filter(([id,spec])=>!spec || (spec.exterior && openings.filter(o=>o.id===id).length!==spec.count));
  if(mismatches.length)notes.push('Check schedule quantities for '+mismatches.slice(0,12).map(([id])=>id).join(', ')+'. Only confirmed exterior gaps were placed.');
  if(openings.length<placed.length)notes.push('Some framing gaps had no consistent elevation measurement. Check all omitted doors and windows.');
  notes.push(openings.length+' openings use nominal schedule sizes, positions from wall framing and estimated sills from elevation tags rounded to 1 in. Verify against the plans.');
  return {openings:openings.map(({id,...row})=>row),notes,views};
}
