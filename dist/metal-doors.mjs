// Match nominal sizes in a commercial door schedule to installed exterior
// openings. A room number or a width by itself is not an opening.
const inch = value => Math.round(value * 12) / 12;
const near = (a,b,t) => Math.abs(a-b) <= t;
const size = /^(PR\.?|PAIR)?\s*(\d{1,2})['′]\s*-?\s*(\d\d?)["″]\s*[x×]\s*(\d{1,2})['′]\s*-?\s*(\d\d?)["″]$/i;
function schedule(pages) {
  const rows = new Map();
  for(const page of pages) {
    if(!page.lines.some(l=>/\bDOOR SCHEDULE\b/i.test(l.text)) ||
       !page.lines.some(l=>/\b(?:NOMINAL|SIZE)\b/i.test(l.text)))continue;
    // Group cells by their baselines. Keep the mark immediately to the left
    // of SIZE and a positive exterior-use remark to the right on that row.
    const lines=page.lines.filter(l=>l.axis==='x').sort((a,b)=>a.y-b.y||a.x-b.x);
    for(let i=0;i<lines.length;) {
      const y=lines[i].y, tolerance=lines[i].height*.35;
      let end=i+1;
      while(end<lines.length&&lines[end].y-y<=tolerance)end++;
      const row=lines.slice(i,end).sort((a,b)=>a.x-b.x);
      i=end;
      const idx=row.findIndex(l=>size.test(l.text.trim()));
      if(idx<1)continue;
      const label=row[idx-1].text.trim();
      if(!/^[A-Z]?\d{1,5}[A-Z]?\d?$/i.test(label))continue;
      const remarks=row.slice(idx+1).map(l=>l.text).join(' ');
      const overhead=/\b(?:OVERHEAD|SECTIONAL|ROLL[- ]?UP)\b/i.test(remarks);
      if(!overhead&&!/\b(?:EGRESS|EXTERIOR|ENTRY)\b/i.test(remarks))continue;
      const [,pair,w,wi,h,hi]=size.exec(row[idx].text.trim());
      const width=(Number(w)+wi/12)*(pair?2:1),height=Number(h)+hi/12;
      if(wi>=12||hi>=12||width<2||width>60||height<5||height>60)continue;
      const mark=label.toUpperCase(),kind=overhead?'Garage door':'Door';
      if(rows.has(mark))rows.set(mark,null); // Duplicate marks require review.
      else rows.set(mark,{mark,width,height,kind,pair:!!pair,page:page.number});
    }
  }
  return [...rows.values()].filter(Boolean);
}

// On a partial first-floor plan use opposing grid bubbles to find the
// eastmost grid and recover the scale from the known office depth.
function partialFrame(page,env) {
  if(!page.lines.some(l=>/\b(?:FIRST|1ST|GROUND) FLOOR PLAN\b/i.test(l.text)))return;
  const labels=page.lines.filter(l=>l.axis==='x'&&/^[A-Z0-9]$/.test(l.text));
  if(!labels.length||labels.length>500)return;
  const maxHeight=Math.max(...labels.map(g=>g.height));
  const large=labels.filter(l=>l.height>=maxHeight*.8);
  const pairs=large.filter(a=>large.some(b=>a.text===b.text&&
    near(a.y,b.y,a.height*.25)&&b.x-a.x>page.width*.15)).sort((a,b)=>a.y-b.y);
  if(pairs.length<2)return;
  const scale=(pairs.at(-1).y-pairs[0].y)/env.officeDepth;
  if(!(scale>0)||!page.lines.some(l=>{
    const s=/(\d+)\s*\/\s*(\d+)\s*["″]\s*=\s*1['′]/.exec(l.text);
    return s&&near(72*s[1]/s[2],scale,scale*.01);
  }))return;
  const grid=large.filter(a=>a.y<pairs[0].y&&large.some(b=>a.text===b.text&&
    near(a.x,b.x,a.height*.25)&&b.y>pairs.at(-1).y)).sort((a,b)=>b.x-a.x)[0];
  if(!grid)return;
  return {x:(grid.x+grid.right)/2-env.width*scale,y:pairs[0].y-pairs[0].height*.38,scale};
}

function symbols(paths,frame,side,vertical,edge,sign,low,high) {
  const along = vertical?'y':'x', across=vertical?'x':'y';
  const position=(p,k)=>(p[k]-frame[k])/frame.scale;
  const parallels=[],rays=[],jambs=[],witness=[];
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],x=position(a,along),u=position(b,along);
    if(x<low-1||x>high+1)continue;
    const y=sign*(position(a,across)-edge),v=sign*(position(b,across)-edge);
    if(near(y,v,.03)&&y>=-1.5&&y<.4&&Math.abs(x-u)>2)
      parallels.push({mid:(x+u)/2,length:Math.abs(x-u),depth:y});
    if(!near(x,u,.03))continue;
    const from=Math.min(y,v),to=Math.max(y,v);
    if(from>0&&from<3&&to>8)witness.push(x);
    if(from>=-.2&&from<.4&&to>1.4&&to<8)rays.push({x,reach:to});
    if(from>=-1&&from<-.08&&to>=-.1&&to<.1)jambs.push(x);
  }
  return {side,vertical,edge,sign,low,high,parallels,rays,jambs,witness};
}
function trace(wall,row,station,lines,frame,shop) {
  const {width,kind,pair}=row;
  const {rays,jambs,parallels,witness,low,high}=wall;
  const valid=start=>start>=low-.02&&start+width<=high+.02&&near(start+width/2,station,width/2+1);
  if(kind==='Garage door'){
    // The paired outline of the sectional door includes the jamb allowance.
    // If a printed grid setback has matching extension lines, prefer it.
    const edges=parallels.filter(p=>near(p.length,width,.3)&&valid(p.mid-width/2));
    if(edges.length>64)return;
    const strip=edges.find(a=>edges.some(b=>near(a.mid,b.mid,.06)&&near(a.length,b.length,.06)&&
      Math.abs(a.depth-b.depth)>.04&&near(a.depth,b.depth,.35)));
    if(!strip)return;
    const start=inch(strip.mid-width/2);
    if(!wall.vertical&&Math.abs(start-shop)<2){
      for(const l of lines){
        const gap=/^(\d{1,2})["″]$/.exec(l.text);
        if(!gap||l.axis!=='x'||!near((l.x-frame.x)/frame.scale,start,6))continue;
        const dimension=shop+gap[1]/12;
        if(near(start,dimension,.3)&&witness.some(x=>near(x,dimension,.04))&&
           witness.some(x=>near(x,dimension+width,.04)))return inch(dimension);
      }
    }
    return start;
  }
  // Outward swing: require both faces of each leaf and either the opposite
  // jamb for a single door or a facing second leaf for a pair.
  const leaf=pair?width/2:width;
  const strokes=rays.filter(r=>near(r.reach,leaf,.35)&&near(r.x,station,width+1));
  if(strokes.length>64)return;
  const hinges=strokes.filter(a=>strokes.some(b=>near(a.reach,b.reach,.05)&&
    Math.abs(a.x-b.x)>.1&&near(a.x,b.x,.25)));
  const positions=[];
  for(const a of hinges){
    if(pair){
      if(hinges.some(b=>near(b.x-a.x,width,.055)))positions.push(inch(a.x));
    }else for(const direction of [-1,1]){
      if(hinges.some(b=>(b.x-a.x)*direction>.08&&near(b.x,a.x,.25))&&jambs.some(x=>near(x,a.x+direction*width,.045)))positions.push(inch(a.x+(direction<0?-width:0)));
    }
  }
  const options=[...new Set(positions.filter(valid))];
  if(options.length===1)return options[0];
}
// Reconcile a repeated bank of overhead doors with the dimension string.
// Require the printed first setback, every repeated gap, and a matching
// extension at both jambs of each bay. Do not regularize arbitrary spacing.
function dimensionBank(wall,placed,lines,frame){
  const bank=placed.filter(p=>p.side===wall.side&&p.kind==='Garage door').sort((a,b)=>a.start-b.start);
  const first=bank[0];
  if(bank.length<3||!bank.every(d=>d.width===first.width))return;
  const vertical=wall.vertical,dir=vertical?'y':'x',other=vertical?'x':'y';
  const dims=[];
  for(const l of lines){
    const m=/^(\d{1,3})['′]\s*-?\s*(\d\d?)["″]$/.exec(l.text.trim());
    if(!m||l.axis!==dir||m[2]>=12)continue;
    const a=(l[dir]-frame[dir]+(vertical?-1:1)*(l.right-l.x)/2)/frame.scale;
    const b=(l[other]-frame[other])/frame.scale;
    if((b-wall.edge)*wall.sign>0)dims.push({a,b,value:Number(m[1])+m[2]/12});
  }
  const origin=dims.find(d=>near(d.value,first.start-wall.low,.25)&&near(d.a,(first.start+wall.low)/2,1));
  if(!origin)return;
  const spacing=bank[1].start-first.start-first.width;
  const gaps=dims.filter(d=>near(d.b,origin.b,6)&&near(d.value,spacing,.25)&&d.a>first.start&&d.a<bank.at(-1).start+first.width);
  if(gaps.length!==bank.length-1||!gaps.every(d=>d.value===gaps[0].value))return;
  const pitch=first.width+gaps[0].value;
  const starts=bank.map((_,i)=>inch(wall.low+origin.value+i*pitch));
  if(!starts.every((s,i)=>near(s,bank[i].start,.25)&&wall.witness.some(x=>near(s,x,.25))&&
    wall.witness.some(x=>near(s+first.width,x,.25))))return;
  bank.forEach((door,i)=>door.start=starts[i]);
}

export async function readMetalDoors(doc,env) {
  const {frame,sheets,width,depth,shop,officeDepth}=env;
  const floor=doc.pages.find(p=>p.number===sheets.floor);
  const scheduleRows=schedule(doc.pages);
  if(!floor||!scheduleRows.length||scheduleRows.length>400)return [];
  const pages=[{page:floor,registration:frame}];
  for(const page of doc.pages)if(page!==floor){
    const registration=partialFrame(page,env);
    if(registration)pages.push({page,registration});
  }
  const byMark=new Map(scheduleRows.map(d=>[d.mark,[]]));
  for(const {page,registration:r} of pages)for(const l of page.lines){
    const tags=byMark.get(l.text.trim().toUpperCase());
    if(tags&&tags.length<=8)tags.push({l,r});
  }
  const paths=await doc.paths(sheets.floor);
  const walls=[
    ['North',false,0,-1,0,width],['South',false,depth,1,0,shop],
    ['West',true,0,-1,0,depth],['Return',true,shop,1,officeDepth,depth],
    ['East',true,width,1,0,officeDepth]
  ].map(args=>symbols(paths,frame,...args));
  const placed=[];
  for(const row of scheduleRows){
    const matches=[];
    const tags=byMark.get(row.mark);
    if(tags.length>8)continue;
    for(const {l,r} of tags){
      const x=(l.x+(l.axis==='y'?l.height*.38:(l.right-l.x)/2)-r.x)/r.scale;
      const y=(l.y-(l.axis==='y'?(l.right-l.x)/2:l.height*.38)-r.y)/r.scale;
      for(const wall of walls){
        const {side,vertical,edge,low,high}=wall;
        const station=vertical?y:x;
        if(station<low-1||station>high+1||!near(vertical?x:y,edge,5))continue;
        const start=trace(wall,row,station,floor.lines,frame,shop);
        if(start==null||matches.some(m=>m.side===side&&m.start===start))continue;
        const {width,height,kind,mark}=row;
        matches.push({side,start,width,height,kind,sill:0,mark});
      }
    }
    if(matches.length===1&&!placed.some(p=>p.side===matches[0].side&&
      p.start<matches[0].start+row.width&&p.start+p.width>matches[0].start))placed.push(matches[0]);
  }
  for(const wall of walls)dimensionBank(wall,placed,floor.lines,frame);
  if(placed.length)env.notes.push('Door schedule on sheet '+scheduleRows[0].page+' matched '+placed.length+' exterior symbols. Check nominal sizes, jambs and plotted offsets. Printed setbacks and spacing take precedence over conflicting symbols.');
  const missing=scheduleRows.length-placed.length;
  if(missing)env.notes.push(missing+' scheduled door '+(missing===1?'mark needs':'marks need')+' review against the floor plan.');
  return placed;
}
