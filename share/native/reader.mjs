// One short-lived worker per selection. Resolve references only within that selection.
self.onmessage=async({data})=>{
  const {files,placements}=data;
  const revit=files.some(f=>f.kind==='rvt');
  const status=message=>self.postMessage({message});
  try{
    const dwgs=files.filter(f=>f.kind==='dwg');
    let result=[];
    if(dwgs.length){
      status('Reading drawing layers, 3D faces and external references…');
      const [acad,{readDwgSet}]=await Promise.all([import('./acad.mjs'),import('./dwg-reader.mjs?v=4')]);
      result=readDwgSet(dwgs,acad).map(row=>({...row,kind:'dwg'}));
      if(result.some(row=>row.packet.faces?.length)){
        const {dwgRoofPlanes}=await import('./rvt-roofs.mjs?v=4');
        for(const {packet} of result)if(packet.faces?.length){
          try{
            const before=packet.faces.length;
            const holes=packet.faces.reduce((sum,f)=>sum+(f.holes?.length||0),0);
            if(holes){
              packet.reviewOnly=true;
              packet.notes.unshift('Excluded '+holes+' measured roof opening'+(holes===1?'':'s')+'. Check cuts, flashing and seams across split panels.');
            }
            packet.faces=dwgRoofPlanes(packet.faces);
            if(before>packet.faces.length)packet.notes.push('Combined '+before+' mesh faces into '+packet.faces.length+' roof planes.');
            if(packet.faces.length>8){
              packet.reviewOnly=true;
              packet.notes.push('Review individual roof facets and check the seams on curved surfaces.');
            }
          }
          catch{packet.reviewOnly=true;packet.meshFailed=true;packet.faces=[];packet.notes.push('The roof mesh could not be validated. Review the projected linework.');}
        }
      }
    }
    if(revit){
      if(result.some(r=>r.packet.meshFailed))throw Error('Linked models · A DWG roof could not be validated. Check the solid boundaries and openings separately.');
      status('Loading the Revit reader in this browser…');
      const [parser,{readRvtSet},res]=await Promise.all([
        import('./revit.mjs'),import('./rvt-set.mjs?v=4'),
        fetch(new URL('./rvt.bin',import.meta.url),{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
      ]);
      if(!res.ok||!res.body)throw Error('The Revit reader could not load. Check your connection and retry.');
      const wasm=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      await parser.default({module_or_path:wasm});
      result=await readRvtSet(files,parser,result,placements,status);
    }
    self.postMessage({result});
  }catch(e){
    // Parser diagnostics may contain local paths or private project metadata.
    const safe=/^(Linked models ·|The Revit reader could not load|No readable walls|Select a smaller Revit|The Revit project is too complex|This DWG|Unsupported DWG|Choose a DWG|No supported DWG)/;
    self.postMessage({error:safe.test(e?.message)?e.message:revit
      ?'This RVT could not be decoded. Use a local, unencrypted Revit building project. Releases 2023–2025 have the best support.'
      :'This DWG could not be decoded. Use a local model-space drawing and select its referenced drawings together.'});
  }
};
