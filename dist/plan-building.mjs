import {FT, area, clipX, gableHouseTemplate, project, unproject} from './geometry.mjs';
import {parseProject, PROJECT_VERSION} from './project.mjs';
import {buildScannedExterior} from './scan-exterior.mjs';
import {buildScanProject} from './scan-building.mjs';
import {buildMetalProject} from './metal-building.mjs';
import {buildRevitProject} from './revit-project.mjs';
import {buildNetworkProject} from './network-building.mjs';

const sides = ['South', 'East', 'North', 'West'];
const openingKinds = ['Door', 'Garage door', 'Window'];

function dimension(value, min, max, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw Error(`Enter ${field} between ${min} and ${max}.`);
  }
  return value;
}

// The proposed footprint is a rectangle aligned to the review axes. Clip each
// existing roof/footprint against it so adjoining boundaries can still touch.
function overlapsFootprint(points, origin, anchor, halfWidth, halfDepth) {
  const local = points.map(p => {
    const q = project(p, origin);
    return {x:q.x - anchor.x, y:q.y - anchor.y};
  });
  const across = clipX(clipX(local, -halfWidth, true), halfWidth, false);
  const swapped = across.map(p => ({x:p.y, y:p.x}));
  const inside = clipX(clipX(swapped, -halfDepth, true), halfDepth, false);
  return area(inside) > 1e-6; // m², ignores floating-point noise along touching edges.
}

// A lower canopy can pass beneath an upper overhang. Only the main roof
// determines the wall profiles. Every canopy keeps its own eave and edge runs.
function addLowerRoofs({layout, width, depth, putRoof}) {
  for (const canopy of layout.canopies) {
    const {side, name, posts} = canopy;
    if (!sides.includes(side)) throw Error('Choose the canopy wall.');
    const span = side === 'South' || side === 'North' ? width : depth;
    // Start/end stations increase eastward or northward, from the wall baseline.
    // Negative stations allow an overhang beyond the first corner.
    const start = dimension(canopy.start, -20, span, 'canopy start (ft)');
    const end = dimension(canopy.end, start + .5, span + 20, 'canopy end (ft)');
    const projection = dimension(canopy.projection, .5, 200, 'canopy projection (ft)');
    const bounds = {
      South:{west:start, east:end, south:-projection, north:0},
      North:{west:start, east:end, south:depth, north:depth + projection},
      West:{west:-projection, east:0, south:start, north:end},
      East:{west:width, east:width + projection, south:start, north:end}
    };
    putRoof({
      ...bounds[side], side, name, posts, independent:true,
      pitch:dimension(canopy.pitch, 0, 24, 'canopy pitch per 12'),
      eave:dimension(canopy.eave, 0, 200, 'canopy low edge (ft)')
    });
  }
}

