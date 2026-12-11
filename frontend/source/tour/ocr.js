import {createWorker, PSM} from 'tesseract.js';
import {dimension} from './measurement.js';

// Read the area alongside the measured segment. Never use an OCR result until
// the person has checked its endpoints, value and unit against the drawing.
export async function readDimension(image,a,b,signal) {
 const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
 let angle=Math.atan2(dy,dx);
 if(angle>Math.PI/2)angle-=Math.PI;
 if(angle<=-Math.PI/2)angle+=Math.PI;
 const w=Math.min(length*.96,Math.max(140,length*.65)),h=Math.min(140,Math.max(40,length*.24));
 const canvas=document.createElement('canvas'),zoom=Math.min(3,1100/w);
 canvas.width=Math.ceil(w*zoom);canvas.height=Math.ceil(h*zoom);
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.translate(canvas.width/2,canvas.height/2);ctx.scale(zoom,zoom);ctx.rotate(-angle);
 ctx.drawImage(image,-(a[0]+b[0])/2,-(a[1]+b[1])/2);
 const worker=await createWorker(document.documentElement.lang==='ar'?'eng+ara':'eng',1,{
  workerPath:'/assets/tour-ocr-v6/worker.min.js',corePath:'/assets/tour-ocr-v6/core.wasm.js',
  langPath:'/assets/tour-ocr-v6',workerBlobURL:false
 });
 const stop=()=>worker.terminate();
 if(signal.aborted){stop();return null}
 signal.addEventListener('abort',stop,{once:true});
 try {
  await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT});
  const {data}=await worker.recognize(canvas,{}, {text:true,blocks:true});
  const labels=[];
  for(const block of data.blocks||[])for(const paragraph of block.paragraphs)for(const line of paragraph.lines){
   const candidate=dimension(line.text);
   if(candidate&&line.confidence>=65)labels.push(candidate);
  }
  return labels.length===1?labels[0]:null;
 } finally {signal.removeEventListener('abort',stop);if(!signal.aborted)await worker.terminate()}
}
