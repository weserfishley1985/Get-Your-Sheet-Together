import {panelBasis} from './panel-position.mjs';
import * as THREE from './vendor/three.module.js';
import {wallPanelLayout} from './wall-panels.mjs';
import {wallPoint,wallPanelSeams,wallCellCorners,openingCorners} from './walls.mjs';
import {openingFills} from './opening-fills.mjs';
import {masonryTile} from './masonry-pattern.mjs';
import {porchPostSides} from './porch-posts.mjs';
import {chimneyGroups} from './chimney-geometry.mjs';
import {getPanelProfile} from './panel-catalog.mjs';
import {panelSection,roofPanelSurface,wallPanelSurface} from './panel-surfaces.mjs';
import {trimCrossings,trimInk} from './trim-joints.mjs';
import {roofTrimLayout} from './roof-trim.mjs';
import {planeData,FT,project,junctionReport,vertexJunctionReport,planeEquation} from './geometry.mjs';

function plainRoofColor(face){
 return face.covering==='membrane'?'#d5dadd':face.covering==='deck'?'#727f89':null;
}

function stoneTexture(){
 const {width,height,mortar,blocks}=masonryTile;
 const tile=document.createElement('canvas');
 tile.width=512;tile.height=256;
 const ctx=tile.getContext('2d');
 ctx.scale(tile.width/width,tile.height/height);
 ctx.fillStyle=mortar;ctx.fillRect(0,0,width,height);
 for(const {x,y,w,h,color} of blocks){
  ctx.fillStyle=color;ctx.fillRect(x,y,w,h);
  ctx.fillStyle='rgba(255,244,221,.46)';ctx.fillRect(x,y,w,.4);
  ctx.fillStyle='rgba(94,68,50,.3)';ctx.fillRect(x,y+h-.5,w,.5);
 }
 const texture=new THREE.CanvasTexture(tile);
 texture.colorSpace=THREE.SRGBColorSpace;
 texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
 texture.anisotropy=4;
 return texture;
}

