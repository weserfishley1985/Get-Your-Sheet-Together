// Paper coordinates are displayed PDF points (origin top left). Building
// stations are feet east or north from the SW wall corner. Post sizes are inches.
import {linesOn, drawingScale} from './cad-measurements.mjs';

const roofTitle = /^ROOF (?:FRAMING )?PLAN$/;
const foundationTitle = /^(?:SLAB AND )?FOUNDATION PLAN$/;
const viewTitle = /^(FRONT|REAR|LEFT|RIGHT|NORTH|SOUTH|EAST|WEST) (?:EXTERIOR )?ELEVATION$/;
const sides = ['South', 'West', 'North', 'East'];
const horizontal = side => side==='North' || side==='South';
const reversed = side => side==='North' || side==='West';
const near = (a,b) => Math.abs(a-b) <= .12; // plotting/rounding tolerance in points
const unique = list => [...new Set(list)];
const between = (v,a,b) => v >= a-.12 && v <= b+.12;
const inside = ({x,y},r) => between(x,r.left,r.right) && between(y,r.top,r.bottom);
const inch = ft => Math.round(ft*12)/12;
const centerX = l => l.x + ((l.right ?? l.x)-l.x)/2;

function geometry(paths) {
  if (!Array.isArray(paths)) return null;
  const segments=[], boxes=[];
  for (const path of paths) {
    if (segments.length + path.length > 150000) return null;
    let squareCorners = path.length===5 && near(path[0].x,path[4].x) && near(path[0].y,path[4].y);
    for (let i=1; i<path.length; i++) {
      const a=path[i-1], b=path[i];
      if (![a.x,a.y,b.x,b.y].every(Number.isFinite)) return null;
      const left=Math.min(a.x,b.x), right=Math.max(a.x,b.x);
      const top=Math.min(a.y,b.y), bottom=Math.max(a.y,b.y);
      const w=right-left, h=bottom-top;
      segments.push({left,right,top,bottom,w,h,dy:a.x<b.x ? b.y-a.y : a.y-b.y});
      if ((w<=.12)===(h<=.12)) squareCorners=false;
    }
    if (squareCorners) {
      const [a,b,c,d]=path;
      if (!near(a.x,c.x) && !near(a.y,c.y) && !near(b.x,d.x) && !near(b.y,d.y)) {
        boxes.push({left:Math.min(a.x,c.x), right:Math.max(a.x,c.x),
          top:Math.min(a.y,c.y), bottom:Math.max(a.y,c.y)});
      }
    }
  }
  return {segments,boxes};
}

function pitches(lines) {
  const labels=[];
  for (const l of lines) {
    const m=/^(\d+(?:\.\d+)?)\s*[:/]\s*12$/.exec(l.text);
    if (!m || Number(m[1])>24) continue;
    const halfLength=centerX(l)-l.x;
    labels.push({pitch:Number(m[1]), x:l.axis==='y'?l.x:l.x+halfLength, y:l.axis==='y'?l.y-halfLength:l.y});
  }
  return labels;
}

// Accept an outline only when both dimensions imply the same overhang,
// the footprint fits and the pitch tags on that outline agree.
function mainBox({segments,scale,labels},v) {
  const tops=segments.filter(s=>s.h<=.12 && between(s.w,v.width*scale,(v.width+40)*scale));
  const ends=segments.filter(s=>s.w<=.12 && between(s.h,v.depth*scale,(v.depth+40)*scale));
  if (tops.length>200 || ends.length>200) return null;
  const matches=[];
  for (const a of tops) {
    const {left,right,top}=a;
    const overhang=inch((a.w/scale-v.width)/2);
    if (overhang<0 || overhang>20 || !near(a.w,(v.width+2*overhang)*scale)) continue;
    const bottom=top+(v.depth+2*overhang)*scale;
    if (!tops.some(b=>near(b.left,left) && near(b.right,right) && near(b.top,bottom))) continue;
    if (![left,right].every(x=>ends.some(e=>near(e.left,x) && near(e.top,top) && near(e.bottom,bottom)))) continue;
    const box={left,right,top,bottom,overhang};
    const tags=labels.filter(l=>inside(l,box));
    if (tags.length && tags.every(t=>t.pitch===v.pitch) &&
        !matches.some(r=>near(r.left,left) && near(r.top,top) && r.overhang===overhang)) matches.push(box);
  }
  return matches.length===1 ? matches[0] : null;
}

