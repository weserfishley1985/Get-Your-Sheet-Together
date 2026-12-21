import {read,scoreGlyph} from './scan-print.mjs';

function box(im,l,t,r,b,cut=183){
 let x=r,y=b,z=l,v=t;
 for(let j=t;j<=b;j++)for(let i=l;i<=r;i++)if(im.data[j*im.width+i]<cut){
  x=Math.min(x,i);z=Math.max(z,i);y=Math.min(y,j);v=Math.max(v,j);
 }
 return z>x&&v>y?{x,y,a:z-x+1,g:v-y+1}:null;
}
// Look for regularly spaced table rules on the low-resolution indexing pass.
// Require the grid to span multiple rows with vertical column boundaries.
export function scheduleGrids(image,rank=false){
 const {width:w,height:h,data:g}=image||{};
 if(!g||!Number.isInteger(w)||!Number.isInteger(h)||w*h!==g.length||w<240||h<40||w*h>26e6)return rank?0:[];
 const lines=[];
 for(let y=1;y<h-1;y++){
  let start=0,last=0,n=0;
  for(let x=0,k=y*w;x<w+5;x++,k++){
   if(x<w&&Math.min(g[k],g[k-w],g[k+w])<242){
    if(!n)start=x;
    last=x;n++;
   }else if(n&&x-last>4){
    const span=last-start+1;
    if(span>=w*.105&&span<w*.75&&n>span*.88)lines.push({x:start,r:last,y});
    n=0;
   }
  }
  if(lines.length>5000)return [];
 }
 const groups=[];
 for(const l of lines){
  let a=groups.find(t=>Math.abs(t.x-l.x)+Math.abs(t.r-l.r)<w*.009);
  if(!a)groups.push(a={x:l.x,r:l.r,rows:[]});
  const q=a.rows.at(-1);
  if(q&&q.b>=l.y-1)q.b=l.y;
  else a.rows.push({a:l.y,b:l.y});
 }
 if(rank)return Math.max(0,...groups.map(t=>t.rows.length));
 const out=[];
 for(const g0 of groups){
  const {x,r}=g0, ys=g0.rows.map(q=>(q.a+q.b)/2);
  for(let i=0;i<ys.length-4;i++){
   let step=ys[i+1]-ys[i];if(step<w*.003||step>w*.023)continue;
   let j=i+1;
   while(j+1<ys.length&&Math.abs(ys[j+1]-ys[j]-step)<Math.max(2.5,step*.19)){
    j++;step=(ys[j]-ys[i])/(j-i);
   }
   if(j-i<4)continue;
   const axes=[];
   for(let u=Math.max(1,x-10);u<=Math.min(r+10,w-2);u++){
    let n=0;for(let y=Math.ceil(ys[i]);y<=ys[j];y++){
     const k=w*y+u;if(Math.min(g[k-1],g[k],g[k+1])<209)n++;
    }
    if(n<(ys[j]-ys[i])*.78)continue;
    if(axes.length&&u-axes.at(-1).last<step*.27)axes.at(-1).last=u;
    else axes.push({a:u,last:u});
   }
   const cols=axes.map(q=>(q.a+q.last)/2);
   if(cols.length>=4&&cols.length<=10&&cols[1]-cols[0]>step*1.2&&cols[2]-cols[1]>step*3&&cols[3]-cols[2]>step*3)
    out.push({cols,ys:ys.slice(i,j+1),step});
   i=j-1;
  }
 }
 return out.slice(0,10);
}

function words(im,l,t,r,b,limit){
 let start,last;const a=[];
 for(let x=l;x<=r;x++){
  let ink=0;
  for(let y=t;y<=b;y++)ink+=Math.max(0,216-im.data[y*im.width+x]);
  if(ink<58)continue;
  if(start===undefined||x-last>limit){
   if(start!==undefined)a.push([start,last]);
   start=x;
  }
  last=x;
 }
 if(start!==undefined)a.push([start,last]);return a;
}

