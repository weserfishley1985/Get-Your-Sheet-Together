import {validateOpening} from './walls.mjs';
import {wallChoices,rectifyWall} from './facade-geometry.mjs';
import {detectOpenings} from './facade-detector.mjs';

// Suggest the outside of a single, nearly front-facing rectangular wall.
// Score continuous color transitions between two narrow bands. Isolated
// high-contrast pixels have a small influence. Keep the crop editable.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function guessWall(image){
 const {width:w,height:h,data}=image;
 if(w<100||h<80||w*h>4e6||data.length!==4*w*h)return null;
 const index=(x,y)=>(clamp(Math.round(y),0,h-1)*w+clamp(Math.round(x),0,w-1))*4;
 function locate(horizontal,start,end,min,max){
  const length=horizontal?w:h,size=horizontal?h:w;
  const gap=Math.max(2,Math.round(size/300)),stride=Math.max(1,Math.floor(size/600));
  const samples=96;
  let best=null;
  for(let a=Math.ceil(start*size);a<=end*size;a+=stride){
   for(let k=-6;k<=6;k++){
    const slope=k*.012;
    let sum=0,n=0;
    for(let i=0;i<samples;i++){
     const x=length*(min+(max-min)*(i+.5)/samples),y=a+slope*(x-length*.5);
     const u=horizontal?index(x,y-gap):index(y-gap,x),v=horizontal?index(x,y+gap):index(y+gap,x);
     const contrast=(Math.abs(data[u]-data[v])+Math.abs(data[u+1]-data[v+1])+Math.abs(data[u+2]-data[v+2]))/3;
     sum+=Math.min(60,contrast);
     if(contrast>21)n++;
    }
    const coverage=n/samples;
    const outside=1-Math.min(a,size-a)/size;
    const score=(sum/samples+36*coverage)*(horizontal?1:outside)*(1-Math.abs(slope));
    if(coverage>(horizontal?.58:.62)&&(!best||score>best.score))best={a,slope,score};
   }
  }
  return best;
 }
 const top=locate(true,.055,.46,.12,.88),floor=locate(true,.57,.977,.12,.88);
 if(!top||!floor||floor.a-top.a<h*.26)return null;
 const min=top.a/h+.02,max=floor.a/h-.02;
 const left=locate(false,.012,.28,min,max),right=locate(false,.72,.988,min,max);
 if(!left||!right)return null;
 function point(l,t){
  const x=(l.a+l.slope*(t.a-h/2-t.slope*w/2))/(1-l.slope*t.slope);
  return {x:clamp(x,0,w),y:clamp(t.a+t.slope*(x-w/2),0,h)};
 }
 return [point(left,top),point(right,top),point(right,floor),point(left,floor)];
}

export function photoRatio(corners){
 if(corners?.length!==4)return null;
 const [t,r,b,l]=corners.map((p,i)=>Math.hypot(p.x-corners[(i+1)%4].x,p.y-corners[(i+1)%4].y));
 if(Math.min(t,r,b,l)<15||Math.max(t/b,b/t,l/r,r/l)>1.25)return null;
 return (t+b)/(l+r);
}
export function scanWall(photo,corners,width,height){
 const view=rectifyWall(photo,corners,width,height);
 const candidates=detectOpenings(view,width,height).slice(0,50);
 return {view,rows:candidates.map(({kind,offset,width,height,sill})=>({
  kind,offset:round(offset),width:round(width),height:round(height),sill:round(sill),include:true
 }))};
}
const round=n=>Math.round(n*100)/100;
const allowed=['Door','Garage door','Window'];
// Convert left-to-right dimensions in the corrected photograph to the
// project's own direction. Validate the whole batch before any change.
export function projectOpenings(state,batch,newId=()=>crypto.randomUUID()){
 const choices=wallChoices(state),existing=state.wallOpenings||[],added=[];
 for(const {wallId,rows} of batch){
  const choice=choices.find(c=>c.wall.id===wallId);
  if(!choice)throw Error('The selected wall changed. Select a wall and scan again.');
  const {reverse,wall}=choice;
  for(const row of rows){
   if(!row.include)continue;
   if(existing.length+added.length>=200)throw Error('This project has room for 200 openings total.');
   const {kind,width,height,sill}=row;
   if(!Number.isFinite(row.offset)||row.offset<0)throw Error('Check the distance from the left of the photo.');
   let offset=reverse!==!!row.mirror?wall.widthFeet-row.offset-width:row.offset;
   // Projection roundoff can leave a flush jamb a fraction of a micron outside.
   if(offset<0&&offset>=-1e-6)offset=0;
   if(!allowed.includes(kind)||![offset,width,height,sill].every(Number.isFinite)||
      width<.01||height<.01||width>500||height>200||sill>200||offset>10000){
    throw Error('Check all selected dimensions. Width and height must be positive.');
   }
   const opening={id:newId(),wallId:wall.id,kind,width,height,sill,offset};
   try{validateOpening(wall,opening,[...existing,...added]);}
   catch(err){throw Error(choice.label+' · '+err.message);}
   added.push(opening);
  }
 }
 return added;
}

