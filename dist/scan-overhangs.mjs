// Distances here are horizontal feet in a common floor/roof coordinate
// system. A canopy projection from a wall and its eave beyond the post
// line are different measurements. Do not substitute one for the other.
const median=xs=>{
 const a=[...xs].sort((a,b)=>a-b),m=a.length>>1;
 return a.length%2?a[m]:(a[m-1]+a[m])/2;
};
function runs(points){
 const signed=points.reduce((n,a,i)=>{
  const b=points[(i+1)%points.length];
  return n+a.x*b.y-b.x*a.y;
 },0);
 return points.map((a,i)=>{
  const b=points[(i+1)%points.length],dx=b.x-a.x,dy=b.y-a.y;
  const axis=Math.abs(dx)<Math.abs(dy)?'x':'y',u=axis==='x'?'y':'x';
  const sign=Math.sign(signed*(axis==='x'?dy:-dx));
  return {axis,sign,index:i,at:(a[axis]+b[axis])/2,lo:Math.min(a[u],b[u]),hi:Math.max(a[u],b[u]),skew:Math.abs(a[axis]-b[axis])};
 });
}
function candidates(graph,points,posts){
 const walls=runs(points).filter(w=>w.skew<.25&&w.hi-w.lo>1);
 const rows=[];
 for(const face of graph.faces){
  for(const edge of runs(face.points)){
   const {axis,sign,at,lo,hi,index}=edge;
   const tag=face.edges[index]?.tag;
   if(!['Rake','Eave'].includes(tag)||edge.skew>.3||hi-lo<1)continue;
   const span=hi-lo,across=axis==='x'?'y':'x';
   const matches=walls.filter(w=>w.axis===axis&&w.sign===sign).map(w=>({
    wall:w.index+1,offset:sign*(at-w.at),overlap:Math.min(hi,w.hi)-Math.max(lo,w.lo)
   })).filter(m=>m.overlap>=Math.min(1.6,span*.45)&&m.offset>=-.25&&m.offset<=24)
    .sort((a,b)=>a.offset-b.offset||b.overlap-a.overlap);
   const near=matches[0];
   const supports=posts.filter(p=>p[across]>=lo-.1&&p[across]<=hi+.1&&sign*(at-p[axis])>0&&sign*(at-p[axis])<4);
   let offset=near?.offset,basis=near?'wall':'unknown';
   if(supports.length>=2&&(!near||near.offset>3)){
    const distances=supports.map(p=>sign*(at-p[axis]));
    if(Math.max(...distances)-Math.min(...distances)<.45){
     offset=median(distances);basis='post';
    }
   }
   if(basis==='wall'&&offset>3.5)basis=tag==='Eave'&&(face.canopy||face.pitch<=4)?'projection':'unknown';
   if(basis==='unknown'||offset<0)continue;
   rows.push({face:face.index+1,edge:index+1,tag,axis,sign,offset,basis,wall:near?.wall,
    overlap:near?.overlap||0,projection:near?.offset});
  }
 }
 return rows;
}

// Opposing walls cancel the common overhang. Only shift the scan origin
// if multiple independent supports on BOTH sides agree within scan error.
export function roofRegistration(graph,points){
 const rows=candidates(graph,points,[]).filter(r=>r.basis==='wall'&&r.overlap>=3&&r.offset<=3);
 const shift={x:0,y:0};
 for(const axis of ['x','y']){
  const sides=[-1,1].map(sign=>{
   const byWall=new Map();
   for(const r of rows)if(r.axis===axis&&r.sign===sign){
    if(!byWall.has(r.wall))byWall.set(r.wall,[]);
    byWall.get(r.wall).push(r.offset);
   }
   const offsets=[...byWall.values()].map(median);
   if(offsets.length<2)return null;
   const center=median(offsets);
   if(median(offsets.map(n=>Math.abs(n-center)))>.21)return null;
   return center;
  });
  if(sides.includes(null))continue;
  const delta=(sides[0]-sides[1])/2;
  if(Math.abs(delta)>.035&&Math.abs(delta)<.35)shift[axis]=delta;
 }
 return shift;
}

export function measureOverhangs(graph,points,posts=[]){
 const rows=candidates(graph,points,posts);
 const all=rows.filter(r=>r.basis==='wall'&&r.overlap>=2).map(r=>r.offset);
 const common=all.length>=3?median(all):null;
 const typical=common!==null&&all.filter(n=>Math.abs(n-common)<=.25).length>=.6*all.length?
   Math.round(common*12):null;
 const notes=[];
 if(rows.length){
  const groups=new Map();
  for(const r of rows){
   const key=r.basis==='post'?'post center':r.basis==='projection'?'projection from wall':'wall';
   const ref='Plane '+r.face+' '+r.tag.toLowerCase()+' '+r.edge;
   const item=ref+' · '+Math.round(r.offset*12)+'″'+(r.basis==='post'?' beyond post centers':(r.basis==='projection'?' from':' beyond')+' wall '+r.wall);
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(item);
  }
  for(const group of groups.values())for(let i=0;i<group.length;i+=4)notes.push(group.slice(i,i+4).join('. ')+'.');
 }
 return {typical,rows,notes};
}
