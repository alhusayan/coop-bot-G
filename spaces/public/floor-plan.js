// File chooser and review are separate from the paid design request.
const copy={
 open:['Upload a floor plan','ارفع مخطط'], title:['Your floor plan','مخططك'], close:['Close','إغلاق'],
 replace:['Change file','تغيير الملف'], busy:['Opening the plan…','نجهّز المخطط…'],
 format:['Choose a DWG, DXF, PDF or a plan image.','اختر ملف DWG أو DXF أو PDF أو صورة للمخطط.'],
 failed:['Couldn’t read the plan. Try a PDF or a clear image.','ما قدرنا نقرأ المخطط. جرّب PDF أو صورة واضحة.'],
 size:['Choose a file under 20 MB.','اختر ملف حجمه أقل من ٢٠ ميغا.'],
 limit:['Too many previews. Try again later.','محاولات كثيرة. جرّب بعدين.'],
 next:['Next page','الصفحة التالية'], previous:['Previous page','الصفحة السابقة'],
 crop:['Select area','حدّد جزء'], reset:['Whole plan','المخطط كامل'], drag:['Drag over one floor or area','اسحب على الدور أو الجزء المطلوب'],
 preview:['Plan preview','معاينة المخطط'], layout:['Layout','التقسيم'], preserve:['Keep layout','نفس التقسيم'], replan:['New layout','تقسيم جديد'],
 request:['What do you need?','شنو تحتاج بالمكان؟'],
 example:['e.g. Six desks with dividers, two private offices and reception near the entrance','مثلاً ٦ مكاتب بفواصل، مكتبين خاصين واستقبال عند المدخل'],
 submit:['Design & furnish','صمّم وأثّث'], cost:['3 designs · 3 credits','٣ تصاميم · ٣ أرصدة'],
 note:['Check the preview. Concepts only. Have a professional review before construction.','تأكد من المعاينة. التصميم مبدئي ويحتاج مراجعة مختص قبل التنفيذ.'],
 focus:['Main area','الجزء الرئيسي'], full:['Full drawing','الرسم كامل'],
 missing:['Select a larger area or choose the whole plan.','حدّد مساحة أكبر أو اختر المخطط كامل.'],
 choose:['Choose a plan','اختر مخطط'], formats:['DWG · DXF · PDF · JPG · PNG','DWG · DXF · PDF · JPG · PNG']
};
// iOS Files can supply a DWG as an unknown type. Match the same drawing
// signatures as the server before sending any data. Images stay local here.
export async function planKind(file){
 const bytes=new Uint8Array(await file.slice(0,120).arrayBuffer());
 const head=String.fromCharCode(...bytes);
 if(/^(?:%PDF-|AC10\d\d|\s*(?:999[\s\S]*?)?0\s+SECTION)/i.test(head))return 'drawing';
 if(/^\xff\xd8\xff/.test(head))return 'image/jpeg';
 if(/^\x89PNG\r\n\x1a\n/.test(head))return 'image/png';
 if(/^RIFF[\s\S]{4}WEBP/.test(head))return 'image/webp';
 if(/^GIF8[79]a/.test(head))return 'image/gif';
 if(head.slice(4,8)==='ftyp'&&/^(?:heic|heix|hevc|hevx|mif1|msf1|avif|avis)/.test(head.slice(8))){
  return head.slice(8,11)==='avi'?'image/avif':'image/heic';
 }
 return '';
}