// A plan mark is a light enclosure around a dark glyph. Measure the inside
// boundary locally so a dimension line touching the frame doesn't merge it.
function planTag(im,cx,cy,unit,door){
 const {data:g,width:w}=im,range=Math.round(unit*2.2),side=2*range+1;
 if(unit<10||unit>100||!Number.isFinite(cx+cy+unit))return null;
 const left=Math.round(cx)-range,top=Math.round(cy)-range;
 if(left<0||top<0||left+side>w||top+side>im.height)return null;
 const mask=new Uint8Array(side*side),q=new Int32Array(mask.length);
 let found=null;
 for(const cut of [176,206,226]){
  for(let y=1;y<side-1;y++)for(let x=1;x<side-1;x++){
   mask[y*side+x]=g[(top+y)*w+x+left]>cut?1:0;
  }
  for(let i=side;i<mask.length-side;i++){
   if(!mask[i])continue;
   q[0]=i;mask[i]=0;let n=1,l=side,r=0,t=side,b=0;
   for(let j=0;j<n;j++){
    const k=q[j],x=k%side,y=(k/side)|0;
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
    for(const a of [k-1,k+1,k-side,k+side])if(mask[a]){q[n++]=a;mask[a]=0;}
   }
   const W=r-l+1,H=b-t+1;
   if(l<2||t<2||r>=side-2||b>=side-2||Math.min(W,H)<unit*.49||Math.max(W,H)>unit*1.04||
    Math.abs(W-H)>unit*.14||n<W*H*(door?.43:.54))continue;
   const x=left+(l+r)/2,y=top+(t+b)/2,dist=Math.hypot(cx-x,cy-y)/unit;
   if(dist>1.94)continue;
   // Check the background near each corner to distinguish a circle from a square.
   let corners=0;
   for(const a of [l+1,r-1])for(const z of [t+1,b-1])if(g[(z+top)*w+a+left]>cut)corners++;
   if(door?corners>3:corners<2)continue;
   const margin=Math.max(1,Math.round(Math.min(W,H)*(door?.17:.1)));
   const mark=glyph(im,left+l+margin,top+t+margin,left+r-margin,top+b-margin,door?digits:letters);
   if(!mark||mark.g<.21*unit||mark.g>unit*.57||mark.score<.49)continue;
   const score=mark.score-.16*dist-.45*Math.abs((W+H)/2/unit-(door?.80:.67));
   if(!found||score>found.score)found={mark,score,x,y,dist,cut};
  }
  if(found&&found.score>.61)break;
 }
 return found;
}


const digits='0123456789',letters='ABCDEFGHJKLPRSTUVWXYZ';
function ranked(im,b,chars){
 if(!b)return [];
 return [...chars].map(c=>({c,score:scoreGlyph(im,b,c)})).sort((a,b)=>b.score-a.score);
}
function glyph(im,l,t,r,b,chars){
 // Thin or faded stems can drop out of the bounding box. Rescore the
 // same pixels with alternative bounds, keeping each character's best
 // score so that two competing reads still have to pass the lead check.
 const byChar=new Map();
 for(const cut of [183,208,228]){
  const ink=box(im,l,t,r,b,cut);
  if(!ink)continue;
  for(const mark of ranked(im,ink,chars)){
   if(!byChar.has(mark.c)||mark.score>byChar.get(mark.c).score)byChar.set(mark.c,{...ink,...mark});
  }
 }
 const [best,other]=[...byChar.values()].sort((a,b)=>b.score-a.score);
 return best&&other?{...best,lead:best.score-other.score}:null;
}

