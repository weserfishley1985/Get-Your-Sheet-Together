import {parseProject, snapshotProject, PROJECT_VERSION} from './project.mjs';
import {FT, distance, project, unproject, toUV, panelLead, roofShiftSign} from './geometry.mjs';

// A PDF carries the editable model only. Save project remains the full
// workspace backup, including the original location, pricing and annotations.
const byteLimit = 5_000_000;
const origin = {lat:0, lng:0};
function checkSize(text) {
  if (text.length > byteLimit || new TextEncoder().encode(text).length > byteLimit)
    throw Error('The embedded model exceeds the 5 MB project limit.');
}

// The project title, part, roof and wall labels and material names are visible
// in the report. Never carry a local path into any of these fields.
function label(value, fallback) {
  return /\\|(?:^|\s)(?:[a-z]:|\.{0,2}|~)\/\S|(?:file|https?):\/|\S+\/\S+\/\S+/i.test(value) ? fallback : value;
}

function modelSnapshot(source) {
  const p = parseProject(source);
  const parts = p.building?.parts || (p.building ? [p.building] : []);
  const start = p.faces[0]?.points[0] || parts[0]?.footprint[0] || p.walls[0]?.a;
  if (!start) throw Error('The embedded model has no roof or walls.');

  // Translate the first vertex to zero in the planner's metric tangent plane.
  // Subtracting degrees directly would distort longitude at other latitudes.
  const anchor = project(start,p.origin);
  const neutral = !p.origin.lat && !p.origin.lng && !anchor.x && !anchor.y;
  function relocate(point) {
    if (neutral) return point;
    const {x,y} = project(point,p.origin);
    return unproject({x:x-anchor.x,y:y-anchor.y},origin);
  }

  // IDs and edge selection keys may contain site coordinates or user-provided
  // identifiers. Rebuild every reference, including walls derived from parts.
  const roofIds = new Map(), wallIds = new Map();
  function linkWall(oldId,newId) {
    if (wallIds.has(oldId)) throw Error('The model contains duplicate wall identifiers.');
    wallIds.set(oldId,newId);
  }
  const faces = p.faces.map((face,i)=>{
    const id = 'roof-'+(i+1);
    roofIds.set(face.id,id);
    const points = face.points.map(relocate);
    const across = points.map(pt=>toUV(project(pt,origin),face.bearing).x);
    if (Math.ceil((Math.max(...across)-Math.min(...across)+panelLead(p.settings,roofShiftSign(face.bearing))/12*FT-1e-8)/(p.settings.width/12*FT)) > 3000)
      throw Error('The model exceeds the panel limit on a roof plane.');
    return {...face,id,points,name:label(face.name,'Roof '+(i+1))};
  });
  const outlines = p.outlines.map((outline,i)=>({
    id:'outline-'+(i+1), name:'Roof outline '+(i+1), points:outline.points.map(relocate)
  }));
  function checkWall(a,b) {
    const widthFeet = distance(project(a,origin),project(b,origin))/FT;
    if (Math.ceil((widthFeet+panelLead(p.wallPanels)/12)/(p.wallPanels.width/12)-1e-7)>12000)
      throw Error('The model exceeds the panel limit on a wall.');
  }
  const walls = p.walls.map((wall,i)=>{
    const id = 'wall-'+(i+1), a = relocate(wall.a), b = relocate(wall.b);
    linkWall(wall.id,id);
    checkWall(a,b);
    const row={id,a,b,name:label(wall.name,'Wall '+(i+1)),height:wall.height};
    if(wall.chimney)row.chimney={...wall.chimney};
    for(const key of ['baseHeight','endBaseHeight','endHeight','peakHeight'])if(wall[key]!==undefined)row[key]=wall[key];
    return row;
  });
  const sections = parts.map((part,i)=>{
    const id = part.id ? 'section-'+(i+1) : 'building-'+i;
    const footprint = part.footprint.map(relocate);
    footprint.forEach((pt,j)=>{
      linkWall((part.id||'building-'+i)+':'+j,id+':'+j);
      checkWall(pt,footprint[(j+1)%footprint.length]);
    });
    const section = {footprint,wallHeight:part.wallHeight};
    if(part.stepped)section.stepped=true;
    if(part.fitSteppedWalls)section.fitSteppedWalls=true;
    if(part.wallNames)section.wallNames=part.wallNames.map((n,j)=>label(n,'Wall '+(j+1)));
    if(part.porchWalls)section.porchWalls=[...part.porchWalls];
    if (part.id) {
      section.id = id;
      section.name = label(part.name,'Section '+(i+1));
    }
    if (part.roofFaceIds) section.roofFaceIds = part.roofFaceIds.map(key=>roofIds.get(key));
    return section;
  });
  const building = p.building?.parts ? {kind:'multi-gable',parts:sections}
    : p.building ? {kind:'gable',...sections[0]} : null;
  const wallOpenings = p.wallOpenings.map((o,i)=>({
    ...o,id:'opening-'+(i+1),wallId:wallIds.get(o.wallId)
  }));

  const wallFinishes=(p.wallFinishes||[]).map(f=>({...f,wallId:wallIds.get(f.wallId)}));
  const {settings,wallPanels,trim,materials} = p;
  if(wallPanels.overrides)wallPanels.overrides=wallPanels.overrides.map(v=>({
    ...v,wallId:wallIds.get(v.wallId),...(v.gauge?{gauge:label(v.gauge,'Unspecified')}:{}),
    ...(v.colorName?{colorName:label(v.colorName,'Custom color')}:{})
  }));
  for (const option of [settings,wallPanels,trim]) {
    if (typeof option.color !== 'string') throw Error('Invalid color in embedded model.');
  }
  materials.panelType = label(materials.panelType,'Standing seam');
  materials.colorName = label(materials.colorName,'Custom color');
  materials.gauge = label(materials.gauge,'Unspecified');
  if (wallPanels.panelType) wallPanels.panelType = label(wallPanels.panelType,'Wall siding');
  if (wallPanels.gauge) wallPanels.gauge = label(wallPanels.gauge,'Unspecified');
  if (wallPanels.colorName) wallPanels.colorName = label(wallPanels.colorName,'Custom color');
  // Start from an allowlist. Omit customer records, planSource, panelOverrides,
  // dates, prices, notes, map state, camera and all previous selection keys.
  const clean = snapshotProject({
    origin,faces,outlines,building,walls,wallOpenings,wallFinishes,settings,wallPanels,trim,materials,
    quote:{projectName:label(p.quote.projectName,'Roof project')}
  },{step:5,view:'three',showPanels:true,selectedFaceId:faces[0]?.id||null});
  return parseProject(clean);
}

export function portableModel(state) {
  const model = modelSnapshot(state);
  checkSize(JSON.stringify(model));
  return model;
}

export function readPortableModel(raw) {
  if (raw instanceof Uint8Array) {
    if (raw.byteLength>byteLimit) throw Error('The embedded model exceeds the 5 MB project limit.');
    raw = new TextDecoder('utf-8',{fatal:true}).decode(raw);
  }
  if (typeof raw==='string') {
    checkSize(raw);
    raw = JSON.parse(raw);
  } else if (raw && typeof raw==='object') checkSize(JSON.stringify(raw));
  if (![11,12,13,14,15,PROJECT_VERSION].includes(raw?.version)) throw Error('Unsupported embedded model version.');
  // Reapply the same allowlist even if a third party supplied the attachment.
  return portableModel(raw);
}
