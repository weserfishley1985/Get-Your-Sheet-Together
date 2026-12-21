// Lengths and shifts are inches along the installed 3D run. A lap
// continues under the next piece, with its exposed edge at the station.
const EPS=1e-5;
export function trimShift(offset,repeat){
 const r=Number((offset%repeat).toFixed(5));
 return Math.abs(r)<EPS||Math.abs(r)>=repeat-EPS?0:r;
}
export function trimStock(inches,stock,lap=0,offset=0){
 if(![inches,stock,lap,offset].every(Number.isFinite)||inches<=0||stock<=0||lap<0||lap>=stock)throw Error('Invalid trim or lap length.');
 const repeat=stock-lap;
 if(inches<=stock+EPS)return {pieces:1,first:inches,full:0,last:0,step:repeat,firstSeam:0};
 const r=trimShift(offset,repeat);
 const firstSeam=r>0?r:repeat+r;
 // The last piece has no trailing lap. Do not introduce a redundant
 // joint on a run already covered by one piece.
 const full=Math.max(0,Math.ceil((inches-firstSeam-stock-EPS)/repeat));
 const last=inches-firstSeam-full*repeat;
 return {pieces:full+2,first:firstSeam+lap,full,last,step:repeat,firstSeam};
}
export function trimPoint(a,b,t){
 return {x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t};
}
export function placeTrimStock(members,settings,types,warnings){
 const counts=new Map(),keys=new Map(types.map(([key,name])=>[name,key]));
 let remaining=24000,limited=false;
 for(const [i,m] of members.entries()){
  m.id=i;
  m.key=keys.get(m.kind);
  const n=(counts.get(m.key)||0)+1;
  counts.set(m.key,n);
  m.label=m.kind+' '+n;
  // Parallel sides can be drawn in different orders. Use a consistent
  // horizontal start for parallel edges and run jambs bottom to top.
  const [a,b]=m.axis,dx=b.x-a.x,dy=b.y-a.y;
  m.reverse=(Math.abs(dx)>=Math.abs(dy)-1e-8?dx:dy)<-1e-8;
  if(m.reverse)m.axis=[b,a];
  m.stock=trimStock(12*m.length,12*settings.stockLength,settings.lapInches||0,settings.offsets?.[m.key]||0);
  m.pieces=m.stock.pieces;
  m.seams=[];
  if(m.pieces-1>remaining){limited=true;m.limited=true;continue;}
  remaining-=m.pieces-1;
  for(let k=0;k<m.pieces-1;k++)m.seams.push(m.stock.firstSeam+k*m.stock.step);
 }
 if(limited)warnings.push('Large model. Some trim seams are hidden beyond the 24,000 joint display limit. Review the trim cut table.');
}
// The station of each vertex is measured along the forming direction.
// This keeps cuts plumb on sloped fascia and continuous across the
// clipped triangles of both ridge wings.
export function trimCrossings(member,surface){
 const output=[],pts=surface.points,stations=surface.stations||[0,1,1,0];
 if(!member.seams.length)return output;
 const us=stations.map(t=>(member.reverse?1-t:t)*member.length*12);
 const lo=Math.min(...us),hi=Math.max(...us),{firstSeam,step}=member.stock;
 const first=Math.max(0,Math.ceil((lo-firstSeam-EPS)/step));
 for(let k=first;k<member.seams.length&&member.seams[k]<=hi+EPS;k++){
  const s=member.seams[k],hits=[];
  for(let i=0;i<pts.length;i++){
   const j=(i+1)%pts.length,u=us[i],v=us[j];
   if(Math.abs(s-u)<EPS)hits.push(pts[i]);
   else if((s-u)*(s-v)<0&&Math.abs(s-v)>=EPS)hits.push(trimPoint(pts[i],pts[j],(s-u)/(v-u)));
  }
  let longest=1e-8,pair;
  for(let i=0;i<hits.length;i++)for(let j=i+1;j<hits.length;j++){
   const a=hits[i],b=hits[j],len=Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
   if(len>longest){longest=len;pair=[a,b];}
  }
  if(pair)output.push(pair);
 }
 return output;
}
export function trimInk(color){
 const rgb=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
 return rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>134?'#102331':'#fff3c9';
}