export function mountFloorPlan({normalizeImage,submit}){
 const button=document.querySelector('#plan-open'),input=document.querySelector('#plan-input');
 const dialog=document.createElement('dialog');
 dialog.id='floor-plan';dialog.setAttribute('data-no-i18n','');dialog.setAttribute('aria-labelledby','plan-title');
 dialog.innerHTML=`<div class="fp-inner">
 <header><h2 id="plan-title" data-fp="title"></h2><button type="button" class="fp-close" id="fp-close" autofocus>×</button></header>
 <div class="fp-file"><bdi id="fp-name" dir="auto"></bdi><button id="fp-replace" data-fp="replace"></button></div>
 <p class="fp-status" role="status" aria-live="polite"></p>
 <div id="fp-review" hidden>
  <div class="fp-sheet"><div id="fp-frame" dir="ltr"><img id="fp-image" draggable="false"><div id="fp-crop-box" hidden></div></div></div>
  <div class="fp-toolbar"><div class="fp-pages" dir="ltr"><button id="fp-previous">‹</button><bdi id="fp-number"></bdi><button id="fp-next">›</button></div><button id="fp-crop"></button></div>
  <div role="group" id="fp-mode"><button data-fp="preserve" aria-pressed="true"></button><button data-fp="replan" aria-pressed="false"></button></div>
  <label for="fp-brief" data-fp="request"></label>
  <textarea id="fp-brief" maxlength="600" dir="auto" rows="3"></textarea>
  <p class="fp-note" data-fp="note"></p>
  <button id="fp-create" class="scene-primary" data-fp="submit"></button>
  <p data-fp="cost" class="fp-cost"></p>
 </div></div>`;
 document.body.append(dialog);
 const $=selector=>dialog.querySelector(selector);
 const review=$('#fp-review'),status=$('.fp-status'),picture=$('#fp-image'),frame=$('#fp-frame'),box=$('#fp-crop-box'),brief=$('#fp-brief'),create=$('#fp-create');
 let ar=false,source=null,page=1,pages=1,layout='preserve',region=null,start=null,selecting=false,controller=null,ticket=0;
 const t=key=>copy[key][ar?1:0];
 function language(lang){
  ar=(lang||document.documentElement.lang).split('-')[0]==='ar';
  dialog.dir=ar?'rtl':'ltr';dialog.lang=ar?'ar':'en';
  button.querySelector('span').textContent=t('open');
  document.querySelector('#plan-intro').textContent=ar?'قسّم، أثّث، وتسوّق القطع.':'Plan, furnish and shop.';
  button.setAttribute('title',t('formats'));input.setAttribute('aria-label',t('choose'));
  dialog.querySelectorAll('[data-fp]').forEach(el=>el.textContent=t(el.dataset.fp));
  for(const key of ['close','next','previous'])$('#fp-'+key).setAttribute('aria-label',t(key));
  $('#fp-mode').setAttribute('aria-label',t('layout'));brief.placeholder=t('example');picture.alt=t('preview');
  $('#fp-crop').textContent=t(selecting||region?'reset':'crop');
 }
 function mode(value){
  layout=value;
  $('#fp-mode').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.fp===layout)));
 }
 function crop(active){
  start=null;region=null;selecting=active;frame.classList.toggle('fp-selecting',active);box.hidden=true;
  $('#fp-crop').textContent=t(active?'reset':'crop');create.disabled=active;
  status.textContent=active?t('drag'):'';
 }
 function coords(e){
  const r=picture.getBoundingClientRect(),clip=f=>Math.max(0,Math.min(1,f));
  return [clip((e.clientX-r.left)/r.width),clip((e.clientY-r.top)/r.height)];
 }
 function draw(e){
  if(!start)return;
  const [x,y]=coords(e);
  const left=Math.min(start[0],x),top=Math.min(start[1],y),w=Math.abs(x-start[0]),h=Math.abs(y-start[1]);
  region={left,top,w,h};box.hidden=false;
  Object.assign(box.style,{left:left*100+'%',top:top*100+'%',width:w*100+'%',height:h*100+'%'});
 }
 frame.onpointerdown=e=>{
  if(!selecting||!e.isPrimary||e.button!==0)return;
  frame.setPointerCapture(e.pointerId);start=coords(e);create.disabled=true;draw(e);
 };
 frame.onpointermove=e=>{if(e.isPrimary)draw(e)};
 frame.onpointerup=e=>{
  if(!start||!e.isPrimary)return;
  draw(e);start=null;
  if(region.w*picture.naturalWidth<140||region.h*picture.naturalHeight<140){
   crop(true);status.textContent=t('missing');return;
  }
  create.disabled=false;status.textContent='';
 };
 frame.onpointercancel=()=>crop(true);
 $('#fp-crop').onclick=()=>crop(!selecting);
 function selectedImage(){
  if(!region)return picture.src;
  const c=document.createElement('canvas'),w=picture.naturalWidth,h=picture.naturalHeight;
  c.width=Math.round(region.w*w);c.height=Math.round(region.h*h);
  c.getContext('2d').drawImage(picture,region.left*w,region.top*h,region.w*w,region.h*h,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',.95);
 }
 async function show(image,total,n,id,kind){
  if(ticket!==id)return;
  picture.src=image;await picture.decode();
  if(ticket!==id)return;
  page=n;pages=total;$('.fp-pages').hidden=total<=1;
  $('#fp-number').textContent=kind==='cad'?t(n===1?'focus':'full'):n+' / '+total;
  $('#fp-previous').disabled=n<=1;$('#fp-next').disabled=n>=total;
  status.textContent='';review.hidden=false;crop(false);
 }
 async function render(n){
  controller?.abort();controller=new AbortController();
  const id=++ticket;
  review.hidden=true;status.textContent=t('busy');
  if(source.size>20*1024*1024){status.textContent=t('size');return;}
  try{
   const file=source,kind=await planKind(file);
   if(id!==ticket)return;
   if(!kind){status.textContent=t('format');return;}
   if(kind!=='drawing'){
    const photo=file.type===kind?file:new File([file],file.name,{type:kind});
    return await show(await normalizeImage(photo),1,1,id);
   }
   const response=await fetch('/api/plan-preview?page='+n,{method:'POST',body:file,headers:{'Content-Type':'application/octet-stream'},signal:controller.signal});
   if(!response.ok)throw Error(response.status===429?'limit':'failed');
   const data=await response.json();
   await show(data.image,data.pages,n,id,data.kind);
  }catch(e){if(id===ticket)status.textContent=t(e.message==='limit'?'limit':'failed')}
 }
 function open(){
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;review.hidden=true;
 }
 function load(file){
  if(!file)return;
  if(!dialog.open){brief.value='';mode('preserve');}
  open();source=file;$('#fp-name').textContent=file.name;render(1);
 }
 function edit(image,request,layout){
  open();source=null;$('#fp-name').textContent=t('preview');brief.value=request;mode(layout||'preserve');
  show(image,1,1,++ticket).catch(()=>status.textContent=t('failed'));
 }
 function clear(){
  ticket++;controller?.abort();controller=null;source=null;picture.removeAttribute('src');
  $('#fp-name').textContent='';brief.value='';review.hidden=true;crop(false);
 }
 button.onclick=$('#fp-replace').onclick=()=>input.click();
 // Accept the selected File directly from the same-origin home page.
 // This also works when the browser does not allow assigning input.files.
 input.addEventListener('findzia:floor-plan',event=>{
  if(event.detail&&typeof event.detail.slice==='function'){event.preventDefault();load(event.detail);}
 });
 input.onchange=()=>{const file=input.files[0];input.value='';load(file);};
 $('#fp-close').onclick=()=>dialog.close();
 dialog.onclose=clear;
 $('#fp-next').onclick=()=>{if(page<pages)render(page+1)};
 $('#fp-previous').onclick=()=>{if(page>1)render(page-1)};
 $('#fp-mode').querySelectorAll('button').forEach(b=>b.onclick=()=>mode(b.dataset.fp));
 create.onclick=()=>{
  if(create.disabled||review.hidden)return;
  const image=selectedImage(),request=brief.value.trim(),selectedLayout=layout;
  dialog.close();submit(image,request,selectedLayout);
 };
 document.addEventListener('spaces:locale',e=>language(e.detail?.language));
 language();button.disabled=false;
 return {load,edit};
}
