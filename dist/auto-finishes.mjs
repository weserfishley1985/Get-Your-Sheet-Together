import {getWalls,openingHeadAt} from './walls.mjs';
import {FT} from './geometry.mjs';

// Compare the registered exterior views with the *visible* wall spans in
// plan. X increases to the viewer's right, Y is feet above finished floor.
const sides=['South','East','North','West'];
const median=xs=>xs.sort((a,b)=>a-b)[Math.floor(xs.length/2)];
const inch=x=>Math.round(x*12)/12;
const show=x=>Number(x.toFixed(3));
function segments(state){
  const walls=getWalls(state);
  const xs=walls.map(w=>w.a.x),ys=walls.map(w=>w.a.y);
  const l=Math.min(...xs),r=Math.max(...xs),b=Math.min(...ys),t=Math.max(...ys);
  return walls.map((wall,wallIndex)=>{
    const {a,profile,widthFeet}=wall,dx=wall.b.x-a.x,dy=wall.b.y-a.y;
    const k=Math.abs(dx)>Math.abs(dy)?(dx>0?0:2):(dy>0?1:3);
    const start=[a.x-l,a.y-b,r-a.x,t-a.y][k]/FT;
    const peak=profile?.segments.reduce((h,s)=>Math.max(h,s.topLeft,s.topRight),0)||wall.height;
    return {wall,wallIndex,start,end:start+widthFeet,side:sides[k],peak};
  });
}

