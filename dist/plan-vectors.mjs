// Return only straight segments in the same rotated sheet frame as PDF text.
// Do not turn arcs (door swings, circles) into fictitious wall segments.
function multiply([a,b,c,d,e,f],[g,h,i,j,k,l]){
  return [a*g+c*h,b*g+d*h,a*i+c*j,b*i+d*j,a*k+c*l+e,b*k+d*l+f];
}
export function drawingPaths(operators,viewport,ops,limit=160000){
  const paths=[],stack=[];
  let m=viewport.transform,used=0,skip=0,stroke=null,fill=null;
  const point=(x,y)=>({x:m[0]*x+m[2]*y+m[4],y:m[1]*x+m[3]*y+m[5]});
  const valid=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=-1&&p.y>=-1&&p.x<=viewport.width+1&&p.y<=viewport.height+1;
  if(operators.fnArray.length>1200000)throw Error('Too many drawing commands for automatic layout.');
  for(let n=0;n<operators.fnArray.length;n++){
    const op=operators.fnArray[n],args=operators.argsArray[n];
    if(op===ops.beginAnnotation){skip++;continue;}
    if(op===ops.endAnnotation){skip=Math.max(0,skip-1);continue;}
    if(skip)continue;
    if(op===ops.save||op===ops.paintFormXObjectBegin||op===ops.beginGroup){
      if(stack.length>=150)throw Error('Unsupported nesting in drawing.');
      stack.push({m,stroke,fill});
      if(op===ops.paintFormXObjectBegin&&args?.[0]?.length===6)m=multiply(m,args[0]);
    }else if(op===ops.restore||op===ops.paintFormXObjectEnd||op===ops.endGroup){
      ({m,stroke,fill}=stack.pop()||{m:viewport.transform,stroke:null,fill:null});
    }else if(op===ops.transform)m=multiply(m,args);
    else if(op===ops.setStrokeRGBColor)stroke=args[0];
    else if(op===ops.setFillRGBColor)fill=args[0];
    else if(op===ops.constructPath && args?.[0]!==ops.endPath){
      const data=args?.[1]?.[0];
      if(!data?.length)continue;
      const close=op=>op===ops.closeStroke||op===ops.closeFillStroke||op===ops.closeEOFillStroke||op===ops.fill||op===ops.eoFill;
      let path=[],curved=false;
      function flush(closed=false){
        if(path.length>1 && path.every(valid)){
          const a=path[0],b=path.at(-1);
          if(closed&&!curved&&(a.x!==b.x||a.y!==b.y))path.push(a);
          const color=args[0]===ops.fill||args[0]===ops.eoFill?fill:stroke;
          if(typeof color==='string')path.color=color;
          if(path.length>2||Math.hypot(a.x-b.x,a.y-b.y)>.015)paths.push(path);
        }
        path=[];
      }
      for(let i=0;i<data.length;){
        if(++used>limit)throw Error('The sheet exceeds the automatic linework limit.');
        const type=data[i++];
        if(type===0){flush(close(args[0]));curved=false;path.push(point(data[i++],data[i++]));}
        else if(type===1)path.push(point(data[i++],data[i++]));
        else if(type===4)flush(true);
        else if(type===2||type===3){flush();curved=true;i+=type===2?4:2;path.push(point(data[i++],data[i++]));}
        else break;
      }
      flush(close(args[0]));
    }
  }
  return paths;
}
