// Scan grayscale or RGBA architectural sheets for exterior double-line walls.
// Work in a reduced image, retaining dark ink at window and door jambs.
function extract(image,sensitivity=107){
 const {width,height,data}=image||{};
 if(!Number.isInteger(width)||!Number.isInteger(height)||width<80||height<80||
    width*height>25000000||!data||![width*height,4*width*height].includes(data.length))return null;
 const step=Math.max(1,Math.round(Math.max(width,height)/2500));
 const w=Math.floor(width/step),h=Math.floor(height/step),mask=new Uint8Array(w*h);
 const rgba=data.length===width*height*4;
 for(let y=0;y<h*step;y++){
  const row=Math.floor(y/step)*w;
  for(let x=0,i=y*width*(rgba?4:1);x<w*step;x++,i+=rgba?4:1){
   if(data[i]<sensitivity&&(!rgba||data[i+1]<sensitivity&&data[i+2]<sensitivity&&data[i+3]>175))
    mask[row+Math.floor(x/step)]=1;
  }
 }
 // Allow a pixel of scan wobble and two-pixel dropouts along a stroke.
 function strokes(vertical){
  const cols=vertical?h:w,rows=vertical?w:h,along=vertical?w:1,across=vertical?1:w;
  const raw=[];
  for(let y=1;y<rows-1;y++){
   let a=0,b=0,t=0;
   for(let x=0,k=y*across;x<cols+3;x++,k+=along){
    if(x<cols&&(mask[k]||mask[k+across]||mask[k-across])){
     if(!t)a=x;
     b=x;t++;
    }else if(t&&x-b>2){
     if(t>=12&&b-a<cols*.9&&t>.78*(b-a)){
      let delta=0,total=0;
      for(let z=y*across+a*along;z<=y*across+b*along;z+=along){
       delta+=mask[z+across]-mask[z-across];
       total+=mask[z+across]+mask[z-across]+mask[z];
      }
      if(Math.abs(delta/total)<.6)raw.push({y:y+delta/total,a,b});
      if(raw.length>12000)return [];
     }
     t=0;
    }
   }
  }
  return raw;
 }
 return {hor:strokes(false),ver:strokes(true),w,h,step,mask};
}

// Strong parallel strokes with white space between them form candidate walls.
// Along either orientation a,b delimit a run and y is its transverse position.
function bands(lines,{w,mask},vertical,wide=false){
 const blocks=[];
 const maxGap=wide?300:225,limit=wide?17:10.5;
 let checks=0;
 for(let i=0;i<lines.length;i++)for(let j=i+1;j<lines.length;j++){
  const p=lines[i],q=lines[j],width=q.y-p.y;
  if(width>limit)break;
  if(++checks>1500000)return [];
  const a=Math.max(p.a,q.a),b=Math.min(p.b,q.b);
  if(width<(wide?3.85:4.2)||b-a<10)continue;
  let clean=0;
  const from=Math.round(p.y)+2,to=Math.round(q.y)-2;
  for(let z=from;z<=to;z++)for(let s=a;s<=b;s++)if(!mask[vertical?z+s*w:s+z*w])clean++;
  if(clean<(to-from+1)*(b-a+1)*.79)continue;
  blocks.push({a,b,y:(p.y+q.y)/2,width,source:b-a});
  if(blocks.length>8000)return [];
 }
 // Bridge openings between aligned jambs. Record visible support separately.
 blocks.sort((p,q)=>p.a-q.a||p.y-q.y);
 const chain=[];
 for(const t of blocks){
  let hit=null;
  for(let i=chain.length-1;i>=0;i--){
   const c=chain[i],gap=t.a-c.b;
   if(gap>maxGap||Math.abs(t.y-c.y)>(gap<=4?1.65:.9)||Math.abs(t.width-c.width)>1.9)continue;
   hit=c;break;
  }
  if(!hit){chain.push(t);continue;}
  hit.source+=Math.max(0,t.b-Math.max(hit.b,t.a));
  hit.b=Math.max(hit.b,t.b);
 }
 // A corner window can leave only the outer stroke visible at one end.
 for(const t of chain){
  if(t.b-t.a>40||t.width<5)continue;
  for(const e of lines){
   if(e.y<t.y-limit)continue;
   if(e.y>t.y+limit)break;
   if(Math.abs(Math.abs(e.y-t.y)-t.width/2)>.9||e.b-e.a<13)continue;
   if(e.a>t.b+8&&e.a<=t.b+maxGap*.72&&e.b-t.b<maxGap)t.b=e.b;
   if(e.b<t.a-8&&e.b>=t.a-maxGap*.72&&t.a-e.a<maxGap)t.a=e.a;
  }
 }
 return chain.filter(t=>t.b-t.a>32&&(t.source>=14||t.width>7)).sort((p,q)=>p.y-q.y);
}

