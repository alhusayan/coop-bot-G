// One process per import. No file names, paths or drawing contents are persisted.
// The parent enforces size, deadline and concurrency. Only a flat raster goes back.
import {createCanvas} from '@napi-rs/canvas';
import {fileURLToPath} from 'node:url';

// Normalized window in the exact preview the customer tapped. Paint from
// source objects so a small drawing on a wide sheet retains its detail.
const area=process.argv[3]?process.argv[3].split(',').map(Number):null;
const TAU=2*Math.PI;
function renderCAD(db,page){
 const blocks=new Map((db.tables.BLOCK_RECORD?.entries||[]).map(b=>[b.name,b]));
 const hidden=new Set((db.tables.LAYER?.entries||[]).filter(l=>l.isOff||l.isFrozen||l.colorIndex<0).map(l=>l.name));
 const paths=[],labels=[];
 let left=Infinity,bottom=Infinity,right=-Infinity,top=-Infinity,count=0,points=0;
 function path(list,close=false){
  if(list.length<2)return;
  if((points+=list.length)>850000)throw Error('complex');
  for(const [x,y] of list){
   if(!Number.isFinite(x+y))return;
   left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
  }
  let x1=Infinity,x2=-Infinity,y1=Infinity,y2=-Infinity;
  for(const [x,y] of list){x1=Math.min(x,x1);x2=Math.max(x,x2);y1=Math.min(y,y1);y2=Math.max(y,y2);}
  paths.push({list,close,x1,x2,y1,y2});
 }
 function chain(vertices,closed,tr){
  if(vertices.length>200000)throw Error('complex');
  const line=[];
  vertices.forEach((p,i)=>{
   line.push(tr(p));
   const q=vertices[i+1]||(closed&&vertices[0]),b=p.bulge||0;
   if(!q||Math.abs(b)<1e-5)return;
   const dx=q.x-p.x,dy=q.y-p.y,k=(1-b*b)/(4*b),cx=(p.x+q.x)/2-dy*k,cy=(p.y+q.y)/2+dx*k,r=Math.hypot(p.x-cx,p.y-cy);
   const start=Math.atan2(p.y-cy,p.x-cx),sweep=4*Math.atan(b),n=Math.ceil(Math.abs(sweep)*10);
   for(let j=1;j<n;j++)line.push(tr({x:cx+r*Math.cos(start+sweep*j/n),y:cy+r*Math.sin(start+sweep*j/n)}));
   if(line.length>850000)throw Error('complex');
  });
  path(line,closed);
 }
 function paint(entities,tr,depth){
  for(const e of entities||[]){
   if(++count>180000)throw Error('complex');
   if(e.isVisible===false||hidden.has(e.layer))continue;
   switch(e.type){
    case 'LINE': path([tr(e.startPoint),tr(e.endPoint)]);break;
    case 'POLYLINE2D':case 'POLYLINE3D':case 'LWPOLYLINE':
     chain(e.vertices||[],!!(e.flag&1)||e.isClosed,tr);break;
    case 'CIRCLE':case 'ARC':{
     const start=e.startAngle||0,span=e.type==='CIRCLE'?TAU:((e.endAngle-start)%TAU+TAU)%TAU;
     const n=Math.max(8,Math.ceil(span*12)),pts=[];
     for(let j=0;j<=n;j++)pts.push(tr({x:e.center.x+e.radius*Math.cos(start+span*j/n),y:e.center.y+e.radius*Math.sin(start+span*j/n)}));
     path(pts);break;
    }
    case 'INSERT':{
     const block=blocks.get(e.name);
     if(!block||depth>=10)break;
     const base=block.basePoint||{x:0,y:0},pos=e.insertionPoint,c=Math.cos(e.rotation||0),s=Math.sin(e.rotation||0);
     for(let i=0;i<Math.min(e.columnCount||1,40);i++)for(let j=0;j<Math.min(e.rowCount||1,40);j++){
      const local=p=>{
       const x=(p.x-base.x)*(e.xScale||1)+i*(e.columnSpacing||0),y=(p.y-base.y)*(e.yScale||1)+j*(e.rowSpacing||0);
       return tr({x:pos.x+c*x-s*y,y:pos.y+s*x+c*y});
      };
      paint(block.entities,local,depth+1);
     }
     break;
    }
    case 'TEXT':case 'MTEXT':case 'ATTRIB':{
     const p=e.startPoint||e.insertionPoint||e.position,txt=String(e.text||e.contents||'').replace(/\\P/g,' ').replace(/\\[A-Za-z][^;]*;|[{}]/g,'').slice(0,100);
     if(p&&txt&&labels.length<3000){
      const [x,y]=tr(p),[u,v]=tr({x:p.x+(e.textHeight||e.height||0),y:p.y});
      labels.push({x,y,txt,h:Math.hypot(u-x,v-y),angle:(e.rotation||0)+Math.atan2(v-y,u-x)});
     }
    }
   }
  }
 }
 const model=blocks.get('*Model_Space')?.entities;
 paint(model?.length?model:db.entities,p=>[p.x,p.y],0);
 // A few remote construction lines can shrink an entire building to a dot.
 // Offer the principal cluster first and keep the full drawing as a second view.
 let pages=1;
 if(paths.length>=24){
  const midpoint=(lo,hi)=>paths.map(p=>(p[lo]+p[hi])/2).sort((a,b)=>a-b);
  const xs=midpoint('x1','x2'),ys=midpoint('y1','y2'),mid=Math.floor(paths.length/2);
  const cx=xs[mid],cy=ys[mid],extent=Math.max(right-left,top-bottom);
  const radius=p=>Math.max(Math.abs(p.x1-cx),Math.abs(p.x2-cx),Math.abs(p.y1-cy),Math.abs(p.y2-cy));
  const typical=paths.map(radius).sort((a,b)=>a-b)[Math.floor(paths.length*.84)];
  if(typical>0&&extent>typical*24){
   const core=paths.filter(p=>radius(p)<typical*5);
   if(core.length>=paths.length*.84&&core.length<paths.length){
    pages=2;
    if(page===1){
     left=bottom=Infinity;right=top=-Infinity;
     for(const p of core){left=Math.min(left,p.x1);right=Math.max(right,p.x2);top=Math.max(top,p.y2);bottom=Math.min(bottom,p.y1);}
    }
   }
  }
 }
 let w=right-left,h=top-bottom;
 if(!(w>0&&h>0&&Number.isFinite(w+h)&&paths.length))throw Error('empty');
 const size=()=>{
  const scale=2480/Math.max(w,h);
  return [scale,Math.max(340,Math.ceil(w*scale)+64),Math.max(340,Math.ceil(h*scale)+64)];
 };
 let [scale,width,height]=size();
 if(area){
  const [x,y,fw,fh]=area;
  left+=(x*width-(width-w*scale)/2)/scale;
  top-=(y*height-(height-h*scale)/2)/scale;
  w=fw*width/scale;h=fh*height/scale;right=left+w;bottom=top-h;
  [scale,width,height]=size();
 }
 const canvas=createCanvas(width,height),ctx=canvas.getContext('2d');
 ctx.fillStyle='white';ctx.fillRect(0,0,width,height);
 if(area){ctx.beginPath();ctx.rect((width-w*scale)/2,(height-h*scale)/2,w*scale,h*scale);ctx.clip();}
 const X=x=>(x-left)*scale+(width-w*scale)/2,Y=y=>(top-y)*scale+(height-h*scale)/2;
 ctx.strokeStyle='#182125';ctx.lineWidth=1.65;ctx.lineJoin='round';
 for(const {list,close,x1,x2,y1,y2} of paths){
  if(x1>right||x2<left||y2<bottom||y1>top)continue;
  ctx.beginPath();ctx.moveTo(X(list[0][0]),Y(list[0][1]));
  for(let i=1;i<list.length;i++)ctx.lineTo(X(list[i][0]),Y(list[i][1]));
  if(close)ctx.closePath();ctx.stroke();
 }
 ctx.fillStyle='#405661';
 for(const {x,y,txt,h,angle} of labels)if(h*scale>=6&&h*scale<=80){
  ctx.save();ctx.translate(X(x),Y(y));ctx.rotate(-angle);ctx.font=h*scale+'px sans-serif';ctx.fillText(txt,0,0);ctx.restore();
 }
 return {canvas,pages,kind:"cad"};
}