// Work in a local frame with s along a wall, r out from the main fascia.
// Two returns must actually touch the fascia and the same outer edge.
// Shared edges split into separate runs at each intermediate return.
function attached(plan,box,side,v) {
  const {segments,scale,labels}=plan;
  const alongX=horizontal(side), span=alongX?v.width:v.depth;
  const width=(span+2*box.overhang)*scale;
  const local=(x,y)=>({
    s:alongX ? x-box.left : box.bottom-y,
    r:side==='North'?box.top-y : side==='South'?y-box.bottom : side==='West'?box.left-x : x-box.right
  });
  const returns=[], outer=[], result=[];
  for (const p of segments) {
    const a=local(p.left,p.top), b=local(p.right,p.bottom);
    const r=Math.max(a.r,b.r), s=Math.min(a.s,b.s), end=Math.max(a.s,b.s);
    if (r<.25*scale || r>(200-box.overhang)*scale || !between(s,0,width) || !between(end,0,width)) continue;
    if (near(s,end) && near(Math.min(a.r,b.r),0)) returns.push({r,s});
    if (near(a.r,b.r) && end-s>=.5*scale-.12) outer.push({r,s,end});
  }
  if (returns.length>512 || outer.length>4096) return null;
  for (const edge of outer) {
    const stations=returns.filter(t=>near(t.r,edge.r) && between(t.s,edge.s,edge.end))
      .map(t=>t.s).sort((a,b)=>a-b);
    for (let i=1; i<stations.length; i++) {
      const a=stations[i-1],b=stations[i];
      if (b-a<.5*scale-.12) continue;
      const start=inch(a/scale-box.overhang),end=inch(b/scale-box.overhang);
      const projection=inch(edge.r/scale+box.overhang);
      if (!near(a,(start+box.overhang)*scale) || !near(b,(end+box.overhang)*scale) ||
          !near(edge.r,(projection-box.overhang)*scale)) return null;
      if (start>=span || end<=0 || projection<.5 || end-start<.5 ||
          result.some(c=>c.start===start && c.end===end && c.projection===projection)) continue;
      const tags=labels.filter(l=>{
        const {s,r}=local(l.x,l.y);
        return r>0 && r<=edge.r && between(s,a,b);
      });
      const pitchValues=unique(tags.map(l=>l.pitch));
      if (pitchValues.length!==1 || result.some(c=>start<c.end && end>c.start) || result.length>=32) return null;
      result.push({side,start,end,projection,pitch:pitchValues[0],tags});
    }
  }
  return result;
}

// Relative elevation names require independent plan orientation evidence.
function frontSide(sheets) {
  const votes=[];
  for (const {lines} of sheets) {
    const anchors=name=>lines.filter(l=>l.axis==='x' && /^(FRONT|REAR) (PATIO|PORCH|ENTRY|DECK)$/.test(l.text) &&
      l.text.startsWith(name));
    const a=anchors('FRONT'),b=anchors('REAR');
    if (!a.length || !b.length) continue;
    const mean=(arr,key)=>arr.reduce((n,l)=>n+l[key],0)/arr.length;
    const dx=mean(a,'x')-mean(b,'x'),dy=mean(a,'y')-mean(b,'y');
    if (Math.max(Math.abs(dx),Math.abs(dy))<8*a[0].height) continue;
    if (Math.abs(dy)>1.5*Math.abs(dx)) votes.push(dy>0?'South':'North');
    if (Math.abs(dx)>1.5*Math.abs(dy)) votes.push(dx>0?'East':'West');
  }
  return unique(votes).length===1?votes[0]:null;
}

function viewSide(title,front) {
  const label=title.text.match(viewTitle)[1];
  const absolute=sides.find(s=>s.toUpperCase()===label);
  if (absolute) return absolute;
  const offset=['FRONT','LEFT','REAR','RIGHT'].indexOf(label);
  return front ? sides[(sides.indexOf(front)+offset)%4] : null;
}

// A floor label identifies the level. The actual ordinate comes from
// the concentration of line ends at the datum, not the text baseline.
function floorDatum({lines,segments},title) {
  const floor=lines.filter(l=>l.axis==='x' && /^(?:FINISHED |FIN\.? )?FLOOR (?:LVL|LEVEL)\.?$/.test(l.text) &&
    l.y<title.y && title.y-l.y<=10*title.height).sort((a,b)=>b.y-a.y)[0];
  if (!floor) return null;
  const counts=new Map();
  for (const s of segments) for (const y of [s.top,s.bottom]) {
    if (y<floor.y || y>floor.y+floor.height) continue;
    const k=Math.round(y*10)/10;
    counts.set(k,(counts.get(k)||0)+1);
  }
  const [best,next]=[...counts].sort((a,b)=>b[1]-a[1]);
  return best && best[1]>=2 && best[1]>(next?.[1]||0) ? best[0] : null;
}

