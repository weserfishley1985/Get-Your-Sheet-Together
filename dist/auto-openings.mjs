import {drawingScale, linesOn} from './cad-measurements.mjs';
import {validateOpening} from './walls.mjs';

// Coordinates run left to right as seen from outside, matching getWalls.
const sides = ['South', 'East', 'North', 'West'];
const near = (a,b,tolerance=1/24) => Math.abs(a-b) <= tolerance;
const center = l => (l.x + (l.right ?? l.x))/2;
const quarterInch = n => Math.round(n*48)/48;

function elevation(line,front) {
  const name=line.text.replace(/\bFR0NT\b/,'FRONT')
    .replace(/\b(EXTERIOR|SIDE|WALL)\b/g,'').replace(/[-: ]+/g,' ').trim();
  const m=/^(\w+) ELEV(?:ATION)?\.?$|^ELEV(?:ATION)?\.? (\w+)$/.exec(name);
  if(!m)return;
  const key=m[1]||m[2], relative=['FRONT','RIGHT','REAR','LEFT'].indexOf(key==='BACK'?'REAR':key);
  return relative<0 ? sides.find(s=>s.toUpperCase()===key) : sides[(sides.indexOf(front)+relative)%4];
}

// A schedule can identify a single assembly drawn as multiple adjacent
// leaves. It never supplies positions, nor does a quantity create a frame.
function scheduleRows(lines) {
  const result=[];
  const headers=lines.filter(l=>/^(DOOR|WINDOW) SCHEDULE$/.test(l.text));
  for(const title of headers.slice(0,8)){
    const h=title.height,kind=title.text.startsWith('DOOR')?'Door':'Window';
    const header=lines.find(l=>/^WIDTH(?: HEIGHT\b.*)?$/.test(l.text) &&
      near(center(l),center(title),10*h) && l.y>title.y && l.y<title.y+4*h);
    if(!header)continue;
    const gap=header.height;
    const heightColumn=header.text==='WIDTH' ? lines.find(l=>/^HEIGHT\b/.test(l.text) &&
      near(l.y,header.y,gap*.5) && l.x>header.x && l.x<header.x+12*gap) : header;
    if(!heightColumn)continue;
    const cells=lines.filter(l=>l.y>header.y && near(l.x,header.x,24*gap) && l.x>=header.x-gap)
      .sort((a,b)=>a.y-b.y);
    const feet=text=>{
      const match=/^(\d{1,2})\s*'(?:\s*-?\s*(\d{1,2})\s*")?$/.exec(text);
      if(!match || Number(match[2])>=12)return null;
      return Number(match[1])+Number(match[2]||0)/12;
    };
    let last=header.y;
    for(let i=0;i<cells.length && cells[i].y-last<5*gap;){
      const y=cells[i].y,row=[];
      while(i<cells.length && cells[i].y-y<gap*.55)row.push(cells[i++]);
      row.sort((a,b)=>a.x-b.x);
      const width=feet(row[0]?.text),height=feet(row[1]?.text);
      if(!width || !height || !near(row[0].x,header.x,2*gap) || row[1].x>heightColumn.right+gap)continue;
      const note=row.slice(2).map(l=>l.text).join(' ');
      result.push({width,height,kind:/\b(GARAGE|OVERHEAD|ROLL[- ]?UP)\b/.test(note)?'Garage door':kind,
        count:/^\d{1,3}$/.test(row[2]?.text)?+row[2].text:0, assembly:/\b(PANEL|SLIDING|FOLD)\b/.test(note)});
      last=y;
    }
  }
  return result;
}

function wallShape(side,{width,depth,roofType,pitch,wallHeight,downslope,ridge}) {
  const i=sides.indexOf(side), span=i%2?depth:width, slope=pitch/12;
  const gable=roofType==='gable' && ridge===(i%2?'EW':'NS');
  function top(x) {
    if(gable)return wallHeight+Math.min(x,span-x)*slope;
    if(roofType!=='shed')return wallHeight;
    // On the low wall both stations are at the eave. On the two rake
    // walls the low eave is either to our right or to our left.
    const run=[0,span-x,i%2?width:depth,x][(4+sides.indexOf(downslope)-i)%4];
    return wallHeight+run*slope;
  }
  const xs=gable?[0,span/2,span]:[0,span];
  const segments=xs.slice(1).map((right,j)=>({left:xs[j],right,topLeft:top(xs[j]),topRight:top(right)}));
  return {widthFeet:span,profile:{segments},left:top(0),right:top(span),peak:Math.max(...xs.map(top))};
}