async function read(bytes,page){
 const sig=bytes.subarray(0,120).toString('latin1');
 if(sig.startsWith('%PDF-')){
  const pdf=await import('pdfjs-dist/legacy/build/pdf.mjs');
  const root=fileURLToPath(new URL('./node_modules/pdfjs-dist/',import.meta.url));
  const task=pdf.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,disableFontFace:true,disableAutoFetch:true,disableStream:true,maxImageSize:28000000,verbosity:0,standardFontDataUrl:root+'standard_fonts/',cMapUrl:root+'cmaps/',cMapPacked:true,wasmUrl:root+'wasm/'});
  const doc=await task.promise,pg=await doc.getPage(page),base=pg.getViewport({scale:1});
  const [x,y,fw,fh]=area||[0,0,1,1];
  const viewport=pg.getViewport({scale:2500/Math.max(base.width*fw,base.height*fh)});
  const canvas=createCanvas(Math.ceil(viewport.width*fw),Math.ceil(viewport.height*fh));
  const transform=[1,0,0,1,-x*viewport.width,-y*viewport.height];
  await pg.render({canvasContext:canvas.getContext('2d'),viewport,transform,background:'white'}).promise;
  return {canvas,pages:doc.numPages};
 }
 const binary=/^AC10\d\d/.test(sig);
 if(!binary&&!/^\s*(?:999[\s\S]*?)?0\s+SECTION/i.test(sig))throw Error('format');
 const {LibreDwg,Dwg_File_Type}=await import('@mlightcad/libredwg-web');
 const d=await LibreDwg.create(fileURLToPath(new URL('./node_modules/@mlightcad/libredwg-web/wasm/',import.meta.url)));
 const doc=d.dwg_read_data(new Uint8Array(bytes).buffer,binary?Dwg_File_Type.DWG:Dwg_File_Type.DXF);
 if(!doc)throw Error('drawing');
 return renderCAD(d.convert(doc),page);
}
try{
 console.log=console.warn=console.error=()=>{};
 const chunks=[];for await(const part of process.stdin)chunks.push(part);
 const {canvas,pages,kind}=await read(Buffer.concat(chunks),Number(process.argv[2])||1);
 const result=Buffer.from(JSON.stringify({pages,kind,image:'data:image/jpeg;base64,'+canvas.toBuffer('image/jpeg',94).toString('base64')}));
 process.stdout.write(result);
}catch{process.exitCode=1;}
