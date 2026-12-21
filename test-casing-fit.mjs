import assert from 'node:assert/strict';
import {FT,unproject} from './dist/geometry.mjs';
import {buildingTrimParts} from './dist/building-trim.mjs';

const origin={lat:45,lng:-122},wall={id:'w',name:'Wall',height:10,a:origin,b:unproject({x:20*FT,y:0},origin)};
const win=(id,x,sill=36)=>({id,wallId:wall.id,kind:'Window',offset:x/12,width:2,sill:sill/12,height:4});
const layout=(wallOpenings,casingWidth=3,extra={})=>buildingTrimParts(
 {origin,walls:[{...wall,...extra}],wallOpenings},{casing:true,casingWidth}
);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
function check(windows,expected,casingWidth=3){
 const original=JSON.stringify(windows),{parts,warnings}=layout(windows,casingWidth);
 assert.equal(JSON.stringify(windows),original);
 assert.equal(warnings.length,0);
 assert.equal(parts.length,expected);
 // No overlap with glass, other trim, or the wall limits. The 3D axes
 // used by the stock and seam tools have the reported run lengths.
 const used=windows.map(o=>[o.offset,o.offset+o.width,o.sill,o.sill+o.height]);
 for(const p of parts){
  const [a,b]=p.axis;
  close(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)/FT,p.length);
  const {points,stations}=p.surfaces[0];
  const [x0,x1,y0,y1]=[points[0].x,points[1].x,points[0].z,points[2].z].map(v=>v/FT);
  assert.ok(x0>=0&&x1<=20&&y0>=0&&y1<=10&&x1>x0&&y1>y0);
  const jamb=p.detail.endsWith('jamb');
  assert.equal(stations.join(','),jamb?'0,0,1,1':'0,1,1,0');
  assert.ok((jamb?x1-x0:y1-y0)<=casingWidth/12+1e-6);
  for(const [l,r,bottom,top] of used)assert.ok(
   Math.min(x1,r)-Math.max(x0,l)<=1e-6||Math.min(y1,top)-Math.max(y0,bottom)<=1e-6
  );
  used.push([x0,x1,y0,y1]);
 }
 return parts;
}

// One 2-inch divider and one 4-inch gap requiring two 2-inch strips.
// The common head and sill span 84 inches, even with unsorted input.
const group=check([win('c',66),win('a',12),win('b',38)],7);
assert.equal(group.filter(p=>p.detail.includes('2″ face')).length,3);
assert.equal(group[0].openingIds.join(','),'a,b,c');
close(group.find(p=>p.detail.endsWith('Head')).length,7);
close(group.find(p=>p.detail.endsWith('Sill')).length,7);
close(group.reduce((n,p)=>n+p.length,0),34);
check([win('a',12),win('b',36)],4); // Touching units.
check([win('a',12),win('b',39)],5); // One full-width divider.
check([win('a',12),win('b',42)],8); // Two full-width jambs.
check([win('a',12),win('b',42)],6,4); // Wider selected face.

// A 1-inch step retains both heights and splits the 4-inch gap.
const step=check([win('a',12),win('b',40,35)],8);
assert.equal(step.filter(p=>p.detail.includes('2″ face')).length,2);
const heads=step.filter(p=>p.detail.endsWith('Head'));
for(const [i,h] of heads.entries()){
 close(h.length*12,29);
 close(h.surfaces[0].points[0].z/FT*12,84-i);
}
const door={...win('door',80,0),kind:'Door',height:7};
assert.equal(check([door,win('a',12)],7)[0].openingId,'door');
for(const [windows,extra] of [
 [[win('a',1),win('b',27)]], // Not enough exterior clearance.
 [[win('a',12),win('b',34)]], // Overlapping glass.
 [[win('a',12),win('b',40,28)]], // Unsupported vertical step.
 [[win('a',12),{...door,offset:38/12}]], // Mixed types.
 [[{...win('a',12),width:0}]],
 [[{...win('a',12),endHeight:3}]],
 [[win('a',12),win('b',40)],{baseHeight:3}],
 [[win('a',12),win('b',40)],{height:7.1}]
]){
 const {parts,warnings}=layout(windows,3,extra);
 assert.equal(parts.length,0);
 assert.ok(warnings.length);
}