// Locate the facade independently of its window pattern. Require both
// vertical corners at the measured wall span. Prefer a base line that
// terminates at both corners, then corroborate with a finished floor datum.
function anchor(paths,lines,title,scale,wall) {
  const span=wall.widthFeet*scale, x=center(title)-span/2;
  const minY=title.y-Math.max(7*title.height,wall.peak*scale*.6);
  const tolerance=scale/12, ends=[[],[]], bases=[[],[]];
  const levels=lines.filter(l=>/\bFLOOR (?:LVL|LEVEL)\b|\bFIN(?:ISH(?:ED)?)?\.? FLOOR\b|\bF\.?F\.?E\b/.test(l.text) &&
    l.y>=minY && l.y<=title.y && near(l.x,center(title),span)).slice(0,20);
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i], bottom=Math.max(a.y,b.y);
    if(bottom<minY || bottom>title.y)continue;
    const height=Math.abs(a.y-b.y), width=Math.abs(a.x-b.x);
    if(width<scale*.01 && height>scale*.4*Math.min(wall.left,wall.right)){
      for(const j of [0,1]){
        const expected=(j?wall.right:wall.left)*scale;
        if(near(a.x,x+j*span,span*.24) && height>=expected*.4 && height<=expected*1.2)
          ends[j].push({x:a.x,bottom,fit:Math.abs(1-height/expected)});
      }
    }else if(height<scale*.01 && width>=scale && width<=span+tolerance){
      for(const p of [a,b])for(const j of [0,1])if(near(p.x,x+j*span,span*.24))bases[j].push(p);
    }
  }
  if(ends.some(list=>!list.length || list.length>1500) || bases.some(list=>list.length>4000))return;
  const candidates=[];
  let checks=0;
  for(const a of ends[0])for(const b of ends[1]){
    if(!near(b.x-a.x,span,tolerance) || !near(a.bottom,b.bottom,scale*.6))continue;
    if(++checks>1000)return;
    const bottom=Math.min(a.bottom,b.bottom);
    const floors=bases.map((list,j)=>list.filter(p=>near(p.x,j?b.x:a.x,tolerance) && near(p.y,bottom,scale*.6)));
    if(floors[0].length*floors[1].length>4000)return;
    const shared=floors[0].filter(p=>floors[1].some(q=>near(p.y,q.y,tolerance)));
    // Use the line nearest the two corner feet. A nearby mortar course
    // can also meet both exterior edges several inches above the floor.
    const ground=shared.reduce((y,p)=>Math.abs(p.y-bottom)<Math.abs(y-bottom)?p.y:y,Infinity);
    const base=Number.isFinite(ground)?ground:bottom;
    const level=levels.some(l=>near(l.y+l.height*.5,base,scale*.4));
    if(!shared.length && !level && a.fit+b.fit>.3)continue;
    const score=(shared.length?4:0)+(level?2:0)-Math.abs(a.x-x)/span-
      Math.abs(b.x-a.x-span)/tolerance-a.fit-b.fit-(title.y-bottom)/span;
    candidates.push({x:a.x,y:base,score});
  }
  const [best,...others]=candidates.sort((a,b)=>b.score-a.score);
  if(others.some(p=>best.score-p.score<.05 && (!near(best.x,p.x,tolerance) || !near(best.y,p.y,tolerance))))return;
  return best;
}

