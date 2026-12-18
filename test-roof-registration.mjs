import assert from 'node:assert/strict';
import {alignRoof,buildingLevels,solveElevations} from './dist/roof-registration.mjs';

const points=coords=>coords.map(([x,y])=>({x,y}));
const rect=(x1,y1,x2,y2)=>points([[x1,y1],[x2,y1],[x2,y2],[x1,y2]]);

// Dashed underlay strokes are much shorter than one wall. Their stations
// must agree on both axes after the roof page's scale and Y flip.
function plan(width,depth,stepX,stepY,scale) {
  const shell={width,depth,footprint:points([[0,0],[width,0],[width,stepY],[stepX,stepY],[stepX,depth],[0,depth]])};
  const roof={bounds:{number:9,left:173,bottom:1301,scale},
    planes:[{points:rect(0,0,width+10,depth+10)}]};
  function dashed(x,y,color) {
    const paths=[];
    for (const [i,a] of shell.footprint.entries()) {
      const b=shell.footprint[(i+1)%shell.footprint.length];
      const length=Math.hypot(b.x-a.x,b.y-a.y);
      const pixel=t=>({x:173+scale*(x+a.x+(b.x-a.x)*t/length),
                       y:1301-scale*(y+a.y+(b.y-a.y)*t/length)});
      for (let j=0;j<length-.5;j++) paths.push(Object.assign([pixel(j),pixel(j+.5)],{color}));
    }
    return paths;
  }
  return {shell,roof,dashed};
}

for (const [width,depth,stepX,stepY,scale,dx,dy] of [
  [47.5,34,26,23,13.5,3.25,5.5],[57,31.75,11,13,24,7.5,1.25]
]) {
  const {shell,roof,dashed}=plan(width,depth,stepX,stepY,scale);
  const strokes=dashed(dx,dy,'gray');
  const decoy=dashed(1,3,'blue');
  const clutter=Array(80).fill(decoy[1]); // one station repeated on another layer
  assert.deepEqual(alignRoof(shell,roof,[...clutter,...strokes].reverse()),{x:dx,y:dy,hits:6});
  assert.equal(alignRoof(shell,roof,[]),null);
  assert.equal(alignRoof(shell,roof,clutter),null);
  assert.equal(alignRoof(shell,roof,[...strokes,...decoy]),null);
  assert.equal(alignRoof(shell,roof,[...strokes,...dashed(1,3,'gray')]),null);
  const split=strokes.map(line=>Object.assign([...line],{color:line[0].x===line[1].x?'a':'b'}));
  assert.equal(alignRoof(shell,roof,split),null);
}

function label(text,y,center=245,width=text.length*4) {
  return {x:center-width/2,right:center+width/2,y,height:10,axis:'x',text};
}
function elevation(number,rows,title='FRONT ELEVATION') {
  const lines=[label(title,28)];
  for (const [i,[name,dimension]] of rows.entries()) {
    const y=80+34*i;
    // Simulate coincident duplicate strokes used by CAD lettering.
    lines.push(label(name,y),label(name,y),label(dimension,y+9),label(dimension,y+9));
    lines.push(label("44'",y+9,360)); // another datum column
  }
  return {number,lines};
}

const front=elevation(3,[
  ['HIGHEST RIDGE','26′ 3″'],['RIDGE',"26'-3\""],['TOP OF WALL',"20'-6\""],
  ['TOP OF SUBFLOOR - 2ND FLOOR',"11'-3\""],['TOP OF WALL',"9'-6\""],
  ['TOP OF POST',"8'"],['TOP OF SLAB',"0'"]
]);
const levels=buildingLevels([front]);
assert.deepEqual(levels,{highest:26.25,wallHeight:20.5,floor:11.25,lower:9.5,post:8,
  ridges:[26.25],page:3});
