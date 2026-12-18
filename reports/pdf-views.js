// A separate renderer keeps the current model, camera, selection and on-screen
// size untouched. The five photographs face the same directions on any device.
async function captureProjectViews(state,summary){
 const project={...state,wallPanels:{...state.wallPanels,show:true}};
 const host=document.createElement('div');
 host.setAttribute('aria-hidden','true');
 host.style.cssText='position:fixed;top:0;left:-10000px;visibility:hidden;pointer-events:none;overflow:hidden;contain:strict;width:900px;height:500px';
 document.body.appendChild(host);
 const small=matchMedia('(pointer: coarse)').matches||innerWidth<700;
 const shots=[
  [.44,1.232,19,small?72:100],
  [0,1.31,18,small?55:70],
  [Math.PI,1.29,18,small?55:70],
  [-Math.PI/2,1.26,18,small?55:70],
  [Math.PI/2,1.26,18,small?55:70]
 ];
 const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
 const jpeg=canvas=>{
  const url=canvas.toDataURL('image/jpeg',.924);
  if(!url.startsWith('data:image/jpeg;base64,'))throw Error('Could not encode the model view.');
  return url;
 };

 // Use the same XYZ frame as roof3d. Include the posts, ground, roof edges,
 // wall peaks and trim, but leave the surrounding reference grid out of the fit.
 function modelPoints(){
  const {getWalls,wallPoint}=use('walls');
  const {FT}=use('geometry');
  const {porchPostSides}=use('porch-posts');
  const points=[];
  for(const r of summary.rows){
   for(const p of r.points)points.push({x:p.x,y:r.height(p),z:-p.y},{x:p.x,y:0,z:-p.y});
   for(const side of porchPostSides(r.face,r))for(const p of side)points.push({x:p.x,y:p.z,z:-p.y});
  }
  for(const wall of getWalls(project)){
   for(const p of [wall.a,wall.b])points.push({x:p.x,y:0,z:-p.y},{x:p.x,y:wall.height*FT,z:-p.y});
   for(const s of wall.profile?.segments||[])points.push(wallPoint(wall,s.left,s.topLeft),wallPoint(wall,s.right,s.topRight));
  }
  for(const member of use('roof-trim').roofTrimLayout(project).segments){
   for(const face of member.surfaces)for(const p of face.points)points.push({x:p.x,y:p.z,z:-p.y});
  }
  return points;
 }

 // Solve the camera frustum limits for each angle, allowing more space above
 // and below the model. The viewer uses a vertical field of view of 40 degrees.
 function frame(points,center,theta,phi,aspect){
  const st=Math.sin(theta),ct=Math.cos(theta),sp=Math.sin(phi),cp=Math.cos(phi);
  const t=Math.tan(Math.PI/9),sx=t*aspect*.88,sy=t*.80;
  let l=Infinity,r=-Infinity,b=Infinity,u=-Infinity;
  for(const p of points){
   const x=p.x-center.x,y=p.y-center.y,z=p.z-center.z;
   const radial=x*st+z*ct,depth=radial*sp+y*cp;
   const right=x*ct-z*st,up=y*sp-radial*cp;
   l=Math.min(l,right-sx*depth);r=Math.max(r,right+sx*depth);
   b=Math.min(b,up-sy*depth);u=Math.max(u,up+sy*depth);
  }
  const dx=(r+l)/2,dy=(u+b)/2;
  const target={x:center.x+dx*ct-dy*st*cp,y:center.y+dy*sp,z:center.z-dx*st-dy*ct*cp};
  return {theta,phi,target,radius:Math.max((r-l)/(2*sx),(u-b)/(2*sy),.5)+.15};
 }
 async function renderWebGL(){
  const module=await getWebGLViewer();
  const viewer=module.createViewer(host);
  const canvas=host.querySelector('canvas');
  const gl=canvas.getContext('webgl2');
  try{
   viewer.update(project,summary,true,true);
   const points=modelPoints(),center=viewer.getViewState().target,images=[];
   if(!points.length)throw Error('The project has no geometry to render.');
   const scale=Math.min(devicePixelRatio,2);
   for(const [theta,phi,units,height] of shots){
    host.style.width=Math.round(units*height/scale)+'px';
    host.style.height=Math.round(10*height/scale)+'px';
    viewer.setViewState(frame(points,center,theta,phi,host.clientWidth/host.clientHeight));
    const data=jpeg(canvas);
    if(!gl||gl.isContextLost())throw Error('3D rendering is unavailable.');
    images.push(data);
    await pause();
   }
   return images;
  }finally{
   viewer.dispose();
   gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }
 }

 async function renderSVG(){
  host.replaceChildren();
  host.style.width='900px';host.style.height='500px';
  const viewer=use('roof3d-fallback').createViewer(host);
  viewer.update(project,summary,true,true);
  const canvas=document.createElement('canvas'),images=[];
  try{
   for(const [theta,phi,units,height] of shots){
    host.style.width=units*50+'px';
    // The SVG painter looks along the opposite Z direction.
    viewer.setViewState({theta:theta+Math.PI,tilt:1/Math.tan(phi),zoom:1.045});
    const svg=host.querySelector('svg');
    svg.querySelectorAll('text').forEach(node=>node.remove());
    canvas.width=units*height;canvas.height=10*height;
    svg.setAttribute('width',canvas.width);
    svg.setAttribute('height',canvas.height);
    const data=new XMLSerializer().serializeToString(svg);
    const url=URL.createObjectURL(new Blob([data],{type:'image/svg+xml'}));
    const image=new Image();
    try{
     image.src=url;
     await image.decode();
     canvas.getContext('2d').drawImage(image,0,0);
     images.push(jpeg(canvas));
    }finally{URL.revokeObjectURL(url);}
    await pause();
   }
   return images;
  }finally{canvas.width=canvas.height=0;}
 }
 try{
  try{return await renderWebGL();}
  catch{return await renderSVG();}
 }finally{
  host.hidden=true;
  host.remove();
  host.replaceChildren();
 }
}