// Split the feet and inches below the apostrophe and quote. Keep close
// alternatives only when independent floor/elevation measurements can
// discriminate between them. Never substitute a peer for a missing digit.
function sizes(im,range,t,b,cy,step,transom=false){
 const [l,r]=range;
 const parts=words(im,l,Math.round(cy+step*.08),r,b,step*(transom?.10:.12));
 if(parts.length!==2||r-parts[1][1]<step*.11)return [];
 const [[,x],[y,z]]=parts;
 const v=box(im,y,t,z,b);
 const quote=box(im,z+1,t,r,b,200);
 if(!v||!quote||v.g<step*.36||quote.y+quote.g>cy+step*.21)return [];
 const result=[];
 const options=q=>{
  const list=ranked(im,q,digits);
  return list.filter(p=>p.score>=.40&&p.score>=list[0].score-.11);
 };
 // Recheck the leading digit separately from quotes and inch marks.
 // Only accept a unique size corroborated by elevations in resolveHeights.
 const leads=new Set(),ends=options(v);
 for(const cut of [183,208,230]){
  const a=box(im,l,t,x+1,b,cut);
  if(!a||a.g<step*.36)continue;
  for(const option of options(a))leads.add(option.c);
 }
 for(const digit of leads)for(const right of ends){
  const n=Number(digit)*(transom?10:12)+Number(right.c);
  if(n>=6&&n<=(transom?60:120))result.push(n);
 }
 return result;
}

export function readSchedules(im,sheet){
 const rows=[];
 for(const {cols,ys,step} of scheduleGrids(im)){
  const cells=[];
  for(let j=0;j<Math.min(ys.length-1,80);j++){
   const cy=(ys[j]+ys[j+1])/2,t=Math.round(cy-step*.33),b=Math.round(cy+step*.32);
   const mark=box(im,Math.round(cols[0]+6),t,Math.round(cols[1]-6),b);
   if(!mark||mark.g<step*.36||mark.g>step*.69)continue;
   const column=c=>words(im,Math.round(cols[c]+4),t,Math.round(cols[c+1]-4),b,step*.245);
   const parts=column(1);
   const label=([a,z],s)=>{const q=box(im,a,t,z,b);return q?read(im,q,s):-1;};
   if(parts.length<3||parts.length>4||label(parts.at(-2),'X')<.31)continue;
   const double=parts.length===4;
   if(double&&label(parts[0],'DBL')<.4)continue;
   const widths=sizes(im,parts.at(-3),t,b,cy,step).map(n=>n*(double?2:1));
   const heights=sizes(im,parts.at(-1),t,b,cy,step);
   const desc=column(2);
   if(!widths.length||!heights.length||!desc.length)continue;
   // Abbreviated door transoms can change the opening height separately
   // from the leaf. Do not confirm leaf height as the complete opening.
   if(desc.some((word,i)=>i>0&&label(word,'TRANS')>.46&&
      (word[1]-word[0])>step*1.7&&(word[1]-word[0])<step*3.25&&
      (desc[i-1][1]-desc[i-1][0])<step*1.55))continue;
   const heads=desc.map((a,i)=>label(a,'TRANSOM')>.44?i:-1).filter(i=>i>=0);
   const extras=heads.length?(heads.length===1&&heads[0]>0?sizes(im,desc[heads[0]-1],t,b,cy,step,true):[]):[0];
   if(!extras.length)continue;
   const alpha=ranked(im,mark,letters)[0],numeric=ranked(im,mark,digits)[0];
   cells.push({j,alpha,numeric,heights,widths,extras,double});
  }
  // Require a consistent mark column instead of treating isolated dimensions
  // or detail callouts as schedule entries.
  if(cells.length<3)continue;
  function series(key){
   const counts=new Map();
   for(const p of cells){
    const mark=p[key];if(mark.score<.43)continue;
    const first=mark.c.charCodeAt(0)-p.j;
    counts.set(first,(counts.get(first)||0)+1);
   }
   return [...counts].sort((a,b)=>b[1]-a[1])[0]||[0,0];
  }
  const [a,na]=series('alpha'),[n,nn]=series('numeric');
  if(na===nn||Math.max(na,nn)<3)continue;
  const kind=na>nn?'Window':'Door';
  for(const {j,alpha,numeric,...cell} of cells){
   const m=na>nn?alpha:numeric,first=na>nn?a:n;
   if(m.score<.48||m.c.charCodeAt(0)!==j+first)continue;
   rows.push({...cell,sheet,kind,mark:m.c});
  }
 }
 return rows;
}