export function createViewer(host){
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor('#0a2032');renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.08;host.append(renderer.domElement);
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,.01,100000);scene.fog=new THREE.Fog(0x0a2032,180,1200);scene.add(new THREE.HemisphereLight(0xd9f4ff,0x172838,2.15));const sun=new THREE.DirectionalLight(0xfff4df,3);sun.position.set(60,110,45);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-250;sun.shadow.camera.right=250;sun.shadow.camera.top=250;sun.shadow.camera.bottom=-250;scene.add(sun);
 let group=new THREE.Group();scene.add(group);let target=new THREE.Vector3(),radius=40,theta=.6,phi=.9,drag=null,focusMode=false,home=null;
 const minRadius=.35, maxRadius=10000;
 const boundRadius=value=>Math.max(minRadius,Math.min(maxRadius,value));
 function draw(force=false,width=0,height=0){if(host.hidden&&!force)return;const w=width||host.clientWidth||900,h=height||host.clientHeight||560;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.near=Math.max(.015,radius*.0005);camera.updateProjectionMatrix();camera.position.set(target.x+radius*Math.sin(phi)*Math.sin(theta),target.y+radius*Math.cos(phi),target.z+radius*Math.sin(phi)*Math.cos(theta));camera.lookAt(target);renderer.render(scene,camera);if(!force&&host.classList?.contains('moving-trim'))host.dispatchEvent(new Event('trim-view'))}
 renderer.domElement.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY};renderer.domElement.setPointerCapture(e.pointerId)});renderer.domElement.addEventListener('pointermove',e=>{if(!drag)return;theta-=(e.clientX-drag.x)*.009;phi=Math.max(.06,Math.min(Math.PI/2-.025,phi+(e.clientY-drag.y)*.009));drag={x:e.clientX,y:e.clientY};draw()});renderer.domElement.addEventListener('pointerup',()=>drag=null);renderer.domElement.addEventListener('pointercancel',()=>drag=null);renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();zoomBy(Math.exp(e.deltaY*.001))},{passive:false});const resizeObserver=new ResizeObserver(()=>draw());resizeObserver.observe(host);
 function zoomBy(factor){radius=boundRadius(radius*factor);draw();}
 function setFocus(on){focusMode=Boolean(on);renderer.domElement.style.cursor=focusMode?'crosshair':'';}
 function resetCamera(){if(home)setViewState(home);}
 // Freeze the starting surface. Regenerating panels during a drag replaces
 // its mesh, and a window or an adjacent face may pass under the pointer.
 function panelDrag(event){
  const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
  const aim=(x,y)=>ray.setFromCamera(new THREE.Vector2((x-rect.left)/rect.width*2-1,1-2*(y-rect.top)/rect.height),camera);
  aim(event.clientX,event.clientY);
  const targets=group.children.filter(o=>o.visible&&o.isMesh&&(o.userData.roof||o.userData.wall||o.userData.openingFill||o.userData.infill));
  const hit=ray.intersectObjects(targets,false)[0];
  if(!hit||hit.object.userData.masonry||hit.object.userData.openingFill||hit.object.userData.infill)return;
  const {roof,wall}=hit.object.userData;
  if(roof&&plainRoofColor(roof))return;
  const {kind,across,along}=panelBasis(roof,wall);
  const axis=new THREE.Vector3(...across);
  const normal=axis.clone().cross(new THREE.Vector3(...along)).normalize();
  const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,hit.point);
  const facing=ray.ray.direction.dot(normal);
  if(Math.abs(facing)<.045)return;
  return {kind,delta(x,y){
   aim(x,y);
   if(ray.ray.direction.dot(normal)*Math.sign(facing)<.025)return NaN;
   const point=ray.ray.intersectPlane(plane,new THREE.Vector3());
   return point?point.sub(hit.point).dot(axis)*12/FT:NaN;
  }};
 }
 // Keep a triangle-to-run index for the batched trim mesh. The depth
 // test includes the roof, wall and opening surfaces in front of a run.
 function pickTrim(event){
  const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-2*(event.clientY-rect.top)/rect.height),camera);
  const hit=ray.intersectObjects(group.children.filter(o=>o.visible&&o.isMesh&&
   (o.userData.trim||o.userData.roof||o.userData.wall||o.userData.openingFill||o.userData.infill)),false)[0];
  return hit?.object.userData.trimRuns?.[hit.faceIndex];
 }
 function projectTrim(p){
  const v=new THREE.Vector3(p.x,p.z,-p.y).applyMatrix4(camera.matrixWorldInverse),w=-v.z;
  v.applyMatrix4(camera.projectionMatrix);
  return {x:(1+v.x)*host.clientWidth/2,y:(1-v.y)*host.clientHeight/2,w};
 }
 let jointMesh;
 function setTrimSeams(layout,redraw=true){
  // Update only the cross sections while dragging. Normal depth testing
  // keeps the opposite side of the building out of the foreground.
  if(jointMesh){
   group.remove(jointMesh);jointMesh.geometry.dispose();jointMesh.material.dispose();jointMesh=null;
  }
  const coords=[];
  for(const member of layout.segments)for(const surface of member.surfaces){
   for(const pair of trimCrossings(member,surface))for(const p of pair)coords.push(p.x,p.z,-p.y);
  }
  if(coords.length){
   const geometry=new THREE.BufferGeometry();
   geometry.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
   const material=new THREE.LineBasicMaterial({color:trimInk(layout.settings.color),toneMapped:false});
   jointMesh=new THREE.LineSegments(geometry,material);
   jointMesh.renderOrder=2;
   group.add(jointMesh);
  }
  if(redraw)draw();
 }
 let pickStart=null;
 renderer.domElement.addEventListener('pointerdown',e=>pickStart={x:e.clientX,y:e.clientY});
 renderer.domElement.addEventListener('pointerup',e=>{
  if(!pickStart||Math.hypot(e.clientX-pickStart.x,e.clientY-pickStart.y)>6)return;
  const rect=renderer.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,-(e.clientY-rect.top)/rect.height*2+1),camera);
  const targets=group.children.filter(o=>o.isMesh&&(o.userData.roof||o.userData.wall));
  const hit=ray.intersectObjects(targets,false)[0];
  if(!hit)return;
  const row=hit.object.userData.wall;
  if(focusMode){
   let angle=theta, tilt=.52;
   if(row){
    const sign=hit.object.userData.outward||1, dx=row.b.x-row.a.x,dy=row.b.y-row.a.y;
    angle=Math.atan2(sign*dy,sign*dx);
    tilt=1.26;
   }
   const width=hit.object.userData.coverage||16;
   setViewState({target:hit.point,radius:Math.max(.8,width*.055),theta:angle,phi:tilt});
   setFocus(false);
   host.dispatchEvent(new Event('panel-focus-used'));
   return;
  }
  if(!row)return;
  const dx=row.b.x-row.a.x,dy=row.b.y-row.a.y;
  const t=Math.max(0,Math.min(1,((hit.point.x-row.a.x)*dx+(-hit.point.z-row.a.y)*dy)/(dx*dx+dy*dy)));
  document.dispatchEvent(new CustomEvent('wall-picked',{detail:{wallId:row.id,offset:t*row.widthFeet}}));
 });
 function clear(){jointMesh=null;group.traverse(x=>{x.geometry?.dispose();if(Array.isArray(x.material))x.material.forEach(m=>m.dispose());else x.material?.dispose()});scene.remove(group);group=new THREE.Group();scene.add(group)}
 function line(points,color,width=1){const g=new THREE.BufferGeometry().setFromPoints(points);const l=new THREE.Line(g,new THREE.LineBasicMaterial({color,linewidth:width}));group.add(l);return l}
 function marker(point,color,radius=.14){const dot=new THREE.Mesh(new THREE.SphereGeometry(radius,18,12),new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.2,roughness:.5}));dot.position.copy(point);group.add(dot)}
 function mesh(points,data,color,face,offset=0){const contour=points.map(p=>new THREE.Vector2(p.x,p.y));const indices=THREE.ShapeUtils.triangulateShape(contour,[]).flat();const positions=points.flatMap(p=>[p.x,data.height(p)+offset,-p.y]);const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);geometry.computeVertexNormals();const roof=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,metalness:face.covering==='membrane'?0:.48,roughness:face.covering==='membrane'?0.92:0.38,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));roof.castShadow=true;roof.receiveShadow=true;roof.userData.roof=face;group.add(roof)}
 function formedSurface(positions,color,userdata) {
  if(!positions.length)return false;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({color,metalness:userdata.infill?0:.18,roughness:userdata.infill?0.85:0.52,side:THREE.DoubleSide});
  const formed=new THREE.Mesh(geometry,material);
  formed.userData=userdata;
  if(userdata.trim){
   material.polygonOffset=true;material.polygonOffsetFactor=1;material.polygonOffsetUnits=2;
  }
  formed.castShadow=true;formed.receiveShadow=true;
  group.add(formed);
  return true;
 }
 let stoneMap;
 function masonrySurface(row,outward){
  if(!row.masonryCells?.length)return;
  stoneMap??=stoneTexture();
  const vertices=[],uv=[],indices=[];
  for(const cell of row.masonryCells){
   const i=vertices.length/3;
   for(const [x,z] of wallCellCorners(cell)){
    const p=wallPoint(row,x,z);
    vertices.push(p.x,p.y,p.z);
    // Use the same origin for all cells so joints continue past openings.
    uv.push(x*12/masonryTile.width,z*12/masonryTile.height);
   }
   indices.push(i,i+1,i+2,i,i+2,i+3);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({map:stoneMap,roughness:.97,side:THREE.DoubleSide,
   polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
  const surface=new THREE.Mesh(geometry,material);
  surface.userData={wall:row,outward,masonry:true};
  surface.castShadow=true;surface.receiveShadow=true;group.add(surface);
 }
 const seamKey=(a,b)=>[a,b].map(p=>`${p.x.toFixed(3)},${p.y.toFixed(3)}`).sort().join('|');
 function fascia(points,data,shared){for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length];if(shared.has(seamKey(a,b)))continue;const topA=data.height(a),topB=data.height(b),depth=.14,geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute([a.x,topA,-a.y,b.x,topB,-b.y,b.x,topB-depth,-b.y,a.x,topA-depth,-a.y],3));geometry.setIndex([0,1,2,0,2,3]);geometry.computeVertexNormals();const side=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:0x203f50,metalness:.3,roughness:.55,side:THREE.DoubleSide}));side.castShadow=true;group.add(side)}}
 function update(state,summary,showPanels,reset){clear();
 const postTriangles=[];
 const enclosed=new Set((state.building?.parts||[]).filter(p=>p.stepped&&p.roofFaceIds?.length).flatMap(p=>p.roofFaceIds||[]));
 const profile=showPanels?getPanelProfile(state.settings.profileId,'roof'):null;
 const roofSection=panelSection(profile,state.settings.width,state.settings.panStyle);
 const faceData=new Map(),joints=junctionReport(state.faces,state.origin),vertexJoints=vertexJunctionReport(state.faces,state.origin);
 const shared=new Set(joints.map(j=>seamKey(j.a,j.b)));
 for(const row of summary.rows){
 const data=planeData(row.face,state.origin);
 faceData.set(row.face.id,data);
 const plain=plainRoofColor(row.face);
 mesh(data.points,data,plain||state.settings.color,row.face);
 if(!state.trim?.fascia)fascia(data.points,data,shared);
 const to3=(p,offset=0)=>new THREE.Vector3(p.x,data.height(p)+offset,-p.y);
 line([...data.points,data.points[0]].map(p=>to3(p,.015)),0xbcefff);
 if(!plain&&showPanels&&row.panels.length){
  const contour=row.uv.map(p=>new THREE.Vector2(p.x,p.y));
  const formed=roofSection.length &&
   formedSurface(roofPanelSurface(row,roofSection,state.settings.width,THREE.ShapeUtils.triangulateShape(contour,[])),state.settings.color,{roof:row.face,coverage:state.settings.width});
  if(!formed)for(const panel of row.panels){
   line([...panel.polygon,panel.polygon[0]].map(p=>to3(p,.035)),panel.oversize?0xffb960:0xc5e3e9);
  }
 }
 const sides=porchPostSides(row.face,data);
 for(const side of sides){
  for(const index of [0,1,2,0,2,3]){
   const p=side[index];
   postTriangles.push(p.x,p.z,-p.y);
  }
 }
 // Keep height guides for manually drawn faces. On linked stepped walls,
 // paths from roof vertices to grade cross windows and look like posts.
 if(!sides.length&&!enclosed.has(row.face.id)&&!(row.face.independent&&enclosed.size)){
  for(const p of data.points)line([new THREE.Vector3(p.x,0,-p.y),to3(p)],0x274a60);
 }
 }
 formedSurface(postTriangles,0x9cb2bf,{porchPost:true});
 for(const cap of chimneyGroups(state)){
  const triangles=[];
  for(const pts of cap.surfaces){
   for(let i=1;i<pts.length-1;i++)for(const p of [pts[0],pts[i],pts[i+1]])triangles.push(p.x,p.z,-p.y);
   line([...pts,pts[0]].map(p=>new THREE.Vector3(p.x,p.z,-p.y)),0x4a3427);
  }
  formedSurface(triangles,0xab7d55,{chimneyCap:cap.id});
 }
 const trims=roofTrimLayout(state),trimTriangles=[],trimRuns=[];
 for(const member of trims.segments)for(const {points} of member.surfaces){
  for(let i=1;i<points.length-1;i++){
   trimRuns.push(member.id);
   for(const p of [points[0],points[i],points[i+1]])trimTriangles.push(p.x,p.z,-p.y);
  }
 }
 formedSurface(trimTriangles,trims.settings.color,{trim:true,trimRuns});
 setTrimSeams(trims,false);
 const cappedSeams=new Set(trims.segments.filter(member=>member.kind==='Ridge cap').map(member=>seamKey(member.a,member.b)));
 const wallLayout=wallPanelLayout(state);
 const wallSections=new Map();
 const exterior=new Map();
 const parts=state.building?.parts||(state.building?.footprint?[state.building]:[]);
 for(const [i,part] of parts.entries()){
  const points=part.footprint.map(p=>project(p,state.origin));
  const signed=points.reduce((sum,p,j)=>{const q=points[(j+1)%points.length];return sum+p.x*q.y-q.x*p.y;},0);
  for(let j=0;j<points.length;j++)exterior.set(`${part.id||'building-'+i}:${j}`,signed<0?-1:1);
 }
 const openingBatches=new Map(),infillBatches=new Map();
 for(const row of wallLayout.rows){
 const settings=row.settings||row.panelSettings||wallLayout.settings;
 const wallProfile=settings.show?getPanelProfile(settings.profileId,'wall'):null;
 const sectionKey=[wallProfile?.id,settings.width,settings.panStyle].join('|');
 if(!wallSections.has(sectionKey))wallSections.set(sectionKey,panelSection(wallProfile,settings.width,settings.panStyle));
 const wallSection=wallSections.get(sectionKey);
 const outward=row.outward||exterior.get(row.id)||1;
 masonrySurface(row,outward);
 const formed=wallSection.length && formedSurface(wallPanelSurface(row,wallSection,outward),settings.color,{wall:row,outward,coverage:settings.width});
 for(const cell of row.cells){const corners=wallCellCorners(cell).map(([x,z])=>wallPoint(row,x,z)),geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(corners.flatMap(p=>[p.x,p.y,p.z]),3));geometry.setIndex([0,1,2,0,2,3]);geometry.computeVertexNormals();const wall=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color:settings.show?settings.color:0x8ba4ad,roughness:.8,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));wall.userData={wall:row,outward,coverage:settings.width};wall.castShadow=true;wall.receiveShadow=true;group.add(wall)}
 // At an overview scale the formed batten's short return can fall between pixels.
 // Trace its shadow at the coverage boundary, clipped to the installed cells.
 if(formed&&wallProfile?.id==='board-batten'){
  const vertices=[],lift=.003*outward/(row.widthFeet*FT);
  const dx=(row.b.y-row.a.y)*lift,dz=(row.b.x-row.a.x)*lift;
  for(const seam of wallPanelSeams(row))for(const z of [seam.bottom,seam.top]){
   const p=wallPoint(row,seam.station,z);
   vertices.push(p.x+dx,p.y,p.z+dz);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  group.add(new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0x213b49,transparent:true,opacity:.46,depthWrite:false})));
 }else if(settings.show&&!formed){
  for(const seam of wallPanelSeams(row)){
   const points=[seam.bottom,seam.top].map(z=>{const p=wallPoint(row,seam.station,z);return new THREE.Vector3(p.x,p.y,p.z)});
   line(points,0xd2e8ee);
  }
 }
 for(const opening of row.openings){
  const corners=openingCorners(opening);
  const points=[...corners,corners[0]].map(([x,z])=>{
   const p=wallPoint(row,x,z);
   return new THREE.Vector3(p.x,p.y,p.z);
  });
  const outline=line(points,opening.kind==='Window'?0x78d6ed:0xedc383,2);
  const infill=opening.kind==='Infill';
  if(infill||state.showOpeningFills===true){
   const facets=openingFills(row,opening,outward);
   if(!facets.length)continue;
   if(!infill)outline.userData.openingOutline=true;
   outline.visible=false;
   const batches=infill?infillBatches:openingBatches;
   for(const {color,points} of facets){
    if(!batches.has(color))batches.set(color,[]);
    const positions=batches.get(color);
    for(let i=1;i<points.length-1;i++){
     for(const p of [points[0],points[i],points[i+1]])positions.push(p.x,p.y,p.z);
    }
   }
  }
 }
 }
 // Validate each shared seam against both pitched plane equations. Conflicts
 // stay visible instead of being hidden by moving user-authored geometry.
 for(const joint of joints){if(joint.status==='aligned'&&cappedSeams.has(seamKey(joint.a,joint.b)))continue;const left=faceData.get(joint.left.face.id),right=faceData.get(joint.right.face.id),color=joint.status==='aligned'?0x58e3a5:joint.status==='offset'?0xffc44d:0xff5573,toAverage=p=>new THREE.Vector3(p.x,(left.height(p)+right.height(p))/2+.06,-p.y);line([toAverage(joint.a),toAverage(joint.b)],color,3);if(joint.status!=='aligned')for(const p of [joint.a,joint.b])line([new THREE.Vector3(p.x,left.height(p),-p.y),new THREE.Vector3(p.x,right.height(p),-p.y)],0xff5573,3)}
 for(const joint of vertexJoints)if(joint.status!=='aligned'){const heights=joint.faces.map(face=>planeEquation(face,state.origin).height(joint.point)),average=heights.reduce((sum,height)=>sum+height,0)/heights.length,center=new THREE.Vector3(joint.point.x,average+.08,-joint.point.y);marker(center,0xff5573,.18);for(const height of heights)line([new THREE.Vector3(joint.point.x,height,-joint.point.y),center],0xff5573,3)}
 const bounds=new THREE.Box3().setFromObject(group);
 // Group by material, independent of opening count. Keep decorative meshes
 // out of camera framing, report bounds and the wall and roof pick lists.
 for(const [color,positions] of infillBatches)formedSurface(positions,color,{infill:true});
 for(const [color,positions] of openingBatches)formedSurface(positions,color,{openingFill:true});
 const size=new THREE.Vector3();
 if(!bounds.isEmpty()){
  bounds.getSize(size);
  const center=bounds.getCenter(new THREE.Vector3());
  const stepped=state.faces.some(f=>f.independent);
  const angle=stepped?-.48:.6, tilt=stepped?1.23:.9;
  home={target:center,radius:fittedRadius(bounds,center,angle,tilt),theta:angle,phi:tilt};
  if(reset){
   if(stepped){theta=angle;phi=tilt;}
   target.copy(center);radius=fittedRadius(bounds,center,theta,phi);
  }
 }else{target.set(0,0,0);radius=30}
 const gridSize=Math.max(30,Math.ceil(Math.max(size.x,size.z)*1.6/10)*10),ground=new THREE.Mesh(new THREE.PlaneGeometry(gridSize,gridSize),new THREE.ShadowMaterial({color:0x020b12,opacity:.32}));ground.rotation.x=-Math.PI/2;ground.position.set(home?.target.x||0,-.025,home?.target.z||0);ground.receiveShadow=true;group.add(ground);const grid=new THREE.GridHelper(gridSize,Math.min(100,gridSize),0x35617a,0x18384f);grid.position.set(home?.target.x||0,0,home?.target.z||0);group.add(grid);draw();
 }
 function fittedRadius(bounds,center,angle,tilt){
  const aspect=(host.clientWidth||900)/(host.clientHeight||560),tan=Math.tan(camera.fov*Math.PI/360);
  const st=Math.sin(angle),ct=Math.cos(angle),sp=Math.sin(tilt),cp=Math.cos(tilt);
  let distance=1;
  for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])for(const z of [bounds.min.z,bounds.max.z]){
   const dx=x-center.x,dy=y-center.y,dz=z-center.z,radial=dx*st+dz*ct;
   const across=Math.abs(dx*ct-dz*st),up=Math.abs(dy*sp-radial*cp),depth=radial*sp+dy*cp;
   distance=Math.max(distance,depth+1.22*Math.max(across/(tan*aspect),up/tan));
  }
  return boundRadius(distance);
 }
 function getViewState(){return {target:{x:target.x,y:target.y,z:target.z},radius,theta,phi}}
 function setViewState(saved){if(!saved)return;target.set(saved.target?.x||0,saved.target?.y||0,saved.target?.z||0);radius=boundRadius(Number(saved.radius)||radius);theta=Number.isFinite(Number(saved.theta))?Number(saved.theta):theta;phi=Math.max(.06,Math.min(Math.PI/2-.025,Number(saved.phi)||phi));draw()}
 function captureViews(){const current=getViewState(),presets=[['Front perspective',0,.92],['Rear perspective',Math.PI,.92],['Left-side perspective',-Math.PI/2,.92],['Right-side perspective',Math.PI/2,.92],['Isometric / top perspective',Math.PI/4,.55]],images=[];if(home){target.copy(home.target);radius=home.radius;}for(const [label,nextTheta,nextPhi]of presets){theta=nextTheta;phi=nextPhi;draw(true,900,560);images.push({label,data:renderer.domElement.toDataURL('image/jpeg',.88)})}setViewState(current);return images}
 function dispose(){resizeObserver.disconnect();clear();stoneMap?.dispose();renderer.dispose();renderer.domElement.remove();}
 function reportViews(){
  const details=group.children.filter(o=>o.userData.openingFill||o.userData.openingOutline);
  if(!details.length)return captureViews();
  for(const item of details)item.visible=Boolean(item.userData.openingOutline);
  try{return captureViews();}
  finally{
   for(const item of details)item.visible=Boolean(item.userData.openingFill);
   draw();
  }
 }
 return {update,projectTrim,pickTrim,setTrimSeams,panelDrag,getViewState,setViewState,captureViews:reportViews,setFocus,resetCamera,zoomBy,dispose};
}