function calibratedView(sheet,title,side,v,overhang) {
  const {segments,scale}=sheet;
  const floor=floorDatum(sheet,title);
  if (floor===null) return null;
  const span=horizontal(side)?v.width:v.depth;
  const run=horizontal(v.downslope)?v.depth:v.width;
  const width=(span+2*overhang)*scale;
  const crossSlope=horizontal(side)!==horizontal(v.downslope);
  const rightSide=side==='South'?'East':side==='East'?'North':side==='West'?'South':'West';
  const dy=crossSlope ? (v.downslope===rightSide?1:-1)*width*v.pitch/12 : 0;
  const wall=v.wallHeight+(crossSlope ? run/2 : side===v.downslope ? 0 : run)*v.pitch/12;
  const edges=segments.filter(s=>near(s.w,width) && near(s.dy,dy) &&
    between(centerX(title),s.left,s.right) &&
    Math.abs((floor-(s.top+s.bottom)/2)/scale-wall)<3+overhang*v.pitch/12);
  if (!edges.length || edges.some(s=>!near(s.left,edges[0].left))) return null;
  return {sheet,floor,low:edges[0].left,high:edges[0].right,overhang};
}

function eaveHeight({sheet,floor,low,high,overhang},canopy) {
  const {scale,lines,segments}=sheet;
  const a=(overhang+canopy.start)*scale,b=(overhang+canopy.end)*scale;
  const left=reversed(canopy.side)?high-b:low+a, right=reversed(canopy.side)?high-a:low+b;
  const edges=unique(segments.filter(s=>s.h<=.12 && near(s.left,left) && near(s.right,right) && s.top<floor-3*scale)
    .map(s=>s.top)).sort((a,b)=>b-a);
  if (!edges.length || edges[0]-edges.at(-1)>(2+canopy.projection*canopy.pitch/12)*scale) return null;
  const measured=(floor-edges[0])/scale;
  // Favor the stated vertical clearance when there are also trim lines
  // within four inches of it. The lower line can be a flashing or gutter.
  const printed=[];
  for (const l of lines) {
    if (l.axis!=='y' || !between(l.x,left,right)) continue;
    const m=/^(\d+)\s*'\s*(?:-?\s*(\d+)\s*")?$/.exec(l.text);
    if (!m || Number(m[2])>=12) continue;
    const h=Number(m[1])+Number(m[2]||0)/12;
    const textCenter=l.y-(centerX(l)-l.x);
    if (Math.abs(textCenter-(floor-h*scale/2))<=l.height && Math.abs(h-measured)<=4/12) printed.push(h);
  }
  if (unique(printed).length===1) return printed[0];
  if (printed.length || edges.length<2 || edges[0]-edges[1]>2*scale ||
      Math.abs(measured-inch(measured))*scale>.15) return null;
  return inch(measured);
}

// Require the full foundation perimeter and a row of matching square
// column symbols under an outer edge. Never infer a post count by spacing.
function addPosts({boxes,scale},canopies,v) {
  const walls=boxes.filter(r=>near(r.right-r.left,v.width*scale) && near(r.bottom-r.top,v.depth*scale));
  if (walls.length!==1) return;
  const [wall]=walls;
  const squares=[];
  for (const r of boxes) {
    const size=Math.round((r.right-r.left)*12/scale);
    if (size<4 || size>20 || !near(r.right-r.left,size*scale/12) || !near(r.bottom-r.top,size*scale/12)) continue;
    const x=inch(((r.left+r.right)/2-wall.left)/scale);
    const y=inch((wall.bottom-(r.top+r.bottom)/2)/scale);
    squares.push({x,y,size});
  }
  for (const c of canopies) {
    const row=new Map();
    for (const {x,y,size} of squares) {
      const s=horizontal(c.side)?x:y;
      const r=c.side==='North'?y-v.depth:c.side==='South'?-y:c.side==='West'?-x:x-v.width;
      if (s<c.start || s>c.end || r<c.projection*.65 || r>c.projection) continue;
      const along=(s-c.start)/(c.end-c.start);
      const across=c.side==='South' || c.side==='West' ? 1-r/c.projection : r/c.projection;
      const post=horizontal(c.side)?{u:along,v:across,size}:{u:across,v:along,size};
      row.set([s,r,size].join(','),{post,r,size});
    }
    const entries=[...row.values()];
    if (entries.length>=2 && entries.length<=32 && entries.every(e=>e.r===entries[0].r && e.size===entries[0].size)) {
      c.posts=entries.map(e=>e.post);
    }
  }
}

