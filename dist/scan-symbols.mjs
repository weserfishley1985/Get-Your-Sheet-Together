function hRuns({width:w,height:h,data:d},min,max,cut){
 const lines=[];
 for(let y=1;y<h;y++)for(let i=y*w;i<(y+1)*w;i++){
  if(d[i]>=cut)continue;
  let j=i;
  while(j<(y+1)*w&&d[j]<cut)j++;
  if(j-i>=min&&j-i<=max)lines.push({x:i%w,y,len:j-i});
  i=j;
 }
 return lines;
}
function titles(image){
 const {width:w,height:h,data:d}=image;
 const hits=[];
 for(const {x,y,len} of hRuns(image,w*.036,w*.16,170)){
  if(y>w*.96||y<55||y>h-60||x<w*.03||x+len>w*.9)continue;
  let lo=x+len,hi=x,lines=0,band=0,blank=0;
  for(let k=-2;k<len+2;k++){
   let filled=false;
   for(let j=5;j<=24;j++)if(d[(y+j)*w+x+k]<145){filled=true;break;}
   if(filled){lo=Math.min(lo,x+k);hi=Math.max(hi,x+k);lines++;}
   for(let j=-44;j<-5;j++)if(d[(y+j)*w+x+k]<145){band++;break;}
   if(d[(y+3)*w+x+k]>180)blank++;
  }
  if(lines<len*.22||lines>len*.8||band<len*.7||blank<len*.8||Math.abs((hi+lo)-(2*x+len))>len*.12||hi-lo>len*.88)continue;
  hits.push({x,y,len,lo,hi});
 }
 return hits;
}
// Read common 1/4 and 1/8 architectural scales from an underlined caption.
// Require the leading one, fraction slash, paired quote strokes and the
// terminal foot/inch notation. A missing scale is never treated as zero.
export function scanScale(image){
 const {width:w,data:d}=image,found=new Set();
 for(const {x,y,len,lo,hi} of titles(image)){
  const runs=[];
  for(let i=lo-4;i<=hi+9;i++){
   let t=50,b=0;
   for(let j=4;j<=44;j++)if(d[(y+j)*w+i]<150){t=Math.min(j,t);b=j;}
   if(!b)continue;
   let r=runs.at(-1);
   if(r&&i===r.end+1){r.end=i;r.t=Math.min(r.t,t);r.b=Math.max(r.b,b);}
   else runs.push({x:i,end:i,t,b});
  }
  const narrow=(r,h)=>r&&r.end-r.x<h*.28&&r.b-r.t<h*.55;
  for(let i=2;i<runs.length-7;i++){
   const one=runs[i],h=one.b-one.t+1;
   if(h<9||h>29||one.end-one.x>h*.22||one.x-lo<(hi-lo)*.35||one.x-lo>(hi-lo)*.54)continue;
   const q=[i+2,i+3].find(j=>narrow(runs[j],h)&&narrow(runs[j+1],h)&&Math.abs(runs[j].t-one.t)<h*.24);
   if(!q||!narrow(runs.at(-1),h)||!narrow(runs.at(-2),h))continue;
   const digit=runs[q-1],side=Math.min(h,digit.end-digit.x+1);
   if(digit.end-one.end<1.25*h||digit.end-one.end>2*h||side<h*.6||digit.b-digit.t<h*.75)continue;
   const ink=(l,r,t,b)=>{
    let c=0;
    for(let j=t;j<=b;j++)for(let k=l;k<=r;k++)if(d[(y+j)*w+k]<165)c++;
    return c;
   };
   const l=digit.end-side+1;
   const slash=ink(one.end+1,l,one.t+Math.floor(h*.4),one.b);
   if(slash<.3*h)continue;
   // Eight has a broad top loop. Four starts at a narrow apex.
   let top=0;
   for(let j=digit.t;j<digit.t+h*.23;j++)top=Math.max(top,ink(l,digit.end,j,j));
   if(top>side*.56)found.add(8);
   else if(top<side*.50)found.add(4);
  }
 }
 return found.size===1?[...found][0]:null;
}