// Connect wall centerlines at corners and junctions. Opposed free ends
// that meet at 45 degrees can close a chamfered bay.
function envelope(H,V,wide){
 if(H.length*V.length>120000)return [];
 const vertices=[],snap=wide?19:12;
 const vertex=(x,y)=>{const v={x,y,links:[]};vertices.push(v);return v};
 const link=(a,b,t)=>{if(a!==b){a.links.push({v:b,t});b.links.push({v:a,t});}};
 const between=(l,z)=>z>=l.a-snap&&z<=l.b+snap;
 for(const l of H.concat(V))l.nodes=[];
 for(const l of H)for(const c of V){
  if(!between(c,l.y)||!between(l,c.y))continue;
  const v=vertex(c.y,l.y);l.nodes.push(v);c.nodes.push(v);
  if(vertices.length>4000)return [];
 }
 for(const [list,prop] of [[H,'x'],[V,'y']])for(const l of list){
  const nodes=l.nodes.sort((a,b)=>a[prop]-b[prop]);
  for(let j=1;j<nodes.length;j++)link(nodes[j-1],nodes[j],l.width);
  l.ends=[l.a,l.b].filter(z=>!nodes.some(p=>Math.abs(p[prop]-z)<16));
 }
 const diagonal=[];
 for(const l of H)for(const c of V)for(const x of l.ends)for(const y of c.ends){
  const dx=x-c.y,dy=l.y-y,d=Math.max(Math.abs(dx),Math.abs(dy));
  if(d<25||d>215||Math.abs(Math.abs(dx)-Math.abs(dy))>6+d*.07)continue;
  if((x===l.a?dx<0:dx>0)||(y===c.a?dy>0:dy<0))continue;
  diagonal.push({l,c,x,y,d});
 }
 const occupied=new Set();
 function connect(line,node,first){
  if(line.nodes.length)link(node,first?line.nodes[0]:line.nodes.at(-1),line.width);
  if(first)line.nodes.unshift(node);else line.nodes.push(node);
 }
 for(const {l,c,x,y} of diagonal.sort((a,b)=>a.d-b.d)){
  if(occupied.has(l.y+','+x)||occupied.has(y+','+c.y))continue;
  const u=vertex(x,l.y),v=vertex(c.y,y);
  connect(l,u,x===l.a);connect(c,v,y===c.a);link(u,v,(l.width+c.width)/2);
  occupied.add(l.y+','+x);occupied.add(y+','+c.y);
 }
 // Discard dangling branches. The winding of the largest outside loop
 // differs from that of the room loops, even at multiway junctions.
 for(const v of vertices){
  let a=v;
  while(a.links.length===1){
   const b=a.links.pop().v;
   b.links=b.links.filter(q=>q.v!==a);
   a=b;
  }
 }
 const angle=(a,b)=>Math.atan2(b.y-a.y,b.x-a.x);
 for(const a of vertices)a.links.sort((b,c)=>angle(a,b.v)-angle(a,c.v));
 let largest=[],best=0;
 for(const a of vertices)for(const q of a.links){
  if(q.used)continue;
  let p=a,edge=q,sum=0;
  const points=[];
  while(edge&&!edge.used){
   edge.used=true;
   const b=edge.v;
   sum+=p.y*b.x-p.x*b.y;
   points.push({x:p.x,y:p.y,t:edge.t});
   const i=b.links.findIndex(z=>z.v===p);
   edge=b.links[(i+b.links.length-1)%b.links.length];
   p=b;
  }
  if(p===a&&sum>best){best=sum;largest=points;}
 }
 return largest.filter((p,i)=>Math.abs(cross(largest.at(i-1),p,largest[(i+1)%largest.length]))>.05);
}
function cross(a,b,c){
 return (b.x-a.x)*(c.y-b.y)-(b.y-a.y)*(c.x-b.x);
}