// A general masonry specification (e.g. for foundations or a chimney)
// cannot locate wall cladding. Require an unambiguous wall and scope.
function specifications(doc,front){
  const rows=[];
  for(const p of doc.pages)for(const line of p.lines){
    if(rows.length>256)return [];
    if(typeof line.text!=='string'||line.text.length>150)continue;
    const s=line.text.toUpperCase().replace(/[′’‘]/g,"'").replace(/[″“”]/g,'"').replace(/\s+/g,' ').trim();
    const m=/^(ALL EXTERIOR|ALL|FRONT|BACK|REAR|RIGHT|LEFT|NORTH|EAST|SOUTH|WEST) (?:EXTERIOR )?(?:WALLS?|FACADE|ELEVATION)(?: FINISH| CLADDING)?\s*[:=-]?\s+(.+?)\.?$/.exec(s);
    if(!m)continue;
    const relative=['FRONT','RIGHT','REAR','LEFT'].indexOf(m[1]==='BACK'?'REAR':m[1]);
    const side=relative>=0?sides[(sides.indexOf(front)+relative)%4]:sides.find(a=>a.toUpperCase()===m[1]);
    if(!side&&!m[1].startsWith('ALL'))continue;
    let text=m[2];
    const sheet=p.number;
    if(/^(?:(?:METAL|PANEL|VINYL|WOOD|LAP|VERTICAL|BOARD (?:&|AND) BATTEN) )?SIDING$/.test(text)){
      rows.push({sheet,side,siding:true});continue;
    }
    if(!/\b(?:BRICK|MASONRY|STONE|CMU)\b/.test(text))continue;
    const sized=/\b(\d{1,3}(?:\.\d+)?)\s*('|"|FT\b|IN\b)(?:\s*-?\s*(\d{1,2})\s*")?/.exec(text);
    let height=null;
    if(sized){
      if(!/\b(?:WAINSCOT(?:ING)?|BASE|BAND|HIGH|HEIGHT|H\.?|TALL|LOWER|TO)\b/.test(text)||
        Number(sized[3])>=12||sized[3]&&/^(IN|")/.test(sized[2]))continue;
      height=+sized[1]*(/^(IN|")/.test(sized[2])?1/12:1)+Number(sized[3]||0)/12;
      if(!(height>0&&height<=200))continue;
      text=text.replace(sized[0],'').replace(/[,/ -]*(?:(?:METAL )?SIDING ABOVE|WITH (?:METAL )?SIDING ABOVE)$/,'');
    }else if(/\b(WAINSCOT(?:ING)?|BASE|BAND|LOWER|TO)\b/.test(text))continue;
    text=text.replace(/\b(?:FULL[- ]HEIGHT|HIGH|HEIGHT|TALL|WAINSCOT(?:ING)?|BAND|BASE|LOWER|TO|AT)\b/g,'')
      .replace(/^[ :,-]+|[ :,-]+$/g,'').replace(/\s+/g,' ');
    if(/^(?:(?:NATURAL|CULTURED|MANUFACTURED|FACE|THIN) )?(?:BRICK|MASONRY|STONE|CMU)(?: VENEER| CLADDING)?$/.test(text))
      rows.push({sheet,side,height});
  }
  return rows;
}

function inWall(w,x,z){
  const segment=w.profile?.segments.find(s=>x>=s.left&&x<=s.right);
  const h=segment?segment.topLeft+(x-segment.left)*(segment.topRight-segment.topLeft)/(segment.right-segment.left):w.height;
  return z<h && !w.openings.some(o=>x>o.offset&&x<o.offset+o.width&&z>o.sill&&z<openingHeadAt(o,x));
}

// Running bond has transverse joints between consecutive horizontal
// courses. Parallel siding, panel seams or a rectangular grid are insufficient.
function brickJoints(beds,uprights,mark){
  if(beds.length<3||uprights.length<5)return;
  const byLevel=new Map(),key=y=>Math.round(y*48);
  for(const h of beds){
    const k=key(h.y);
    if(!byLevel.has(k))byLevel.set(k,[]);
    byLevel.get(k).push(h);
  }
  let budget=150000;
  function crosses(x,y){
    for(let k=key(y)-1;k<=key(y)+1;k++)for(const b of byLevel.get(k)||[]){
      if(--budget<0)return false;
      if(x>=b.l-.04&&x<=b.r+.04)return true;
    }
    return false;
  }
  const rows=new Map();
  for(const u of uprights){
    if(budget<0)return;
    if(!crosses(u.x,u.y)||!crosses(u.x,u.top))continue;
    const k=key(u.y);
    if(!rows.has(k))rows.set(k,new Map());
    rows.get(k).set(key(u.x),u);
  }
  for(const row of rows.values()){
    if(row.size<2)continue;
    for(const u of row.values()){
      const next=rows.get(key(u.top));
      if(!next||next.size<2||next.has(key(u.x)))continue;
      // Adjacent courses must repeat with staggered head joints.
      for(let i=5;i<=48;i++){
        if(--budget<0)return;
        const joint=next.get(key(u.x)+i)||next.get(key(u.x)-i);
        if(joint){
          mark(u.x,(u.y+u.top)/2,'brick',u.top);
          mark(joint.x,(joint.y+joint.top)/2,'brick',joint.top);
          break;
        }
      }
    }
  }
}

function pattern(paths,view,span){
  const {start,wall,peak}=span,w=wall.widthFeet;
  if(w<3||peak<2||w*peak>60000)return;
  const columns=Math.max(2,Math.ceil(w/2-1e-6)),step=w/columns;
  const cells=new Map(),beds=[],uprights=[];
  function mark(x,y,type,top=y,slope){
    if(!(x>=0&&x<w&&y>0&&y<peak))return;
    const k=Math.floor(y)*columns+Math.floor(x/step);
    let c=cells.get(k);
    if(!c)cells.set(k,c={up:0,down:0,brick:0,top:0,angles:new Set()});
    if(slope!=null)c.angles.add(slope);
    c[type]++;c.top=Math.max(c.top,top);
  }
  const {scale}=view;
  const left=view.x+start*scale;
  // Short irregular stone strokes have both slopes, repeated across the
  // surface. Never use hatch color, a pixel count, or one isolated symbol.
  for(const path of paths)for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i],dx=(b.x-a.x)/scale,dy=(a.y-b.y)/scale;
    const x=(a.x-left)/scale+dx/2,y=(view.y-a.y)/scale+dy/2;
    if(y<-.04||y>peak+.04)continue;
    const u=Math.abs(dx),v=Math.abs(dy);
    if(v<.01&&u>.35&&x+u/2>0&&x-u/2<w)beds.push({y,l:x-u/2,r:x+u/2});
    if(x<0||x>=w)continue;
    if(u<.01&&v>=.14&&v<=1.1)uprights.push({x,y:y-v/2,top:y+v/2});
    if(u>.01&&v>.01&&u<1.4&&v<1.4){
      mark(x,y,dx*dy>0?'up':'down',y,Math.round(Math.atan2(v,u)*6));
    }
  }
  brickJoints(beds,uprights,mark);
  // Examine one-foot rows. Ignore openings and portions above the roof.
  // A masonry field must reach the base and span most of the wall, even
  // on a stepped front with different finishes on adjoining segments.
  const rows=[],columnsSeen=new Map();
  let stone=0,brick=0;
  for(let j=0;j<Math.ceil(peak);j++){
    const row={seen:0,possible:0};
    for(let i=0;i<columns;i++){
      if(!inWall(wall,(i+.5)*step,j+.5))continue;
      row.possible++;
      const c=cells.get(j*columns+i);
      if(!c)continue;
      const irregular=c.angles.size>=4 && c.up+c.down>=step*8 && Math.min(c.up,c.down)>=step*1.5;
      if(!irregular&&c.brick<2)continue;
      if(irregular)stone++;else brick++;
      row.seen++;
      columnsSeen.set(i,c.top);
    }
    rows.push(row);
  }
  const strong=rows.map(row=>row.possible>0&&row.seen>=row.possible*.6);
  if(!strong.slice(0,2).some(Boolean)||columnsSeen.size<columns*.72||stone+brick<4)return;
  const tops=[...columnsSeen.values()],kind=stone>=brick?'stone':'brick';
  const last=strong.lastIndexOf(true);
  const supported=rows.slice(0,last+1);
  if(last<1||supported.reduce((n,v)=>n+v.seen,0)<supported.reduce((n,v)=>n+v.possible,0)*.72)
    return {uncertain:true};
  // Require the hatch to follow the roof across the whole wall. At a
  // gable peak the uppermost 2 ft bin can contain only a sliver of wall.
  const total=rows.reduce((n,v)=>n+v.possible,0);
  const filled=rows.reduce((n,v)=>n+v.seen,0);
  const toRoof=Math.max(...tops)>=peak-1.6&&last+1>=peak-2&&filled>=total*.9;
  const fallback=toRoof?{kind,height:null}:{uncertain:true};
  const edge=median(tops);
  if(tops.filter(t=>Math.abs(t-edge)<1.1).length<Math.ceil(columns*.65)||last>edge+1)return fallback;
  // A horizontal termination is required for a wainscot. Bound the
  // search to the last hatched row and require most of the wall width.
  const margin=kind==='brick' ? .16 : .55;
  const breaks=beds.filter(h=>h.y>=edge-.1&&h.y<=edge+margin&&
    Math.min(h.r,w)-Math.max(h.l,0)>=.72*w).sort((a,b)=>a.y-b.y);
  // A clear cap below a flat eave still leaves siding above it, even
  // if the top strip is too short to make up a complete sampling row.
  if(!breaks.length||breaks[0].y>200||breaks[0].y<1||breaks[0].y>=peak-.08)return fallback;
  const levels=breaks.filter(h=>h.y-breaks[0].y<.12).map(h=>h.y);
  return {kind,height:inch(median(levels))};
}

export async function readWallFinishes(doc,state,views=[],front='South'){
  const spans=segments(state),finishes=[],notes=[];
  const specs=specifications(doc,sides.includes(front)?front:'South');
  let budget=2500000;
  for(const span of spans){
    const {wallIndex,side,start,end}=span;
    const candidates=specs.filter(s=>!s.side||s.side===side);
    const name=span.wall.name.split(' / ').at(-1);
    const ambiguous=spans.some(s=>s!==span&&s.side===side&&Math.min(s.end,end)-Math.max(s.start,start)>.1);
    let uncertain=false;
    if(!ambiguous&&doc.paths)for(const view of views.filter(v=>v.side===side).slice(0,8)){
      if(![view.scale,view.x,view.y].every(Number.isFinite)||view.scale<1)continue;
      try{
        const paths=await doc.paths(view.number);
        budget-=paths.length;
        if(budget<0){uncertain=true;break;}
        const result=pattern(paths,view,span);
        if(result?.uncertain)uncertain=true;
        else if(result)candidates.push({...result,sheet:view.number});
      }catch{uncertain=true;}
    }
    const f=candidates.find(c=>!c.siding);
    if(!f&&!uncertain)continue;
    if(!f||f.height!=null&&f.height>span.peak+.08||candidates.some(c=>c.siding||c.height!==f.height&&
       (c.height==null||f.height==null||Math.abs(c.height-f.height)>.17))){
      notes.push('Check '+name+'. Finish evidence was unclear or conflicting. Siding was retained.');continue;
    }
    finishes.push({wallIndex,height:f.height});
    const source=f.kind?'estimated from '+f.kind+' hatching':'from wall finish label';
    notes.push('Sheet '+f.sheet+' · '+side+' · '+name+' · Masonry '+(f.height==null?'to roofline':'to '+show(f.height)+' ft above floor, siding above')+'. Finish '+source+'. Verify limits and hidden areas.');
  }
  if(finishes.length)notes.unshift('Masonry excluded from siding on '+finishes.length+' wall section'+(finishes.length===1?'':'s')+'. Check the finishes against the elevations before ordering.');
  else if(!notes.length)notes.push('No masonry finish was confirmed. Check unmarked surfaces and veneer areas before ordering siding.');
  return {finishes,notes};
}
