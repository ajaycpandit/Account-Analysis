import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
globalThis.pdfjsWorker=worker; // run inside the page: no second file to fetch
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
export async function pdfPages(buf){
  const task=getDocument({data:new Uint8Array(buf),isEvalSupported:false,useWasm:false,useSystemFonts:true,disableFontFace:true,stopAtErrors:false,verbosity:0});
  try{const doc=await task.promise,out=[];
    for(let i=1;i<=Math.min(doc.numPages,80);i++){const p=await doc.getPage(i),c=await p.getTextContent();out.push(c.items.filter(t=>t.str).map(t=>({s:t.str,x:t.transform[4],y:t.transform[5],w:t.width})))}
    return out}
  finally{task.destroy()}
}
