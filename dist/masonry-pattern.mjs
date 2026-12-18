// Illustrative courses in wall-local inches. Only the clipped wall cells
// determine finish areas. Blocks and joints are never counted as material.
const palette=['#D7C3A8','#C2AB8D','#B69C7D','#DACDBA','#CBB698','#AF9579'];
const blocks=[];
const course=(y,h,offset,widths,tones)=>{
 let x=offset;
 for(const [i,w] of widths.entries()){
  const stone={x:x+.45,y:y+.45,w:w-.9,h:h-.9,color:palette[tones[i]]};
  blocks.push(stone);
  // Wrap a stone through the tile boundary to avoid a repeating vertical seam.
  if(x<0)blocks.push({...stone,x:stone.x+96});
  x+=w;
 }
};
course( 0, 8, -6,[19,23,15,25,14],[0,4,1,2,3]);
course( 8,12,  0,[21,25,24,26],   [2,1,3,4]);
course(20, 8,-10,[17,19,12,21,15,12],[1,3,4,5,0,2]);
course(28,10, -4,[23,14,12,21,26],[3,5,0,4,1]);
course(38,10,-14,[18,24,16,20,18],[4,2,3,1,5]);
export const masonryTile={width:96,height:48,mortar:'#816D5A',blocks};