// Some CAD exporters stroke every edge separately. Follow actual matching
// endpoints around four sides, never extend nearby lines through gaps.
function* outlines(paths,at,scale,wall){
  const jambs=new Map(),sills=[],heads=new Set();
  const key=p=>Math.round((p.x-at.x)*48/scale)+','+Math.round((p.y-at.y)*48/scale);
  for(const path of paths){
    if(path.length!==2){yield path;continue;}
    const [a,b]=path;
    if([a,b].some(p=>p.x<at.x || p.x>at.x+wall.widthFeet*scale || p.y>at.y || p.y<at.y-wall.peak*scale))continue;
    if(near(a.x,b.x,scale*.01)){
      const [top,base]=a.y<b.y?[a,b]:[b,a];
      const id=key(base);
      if(!jambs.has(id))jambs.set(id,top);
      else if(jambs.get(id) && key(jambs.get(id))!==key(top))jambs.set(id,null);
    }else{
      const [l,r]=a.x<b.x?[a,b]:[b,a];
      heads.add(key(l)+'/'+key(r));
      if(near(a.y,b.y,scale*.01))sills.push([l,r]);
    }
  }
  for(const [l,r] of sills){
    const a=jambs.get(key(l)),b=jambs.get(key(r));
    if(a && b && heads.has(key(a)+'/'+key(b)))yield [l,a,b,r,l];
  }
}

// Read a closed frame or an open three-sided outline. The two jambs
// may have different heights, but they must share a level sill.
function readFrame(path,at,scale,wall) {
  if(path.length!==4 && path.length!==5)return;
  if(path.length===5 && (!near(path[0].x,path[4].x,scale*.01) || !near(path[0].y,path[4].y,scale*.01)))return;
  const points=path.slice(0,4).map(p=>({x:quarterInch((p.x-at.x)/scale),y:quarterInch((at.y-p.y)/scale)}));
  if(points.some(p=>p.x<0 || p.x>wall.widthFeet+.01 || p.y<0 || p.y>wall.peak+.01))return;
  if(points[0].x===points[2].x || points[1].x===points[3].x)return;
  const [a,b,c,d]=[...points].sort((a,b)=>a.x-b.x || a.y-b.y);
  if(a.x!==b.x || c.x!==d.x || a.y!==c.y)return;
  for(let i=0;i<4;i++){
    const p=points[i],q=points[(i+1)%4];
    if(p.x!==q.x && (p.y===a.y)!==(q.y===a.y))return;
  }
  const width=quarterInch(c.x-a.x),height=quarterInch(b.y-a.y),endHeight=quarterInch(d.y-c.y);
  const tall=Math.max(height,endHeight);
  if(width<.6 || Math.min(height,endHeight)<.25 || tall<.5 || tall>width*8 || width>tall*10)return;
  if(width>=wall.widthFeet*.95 && tall>=wall.peak*.8)return;
  return {x:a.x,right:c.x,y:a.y,top:b.y,end:d.y,width,height,endHeight};
}

function inset(frame,inner) {
  const gaps=[inner.x-frame.x,frame.right-inner.right,inner.y-frame.y,frame.top-inner.top,frame.end-inner.end];
  return gaps.every(g=>g>=0 && g<=1) && gaps.filter(g=>g>.03).length>=4;
}

function matchSize(rows,frame) {
  return rows.find(r=>near(r.width,frame.width) && near(r.height,frame.height) &&
    near(frame.height,frame.endHeight) && ((r.kind==='Window')===(frame.y>.15)));
}

function combine(frames,rows) {
  const groups=[];
  for(let i=0;i<frames.length;i++){
    const first=frames[i],single=matchSize(rows,first);
    let group=first;
    for(let j=i+1;j<frames.length && j<=i+12;j++){
      const next=frames[j];
      if(!near(frames[j-1].right,next.x) || !near(first.y,next.y) || !near(first.top,next.top) ||
        !near(next.top,next.end) || !near(first.top,first.end))break;
      const merged={...first,right:next.right,width:quarterInch(next.right-first.x)};
      const match=matchSize(rows,merged);
      if(match && (!single || match.assembly)){
        group=merged;
        i=j;
        break;
      }
    }
    groups.push(group);
  }
  return groups;
}

