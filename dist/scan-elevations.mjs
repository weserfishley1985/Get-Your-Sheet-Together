function elevationRows(im,band=8,cut=158){
 const {width:w,height:h,data}=im;
 const hits=[],counts=new Int32Array(w);
 for(let y=0;y<h;y++){
  let last=0,start=0,score=0,best={score:0};
  for(let x=0,i=y*w;x<w;x++,i++){
   if(data[i]<cut)counts[x]++;
   if(y>=band&&data[i-band*w]<cut)counts[x]--;
   if(counts[x]){
    if(x-last>w*.013)start=x,score=0;
    score++;last=x;
    if(score>best.score&&score>w*.23)best={score,x0:start,x1:x};
   }
  }
  if(best.score)hits.push({...best,y:y-band/2});
 }
 const keep=[];
 hits.sort((a,b)=>b.score-a.score);
 for(const a of hits)if(!keep.some(b=>Math.abs(a.y-b.y)<w*.003))keep.push(a);
 return keep;
}
function baseLine(image,guess,xmin,span,search=22){
 const {width:w,data:g}=image;
 let best={score:-1};
 for(let left=guess-search;left<=guess+search;left++)for(let skew=-Math.round(span*.006);skew<=Math.round(span*.006);skew++){
  let score=0;
  for(let dx=0;dx<span;dx+=7){
   const y=Math.round(left+dx*skew/span),k=y*w+xmin+dx;
   let ink=Math.max(0,180-g[k]);
   score+=ink+.4*Math.max(0,150-Math.min(g[k-w],g[k+w]));
  }
  if(score>best.score)best={score,left,skew};
 }
 let {left,skew}=best;
 let max=-1,x0=xmin,s=0;
 for(let x=Math.max(0,xmin-120);x<Math.min(w,xmin+span+120);x++){
  let y=Math.round(left+skew*(x-xmin)/span),k=y*w+x;
  const val=Math.min(g[k-w],g[k],g[k+w])<150?1:-2;
  s+=val;
  const lost=x-span;
  if(lost>=Math.max(0,xmin-120)){
   let t=Math.round(left+skew*(lost-xmin)/span)*w+lost;
   s-=Math.min(g[t-w],g[t],g[t+w])<150?1:-2;
   if(s>max){max=s;x0=lost+1;}
  }
 }
 return {x0,x1:x0+span,y:left+skew*(x0-xmin)/span,y1:left+skew*(x0-xmin)/span+skew,ratio:max/span,score:Math.round(best.score/span)};
}
// The longest foundation stroke may follow a porch or brick ledge.
// Look for a second continuous dark stroke just above it. Keep the
// original baseline for roof registration, and use this offset in feet
// only for the opening elevations.
function floorOffset({image,x0,x1,y,y1=y,feetPerPixel}){
 const {data,width:w}=image,unit=1/feetPerPixel;
 let best=.46,offset=0;
 for(let d=Math.max(4,Math.round(.18*unit));d<unit*.55;d++){
  let score=0,total=0;
  for(let x=Math.ceil(x0);x<x1;x+=3){
   const k=(Math.round(y+(y1-y)*(x-x0)/(x1-x0))-d)*w+x;
   if(k<w||k>=data.length-w)continue;
   score+=Math.max(0,160-Math.min(data[k-w]+8,data[k],data[k+w]+8))/160;
   total++;
  }
  if(total&&score/total>best){best=score/total;offset=d*feetPerPixel;}
 }
 return offset;
}

