import assert from 'node:assert/strict';
import {unproject} from './dist/geometry.mjs';
import {createProjectState,parseProject} from './dist/project.mjs';
import {pickFootprint,hasSameFootprint} from './dist/footprint-geometry.mjs';

const origin={lat:45,lng:-120};
const point=(x,y)=>unproject({x,y},origin);
const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([a,b])=>point(a,b));
const closed=r=>[...r,r[0]];
const geo=r=>r.map(p=>[p.lng,p.lat]);
const osm=r=>r.map(p=>({lat:p.lat,lon:p.lng}));
const polygon=r=>({type:'Polygon',coordinates:[geo(closed(r))]});
const collection=(...geometries)=>({type:'FeatureCollection',features:geometries.map(geometry=>({type:'Feature',geometry}))});
const member=(ref,r,role='outer')=>({type:'way',ref,role,geometry:osm(r)});
const relation=(...members)=>({type:'relation',members});
const way=(id,r)=>({type:'way',id,geometry:osm(r)});

const house=box(-8,-6,16,12),small=box(-4,-3,8,6),remote=box(100,100,14,8);
const direct={points:house,inside:true,distance:0};
for(const data of [
 collection(polygon(house)),
 collection({type:'MultiPolygon',coordinates:[polygon(remote).coordinates,polygon(house).coordinates]}),
 {elements:[way(1,closed(house))]},
 {elements:[relation(member(2,closed(house)),member(3,closed(remote)))]}
]){
 const copy=structuredClone(data);
 assert.deepEqual(pickFootprint(data,origin),direct);
 assert.deepEqual(data,copy);
}
const selected=pickFootprint(collection(polygon(house),polygon(small)),origin);
assert.deepEqual(selected.points,small);
const project=createProjectState();
project.origin=origin;
project.outlines=[{name:'Reference',id:'test',points:selected.points}];
assert.deepEqual(parseProject(project).outlines[0].points,small);

// A concave notch is outside, even when it lies at the center of the bounds.
const u=[[-10,-8],[10,-8],[10,8],[4,8],[4,-4],[-4,-4],[-4,8],[-10,8]].map(([x,y])=>point(x,y));
assert.equal(pickFootprint(polygon(u),origin),null);
assert.deepEqual(pickFootprint(polygon(u),point(6,0)).points,u);
assert.equal(pickFootprint(polygon(house),point(8,0)).inside,true);
assert.equal(pickFootprint(collection(polygon(house),polygon(box(8,-6,11,12))),point(8,0)),null);
assert.equal(pickFootprint(collection(polygon(house),polygon(box(-7,-6,16,12))),origin),null);

// A long wall is close to the click even when the centroid is far away.
const near=box(2,-100,65,200),other=box(-16,-5,14,10);
const hit=pickFootprint(polygon(near),origin);
assert.equal(hit.inside,false);
assert.ok(Math.abs(hit.distance-2)<1e-6);
assert.ok(pickFootprint(polygon(box(3,-5,6,10)),origin));
assert.equal(pickFootprint(polygon(box(3.01,-5,6,10)),origin),null);
assert.equal(pickFootprint(collection(polygon(near),polygon(other)),origin),null);
assert.deepEqual(pickFootprint(collection(polygon(near),polygon(house)),origin),direct);
assert.deepEqual(pickFootprint(collection(polygon(near),polygon(near.toReversed())),origin),hit);

// Join split outer ways by exact endpoint, never by proximity or array order.
const [a,b,c,d]=house;
const split=[member(1,[a,b]),member(2,[d,c]),member(3,[c,b]),member(4,[a,d])];
assert.deepEqual(pickFootprint({elements:[relation(...split,member(5,closed(remote)))]},origin),direct);
assert.equal(pickFootprint({elements:[relation(...split.slice(0,3))]},origin),null);
assert.equal(pickFootprint({elements:[relation(...split,member(5,[a,c]))]},origin),null);
assert.equal(pickFootprint({elements:[way(7,house)]},origin),null);
assert.equal(pickFootprint({elements:[way(7,[...house,point(-8.001,-6)])]},origin),null);
assert.equal(pickFootprint({elements:[relation(member(7,closed(house)),member(8,closed(small),'inner')),
 way(7,closed(house)),way(8,closed(small))]},origin),null);
assert.equal(pickFootprint(collection({type:'Polygon',coordinates:[geo(closed(house)),geo(closed(small))]}),origin),null);
assert.equal(pickFootprint({elements:[{...way(1,closed(house)),tags:{building:'no'}}]},origin),null);

for(const data of [null,{},collection(null),{elements:[null,relation(null)]},
 {type:'Polygon',coordinates:[geo(house)]},{type:'MultiPolygon',coordinates:[null,[]]},
 {type:'LineString',coordinates:geo(closed(house))},
 polygon([a,b,{lat:NaN,lng:2},d]),polygon([a,b,{lat:90,lng:2},d]),polygon([a,b,{lat:0,lng:190},d]),
 polygon([a,b,c,a,d]),polygon([a,c,b,d]),polygon([a,b,point(0,-6),c,d]),
 polygon(box(0,0,.01,10)),polygon(box(0,0,.15,.15))]){
 assert.equal(pickFootprint(data,origin),null);
}
assert.equal(pickFootprint(polygon(house),{lat:0,lng:NaN}),null);
const circle=n=>Array.from({length:n},(_,i)=>point(15*Math.sin(i*2*Math.PI/n),15*Math.cos(i*2*Math.PI/n)));
assert.equal(pickFootprint(polygon(circle(300)),origin).points.length,300);
assert.equal(pickFootprint(polygon(circle(301)),origin),null);

assert.ok(hasSameFootprint(house,[c,b,a,d]));
assert.ok(hasSameFootprint(closed(house),[c,d,a,point(0,-6),b]));
assert.ok(hasSameFootprint(house,box(-7.94,-6.02,16,12)));
assert.ok(!hasSameFootprint(house,box(-7,-6,16,12)));
assert.ok(!hasSameFootprint(house,[a,b,origin,c,d]));
assert.ok(!hasSameFootprint(house,[]));
console.log('GeoJSON and Overpass footprint selection, topology, ambiguity and project round trip passed.');

import {rectangularGuide} from './dist/footprint-geometry.mjs';
import {project as toXY,unproject as toGeo} from './dist/geometry.mjs';
{
 const a={lat:46,lng:-123},p=(x,y)=>toGeo({x,y},a),b=p(12,16);
 for(const sign of [1,-1]){
  const rect=rectangularGuide(a,b,p(6-sign*8,8+sign*6));
  assert.equal(rect.length,4);
  const xy=rect.map(q=>toXY(q,a));
  assert.ok(Math.hypot(xy[2].x-12+sign*8,xy[2].y-16-sign*6)<1e-6);
  assert.ok(Math.hypot(xy[3].x+sign*8,xy[3].y-sign*6)<1e-6);
 }
 for(const point of [b,p(6,8),p(2000,0),{lat:91,lng:0}])assert.equal(rectangularGuide(a,b,point),null);
 assert.equal(rectangularGuide(a,a,b),null);
}
