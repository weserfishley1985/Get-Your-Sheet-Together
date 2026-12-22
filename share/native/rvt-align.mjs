// Resolve a transform in the parent model, then compose it into the host.
// Angles are counterclockwise degrees, distances are native feet.
const zero={x:0,y:0,z:0,angle:0};
const eps=1/24; // half an inch on every fitted control
const valid=t=>[t.x,t.y,t.z,t.angle].every(Number.isFinite)&&
  Math.max(Math.abs(t.x),Math.abs(t.y),Math.abs(t.z))<=100000&&Math.abs(t.angle)<=360;
const simplify=a=>Math.abs(a)<1e-9?0:a;
const normalized=a=>simplify(((a%360+540)%360)-180);
export function transformed(p,t){
  const a=t.angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const x=t.mirrorX?-p.x:p.x;
  return {...p,x:x*c-p.y*s+t.x,y:x*s+p.y*c+t.y,z:p.z+t.z};
}
function together(t,parent){
  const p=transformed(t,parent);
  return {...p,mirrorX:!!t.mirrorX!==!!parent.mirrorX,angle:normalized((parent.mirrorX?-t.angle:t.angle)+parent.angle)};
}
function unique(rows,key){
  const out=new Map();
  for(const p of rows)out.set(p[key],out.has(p[key])?null:p);
  return out;
}
function pairs(a,b,key){
  const host=unique(a,key),child=unique(b,key);
  return [...host].filter(([k,p])=>p&&child.get(k)).map(([k,p])=>[p,child.get(k)]);
}
function mean(pts,k){return pts.reduce((v,p)=>v+p[k],0)/pts.length;}
function center(pts){return {x:mean(pts,'x'),y:mean(pts,'y'),z:mean(pts,'z')};}
function fit(matches){
  if(matches.length<3)return;
  const a=center(matches.map(m=>m[0])),b=center(matches.map(m=>m[1]));
  let sin=0,cos=0,xx=0,yy=0,xy=0;
  for(const [p,q] of matches){
    const u=p.x-a.x,v=p.y-a.y,x=q.x-b.x,y=q.y-b.y;
    xx+=x*x;yy+=y*y;xy+=x*y;
    sin+=x*v-y*u;cos+=x*u+y*v;
  }
  // Near-collinear or coincident references cannot identify a unique placement.
  if(xx+yy<16||xx*yy-xy*xy<.001*(xx+yy)**2)return;
  const angle=normalized(Math.atan2(sin,cos)*180/Math.PI);
  const c=transformed(b,{...zero,angle});
  const t={x:simplify(a.x-c.x),y:simplify(a.y-c.y),z:simplify(a.z-c.z),angle};
  if(!valid(t))return;
  for(const [p,q] of matches){
    const r=transformed(q,t);
    if(Math.hypot(p.x-r.x,p.y-r.y,p.z-r.z)>eps)return;
  }
  return t;
}
function slabMatch(a,b){
  const floors=ctx=>(ctx.paths||[]).filter(p=>p.layer==='Floor'&&p.points.length>=5&&p.points.length<=81);
  const host=floors(a),child=floors(b);
  if(host.length!==1||child.length!==1)return;
  const p=host[0].points.slice(0,-1),q=child[0].points.slice(0,-1);
  if(p.length!==q.length)return;
  let best;
  for(let i=0;i<q.length;i++)for(const direction of [-1,1]){
    const t=fit(p.map((v,j)=>[v,q[(i+direction*j+q.length)%q.length]]));
    if(!t)continue;
    if(best&&(Math.abs(normalized(best.angle-t.angle))>.001||Math.hypot(best.x-t.x,best.y-t.y)>.001))return;
    best=t;
  }
  return best;
}
function inside(p,poly){
  let hit=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const a=poly[i],b=poly[j];
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;
  }
  return hit;
}
export function inferPlacement(a,b){
  if(!a||!b)return;
  const named=pairs(a.landmarks||[],b.landmarks||[],'tag');
  const levels=pairs(a.floors||[],b.floors||[],'name').map(([p,q])=>p.z-q.z);
  const agrees=t=>levels.every(k=>Math.abs(k-t.z)<=eps);
  // Inconsistent named controls veto less specific geometric evidence.
  if(named.length>=3){
    const t=fit(named);
    if(t&&agrees(t))return {...t,proof:named.length+' matching room or column locations'};
    return;
  }
  const slab=slabMatch(a,b);
  if(slab&&agrees(slab)&&named.every(([p,q])=>{
    const r=transformed(q,slab);
    return Math.hypot(p.x-r.x,p.y-r.y,p.z-r.z)<=eps;
  }))return {...slab,proof:'Unique matching floor profile'};
  // A mechanical file need not contain walls. Check common coordinates
  // against several distinct ceiling regions before proposing a level shift.
  if(!levels.length||!a.ceilings?.length||!b.terminals?.length)return;
  const t={...zero,z:levels.reduce((s,z)=>s+z,0)/levels.length};
  if(!valid(t)||!agrees(t))return;
  const regions=new Set();
  let hits=0;
  for(const p of b.terminals){
    const i=a.ceilings.findIndex(loop=>Math.abs(loop[0].z-p.z-t.z)<=eps&&inside(p,loop));
    if(i>=0){hits++;regions.add(i);}
  }
  if(regions.size>=3&&hits>=b.terminals.length*.75)
    return {...t,proof:hits+' outlets matched to '+regions.size+' ceiling regions and shared levels'};
}

