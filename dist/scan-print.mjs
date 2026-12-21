// Seven rows of original block glyphs encoded as five-bit rows. q = inch marks.
const spec={};
for(const [c,...rows] of '0ehjlphe 11111111 2eh1248v 3u11e11u 4266aiv2 5vgu11he 668guhhe 7v124488 8ehhehhe 9ehhf12c Ruhhukih Oehhhhhe Fvgguggg Vhhaaa44 Evgguggv Hhhhvhhh A44aaehh Nhppljjh Gfggnhhf Tv444444 Yhha4444 Puhhuggg I1111111 Cfgggggf Lggggggv Mhrrllhh Sfgge11u Uhhhhhhe Duhhhhhu Buhhuhhu J11111he Xhha4ahh Khiqoqih Zf1248gv Wlhllllb q3330000 p1110000'.split(' '))spec[c]=rows.map(a=>parseInt(a,32).toString(2).padStart('I1p'.includes(c)?1:c==='q'?2:5,'0')).join(' ');
const width=c=>({p:.38,I:.26,'1':.27,O:1.05,M:1.1,G:1.06,E:.82,F:.76,L:.76,T:.83,Y:.86,P:.82,q:.55}[c]??(/\d/.test(c)?.73:.96));
function components(im,cut=182,join=Math.ceil(im.width/1750)){
 const {width:w,height:h,data:d}=im,sz=w*h,v=new Uint8Array(sz);
 const stack=new Int32Array(524288),out=[];
 for(let y=0,i=0;y<h;y++){
  let last=-w;
  for(let x=0;x<w;x++,i++)if(d[i]<cut){
   for(let j=x-1;j>last&&x-last<=join+1;j--)v[i-x+j]=1;
   v[i]=1;last=x;
  }
 }
 for(let i=w;i<sz-w;i++){
  if(!v[i])continue;
  v[i]=0;let n=1,c=0;stack[0]=i;
  let l=w,r=0,t=h,b=0;
  function add(k){if(v[k]){stack[n++]=k;v[k]=0}}
  while(n>0&&n<524250){
   let j=stack[--n],x=j%w,y=(j/w)|0;
   if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;c++;
   add(j+1);add(j-1);add(j+w);add(j-w);add(j+1-w);add(j-1-w);add(j+1+w);add(j-1+w);
  }
  if(n>=524250)return [];
  const a=r-l+1,g=b-t+1;
  if(g>=w/500&&g<w/100&&a>=1&&a<=g*22&&c>=g*.4)out.push({x:l,y:t,a,g});
  if(out.length>25000)return [];
 }
 return out;
}
export function read(im,t,s,u,alternative=false){
 let w=[...s].reduce((a,c)=>a+width(c),0),unit=t.a/w;
 if(s.length>1?(unit/t.g<.62||unit/t.g>1.36):(unit/t.g<.48||unit/t.g>1.72))return -1;
 let sum=0,j=0;
 for(let c of s){
  const glyph=spec[alternative?'alt'+c:c];if(!glyph)return -1;
  const l=glyph.indexOf(' '),m=width(c);let best=-1;
  for(let dx of [-.095,0,.095])for(let dy of [-.055,0,.055])for(let scale of [1,.88]){
   let a=0,b=0,z=0,k=0;
   for(let y=0;y<7;y++)for(let x=0;x<l;x++){
    const X=t.x+(j+dx+m*(x+.5)/l)*unit-.5,Y=t.y+(dy+.5+((y+.5)/7-.5)*scale)*t.g-.5;
    const i=(Y|0)*im.width+(X|0),px=X-(X|0),py=Y-(Y|0),d=im.data;
    const v=(255-((1-py)*(d[i]*(1-px)+d[i+1]*px)+py*(d[i+im.width]*(1-px)+d[i+im.width+1]*px)))/180;
    a+=v;b+=v*v;
    if(glyph[y*(l+1)+x]==='1'){z+=v;k++;}
   }
   let n=l*7;
   const score=n===k?z/n:(z-a*k/n)/Math.sqrt(Math.max(.01,(b-a*a/n)*(k-k*k/n)));
   if(score>best)best=score;
  }
  sum+=best;j+=m;
 }
 return sum/s.length-(u ? .72*Math.abs(Math.log(unit/u)):0);
}
export function readCoverOverhang(im,locateOnly=false){
 if(!im||!Number.isInteger(im.width)||!Number.isInteger(im.height)||im.width<300||im.height<100||im.width*im.height>26000000||im.data?.length!==im.width*im.height)return null;
 const words=components(im),answers=new Set();
 const near=(a,b)=>Math.abs(a.y+a.g/2-b.y-b.g/2)<a.g*.35&&b.g>a.g*.68&&b.g<a.g*1.35;
 const next=(a,b)=>b.x>=a.x+a.a&&b.x<a.x+a.a+a.g*1.3&&near(a,b);
 const ratio=(a,x,y)=>a.a>=a.g*x&&a.a<=a.g*y;
 const roofs=words.filter(t=>ratio(t,2.4,5.4)),hangs=words.filter(t=>ratio(t,5.1,10.5));
 if(roofs.length*hangs.length>6000000)return null;
 let checks=0,hits=0;
 for(const h of hangs)for(const r of roofs){
  if(!next(r,h))continue;
  if(++checks>1500)return null;
  const word=read(im,r,'ROOF'),hang=read(im,h,'OVERHANG');
  if(locateOnly?(word<.22||hang<.22||word+hang<.63):(word<.29||hang<.29||word+hang<.72))continue;
  const group=words.filter(t=>t.x>=r.x-h.g&&t.x<r.x+44*h.g&&t.y>r.y-h.g*.4&&t.y<r.y+h.g*5.5);
  if(group.length>160)continue;
  if(locateOnly)return true;
  if(++hits>24)return null;
  for(const a of group){
   if(!ratio(a,3.8,7.9)||read(im,a,'TYPICAL')<.29)continue;
   const t=group.find(v=>next(a,v)&&ratio(v,.65,3.3));
   const b=t&&group.find(v=>next(t,v)&&ratio(v,2.4,5.5));
   if(!b||read(im,b,'FROM')<.31)continue;
   const stud=group.some(v=>v!==b&&ratio(v,2.1,5)&&v.y<b.y+2.5*h.g&&
    (near(b,v)?v.x>b.x+b.a:v.y>b.y+h.g*.65)&&read(im,v,'STUD')>.5);
   if(!stud)continue;
   const u=(r.a+h.a+a.a+b.a)/21;
   const start=t.x+Math.max(1,Math.round(.27*u)),end=t.x+Math.round(t.a-.55*u);
   // A bare number, a lost quote or a clipped unit must not be
   // promoted to a printed inch value.
   let topInk=0,baseInk=0;
   for(let y=0;y<t.g;y++)for(let x=0;x<Math.round(.32*u);x++){
    if(im.data[(t.y+y)*im.width+t.x+t.a-1-x]<190){
     if(y<t.g*.55)topInk++;else baseInk++;
    }
   }
   if(topInk<u*.55||baseInk>topInk*.2)continue;
   let stem=0,foot=0;
   for(let y=t.y;y<t.y+t.g;y++){
    let dark=0;
    for(let x=t.x;x<start;x++)dark=Math.max(dark,255-im.data[y*im.width+x]);stem+=dark;
    if(y>=t.y+t.g*.7){
     let row=0;for(let x=start;x<end;x++)row+=255-im.data[y*im.width+x];
     foot=Math.max(foot,row);
    }
   }
   stem/=t.g;foot/=Math.max(1,end-start);
   let high=0,second=0,value;
   for(let j=1;j<=96;j++){
    let score=read(im,t,j+'q',u);
    if(j<10&&stem>80&&t.a/u>1.38)score-=.1;
    if(j%10===7&&foot>85)score-=.06;
    if(score>high){second=high;high=score;value=j;}else second=Math.max(second,score);
   }
   if(high>.52&&high-second>.014)answers.add(value);
  }
 }
 return answers.size===1?[...answers][0]:null;
}