assert.equal(buildingLevels([]),null);
assert.equal(buildingLevels([elevation(4,[['HIGHEST RIDGE',"30'"]])]),null);
assert.equal(buildingLevels([elevation(4,[['TOP OF WALL',"12'"]])]),null);
const details=elevation(7,[['HIGHEST RIDGE',"49'"]],'BUILDING NOTES');
assert.deepEqual(buildingLevels([details,front]),levels);
for (const conflicting of [
  ['HIGHEST RIDGE',"27'"],['RIDGE',"29'"],['TOP OF WALL',"28'"],
  ['TOP OF POST',"8'-7\""],['TOP OF SUBFLOOR - SECOND FLOOR',"12'"],['TOP OF SLAB',"1'"]
]) {
  const other=elevation(4,[conflicting],'SOUTH EXTERIOR ELEVATION');
  assert.equal(buildingLevels([front,other]),null,conflicting[0]);
}
const zeroFloor=elevation(6,[
  ['HIGHEST RIDGE',"21'"],['TOP OF WALL',"15'"],['TOP OF SUBFLOOR - SECOND FLOOR',"0'"]
]);
assert.equal(buildingLevels([zeroFloor]),null);
const low=elevation(5,[['HIGHEST RIDGE',"17'"],['TOP OF WALL',"11'"],['TOP OF SLAB',"0'"]]);
assert.equal(buildingLevels([low]).highest,17);
assert.equal(buildingLevels([low]).lower,undefined);
const ambiguous=elevation(8,[['HIGHEST RIDGE',"19'"],['TOP OF WALL',"10'"]]);
ambiguous.lines.push(label("21'",89));
assert.equal(buildingLevels([ambiguous]),null);


// Two gable slopes meet on a 28 ft ridge. The cropped end is closed with
// a triangular hip whose diagonal joints constrain both endpoint heights.
function hip(pitch) {
  return [
    {side:'South',pitch,points:points([[0,0],[40,0],[28,12],[0,12]])},
    {side:'North',pitch,points:points([[0,12],[28,12],[40,24],[0,24]])},
    {side:'East',pitch,points:points([[40,0],[40,24],[28,12]])}
  ];
}
const main=hip(6);
assert.deepEqual(solveElevations(main,levels),{
  eaves:[20.25,20.25,20.25],lower:[],peaks:[26.25],mainPitch:6
});
// A lean-to shares only part of the eave. Its three foot run at 2/12
// lowers the outer edge by six inches. A separate porch has its own datum.
const attached={side:'South',pitch:2,points:rect(7,-3,19,0)};
const porch={side:'South',pitch:2,points:rect(23,-11,36,-4)};
assert.deepEqual(solveElevations([...main,attached,porch],levels),{
  eaves:[20.25,20.25,20.25,19.75,9.5],lower:[4],peaks:[26.25],mainPitch:6
});
// Traverse from the farthest piece inward. The second lean-to is
// discovered on a subsequent pass and falls another full foot.
const outer={side:'South',pitch:3,points:rect(10,-7,14,-3)};
assert.deepEqual(solveElevations([outer,attached,...main],levels).eaves,
  [18.75,19.75,20.25,20.25,20.25]);
// Rotate 90 degrees, change pitch, page datum and traversal order.
const rotation={South:'East',North:'West',East:'North'};
const rotated=hip(4).reverse().map(p=>({
  ...p,side:rotation[p.side],points:p.points.map(({x,y})=>({x:24-y,y:x}))
}));
assert.deepEqual(solveElevations(rotated,buildingLevels([low])),{
  eaves:[13,13,13],lower:[],peaks:[17],mainPitch:4
});
assert.equal(solveElevations(main,null),null);
assert.equal(solveElevations([attached,porch,attached],levels),null);
assert.equal(solveElevations([...main,porch],{...levels,lower:undefined}),null);
assert.equal(solveElevations([...main,{...porch,pitch:7}],levels),null);
assert.equal(solveElevations(main,{...levels,ridges:[23]}),null);
assert.equal(solveElevations(main,{...levels,highest:4,ridges:[]}),null);
// A different hip pitch meets the adjacent eaves at just one endpoint.
// There is no consistent height along the two shared diagonal lines.
const inconsistent=hip(6);
inconsistent[2].pitch=7;
assert.equal(solveElevations(inconsistent,levels),null);

// Adjacent panels of a detached porch cannot both begin at the same
// elevation. The first climbs eight inches before meeting the second.
const porchFar={side:'South',pitch:2,points:rect(0,-10,12,-6)};
const porchNear={side:'South',pitch:2,points:rect(0,-6,12,-2)};
assert.equal(solveElevations([...main,porchFar,porchNear],levels),null);

console.log('Roof alignment, datum and elevation tests passed.');
