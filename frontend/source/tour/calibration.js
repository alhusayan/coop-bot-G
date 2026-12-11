import {numberText,referenceScale} from './measurement.js';
import {readPlan} from './plan.js';

export function calibrate(image,{tr,done,cancel}){
 const $=id=>document.getElementById(id);
 const panel=$('calibrate'), canvas=$('sheet-image'),port=$('sheet-port');
 const ctx=canvas.getContext('2d'), hint=$('setup-hint'),value=$('length'),unit=$('unit');
 const source=document.createElement('canvas'),shrink=Math.min(1,3200/Math.max(image.width,image.height));
 source.width=Math.max(1,Math.round(image.width*shrink));source.height=Math.max(1,Math.round(image.height*shrink));
 const sc=source.getContext('2d');sc.fillStyle='#fff';sc.fillRect(0,0,source.width,source.height);sc.drawImage(image,0,0,source.width,source.height);
 let crop=[0,0,source.width,source.height],mode='crop',points=[],zoom=false,ocr=null;
 panel.hidden=false;$('ceiling-height').value='2.75';$('height-options').open=false;
 function stopReading(){ocr?.abort();ocr=null}
 function paint(){
  const [x,y,w,h]=crop,fit=Math.min(Math.max(100,port.clientWidth)/w,Math.max(210,window.innerHeight*.54)/h);
  const scale=fit*(zoom?2.4:1),width=w*scale,height=h*scale,dpr=Math.min(devicePixelRatio||1,2);
  canvas.style.width=width+'px';canvas.style.height=height+'px';canvas.width=Math.max(1,Math.round(width*dpr));canvas.height=Math.max(1,Math.round(height*dpr));
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,-x*canvas.width/w,-y*canvas.height/h);ctx.drawImage(source,0,0);
  ctx.lineWidth=2.5/scale;ctx.strokeStyle='#ad4922';ctx.fillStyle='#ad4922';
  if(points.length===2){
   const [a,b]=points;
   if(mode==='crop')ctx.strokeRect(a[0],a[1],b[0]-a[0],b[1]-a[1]);
   else{ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()}
  }
  for(const p of points){ctx.beginPath();ctx.arc(...p,4.5/scale,0,Math.PI*2);ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=1/scale;ctx.stroke()}
 }
 function update(){
  const isCrop=mode==='crop';
  $('setup-title').textContent=isCrop?tr('Outline the floor plan','حدّد مساحة المخطط'):tr('Set the drawing scale','اضبط مقياس الرسم');
  $('setup-instruction').textContent=isCrop?tr('Tap two opposite corners around the rooms. Leave out the page border and title block.','اضغط على زاويتين متقابلتين حول الغرف، واترك إطار الورقة وجدول البيانات خارج التحديد.'):tr('Tap both ends of one marked dimension, then confirm its printed length and unit.','اضغط على طرفي بُعد مكتوب على المخطط، ثم أكّد طوله ووحدته.');
  $('height-options').hidden=isCrop;$('stage-option').hidden=isCrop;$('measure-input').hidden=isCrop;$('whole').hidden=!isCrop;$('read-dim').hidden=isCrop||points.length!==2;
  $('apply-scale').textContent=isCrop?tr('Use selection','اعتمد التحديد'):tr('Build floor plan','أنشئ المخطط');
  $('apply-scale').disabled=points.length!==2||(!isCrop&&!referenceScale(points[0],points[1],value.value,unit.value));
  $('zoom-sheet').textContent=zoom?tr('Zoom out','تصغير'):tr('Zoom in','تكبير');paint();
 }
 function moveToScale(newCrop){
  crop=newCrop;points=[];zoom=false;mode='scale';value.value='';unit.value='';hint.textContent='';update();
 }
 function finish(){stopReading();observer.disconnect();panel.hidden=true}
 canvas.onclick=e=>{
  const r=canvas.getBoundingClientRect(),[x,y,w,h]=crop;
  const p=[x+(e.clientX-r.left)/r.width*w,y+(e.clientY-r.top)/r.height*h];
  stopReading();hint.textContent='';
  if(points.length===2){points=[];value.value='';unit.value=''}
  points.push(p);update();if(mode==='scale'&&points.length===2)$('read-dim').click();
 };
 $('length').oninput=()=>{stopReading();update()};unit.onchange=()=>{stopReading();update()};
 $('zoom-sheet').onclick=()=>{zoom=!zoom;update()};
 $('whole').onclick=()=>moveToScale([0,0,source.width,source.height]);
 $('back-step').onclick=()=>{
  if(mode==='crop'){finish();cancel();return}
  stopReading();crop=[0,0,source.width,source.height];points=[];zoom=false;mode='crop';hint.textContent='';update();
 };
 $('read-dim').onclick=async()=>{
  stopReading();const task=ocr=new AbortController();
  hint.textContent=tr('Reading the dimension…','جارٍ قراءة البُعد…');
  try{
   const {readDimension}=await import('./ocr.js');if(task.signal.aborted)return;
   const result=await readDimension(source,...points,task.signal);
   if(task.signal.aborted)return;
   if(result){value.value=result.value;unit.value=result.unit;hint.textContent=tr('Check this reading against the printed dimension.','طابق القراءة مع الرقم والوحدة على المخطط.')}
   else hint.textContent=tr('Enter the printed length and unit.','أدخل الرقم المدوّن على المخطط واختر وحدته.');
  }catch{if(!task.signal.aborted)hint.textContent=tr('Enter the printed length and unit.','أدخل الرقم المدوّن على المخطط واختر وحدته.')}
  if(!task.signal.aborted)update();
 };
 $('apply-scale').onclick=()=>{
  if(points.length!==2)return;
  const [a,b]=points;
  if(mode==='crop'){
   const w=Math.abs(b[0]-a[0]),h=Math.abs(b[1]-a[1]);
   if(Math.min(w,h)<24){hint.textContent=tr('Select a larger area around the rooms.','حدّد مساحة أكبر حول الغرف.');return}
   moveToScale([Math.min(a[0],b[0]),Math.min(a[1],b[1]),w,h]);return;
  }
  const scale=referenceScale(a,b,value.value,unit.value);
  if(!scale)return;
  const [x,y,w,h]=crop;
  if(Math.min(w,h)*scale<.5||Math.max(w,h)*scale>300){
   hint.textContent=tr('Check the unit and select a known distance within one building.','تحقّق من الوحدة وحدّد مسافة معلومة داخل مبنى واحد.');return;
  }
  const ceiling=Number(numberText($('ceiling-height').value));
  if(!Number.isFinite(ceiling)||ceiling<1.6||ceiling>12){hint.textContent=tr('Enter a ceiling height between 1.6 and 12 m.','أدخل ارتفاع سقف بين ١٫٦ و١٢ م.');$('height-options').open=true;return}
  const photo=document.createElement('canvas');photo.width=Math.max(1,Math.round(w));photo.height=Math.max(1,Math.round(h));
  const pc=photo.getContext('2d');pc.drawImage(source,x,y,w,h,0,0,photo.width,photo.height);
  const trace=document.createElement('canvas');const ratio=Math.min(1,1000/w,1000/h);
  trace.width=Math.max(1,Math.round(w*ratio));trace.height=Math.max(1,Math.round(h*ratio));
  const tc=trace.getContext('2d',{willReadFrequently:true});tc.drawImage(photo,0,0,trace.width,trace.height);
  const plan=readPlan(tc.getImageData(0,0,trace.width,trace.height),scale*w/trace.width);
  plan.heightM=ceiling;plan.suggestFurniture=$('auto-furnish').checked;plan.reference={length:value.value,unit:unit.value};finish();done(plan,photo);
 };
 const observer=new ResizeObserver(paint);observer.observe(port);update();return finish;
}