export function highWindows({image,x0,x1,y,y1=y,feetPerPixel,openingDatum=0,number}){
 const {width:w,data:g}=image,u=1/feetPerPixel;
 const floor=x=>y+(x-x0)/(x1-x0)*(y1-y);
 const strokes=[],hits=[];
 const ink=k=>Math.max(0,185-g[k]);
 for(let x=Math.ceil(x0);x<=x1;x++){
  const base=floor(x);
  let start=0,prev=0,dark=0;
  const end=Math.floor(base-u*9.6);
  for(let j=Math.max(0,Math.floor(base-23*u));j<=end+8;j++){
   const k=j*w+x;
   const q=j<end?Math.max(ink(k),ink(k-1)*.83,ink(k+1)*.83):0;
   if(q>22){
    if(!start)start=j;
    prev=j;dark+=q;
   }else if(start&&j-prev>5){
    const len=prev-start+1;
    if(len>=u*1.45&&len<=u*7.2&&dark/len>48&&prev<base-10.3*u)
      strokes.push({x,start,prev,len,s:dark/len});
    start=prev=dark=0;
   }
  }
 }
 if(strokes.length>750)return [];
 const horizontal=(a,b,pos)=>{
  let best={v:0};
  for(let y=Math.round(pos-u*.33);y<=pos+u*.33;y++){
   let s=0;
   for(let i=a;i<=b;i++)s+=Math.max(ink(y*w+i),ink((y+1)*w+i)*.7);
   const v=s/(b-a+1)-Math.abs(y-pos)*2;
   if(v>best.v)best={v,y};
  }
  return best;
 };
 for(let i=0;i<strokes.length;i++){
  const a=strokes[i];
  for(let j=i+1;j<strokes.length;j++){
   const b=strokes[j],span=b.x-a.x;
   if(span>u*4.2)break;
   if(span<1.55*u||Math.abs(a.start-b.start)>u*.28||Math.abs(a.prev-b.prev)>u*.28)continue;
   if(hits.length>5000)return [];
   const top=horizontal(a.x,b.x,(a.start+b.start)/2),bottom=horizontal(a.x,b.x,(a.prev+b.prev)/2);
   if(Math.min(top.v,bottom.v)<40)continue;
   const height=bottom.y-top.y;
   if(height<span*.79||height>span*2.7)continue;
   const mid=(a.x+b.x)/2;
   const score=a.s+b.s+top.v+bottom.v;
   hits.push({mid,span,score,t:top.y,b:bottom.y,sill:(floor(mid)-bottom.y)/u-openingDatum,width:span/u,height:height/u});
  }
 }
 const keep=[];
 for(const row of hits.sort((a,b)=>b.score-a.score)){
  if(keep.some(r=>Math.abs(row.mid-r.mid)<(r.span+row.span)*.44&&r.t<row.b&&r.b>row.t))continue;
  row.source='Elevation'+(number?' · sheet '+number:'');
  row.confidence=row.score>500?'high':'medium';
  if(number)row.sheet=number;
  keep.push(row);
 }
 // A shared casing can make two adjacent lights appear to overlap after
 // rounding. Prefer an equally well supported inner jamb pair when its
 // rails and width agree with the adjacent light and the overlap clears.
 for(const row of keep){
  const peer=keep.find(p=>p!==row&&Math.abs(p.t-row.t)<=u*.12&&Math.abs(p.b-row.b)<=u*.12&&
    row.width>p.width+.18&&row.width<p.width+.5&&
    Math.abs(p.mid-row.mid)<u*(Math.round(row.width*2)+Math.round(p.width*2))/4);
  if(!peer)continue;
  const inner=hits.find(h=>h.score>=row.score*.94&&Math.abs(h.mid-row.mid)<u*.25&&
    Math.abs(h.t-row.t)<=2&&Math.abs(h.b-row.b)<=2&&Math.abs(h.span-peer.span)<=u*.09&&
    Math.abs(h.mid-peer.mid)>=(h.span+peer.span)/2);
  if(inner)Object.assign(row,inner);
 }
 // Adjacent lights with the same sill can be outlined by a common
 // casing. Only move a top if its own jambs have a matching rail.
 for(const row of keep){
  const peer=keep.find(p=>p!==row&&Math.abs(p.mid-row.mid)<1.5*row.span&&
    Math.abs(p.width-row.width)<.12&&Math.abs(p.sill-row.sill)<.12&&
    row.height-p.height>.2&&row.height-p.height<.55);
  if(!peer)continue;
  const top=row.b-peer.height*u;
  const rail=horizontal(Math.ceil(row.mid-row.span/2),Math.floor(row.mid+row.span/2),top);
  if(rail.v>55&&Math.abs(rail.y-top)<u*.12){
   row.t=rail.y;row.height=(row.b-row.t)/u;
  }
 }
 return keep;
}

