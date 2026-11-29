// Local OCR. Only static same-origin assets are loaded; camera canvases are sent only to a local Web Worker.
const vendor=new URL('./vendor/',import.meta.url);
let scriptPromise,workerPromise,epoch=0;
function loadScript(){
  if(globalThis.Tesseract)return Promise.resolve();
  if(!scriptPromise)scriptPromise=new Promise((resolve,reject)=>{
    const script=document.createElement('script');script.src=new URL('tesseract.min.js',vendor).href;
    script.onload=resolve;script.onerror=()=>{script.remove();scriptPromise=null;reject(Error('Local text reader failed to load'));};document.head.append(script);
  });
  return scriptPromise;
}
async function getWorker(){
  if(!workerPromise){
    const e=epoch;
    const p=(async()=>{await loadScript();
      const worker=await globalThis.Tesseract.createWorker('eng',1,{
        workerPath:new URL('worker.min.js',vendor).href,
        corePath:new URL('tesseract-core-lstm.wasm.js',vendor).href,
        langPath:vendor.href.replace(/\/$/,''),
        workerBlobURL:false,cacheMethod:'write',gzip:true
      });
      if(e!==epoch){await worker.terminate();throw Error('Scan cancelled');}
      return worker;
    })();
    workerPromise=p;p.catch(()=>{if(workerPromise===p)workerPromise=null;});
  }
  return workerPromise;
}
export function releaseOCR(){epoch++;const old=workerPromise;workerPromise=null;if(old)old.then(w=>w.terminate()).catch(()=>{});}
function crop(source,top,bottom,width=1000){
  const c=document.createElement('canvas');c.width=width;c.height=Math.max(60,Math.round(source.height*(bottom-top)*width/source.width));
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,source.height*top,source.width,source.height*(bottom-top),0,0,c.width,c.height);
  // Grayscale contrast stretch; no image persistence.
  const pixels=ctx.getImageData(0,0,c.width,c.height),d=pixels.data,h=new Uint32Array(256);
  for(let i=0;i<d.length;i+=4){const g=Math.round(d[i]*.299+d[i+1]*.587+d[i+2]*.114);d[i]=d[i+1]=d[i+2]=g;h[g]++;}
  const n=d.length/4;let lo=0,hi=255,a=0,b=0;
  while(lo<254&&(a+=h[lo])<n*.04)lo++;while(hi>1&&(b+=h[hi])<n*.04)hi--;
  const span=Math.max(40,hi-lo);
  for(let i=0;i<d.length;i+=4){const g=Math.max(0,Math.min(255,Math.round((d[i]-lo)*255/span)));d[i]=d[i+1]=d[i+2]=g;}
  ctx.putImageData(pixels,0,0);return c;
}
export async function readCardText(source,notify=()=>{}){
  const e=epoch;let timer;const work=(async()=>{
    notify('Loading private text reader…');const worker=await getWorker();
    if(e!==epoch)throw Error('Scan cancelled');notify('Reading card name…');
    const title=crop(source,.34,.84);const footer=crop(source,.86,1,1200);
    try{
      await worker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});
      const a=await worker.recognize(title);
      if(e!==epoch)throw Error('Scan cancelled');
      notify('Checking collector number…');
      await worker.setParameters({tessedit_pageseg_mode:'11'});
      const b=await worker.recognize(footer);
      return {title:a.data.text||'',footer:b.data.text||''};
    }finally{title.width=title.height=footer.width=footer.height=0;}
  })();
  try{return await Promise.race([work,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Text reader timed out. Tap to retry.')),45000);})]);}
  catch(e){releaseOCR();throw e;}finally{clearTimeout(timer);}
}
