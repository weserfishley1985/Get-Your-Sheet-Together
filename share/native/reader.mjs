// One short-lived worker per drawing. Dependencies are local to the planner.
// Never resolve external links, fonts or textures mentioned in project files.
self.onmessage=async({data})=>{
  const {kind,bytes}=data;
  const status=message=>self.postMessage({message});
  try{
    let result;
    if(kind==='dwg'){
      status('Reading AutoCAD model space, layers and blocks…');
      const [acad,{readDwg}]=await Promise.all([import('./acad.mjs'),import('./dwg-reader.mjs')]);
      result=readDwg(bytes,acad);
    }else if(kind==='rvt'){
      status('Loading the Revit reader in this browser…');
      const [parser,{readRevit},res]=await Promise.all([
        import('./revit.mjs'),import('./rvt-reader.mjs'),
        fetch(new URL('./rvt.bin',import.meta.url),{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'})
      ]);
      if(!res.ok||!res.body)throw Error('The Revit reader could not load. Check your connection and retry.');
      const wasm=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      await parser.default({module_or_path:wasm});
      status('Reading Revit elements, levels and wall openings…');
      const {model,diagnostics}=parser.openRvtBytesWithDiagnosticsModeAndOpenLimits(bytes,'scaffold',
        {maxStreamBytes:192*1024*1024,maxInflateBytes:512*1024*1024});
      status('Fitting exterior walls to the measured Revit roof surfaces…');
      result=readRevit(model,diagnostics);
    }else throw Error('Unsupported drawing.');
    self.postMessage({result});
  }catch(e){
    // Parser diagnostics may contain local paths or private project metadata.
    const safe=/^(The Revit reader could not load|No readable walls|Select a smaller Revit|The Revit project is too complex|This DWG|Unsupported DWG|Choose a DWG|No supported DWG)/;
    self.postMessage({error:safe.test(e?.message)?e.message:kind==='rvt'
      ?'This RVT could not be decoded. Use a local, unencrypted Revit building project. Releases 2023–2025 have the best support.'
      :'This DWG could not be decoded. Use a local model-space drawing with its external references bound.'});
  }
};