// Slanted drafting variants and the diagonal zero used in dimensions.
const variants={
 0:['001110','010011','100111','101001','110001','110010','011100'],
 8:['011110','010010','011110','111111','100001','100011','011110'],
 5:['111110','100000','111110','100011','000001','000010','111100'],
 6:['001110','010000','100000','111110','100001','100011','011110'],
 3:['11110','00001','00110','00001','00001','00011','11100'],
 7:['11111','00001','00001','00001','00001','00001','00001']
};
for(const [n,rows] of Object.entries(variants))spec['alt'+n]=rows.join(' ');

export function scoreGlyph(im,b,c){
 if(!b)return -1;
 if(c==='1')return b.a/b.g<=.36?.75:-1;
 const s=read(im,b,c);
 return variants[c]?Math.max(s,read(im,b,c,undefined,true)):s;
}

export function readEaveDimension(image){
 const {width:w,height:h,data:d}=image||{};
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1050||w>7200||h<300||w*h>26000000||d?.length!==w*h)return null;
 // Text and extension line tolerances scale with the rendered sheet.
 const unit=w/2500;
 const dark=(x,y,r=1)=>{let low=255;for(let k=-r;k<=r;k++)low=Math.min(low,d[y*w+x+k]??255);return low};
 let answer=null,hits=0,budget=40000;
 // Require the wall below the inner extension line, a sloping roof
 // ending at the outer extension line and a vertical fascia there.
 function roof(inner,outer,y){
  const sign=Math.sign(outer-inner),n=Math.abs(outer-inner);
  const vertical=(x,top,span,r,cut)=>{
   let best=0;
   for(let k=-r;k<=r;k++){
    let hits=0;for(let j=0;j<18;j++)if(d[Math.round(top+span*j/18)*w+x+k]<cut)hits++;
    best=Math.max(best,hits);
   }
   return best>=13;
  };
  if(!vertical(inner,y+.83*n,.66*n,Math.ceil(n*.14),152))return false;
  if(!vertical(outer,y+.06*n,.28*n,Math.ceil(unit*2.5),235))return false;
  const ink=(x,y)=>dark(Math.round(x),Math.round(y),Math.ceil(unit*1.5))<138;
  for(let offset=Math.round(n*.025);offset<n*.45;offset+=Math.max(1,Math.round(unit))){
   const top=y+offset;
   for(let slope=.22;slope<=1.31;slope+=.04){
    let misses=0;
    for(let j=1;j<=16;j++){
     const u=n*j/17;
     if(!ink(inner+sign*u,top+u*slope)&&++misses>2)break;
    }
    if(misses>2)continue;
    let extendsBeyond=0;
    for(let j=1;j<=5;j++){
     const u=n*(1.05+j/24);
     if(ink(inner+sign*u,top+u*slope))extendsBeyond++;
    }
    if(extendsBeyond>2)continue;
    if(vertical(outer,top+n*slope,.22*n,Math.ceil(n*.10),158))return true;
   }
  }
  return false;
 }
 function parts(a,b,y,cut){
  const cx=(a+b)/2,rows=[],r=Math.min((b-a)*.35,unit*18);
  for(let x=Math.round(cx-r);x<=Math.round(cx+r);x++){
   for(let j=y-Math.round(unit*13);j<=y-Math.max(2,Math.round(unit*2));j++){
    if(d[j*w+x]>=cut)continue;
    let row=rows.at(-1);if(!row||x>row.r+1)rows.push(row={x,r:x,t:j,b:j});
    row.r=x;row.t=Math.min(row.t,j);row.b=Math.max(row.b,j);
   }
  }
  return rows;
 }
 // Compare the local ink to normalized xy stroke diagrams. A thin
 // vertical stem can be a one only in a complete dimension string.
 function digit(box,cut){
  const {x,t,r,b}=box,W=r-x+1,H=b-t+1;
  if(H<4||W>1.32*H)return null;
  if(W<=.36*H)return 1;
  const ink=[];
  for(let j=t;j<=b;j++)for(let i=x;i<=r;i++)if(d[j*w+i]<cut)
    ink.push([5*(i-x)/(W-1),6*(j-t)/(H-1)]);
  if(ink.length>1200||!ink.length)return null;
  const strokes=['104051554616050110',null,'01104051520656','005023435455461605','46400454','500003435455461605','4010020516465553431304','005016','011040515243130203051646555443130201','53130301104051544616'];
  const distance=(a,b)=>a.reduce((sum,[x,y])=>{
   let m=20;for(const [u,v] of b)m=Math.min(m,(x-u)**2+(y-v)**2);
   return sum+m;
  },0)/a.length;
  const scores=[];
  for(let i=0;i<=9;i++){
   const line=strokes[i];if(!line)continue;
   const pts=[];
   for(let k=2;k<line.length;k+=2){
    const a=+line[k-2],c=+line[k-1],dx=line[k]-a,dy=line[k+1]-c;
    const n=Math.max(Math.abs(dx),Math.abs(dy));
    for(let p=0;p<=n&&n;p++)pts.push([a+dx*p/n,c+dy*p/n]);
   }
   scores.push([distance(pts,ink)+distance(ink,pts),i]);
  }
  scores.sort((a,b)=>a[0]-b[0]);return scores[0][0]<1.18&&scores[0][0]+.21<scores[1][0]?scores[0][1]:null;
 }
 function read(a,b,y,cut){
  const rows=parts(a,b,y,cut);
  if(rows.length!==5&&rows.length!==6)return null;
  const [ft,prime,bar,inch]=rows,quote=rows.at(-1),u=ft.b-ft.t+1;
  if(u<4.4*unit||u>10*unit||Math.abs(ft.x+quote.r-a-b)>1.05*u||
     prime.b-ft.t>.52*u||quote.b-ft.t>.58*u||Math.abs(prime.t-ft.t)>.24*u||
     Math.abs(quote.t-ft.t)>.24*u||bar.t-ft.t<.25*u||bar.b-ft.t>.78*u||
     Math.abs(inch.t-ft.t)>.24*u||Math.abs(inch.b-ft.b)>.39*u)return null;
  const feet=digit(ft,cut),ones=rows.slice(3,-1).map(g=>digit(g,cut));
  if(feet==null||ones.includes(null)||rows.slice(3,-1).some(q=>q.b-q.t+1<u*.65))return null;
  const extra=Number(ones.join('')),total=feet*12+extra;
  return extra<12&&total>=4&&total<=60?total:null;
 }
 function tick(x,y){
  let best=null,score=0;
  const radius=Math.max(2,Math.round(3*unit));
  for(let dx=-radius*2;dx<=radius*2;dx++){
   let hits=0;for(let k=-radius;k<=radius;k++)if(dark(x+dx-k,y+k,Math.ceil(unit*.8))<150)hits++;
   if(hits<radius*2)continue;
   let below=0;for(let k=radius+1;k<=radius*4;k++)if(dark(x+dx,y+k,Math.ceil(unit*1.5))<230)below++;
   if(below<radius*2)continue;
   const s=hits+below-Math.abs(dx)/radius;
   if(s>score){score=s;best=x+dx}
  }
  return best;
 }
 for(let y=Math.round(unit*18);y<h-80*unit;y++){
  for(let x=1,i=y*w+x;x<w-1;x++,i++){
   if(d[i]>=231)continue;
   const start=x;
   while(x<w-1&&d[i]<231)x++,i++;
   const n=(x-start)/unit;
   if(n<35||n>210||start<unit*12||x>w-unit*12)continue;
   if(--budget<0)return null;
   const a=tick(start,y);if(!a)continue;
   const b=tick(x-1,y);if(!b)continue;
   if(!roof(a,b,y)&&!roof(b,a,y))continue;
   if(++hits>100)return null;
   const votes=[160,175,186,195,205,216].map(c=>read(a,b,y,c)).filter(Boolean);
   if(votes.length<2||new Set(votes).size!==1)continue;
   if(answer&&answer.inches!==votes[0])return null;
   answer={inches:votes[0],x:(a+b)/2,y,span:b-a};
  }
 }
 return answer;
}