// Long foundation edges are often paired (floor line and grade). A plan
// and its elevations can have different drawing scales and page order.
export function elevationBands(image){
 return elevationRows(image).filter(r=>r.y>image.height*.23&&r.y<image.height*.95&&r.x0>image.width*.035);
}
export function elevationChoices(index,width,depth,scale){
 const longitudinal=[],lateral=[];
 for(const sheet of index){
  const px=sheet.width/(sheet.paperWidth/72*scale);
  for(const a of sheet.bands){
   if(Math.abs(a.score/px-width)<width*.075){
    const grade=sheet.bands.find(b=>(b.y-a.y)/px>.8&&(b.y-a.y)/px<3.5&&Math.abs(b.score/px-width)<width*.075&&Math.abs(a.x0-b.x0)<px*3);
    if(grade)longitudinal.push({...a,number:sheet.number,px,score:Math.abs(a.score/px-width)});
   }
   if(Math.abs(a.score/px-depth)<depth*.075&&a.y/px>depth*.35)lateral.push({...a,number:sheet.number,px,score:Math.abs(a.score/px-depth)});
  }
 }
 // Prefer a pair of elevations on one page to a duplicate cover illustration.
 const frontBack=longitudinal.filter(a=>longitudinal.some(b=>a.number===b.number&&Math.abs(b.y-a.y)>a.px*16)).sort((a,b)=>a.score-b.score);
 const chosen=[];
 for(const r of frontBack){
  if(!chosen.length||chosen[0].number===r.number&&Math.abs(r.y-chosen[0].y)>r.px*16){chosen.push(r);if(chosen.length===2)break;}
 }
 const side=lateral.sort((a,b)=>a.score-b.score).find(r=>!chosen.some(p=>p.number===r.number));
 if(side)chosen.push({...side,lateral:true});
 return chosen;
}

export function readElevation(image,band,scale,spanFeet){
 const span=Math.round(spanFeet*band.px*scale),x=Math.round(band.x0*scale),u=span/spanFeet;
 const ref=baseLine(image,Math.round(band.y*scale-(band.lateral?1.8*u:0)),x,span,Math.round(u*1.36));
 if(ref.score<10||ref.x0<0||ref.x1>=image.width)return null;
 const {width:w,data}=image;
 const top=Math.max(0,Math.floor(ref.y-u*37));
 const crop={width:w,height:Math.min(image.height,Math.ceil(ref.y+u*2))-top};
 crop.data=data.slice(top*w,(top+crop.height)*w);
 const view={image:crop,...ref,y:ref.y-top,y1:ref.y1-top,feetPerPixel:1/u,number:band.number,lateral:Boolean(band.lateral)};
 view.openingDatum=floorOffset(view);
 view.upper=highWindows(view).filter(p=>p.score>425);
 return view;
}

// Match elevation direction to the projected ridges, then fit a height at
// the highest long horizontal crest using dark horizontal ink above grade.
export function orientViews(views,graph,width,depth,garageSide){
 const ridges=graph.joins.filter(e=>e.tag==='Ridge'&&e.owners[0].axis==='x');
 const wide=views.filter(v=>!v.lateral);
 const score=(view,reverse)=>{
  let sum=0;
  for(const window of view.upper){
   const a=(window.mid-view.x0)*view.feetPerPixel,x=reverse?width-a:a;
   const dx=Math.min(...ridges.map(r=>Math.abs(r.m.x-x)));
   sum+=Math.max(0,3-dx);
  }
  return sum;
 };
 if(wide.length===2){
  const [a,b]=wide;
  const front=score(a,false)+score(b,true)>score(a,true)+score(b,false)?a:b;
  for(const v of wide)v.side=v===front?'front':'rear';
 }
 for(const v of views)if(v.lateral)v.side=garageSide;
}

export function ridgeHeight(view,edge,width,expected){
 const {x0,y,y1,x1,feetPerPixel:f,image}=view;
 const u=1/f,w=image.width,d=image.data;
 const xAt=p=>Math.round(x0+(view.side==='rear'?width-p.x:p.x)*u);
 const xL=Math.min(xAt(edge.a),xAt(edge.b)),xR=Math.max(xAt(edge.a),xAt(edge.b));
 if(xL<0||xR>=w||xR-xL<u*4)return null;
 let best=0,z;
 const near=Math.round(expected*u);
 for(let dy=near-Math.round(u*3);dy<near+u*3;dy++){
  let score=0;
  for(let x=xL;x<xR;x+=3){
   const at=x+w*(Math.round(y+(y1-y)*(x-x0)/(x1-x0))-dy);
   if(Math.min(d[at-w],d[at],d[at+w])<145)score++;
  }
  const v=score*3/(xR-xL);
  if(v>best){best=v;z=dy/u;}
 }
 return best>.55?z:null;
}

