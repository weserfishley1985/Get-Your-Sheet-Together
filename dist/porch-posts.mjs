import {FT, distance} from './geometry.mjs';

// Keep the four original corners when snapping inserts points along a straight edge.
// A different footprint needs new post locations before it can be shown reliably.
function porchCorners(points) {
  const turns = points.map((p, i) => {
    const before = points[(i + points.length - 1) % points.length];
    const after = points[(i + 1) % points.length];
    const cross = (p.x - before.x) * (after.y - p.y) - (p.y - before.y) * (after.x - p.x);
    return cross / distance(before, after);
  });
  const tolerance = 1e-6; // metres from the line through the adjacent vertices
  if (turns.some(turn => !Number.isFinite(turn) || turn < -tolerance)) return [];
  return points.filter((_, i) => turns[i] > tolerance);
}

export function coversStation(points,x,y) {
  let inside=false;
  for(let j=points.length-1,i=0;i<points.length;j=i++){
    const a=points[j],b=points[i];
    if(Math.abs((x-a.x)*(b.y-a.y)-(y-a.y)*(b.x-a.x))<1e-6 &&
       (x-a.x)*(x-b.x)+(y-a.y)*(y-b.y)<1e-6)return true;
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return inside;
}

// These are visual supports, separate from the siding, trim and panel takeoffs.
// Each point is in local metres with z measured up from the ground.
export function porchPostSides(face, data) {
  if (!face.posts?.length) return [];
  const bounds=face.postBasis==='bounds';
  let corners = porchCorners(data.points);
  if(bounds){
    const xs=data.points.map(p=>p.x),ys=data.points.map(p=>p.y);
    const l=Math.min(...xs),r=Math.max(...xs),t=Math.max(...ys),b=Math.min(...ys);
    corners=[{x:l,y:b},{x:r,y:b},{x:r,y:t},{x:l,y:t}];
  }
  if (corners.length !== 4) return [];
  const [sw, se, ne, nw] = corners;
  const span = distance(sw, se);
  const dx = (se.x - sw.x) / span, dy = (se.y - sw.y) / span;
  const sides = [];
  for (const {u, v, size} of face.posts) {
    if (![u, v, size].every(Number.isFinite) || u < 0 || u > 1 || v < 0 || v > 1 || size <= 0) continue;
    const center = key => (1 - v) * ((1 - u) * sw[key] + u * se[key]) +
      v * ((1 - u) * nw[key] + u * ne[key]);
    const x = center('x'), y = center('y'), half = size * FT / 24;
    if(bounds&&!coversStation(data.points,x,y))continue;
    const base = [[-1,-1], [1,-1], [1,1], [-1,1]].map(([a,b]) => ({
      x:x + half * (a * dx - b * dy), y:y + half * (a * dy + b * dx), z:0
    }));
    const top = base.map(p => ({...p, z:data.height(p)}));
    if (top.some(p => !Number.isFinite(p.z) || p.z <= 0)) continue;
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      sides.push([base[i], base[next], top[next], top[i]]);
    }
  }
  return sides;
}