// Only resolve previously uncertain rows. Match a specific boxed/circled
// floor symbol to a printed size and require independent vertical evidence.
// Sills remain estimates even when the schedule establishes the unit height.
export function resolveHeights(rows,pts,units,entries,tags){
 const updates=[];
 for(const row of rows){
  if(row.confidence!=='low')continue;
  const tag=tags.get(row);
  if(!tag||tag.score<.52||tag.lead<.025)continue;
  const matches=entries.filter(p=>p.kind===row.kind&&p.mark===tag.c);
  if(matches.length!==1)continue;
  const m=matches[0],window=row.kind==='Window';
  const near=(x,y)=>Math.abs(x-y)<=2.1;
  const peers=rows.filter(r=>r.kind===row.kind&&r.confidence!=='low'&&tags.get(r)?.c===m.mark&&m.widths.some(w=>near(w,r.width*12)));
  if(window?peers.length<2:row.source!=='Repeated door rails')continue;
  const wall=row.wallIndex,a=pts[wall],b=pts[(wall+1)%pts.length];
  const span=units*Math.hypot(a.x-b.x,a.y-b.y);
  // A return next to a corner may include the intersecting wall stroke.
  // Only narrow that span with a schedule and two agreeing peers.
  const widths=m.widths.filter(w=>w>=12&&w<=span*12+.25&&
   (near(w,row.width*12)||window&&w<row.width*12&&row.width*12-w<=9&&Math.min(row.offset,span-row.offset-row.width)<.25)&&
   peers.every(p=>near(p.width*12,w)));
  if(widths.length!==1)continue;
  const pairs=[];
  for(const h of m.heights)for(const extra of m.extras){
   const size=h+extra;
   if(h<(window?18:72)||size>144)continue;
   if(window?peers.every(p=>near(p.height*12,size)):near(row.height*12,size))pairs.push({h,extra,size});
  }
  if(pairs.length!==1)continue;
  const {h,extra,size}=pairs[0],width=widths[0]/12;
  const offset=row.offset+(row.width-width)/2;
  if(offset<0||offset+width>span+.01||rows.some(o=>o!==row&&o.wallIndex===wall&&
    o.offset<offset+width&&offset<o.offset+o.width))continue;
  const sills=peers.map(p=>p.sill).sort((a,b)=>a-b);
  const agree=window&&sills.at(-1)-sills[0]<=.2;
  const sill=agree?sills[Math.floor(sills.length/2)]:row.sill;
  const source='Schedule · sheet '+m.sheet+' · mark '+m.mark+' · '+(m.double?'double · ':'')+
   widths[0]+'″ × '+h+'″'+(extra?' + '+extra+'″ transom':'')+(window?' · sill estimated':'');
  updates.push([row,{offset,width,height:size/12,sill,source,confidence:'high'}]);
 }
 for(const [row,update] of updates)Object.assign(row,update);
 return updates.length;
}

export function applySchedules(floor,points,ff,rows,entries){
 if(!entries.length||!Number.isFinite(ff)||ff<=0||rows.length>200)return 0;
 const tags=new Map();
 for(const row of rows){
  if(!entries.some(p=>p.kind===row.kind))continue;
  const a=points[row.wallIndex],b=points[(row.wallIndex+1)%points.length];
  const t=(row.offset+row.width/2)/(ff*Math.hypot(b.x-a.x,b.y-a.y));
  const symbol=planTag(floor,a.x+t*(b.x-a.x),a.y+t*(b.y-a.y),1/ff,row.kind==='Door');
  if(symbol)tags.set(row,symbol.mark);
 }
 return resolveHeights(rows,points,ff,entries,tags);
}