export function alignReferences(sources,graph,overrides=[]){
  const {root,connections}=graph,details=[],seen=new Set();
  function visit(index,parent,link,t,key,ancestors){
    if(details.length>=32)throw Error('Linked models · More than 32 placements. Select a smaller set of files.');
    const source=sources[index],prior=overrides.find(p=>p.index===index&&p.name===source.name&&(!p.key||p.key===key));
    let pose={...zero,...t,index,name:source.name,key,enabled:!parent||parent.enabled,root:!parent};
    if(parent){
      pose=together(pose,parent);
      if(!valid(pose))throw Error('Linked models · Placement is outside the supported range. Check the host coordinates.');
      if(!parent.root&&!parent.verified)pose.verified=false;
    }
    if(t.unsupported)pose.enabled=false;
    if(!link&&index!==root){pose.enabled=false;pose.unmatched=true;pose.root=false;}
    if(index!==root&&prior){
      if(!valid(prior))throw Error('Linked models · Check rotation and offset limits.');
      pose.enabled=prior.enabled===true&&(parent?.enabled??true);
      if(prior.manual!==false){
        for(const k of ['x','y','z','angle'])pose[k]=prior[k];
        pose.proof='Manual placement';pose.method='manual';pose.verified=false;
      }
    }
    seen.add(index);
    details.push(pose);
    if(pose.unmatched)return;
    for(const {row,target,elementId} of connections[index]){
      if(ancestors.has(target))continue;
      const native=(source.instances||[]).filter(v=>elementId&&v.elementId===elementId);
      if(row.status!=='loaded'&&!(row.status==='already included'&&native.length))continue;
      const steps=[];
      for(const v of native){
        if(!valid(v)||v.unsupported){
          steps.push({...zero,instanceId:v.instanceId,unsupported:true,method:'unsupported',verified:false,
            proof:'Unsupported link placement. Excluded until positioned manually.'});
          continue;
        }
        if(steps.some(p=>!p.unsupported&&!!v.mirrorX===!!p.mirrorX&&Math.hypot(v.x-p.x,v.y-p.y,v.z-p.z)<.0001&&Math.abs(normalized(p.angle-v.angle))<.0001))continue;
        steps.push({...v,proof:'Stored Revit link placement',method:'instance',verified:true});
      }
      if(!steps.length){
        const inferred=inferPlacement(source.context,sources[target].context);
        steps.push(inferred?{...inferred,method:'geometry',verified:false}:
          {...zero,method:'unknown',verified:false,proof:'No unique match. Check the origin and adjust if needed.'});
      }
      for(const step of steps){
        const id=key+'/'+target+'-'+(step.instanceId||'one');
        visit(target,pose,row,step,id,new Set([...ancestors,target]));
      }
    }
  }
  visit(root,null,null,{verified:true,method:'host'},'host',new Set([root]));
  for(const [i,source] of sources.entries())if(!seen.has(i))
    visit(i,null,null,{proof:'Excluded until selected',method:'unmatched'},'other/'+i,new Set([i]));
  return details.sort((a,b)=>a.index-b.index);
}
