import assert from 'node:assert/strict';
import {FT, distance, planeData, unproject} from './dist/geometry.mjs';
import {porchPostSides} from './dist/porch-posts.mjs';

const origin = {lat:45, lng:-122};
const point = (x, y) => unproject({x:x * FT, y:y * FT}, origin);
const face = {
  points:[point(0,0), point(12,0), point(12,20), point(0,20)],
  bearing:270, pitch:3, eave:9,
  posts:[{u:1/6, v:0.1, size:6}, {u:1/6, v:0.9, size:6}]
};
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} differs from ${b}`);
const sidesFor = roof => porchPostSides(roof, planeData(roof, origin));
const sides = sidesFor(face);
assert.equal(sides.length, 8);
for (const [a,b,topB,topA] of sides) {
  close(distance(a,b), FT / 2);
  for (const [base,top] of [[a,topA], [b,topB]]) {
    close(base.z, 0);
    close(distance(base,top), 0);
    close(top.z, 9 * FT + base.x / 4);
  }
}
close(sides[0][0].x, 1.75 * FT);
close(sides[0][0].y, 1.75 * FT);
close(sides[4][0].y, 17.75 * FT);
const split = structuredClone(face);
split.points.splice(1, 0, point(4,0));
assert.deepEqual(sidesFor(split), sides);
const rotated = {...face, points:[point(20,0),point(20,12),point(0,12),point(0,0)]};
close(sidesFor(rotated)[0][0].x, 18.25 * FT);
close(sidesFor(rotated)[0][0].y, 1.75 * FT);
const tapered = {...face, points:[point(0,0),point(12,0),point(8,20),point(0,20)]};
close(sidesFor(tapered)[4][0].x, (8.4/6 - 0.25) * FT);
assert.deepEqual(sidesFor({...face, posts:undefined}), []);
assert.deepEqual(sidesFor({...face, posts:[{u:2, v:0, size:6}]}), []);
assert.deepEqual(sidesFor({...face, points:face.points.slice(0,3)}), []);
assert.deepEqual(sidesFor({...face, points:[point(0,0),point(12,0),point(4,4),point(0,20)]}), []);