// Offset each centerline to the outer face and intersect adjacent lines.
function outside(points,step){
 const lines=points.map(({x,y,t},i)=>{
  const b=points[(i+1)%points.length],dx=b.x-x,dy=b.y-y,d=Math.hypot(dx,dy);
  return {x:x-dy/d*t/2,y:y+dx/d*t/2,dx,dy};
 });
 return lines.map(({x,y,dx,dy},i)=>{
  const a=lines.at(i-1);
  const cross=dx*a.dy-dy*a.dx;
  const c=((a.x-x)*a.dy-(a.y-y)*a.dx)/cross;
  return {x:(x+c*dx+.5)*step,y:(y+c*dy+.5)*step};
 });
}
function quality(points,w,h){
 const n=points.length;
 if(n<4||n>120)return 0;
 let area=0;
 for(let i=0;i<n;i++){
  const a=points[i],b=points[(i+1)%n];
  if(!(a.x>0&&a.x<w&&a.y>0&&a.y<h)||Math.hypot(a.x-b.x,a.y-b.y)<5)return 0;
  for(let j=i+2;j<n;j++){
   if(!i&&j===n-1)continue;
   const c=points[j],d=points[(j+1)%n];
   if(Math.max(a.x,b.x)<Math.min(c.x,d.x)||Math.max(c.x,d.x)<Math.min(a.x,b.x)||
      Math.max(a.y,b.y)<Math.min(c.y,d.y)||Math.max(c.y,d.y)<Math.min(a.y,b.y))continue;
   if(cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0)return 0;
  }
  area+=a.y*b.x-a.x*b.y;
 }
 const fraction=area/(2*w*h);
 return fraction<.055||fraction>.82?0:Math.min(1,Math.sqrt(fraction/.4));
}

// Rank thumbnails by long, isolated pairs in both directions. Extra lines
// beside a pair often represent foundation details, hatching or a table.
function support(r,H,V){
 const {w,h,mask}=r;
 function sum(lines,v){
  const d=v?w:1,f=v?1:w;let total=0;
  for(const t of lines){
   if(t.b-t.a<50||t.y<21||t.y>(v?w:h)-21)continue;
   let clear=0,n=0;
   const lo=Math.round(t.y-t.width/2),hi=Math.round(t.y+t.width/2);
   for(let z=t.a;z<=t.b;z+=2){
    let ok=true;
    for(let k=2;k<=11;k++){
     if(mask[d*z+f*(lo-k)]||mask[d*z+f*(hi+k)]){ok=false;break;}
    }
    n++;if(ok)clear++;
   }
   if(clear/n>.45)total+=t.source*clear/n;
  }
  return total;
 }
 return Math.min(1,Math.min(sum(H,false),sum(V,true))/(1.5*Math.max(w,h)));
}
export function scanWallScore(image){
 const r=extract(image,105);
 if(!r)return 0;
 const score=support(r,bands(r.hor,r,false),bands(r.ver,r,true));
 return score>.3?score:Math.max(score,.75*support(r,bands(r.hor,r,false,true),bands(r.ver,r,true,true)));
}

// Return exterior vertices counterclockwise as viewed on the drawing,
// in original sheet pixels, or null when no defensible perimeter closes.
function traceWalls(image,cut){
 const r=extract(image,cut);
 if(!r)return null;
 for(const wide of [false,true]){
  const H=bands(r.hor,r,false,wide),V=bands(r.ver,r,true,wide);
  const evidence=support(r,H,V);
  if(evidence<.2)continue;
  const contour=envelope(H,V,wide);
  if(contour.length<4||contour.length>120)continue;
  const points=outside(contour,r.step),strength=quality(points,image.width,image.height);
  if(strength)return {points,score:Math.sqrt(strength*evidence)};
 }
 return null;
}

// Look for a bay or recess whose return strokes disappeared in the
// reduced scan. Two thresholds must independently close the same outline
// and preserve the primary wall corners before adding any new vertices.
export function scanWalls(image){
 const primary=traceWalls(image,107);
 if(!primary)return null;
 const extra=traceWalls(image,116);
 if(!extra||extra.score<Math.max(.5,primary.score)||extra.points.length<primary.points.length+2)return primary;
 const tolerance=Math.max(2,image.width/1000);
 const retains=(a,b)=>a.points.every(p=>b.points.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<=tolerance));
 if(!retains(primary,extra))return primary;
 const check=traceWalls(image,124);
 return check&&check.score>=.5&&check.points.length===extra.points.length&&retains(extra,check)&&retains(check,extra)?extra:primary;
}
