import assert from 'node:assert/strict';
import {detectRoofLayout} from './dist/auto-roofs.mjs';
import {createProjectState} from './dist/project.mjs';
import {buildPlanProject} from './dist/plan-building.mjs';
import {summarize} from './dist/geometry.mjs';

const values={width:46,depth:25,pitch:3,wallHeight:14,roofType:'shed',downslope:'North'};
const tag=(text,x=10,y=10,axis='x')=>({text,x,y,axis,height:8,right:x+12});
const point=(x,y)=>({x,y});
const line=(x,y,r,b)=>[point(x,y),point(r,b)];
const rect=(x,y,w,h)=>[point(x,y),point(x+w,y),point(x+w,y+h),point(x,y+h),point(x,y)];

// Synthetic CAD set. Scales, drawing origins, sheet order and roof pitches
// differ by view. Each lower eave must come from its own matched elevation.
function drawing({width,depth,pitch,wallHeight},o=2) {
  const pages=[],vectors=new Map();
  const page=(lines,paths=[],scale='1/4')=>{
    const number=pages.length+1;
    pages.push({number,lines:[tag(scale+'" = 1\'-0"'),...lines]});
    vectors.set(number,paths);
  };
  const s=18, x=250,y=135;
  const top=y-o*s,bottom=y+(depth+o)*s;
  const left=x-o*s,right=x+(width+o)*s;
  const sx=feet=>x+feet*s;
  const sy=feet=>y+(depth-feet)*s;
  // Cover list with no building geometry.
  const perimeter=rect(left,top,right-left,bottom-top);
  page([tag('ROOF PLAN'),tag('FOUNDATION PLAN'),tag('NORTH ELEVATION')],[],'NTS');
  page([tag('ROOF PLAN'),tag(pitch+':12',x+20,y+18),
    tag('1:12',sx(6),bottom+30),tag('2:12',sx(22),bottom+30),
    tag('2:12',sx(11),top-20),tag('1:12',left-20,sy(10))],[
    ...perimeter.slice(1).map((end,i)=>[perimeter[i],end]),
    line(sx(2),bottom,sx(2),sy(-8)),line(sx(12),bottom,sx(12),sy(-8)),
    line(sx(30),bottom,sx(30),sy(-8)),line(sx(2),sy(-8),sx(30),sy(-8)),
    [point(sx(4),top),point(sx(4),sy(depth+7)),point(sx(14),sy(depth+7)),point(sx(14),top)],
    [point(left,sy(0)),point(sx(-9),sy(0)),point(sx(-9),sy(depth)),point(left,sy(depth))]
  ]);
  const floor=600,a=165,t=9;
  function view(side,span,dy,height,runs) {
    const b=a+(span+2*o)*t;
    const roof=floor-height*t;
    const edges=[line(a,floor,b,floor),line(a,roof,b,roof+dy)];
    for (const [start,end,eave] of runs) {
      const l=a+(o+start)*t,r=a+(o+end)*t,h=floor-eave*t;
      edges.push(line(l,h,r,h),line(r,h-3,l,h-3));
    }
    page([tag(side+' ELEVATION',(a+b)/2,floor+28),tag('FLOOR LVL.',b,floor-4)],edges,'1/8');
  }
  const rise=depth*pitch/12;
  view('SOUTH',width,0,wallHeight+rise,[[2,12,8],[12,30,10]]);
  view('NORTH',width,0,wallHeight,[[width-14,width-4,9]]);
  view('WEST',depth,-(depth+2*o)*t*pitch/12,wallHeight-o*pitch/12,[[0,depth,11]]);
  const posts=[2,depth/2,depth-2].map(d=>rect(sx(-8)-s/4,sy(d)-s/4,s/2,s/2));
  page([tag('FOUNDATION PLAN')],[rect(x,y,width*s,depth*s),...posts,rect(sx(5),sy(8),s/2,s/2)]);
  return {pages,vectors,paths:async n=>vectors.get(n)};
}

for (const [v,o] of [[values,2],[{...values,width:55,depth:30,pitch:2},1.5]]) {
  const result=await detectRoofLayout(drawing(v,o),v);
  assert.ok(result.complete,JSON.stringify(result));
  const {overhang,canopies}=result.shedLayout;
  assert.equal(overhang,o);
  assert.deepEqual(canopies.map(c=>[c.side,c.start,c.end,c.projection,c.pitch,c.eave]),[
    ['South',2,12,8,1,8],['South',12,30,8,2,10],['West',0,v.depth,9,1,11],['North',4,14,7,2,9]
  ]);
  const posts=canopies[2].posts;
  assert.equal(posts.length,3);
  assert.equal(posts[1].size,6);
  assert.equal(posts[1].v,.5);
  assert.ok(Math.abs(posts[1].u-1/9)<1e-8);
  const base=createProjectState();
  const model=buildPlanProject(base,{...v,roof:'shed',openings:[],shedLayout:result.shedLayout},base.origin);
  assert.equal(model.faces.length,5);
  const total=(v.width+2*o)*(v.depth+2*o)+28*8+10*7+9*v.depth;
  assert.ok(Math.abs(summarize(model.faces,model.origin,model.settings).flat-total)<1e-5);
}

// A missing elevation or return cannot be silently filled from another
// projection. A different floor footprint or ambiguous pitch cannot match.
const relative=drawing(values);
for (const page of relative.pages) for (const tag of page.lines) {
  tag.text=tag.text.replace('NORTH ELEVATION','REAR ELEVATION')
    .replace('SOUTH ELEVATION','FRONT ELEVATION').replace('WEST ELEVATION','LEFT ELEVATION');
}
assert.equal((await detectRoofLayout(relative,values)).complete,false);
relative.pages.push({number:8,lines:[tag('FRONT ENTRY',200,620),tag('REAR PORCH',240,100)]});
assert.equal((await detectRoofLayout(relative,values)).complete,true);
const noView=drawing(values);
noView.pages.splice(3,1);
const partial=await detectRoofLayout(noView,values);
assert.equal(partial.complete,false);
assert.ok(partial.shedLayout.canopies.every(c=>c.side!=='North'));
const broken=drawing(values);
broken.vectors.get(2).pop();
assert.equal((await detectRoofLayout(broken,values)).complete,false);
const conflicting=drawing(values);
conflicting.pages[1].lines.push(tag('4:12',280,170));
assert.equal((await detectRoofLayout(conflicting,values)).shedLayout,undefined);
assert.equal((await detectRoofLayout(drawing(values),{...values,width:48})).complete,false);
const impossible=drawing(values);
impossible.pages[1].lines.find(l=>l.x<200 && l.text==='1:12').text='10:12';
assert.equal((await detectRoofLayout(impossible,values)).complete,false);
const noFoundation=drawing(values);
noFoundation.pages.pop();
assert.ok((await detectRoofLayout(noFoundation,values)).shedLayout.canopies.every(c=>!c.posts));
const ambiguous=drawing(values);
ambiguous.pages.push({...ambiguous.pages[1],number:7});
assert.equal((await detectRoofLayout(ambiguous,values)).complete,false);
console.log('Automatic roof outlines, projected eaves and foundation post rows passed.');