function readView(paths,lines,title,side,wall,rows,page) {
  const local=lines.filter(l=>near(l.y,title.y,3*title.height) && near(center(l),center(title),8*title.height));
  const scale=drawingScale(local)||drawingScale(lines);
  if(!scale)return;
  const at=anchor(paths,lines,title,scale,wall);
  if(!at)return;
  const frames=[];
  for(const path of outlines(paths,at,scale,wall)){
    const f=readFrame(path,at,scale,wall);
    if(f)frames.push(f);
    if(frames.length>1500)return;
  }
  const outer=[];
  for(const f of frames.sort((a,b)=>b.width-a.width || b.height-a.height)){
    if(outer.some(o=>o.x<=f.x && o.right>=f.right && o.y<=f.y && o.top>=f.top && o.end>=f.end))continue;
    if(matchSize(rows,f) || frames.some(g=>inset(f,g)))outer.push(f);
  }
  const openings=[];
  let skipped=false;
  for(const f of combine(outer.sort((a,b)=>a.y-b.y || a.x-b.x),rows)){
    const size=matchSize(rows,f);
    const sectional=f.y<=.15 && frames.filter(g=>g.x>=f.x && g.right<=f.right && g.y>=f.y &&
      g.top<=f.top && g.height<f.height*.4 && g.width>=f.width*.8).length>=3;
    const kind=size?.kind || (f.y>.15 || f.height<5 ? 'Window' : sectional?'Garage door':'Door');
    const row={side,kind,offset:f.x,width:f.width,sill:f.y,height:f.height,
      ...(f.height!==f.endHeight?{endHeight:f.endHeight}:{}),
      source:'Sheet '+page+' · '+title.text+' · scaled frame'+(size?', within ½ in of schedule size':'')};
    try { validateOpening(wall,row,openings); }
    catch { skipped=true; continue; }
    openings.push(row);
  }
  return {openings,skipped,registration:{number:page,side,x:at.x,y:at.y,scale}};
}

export async function detectOpenings(doc,values) {
  const openings=[],notes=[],views=new Map();
  const partial=()=>({openings,notes,complete:false});
  if(typeof doc.paths!=='function' || ![values.width,values.depth,values.wallHeight].every(v=>v>0 && Number.isFinite(v)))return partial();
  const roofType=values.roofType??values.roof;
  if((roofType==='shed' && !sides.includes(values.downslope)) ||
    (roofType==='gable' && !['NS','EW'].includes(values.ridge)) ||
    (['gable','shed'].includes(roofType) && !(Number.isFinite(values.pitch) && values.pitch>0)))return partial();
  const front=sides.includes(values.frontSide)?values.frontSide:'South';
  const sheets=doc.pages.map(page=>({number:page.number,lines:linesOn(page).filter(l=>l.axis==='x')}));
  const rows=sheets.flatMap(sheet=>scheduleRows(sheet.lines));
  if(rows.length>500){notes.push('Too many schedule entries to match to one building. Check openings manually.');return partial();}
  let count=0;
  for(const {number,lines} of sheets){
    const titles=lines.filter(l=>elevation(l,front));
    if(!titles.length)continue;
    count+=titles.length;
    if(count>16){notes.push('Too many elevation views to assign to one building. Check openings manually.');return partial();}
    const paths=await doc.paths(number);
    for(const title of titles){
      const side=elevation(title,front);
      const view=readView(paths,lines,title,side,wallShape(side,{...values,roofType}),rows,number);
      if(view)views.set(side,views.has(side)?null:view);
    }
  }
  if(!count)return partial();
  let skipped=false;
  for(const side of sides){
    const view=views.get(side);
    if(!view){notes.push('Check '+side+' openings. Could not isolate a single scaled elevation.');continue;}
    if(!view.openings.length)notes.push('No frames confirmed on the '+side+' wall. Check for missing openings.');
    if(view.skipped)skipped=true;
    openings.push(...view.openings);
  }
  if(openings.length>200){openings.length=0;notes.push('More than 200 possible openings. Check the elevation sheets manually.');return partial();}
  if(skipped)notes.push('Some frame outlines overlap or exceed a wall. Check these elevations manually.');
  if(openings.length)notes.push('Review '+openings.length+' openings estimated from elevations and rounded to ¼ in. Check sizes, offsets and sill heights against the drawings.');
  const scheduled=rows.filter(r=>r.kind==='Window');
  const mismatch=scheduled.some(r=>r.count && scheduled.filter(s=>near(s.width,r.width)&&near(s.height,r.height))
    .reduce((sum,s)=>sum+s.count,0)!==openings.filter(o=>o.kind==='Window' && near(o.width,r.width) && near(o.height,r.height)).length);
  if(mismatch)notes.push('The window schedule and elevation counts differ. Check missing or combined windows.');
  return {openings,notes,views:[...views.values()].filter(Boolean).map(v=>v.registration),complete:!mismatch && !skipped && sides.every(side=>views.get(side)?.openings.length>0)};
}