function findMarks({width:w,height:h,data:g},limit=150) {
 if(g?.length!==w*h||w*h>26000000)return [];
 const marks=[];
 for(let y=1;y<h-3;y++)for(let i=y*w+1;i<(y+1)*w-3;i++){
  if(g[i]>=limit)continue;
  let j=i;while(g[j]<limit&&j<(y+1)*w-1)j++;
  const len=j-i;
  if(len>=Math.max(14,w*.004)&&len<=Math.min(90,w*.015)){
   const x=i%w;
   for(let side of [1,-1]){
    const x0=side===1?x+1:x+len-2;
    let H=0;
    for(let r=0;r<len*1.6;r++){
     const t=(y+r)*w+x0;
     if(Math.min(g[t-1],g[t],g[t+1])>=limit)break;
     H++;
    }
    if(H>=5&&H<1.55*len){
     const L=len-3;
     let good=0,bad=0;
     for(let k=1;k<L;k++){
      const p=(y+Math.round((1-k/L)*(H-2)+.5))*w+x0+k*side;
      if(Math.min(g[p-w],g[p],g[p+w])<limit)good++;
      if(g[p-w*4]<limit)bad++;
     }
     if(good>L*.68&&bad<L*.65)marks.push({x,y,len,H,side,score:(good-bad)/L});
     if(marks.length>5000)return [];
    }
   }
  }
  i=j;
 }
 return marks;
}
function fit(g,w,a){
 // Ignore the corners, where all three strokes can merge. Fit the diagonal
 // using the darkest pixels, rejecting nearby dimension marks and hatching.
 const len=a.len-2,ox=a.x+(a.side===1?1:a.len-2),oy=a.y+.5;
 let slope=-(a.H-2)/len,base=a.H-2,error;
 for(let pass=0;pass<3;pass++){
  let n=0,s=0,t=0,ss=0,st=0,tt=0;
  for(let x=4;x<len-3;x++){
   let expected=base+slope*x,weight=0,at=0;
   if(expected<2.7)continue;
   for(let k=Math.round(oy+expected)-3;k<=oy+expected+3;k++){
    const strength=Math.max(0,200-g[k*w+ox+a.side*x]);
    const value=strength*Math.min(1,2/Math.abs(k-expected-oy));
    weight+=value;at+=value*(k-oy);
   }
   if(weight<70)continue;
   const y=at/weight;
   n++;s+=x;t+=y;ss+=x*x;st+=x*y;tt+=y*y;
  }
  if(n<8)return null;
  slope=(n*st-s*t)/(n*ss-s*s);base=(t-slope*s)/n;
  error=Math.sqrt(Math.max(0,(tt-base*t-slope*st)/n));
 }
 const measured=-12*slope;
 return {...a,rise:measured,error};
}

function within(p,ring){
 let odd=false;
 for(let a=ring.at(-1),i=0;i<ring.length;a=ring[i++]){
  const b=ring[i];
  if((a.y>p.y)!==(b.y>p.y)&&p.x<a.x+(p.y-a.y)*(b.x-a.x)/(b.y-a.y))odd=!odd;
 }
 return odd;
}
function slopePass(image,rings,limit){
 const {data:g,width:w}=image;
 // The recurring run of the pitch symbols is the same physical length
 // across a sheet. Vote across separate roof planes to reject text strokes.
 const byFace=rings.map(()=>[]),votes=new Map();
 for(const a of findMarks(image,limit)){
  if(a.score<.56)continue;
  const center={x:a.x+a.len/2,y:a.y+a.H*.35};
  const index=rings.findIndex(r=>within(center,r));
  if(index<0)continue;
  const fitLine=fit(g,w,a);
  if(!fitLine||fitLine.rise<1||fitLine.rise>20||fitLine.error>1.2||Math.abs(12*a.H/a.len-fitLine.rise)>2)continue;
  byFace[index].push(fitLine);
  for(let length=a.len-2;length<=a.len+2;length++){
   if(!votes.has(length))votes.set(length,new Set());
   votes.get(length).add(index);
  }
 }
 const run=[...votes.keys()].sort((a,b)=>votes.get(b).size-votes.get(a).size)[0];
 return byFace.map(list=>{
  const hits=list.filter(a=>Math.abs(a.len-run)<=Math.max(3,run*.1));
  if(!hits.length)return null;
  const best=hits.sort((a,b)=>b.score-a.score)[0];
  if(hits.some(a=>Math.abs(a.x-best.x)>run||Math.abs(a.y-best.y)>run))return false;
  const ratio=12*(Math.max(...hits.map(a=>a.H))-2)/(run-2);
  const rise=hits.reduce((s,a)=>s+a.rise,0)/hits.length;
  const pitch=Math.round(.55*rise+.45*ratio);
  return {pitch,side:best.side,x:best.x,y:best.y,measured:rise,ratio};
 });
}


// A light hatch can connect to one pitch triangle at the normal cutoff.
// Only recover an absent symbol if two darker passes locate the same
// triangle and agree on both pitch and orientation. Keep conflicts blank.
export function readSlopeMarks(image,rings){
 const primary=slopePass(image,rings,150);
 if(primary.includes(null)&&primary.filter(Boolean).length>=Math.max(2,rings.length/2)){
  const a=slopePass(image,rings,135),b=slopePass(image,rings,125);
  for(let i=0;i<primary.length;i++){
   if(primary[i]!==null||!a[i]||!b[i])continue;
   if(a[i].pitch===b[i].pitch&&a[i].side===b[i].side&&
      Math.hypot(a[i].x-b[i].x,a[i].y-b[i].y)<=3)primary[i]=a[i];
  }
 }
 return primary.map(m=>m||null);
}