export function buildPlanProject(current, review, center, newId = () => crypto.randomUUID()) {
  if(review.revit)return buildRevitProject(current,review,center,newId);
  if(review.metal)return buildMetalProject(current,review,newId);
  if(review.exterior)return buildScannedExterior(current,review,newId);
  if(review.scan)return buildScanProject(current,review,newId);
  if(review.network)return buildNetworkProject(current,review,center,newId);
  const width = dimension(review.width, 4, 500, 'east–west width (ft)');
  const depth = dimension(review.depth, 4, 500, 'north–south depth (ft)');
  const height = dimension(review.wallHeight, 1, 200, 'wall height (ft)');
  const pitch = dimension(review.pitch, 0, 24, 'roof pitch per 12');
  const roofType = review.roof ?? 'gable';
  if (!['gable', 'shed', 'flat','hip'].includes(roofType)) throw Error('Choose a supported roof shape.');
  if (roofType === 'gable' && !['EW', 'NS'].includes(review.ridge)) throw Error('Choose a ridge direction.');
  if (roofType === 'shed' && !sides.includes(review.downslope)) throw Error('Choose which side has the low eave.');
  if (roofType === 'flat' ? pitch !== 0 : pitch <= 0) throw Error('A flat roof needs zero pitch. A pitched roof needs a positive pitch.');
  if (!Array.isArray(review.openings) || review.openings.length > 200) throw Error('Review the list of openings (maximum 200).');
  const layout = review.shedLayout || review.roofLayout;
  if (layout && ((review.shedLayout && roofType !== 'shed') || !Array.isArray(layout.canopies) || layout.canopies.length > 32)) {
    throw Error('Review the roof layout and attached canopies.');
  }
  const overhang=dimension(layout?.overhang??0,0,20,'roof overhang (ft)');
  const roofWidth=width+2*overhang,roofDepth=depth+2*overhang;
  const lowEave=dimension(height-overhang*pitch/12,0,200,'projected eave height (ft)');
  const returns=review.returns||[];
  if(!Array.isArray(returns)||returns.length>4||returns.length&&roofType!=='gable')throw Error('Check the gable returns.');
  const faceCount = returns.length+(roofType === 'gable' ? 2 : roofType==='hip' ? 4 : 1) + (layout?.canopies.length || 0);
  const name = String(review.name || '').trim() || 'Imported building';
  if (name.length > 46 || /[\u0000-\u001f]/.test(name)) throw Error('Use a building name of up to 46 printable characters.');

  const anchorGeo = {
    lat: dimension(center?.lat, -85, 85, 'map latitude'),
    lng: dimension(center?.lng, -180, 180, 'map longitude')
  };
  const candidate = structuredClone(current);
  candidate.version = PROJECT_VERSION;
  const parts = candidate.building?.parts || [];
  // Legacy footprints derive wall IDs from their original index. Give the
  // converted part that same ID so all its existing openings keep their wall.
  if (candidate.building?.footprint) {
    parts.push({id:'building-0', name:'Main house', wallHeight:candidate.building.wallHeight, footprint:candidate.building.footprint});
  }
  if (parts.length >= 50 || candidate.faces.length + faceCount > 100 ||
      (candidate.wallOpenings?.length || 0) + review.openings.length > 200) {
    throw Error('This import exceeds the project limit of 50 sections, 100 planes or 200 openings.');
  }
  const hasGeometry = parts.length || candidate.faces.length || candidate.outlines.length || candidate.walls?.length;
  if (!hasGeometry) candidate.origin = anchorGeo;
  const origin = candidate.origin;
  const anchor = project(anchorGeo, origin);
  const polygons = [...parts.map(p => p.footprint), ...candidate.faces.map(f => f.points)];
  if (polygons.some(p => overlapsFootprint(p, origin, anchor, roofWidth * FT / 2, roofDepth * FT / 2))) {
    throw Error('The imported footprint overlaps an existing roof or building. Move the map center to the intended location and retry.');
  }

  const toGeo = p => unproject({x:anchor.x + p.x, y:anchor.y + p.y}, origin);
  // Keep the wall order SW → SE → NE → NW for every roof layout.
  const hw = width * FT / 2, hd = depth * FT / 2;
  const footprint = [{x:-hw,y:-hd}, {x:hw,y:-hd}, {x:hw,y:hd}, {x:-hw,y:hd}].map(toGeo);
  const partId = newId();
  const part = {id:partId, name, wallHeight:height, footprint};
  const faceStart = candidate.faces.length;
  parts.push(part);
  candidate.building = {kind:'multi-gable', parts};

  const edgeCorners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>toGeo({x:x*roofWidth*FT/2,y:y*roofDepth*FT/2}));
    function putRoof({west, south, east, north, name, side, pitch, eave, independent, posts}) {
      const center = {x:anchor.x + ((west + east) / 2 - width / 2) * FT,
                      y:anchor.y + ((south + north) / 2 - depth / 2) * FT};
      if (polygons.some(p => overlapsFootprint(p, origin, center, (east-west)*FT/2, (north-south)*FT/2))) {
        throw Error('A roof extension overlaps an existing building. Move the map center or start a new project.');
      }
      const points = [[west,south],[east,south],[east,north],[west,north]].map(
        ([x,y]) => toGeo({x:x*FT - hw, y:y*FT - hd})
      );
      const low = sides.indexOf(side);
      const edges = ['Rake','Rake','Rake','Rake'];
      edges[low] = 'Eave';
      edges[(low+2)%4] = independent ? 'Flashing' : 'Unlabeled';
      candidate.faces.push({
        id:newId(), name, points, pitch, eave, edges, bearing:(180 - low*90 + 360)%360,
        type:independent ? 'Porch' : 'Main roof', independent, posts
      });
    }
  if(roofType==='hip'){
    // Four equal slopes meet along a ridge parallel to the long eave.
    const dx=Math.max(0,roofWidth-roofDepth)*FT/2,dy=Math.max(0,roofDepth-roofWidth)*FT/2;
    const tops=[[-dx,-dy],[dx,-dy],[dx,dy],[-dx,dy]].map(([x,y])=>toGeo({x,y}));
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      const hasRidge=i%2===0?dx>1e-7:dy>1e-7;
      const points=[edgeCorners[i],edgeCorners[j],tops[j]];
      if(hasRidge)points.push(tops[i]);
      candidate.faces.push({id:newId(),name:name+' — '+sides[i]+' hip',type:'Main roof',points,
        pitch,bearing:[180,90,0,270][i],eave:lowEave,edges:hasRidge?['Eave','Hip','Ridge','Hip']:['Eave','Hip','Hip']});
    }
  } else if(layout && roofType==='shed'){
    putRoof({name:name+' — main roof',side:review.downslope,pitch,eave:lowEave,
      west:-overhang,south:-overhang,east:width+overhang,north:depth+overhang});
  } else if (roofType === 'gable') {
    const northSouth = review.ridge === 'NS';
    const roof = gableHouseTemplate({
      widthFeet:northSouth ? roofDepth : roofWidth, depthFeet:northSouth ? roofWidth : roofDepth,
      eaveHeight:lowEave, pitch, name
    });
    const roofGeo = p => toGeo(northSouth ? {x:-p.y, y:p.x} : p);
    const exposedSides = northSouth ? ['East', 'West'] : ['South', 'North'];
    for (const [i, face] of roof.faces.entries()) {
      candidate.faces.push({
        ...face, id:newId(), name:`${name} — ${exposedSides[i]} roof`,
        bearing:northSouth ? (face.bearing + 270) % 360 : face.bearing,
        points:face.points.map(roofGeo)
      });
    }
  } else {
    const bearings = {South:180, East:90, North:0, West:270};
    const lowEdge = sides.indexOf(review.downslope);
    const edges = sides.map((_, i) => {
      if (roofType === 'flat') return 'Unlabeled';
      if (i === lowEdge) return 'Eave';
      // The high boundary might connect to a step or adjacent building.
      // Leave its trim assignment for the user to verify.
      return (i + 2) % 4 === lowEdge ? 'Unlabeled' : 'Rake';
    });
    candidate.faces.push({
      id:newId(), name:`${name} — ${roofType} roof`, type:'Main roof',
      pitch, bearing:roofType === 'flat' ? 0 : bearings[review.downslope], eave:height,
      points:edgeCorners, edges
    });
  }
  if(layout)addLowerRoofs({layout,width,depth,putRoof});
  for(const [i,f] of returns.entries()){
    const side=sides.indexOf(f.side);
    if(side<0||f.points?.length!==4)throw Error('Check the gable return direction and corners.');
    candidate.faces.push({id:newId(),name:'Return '+(i+1)+' · '+f.side+' · '+pitch+'/12',type:'Main roof',
      pitch,bearing:(180-side*90+360)%360,eave:lowEave,independent:true,edges:f.edges,
      points:f.points.map(p=>toGeo({x:p.x*FT,y:p.y*FT}))});
  }
  part.roofFaceIds = candidate.faces.slice(faceStart).filter(face => !face.independent).map(face => face.id);
  for(const f of review.finishes||[]){
    if(!Number.isInteger(f.wallIndex)||!sides[f.wallIndex])throw Error('Check the wall finish location.');
    (candidate.wallFinishes||=[]).push({wallId:partId+':'+f.wallIndex,material:'masonry',height:f.height});
  }
  candidate.wallOpenings ||= [];
  for (const [index, row] of review.openings.entries()) {
    const wallIndex = sides.indexOf(row?.side);
    if (wallIndex < 0 || !openingKinds.includes(row?.kind)) throw Error(`Choose a wall and type for opening ${index + 1}.`);
    const label = `for opening ${index + 1} (ft)`;
    candidate.wallOpenings.push({
      id:newId(), wallId:`${partId}:${wallIndex}`, kind:row.kind,
      offset:dimension(row.offset, 0, 500, 'distance from wall start ' + label),
      width:dimension(row.width, .01, 500, 'width ' + label),
      height:dimension(row.height, .01, 200, 'height ' + label),
      ...(row.endHeight === undefined ? {} : {endHeight:dimension(row.endHeight, .01, 200, 'end height ' + label)}),
      sill:dimension(row.sill, 0, 200, 'bottom above floor ' + label)
    });
  }
  if (review.fileName) {
    const added = candidate.wallOpenings.slice(candidate.wallOpenings.length - review.openings.length);
    part.planSource = {
      file:review.fileName,
      notes:(Array.isArray(review.notes) ? review.notes : []).slice(0,60),
      openings:review.openings.flatMap((row,i)=>row.source ? [{id:added[i].id,detail:row.source}] : [])
    };
  }
  // Run the same validation as Save → Open before the app creates an undo checkpoint.
  return parseProject(candidate);
}