// Compare the upper end of an attached plane with the lowest point of
// the host wall along that run. A roof above the wall needs manual review.
function fitsWall(c,eave,v) {
  const length=horizontal(c.side)?v.width:v.depth;
  const run=horizontal(v.downslope)?v.depth:v.width;
  const lowStation=v.downslope==='West'||v.downslope==='South';
  const nearest=horizontal(c.side)===horizontal(v.downslope) ?
    (c.side===v.downslope ? 0 : run) : Math.max(0,lowStation ? c.start : length-c.end);
  const height=v.wallHeight+nearest*v.pitch/12;
  return eave+c.projection*c.pitch/12<=height+1e-6;
}

const incomplete = note => ({notes:note?[note]:[],complete:false});

export async function detectRoofLayout(doc,values) {
  const v=values;
  if ((v.roofType??v.roof)!=='shed' || !sides.includes(v.downslope) ||
      ![v.width,v.depth,v.pitch,v.wallHeight].every(n=>Number.isFinite(n) && n>0) ||
      typeof doc.paths!=='function') return incomplete();
  const sheets=doc.pages.map(page=>{
    const lines=linesOn(page);
    return {number:page.number,lines,scale:drawingScale(lines),titles:lines.filter(l=>l.axis==='x')};
  });
  const matching=pattern=>sheets.filter(s=>s.scale && s.titles.some(t=>pattern.test(t.text)));
  const allPlans=matching(roofTitle).map(p=>({...p,labels:pitches(p.lines)})).filter(p=>p.labels.length);
  const primary=allPlans.filter(p=>p.titles.some(l=>l.text==='ROOF PLAN'));
  const plans=primary.length?primary:allPlans;
  if (plans.length!==1 || plans[0].labels.length>256) return incomplete('Check the roof plan scale, pitch labels and overhangs.');
  const [plan]=plans;
  const vectors=geometry(await doc.paths(plan.number));
  if (!vectors) return incomplete('The roof plan has too many lines to match safely.');
  const drawing={...plan,...vectors};
  const box=mainBox(drawing,v);
  if (!box || box.overhang*v.pitch/12>=v.wallHeight) return incomplete('No unique roof perimeter agreed with the building dimensions and slope.');
  const runs=sides.map(side=>attached(drawing,box,side,v));
  const expected=runs.flat();
  if (runs.includes(null) || expected.length>32) return incomplete('Review overlapping or unlabeled projections on the roof plan.');
  const unmatched=plan.labels.filter(l=>!inside(l,box) && !expected.some(c=>c.tags.includes(l)));
  const views=[];
  if (expected.length) {
    const front=sides.includes(v.frontSide)?v.frontSide:frontSide(sheets);
    const elevations=matching(viewTitle);
    if (elevations.length>12) return incomplete('Multiple elevation sets need review.');
    for (const page of elevations) {
      const titles=page.titles.filter(t=>viewTitle.test(t.text));
      if (titles.length>16) continue;
      const data=geometry(await doc.paths(page.number));
      if (!data) continue;
      const sheet={...page,...data};
      for (const t of titles) {
        const side=viewSide(t,front);
        if (!side || !expected.some(c=>c.side===side)) continue;
        const view=calibratedView(sheet,t,side,v,box.overhang);
        if (view) views.push({...view,side});
      }
    }
  }
  const canopies=[];
  const notes=[];
  for (const {tags,...c} of expected) {
    const heights=unique(views.filter(view=>view.side===c.side).map(view=>eaveHeight(view,c)).filter(h=>h!==null));
    if (heights.length!==1 || heights[0]<=0 || heights[0]>200 || !fitsWall(c,heights[0],v)) {
      notes.push('Check the '+c.side.toLowerCase()+' projection from '+inch(c.start).toFixed(2)+' to '+inch(c.end).toFixed(2)+' ft. Its eave could not be confirmed.');
      continue;
    }
    const number=1+canopies.filter(other=>other.side===c.side).length;
    canopies.push({...c,name:c.side+' canopy '+number,eave:heights[0]});
  }
  const foundations=matching(foundationTitle);
  if (canopies.length && foundations.length===1) {
    const [foundation]=foundations;
    const data=geometry(await doc.paths(foundation.number));
    if (data) addPosts({...foundation,...data},canopies,v);
  }
  if (unmatched.length) notes.push('Some pitch labels were outside the matched roof outlines. Review the remaining projections.');
  const complete=!notes.length;
  const pages=unique(views.map(view=>view.sheet.number));
  notes.push('Measured the overhang on roof plan page '+plan.number+'.'+
    (canopies.length ? ' Check canopy clearances on elevation '+(pages.length===1?'page ':'pages ')+pages.join(', ')+'.' : '')+
    (canopies.some(c=>c.posts) ? ' Verify the post symbols on foundation page '+foundations[0].number+'.' : '')+
    ' Review the scaled dimensions, rounded to the nearest inch.');
  return {shedLayout:{overhang:box.overhang,canopies},notes,complete};
}

