// File chooser and review are separate from the paid design request.
const copy={
 open:['Upload a floor plan','ارفع مخطط'], title:['Your floor plan','مخططك'], close:['Close','إغلاق'],
 replace:['Change file','تغيير الملف'], busy:['Loading your plan…','نحمّل المخطط…'],zoom:['Opening the drawing…','نفتح اللوحة…'],read:['Preparing the preview…','نجهّز المعاينة…'],
 format:['Choose a DWG, DXF, PDF or a plan image.','اختر ملف DWG أو DXF أو PDF أو صورة للمخطط.'],
 failed:['Couldn’t read the plan. Try a PDF or a clear image.','ما قدرنا نقرأ المخطط. جرّب PDF أو صورة واضحة.'],
 size:['Choose a file under 20 MB.','اختر ملف حجمه أقل من ٢٠ ميغا.'],
 limit:['Too many previews. Try again later.','محاولات كثيرة. جرّب بعدين.'],
 next:['Next page','الصفحة التالية'], previous:['Previous page','الصفحة السابقة'],
 crop:['Select area','حدّد جزء'], reset:['Whole plan','المخطط كامل'], drag:['Drag over one floor or area','اسحب على الدور أو الجزء المطلوب'],
 preview:['Plan preview','معاينة المخطط'], layout:['Layout','التقسيم'], preserve:['Keep layout','نفس التقسيم'], replan:['New layout','تقسيم جديد'],
 request:['Tell us about your space','شلون تبي المكان؟'],
 example:['Tell us what you have in mind…','قول لنا شنو بخاطرك…'],
 sheets:['Which drawing should we use?','أي لوحة نشتغل عليها؟'],sheet:['Drawing','لوحة'],
 other:['Change drawing','تغيير اللوحة'],whole:['Use full drawing','استخدم الرسم كامل'],
 send:['Send','إرسال'],pending:['Reading your message…','نراجع طلبك…'],
 offline:['Couldn’t reply. Your message is still here.','ما قدرنا نرد الحين. كلامك محفوظ هني.'],
 long:['Edit your brief to make room for more details.','اختصر الطلب شوي عشان تضيف تفاصيل.'],
 edit:['Edit brief','تعديل الطلب'],more:['Add a detail or ask a question…','أضف تعديل أو اسألنا…'],
 old:['For more detail, choose the original drawing file.','لدقّة أعلى اختَر الملف الأصلي.'],
 submit:['Design & furnish','صمّم وأثّث'], cost:['3 designs · 3 credits','٣ تصاميم · ٣ أرصدة'],
 note:['Concept only. Get professional review before building.','تصوّر مبدئي يحتاج مراجعة مختص قبل التنفيذ.'],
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
  <section id="fp-pick" hidden><h3 data-fp="sheets"></h3><div id="fp-sheets" dir="ltr"></div>
   <button id="fp-whole" data-fp="whole"></button></section>
  <div class="fp-sheet"><div id="fp-frame" dir="ltr"><img id="fp-image" draggable="false"><div id="fp-crop-box" hidden></div></div></div>
  <div class="fp-toolbar"><div class="fp-pages" dir="ltr"><button id="fp-previous">‹</button><bdi id="fp-number"></bdi><button id="fp-next">›</button></div><button id="fp-other" hidden data-fp="other"></button><button id="fp-crop"></button></div>
  <div class="fp-heading"><label for="fp-brief" data-fp="request"></label><button id="fp-edit" hidden data-fp="edit"></button></div>
  <div id="fp-chat" role="log" aria-live="polite"></div>
  <div id="fp-compose"><textarea id="fp-brief" maxlength="8000" dir="auto" rows="2"></textarea>
   <button id="fp-send" disabled><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20V4M5 11l7-7 7 7"/></svg></button></div>
  <div id="fp-feedback" role="status"></div>
  <p class="fp-note" data-fp="note"></p>
  <button id="fp-create" class="scene-primary" data-fp="submit"></button>
  <p data-fp="cost" class="fp-cost"></p>
 </div></div>`;
 document.body.append(dialog);
 const $=selector=>dialog.querySelector(selector);
 const review=$('#fp-review'),status=$('.fp-status'),picture=$('#fp-image'),frame=$('#fp-frame'),box=$('#fp-crop-box'),brief=$('#fp-brief'),create=$('#fp-create');
 let ar=false,source=null,page=1,pages=1,overview='',panels=[],picking=false,region=null,start=null,selecting=false,controller=null,ticket=0;
 const t=key=>copy[key][ar?1:0];
 function language(lang){
  ar=(lang||document.documentElement.lang).split('-')[0]==='ar';
  dialog.dir=ar?'rtl':'ltr';dialog.lang=ar?'ar':'en';
  button.querySelector('span').textContent=t('open');
  document.querySelector('#plan-intro').textContent=ar?'قسّم، أثّث، وتسوّق القطع.':'Plan, furnish and shop.';
  button.setAttribute('title',t('formats'));input.setAttribute('aria-label',t('choose'));
  dialog.querySelectorAll('[data-fp]').forEach(el=>el.textContent=t(el.dataset.fp));
  for(const key of ['close','next','previous'])$('#fp-'+key).setAttribute('aria-label',t(key));
  $('#fp-send').setAttribute('aria-label',t('send'));brief.placeholder=t('example');picture.alt=t('preview');
  $('#fp-crop').textContent=t(selecting||region?'reset':'crop');
 }
 const chat=$('#fp-chat'),send=$('#fp-send'),feedback=$('#fp-feedback'),editBrief=$('#fp-edit');
 let turns=[],talk=null,drawing=false,fileKind=null,zoomed=false;
 function sample(img,r,max){
  const {left,top,w,h}=r||{left:0,top:0,w:1,h:1};
  const W=img.naturalWidth,H=img.naturalHeight,scale=Math.min(1,max/Math.max(w*W,h*H));
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(w*W*scale));c.height=Math.max(1,Math.round(h*H*scale));
  c.getContext('2d').drawImage(img,left*W,top*H,w*W,h*H,0,0,c.width,c.height);
  return c;
 }
 function transcript(){
  if(!turns.length)return brief.value.trim();
  const lines=turns.map(m=>(m.me?'Client: ':'Office: ')+m.text);
  if(brief.value.trim())lines.push('Client: '+brief.value.trim());
  return lines.join('\n');
 }
 function sync(){
  const full=transcript().length>8000;
  send.disabled=!!talk||!brief.value.trim()||full||!!start;
  create.disabled=!!talk||picking||!!start||(selecting&&!region)||full;
  create.hidden=picking;$('.fp-cost').hidden=picking;$('.fp-note').hidden=picking;
  brief.placeholder=t(turns.length?'more':'example');
  editBrief.hidden=!turns.length;editBrief.disabled=!!talk;
  if(full)feedback.textContent=t('long');
  else if(feedback.textContent===t('long'))feedback.textContent='';
 }
 function cancelChat(){talk?.abort();talk=null;feedback.textContent='';sync();}
 function resetChat(){turns=[];chat.replaceChildren();brief.value='';cancelChat();}
 function bubble(text,me){
  turns.push({text,me});
  const p=document.createElement('p');p.dir='auto';p.textContent=text;p.className=me?'fp-client':'fp-office';
  chat.append(p);chat.scrollTop=chat.scrollHeight;
 }
 brief.oninput=sync;
 editBrief.onclick=()=>{
  const text=transcript();resetChat();brief.value=text;sync();brief.focus();
 };
 send.onclick=async()=>{
  if(send.disabled)return;
  const message=brief.value.trim(),request=transcript();
  const task=talk=new AbortController();
  feedback.textContent=t('pending');sync();
  const timer=setTimeout(()=>task.abort(),35000);
  try{
   const image=picking?undefined:sample(picture,region,1080).toDataURL('image/jpeg',.9);
   const res=await fetch('/api/plan-preview?brief=1',{method:'POST',signal:task.signal,
    headers:{'Content-Type':'application/json'},body:JSON.stringify({image,request,language:dialog.lang})});
   if(!res.ok)throw Error(res.status===429?'limit':'failed');
   const {reply}=await res.json();
   if(task!==talk)return;
   if(!reply)throw Error('failed');
   if(brief.value.trim()===message)brief.value='';
   bubble(message,true);bubble(reply,false);feedback.textContent='';
   brief.scrollIntoView({block:'nearest'});
  }catch(e){if(task===talk)feedback.textContent=t(e.message==='limit'?'limit':'offline');}
  finally{clearTimeout(timer);if(task===talk){talk=null;sync();}}
 };
 function crop(active){
  start=null;region=null;selecting=active;frame.classList.toggle('fp-selecting',active);box.hidden=true;
  $('#fp-crop').textContent=t(active?'reset':'crop');sync();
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
  if(region.w*picture.naturalWidth<45||region.h*picture.naturalHeight<45||region.w<.015||region.h<.015){
   crop(true);status.textContent=t('missing');return;
  }
  sync();status.textContent='';if(source&&drawing&&!zoomed)render(page,region);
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
 async function show(image,total,n,id,kind,zoom=false){
  if(ticket!==id)return;
  picture.src=image;await picture.decode();
  if(ticket!==id)return;
  // A secondary CAD viewport includes distant construction marks. At phone
  // scale this can look completely white. Navigate the focused sheets instead.
  if(kind==='cad')total=1;
  page=n;pages=total;$('.fp-pages').hidden=total<=1;
  $('#fp-number').textContent=kind==='cad'?t(n===1?'focus':'full'):n+' / '+total;
  $('#fp-previous').disabled=n<=1;$('#fp-next').disabled=n>=total;
  if(!zoom){
   overview=image;
   const canvas=sample(picture,null,2550),ctx=canvas.getContext('2d');
   panels=sheetAreas(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
   const grid=$('#fp-sheets');grid.replaceChildren();
   panels.forEach((r,i)=>{
    const btn=document.createElement('button'),thumb=sample(picture,r,340);
    btn.append(thumb,String(i+1));btn.setAttribute('aria-label',t('sheet')+' '+(i+1));
    btn.onclick=()=>zoomTo(r);grid.append(btn);
   });
  }
  zoomed=zoom;picking=!zoom&&panels.length>0;
  $('#fp-pick').hidden=!picking;$('.fp-sheet').hidden=picking;
  $('#fp-other').hidden=!zoom;$('#fp-crop').hidden=picking;
  status.textContent='';review.hidden=false;crop(false);
  if(!source&&picking)status.textContent=t('old');
  dialog.scrollTop=0;
 }
 async function zoomTo(r){
  if(source&&drawing)return render(page,r);
  if(!picture.complete)return;
  const image=sample(picture,r,2500).toDataURL('image/jpeg',.96);
  await show(image,pages,page,++ticket,null,true);
 }
 $('#fp-whole').onclick=()=>show(overview,pages,page,++ticket,fileKind,true);
 $('#fp-other').onclick=()=>{cancelChat();show(overview,pages,page,++ticket,fileKind);};
 async function render(n,r=null){
  cancelChat();
  controller?.abort();controller=new AbortController();
  const id=++ticket;
  review.hidden=true;dialog.scrollTop=0;status.classList.add('fp-loading');status.textContent=t(r?'zoom':'busy');
  try{
  if(source.size>20*1024*1024){status.textContent=t('size');return;}
  try{
   const file=source,kind=await planKind(file);
   if(id!==ticket)return;
   if(!kind){status.textContent=t('format');return;}
   drawing=kind==='drawing';if(!drawing){
    const photo=file.type===kind?file:new File([file],file.name,{type:kind});
    return await show(await normalizeImage(photo),1,1,id);
   }
   const area=r?'&area='+[r.left,r.top,r.w,r.h].map(x=>x.toFixed(8)).join(','):'';
   const response=await fetch('/api/plan-preview?page='+n+area,{method:'POST',body:file,headers:{'Content-Type':'application/octet-stream'},signal:controller.signal});
   if(!response.ok)throw Error(response.status===429?'limit':'failed');
   if(id===ticket)status.textContent=t('read');
   const data=await response.json();
   if(id!==ticket)return;fileKind=data.kind;await show(data.image,data.pages,n,id,data.kind,!!r);
  }catch(e){
   if(id!==ticket)return;
   if(r&&overview)await show(overview,pages,page,id,fileKind);
   status.textContent=t(e.message==='limit'?'limit':'failed');
  }
  }finally{if(id===ticket)status.classList.remove('fp-loading');}
 }
 function open(){
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;review.hidden=true;
 }
 function load(file){
  if(!file)return;
  if(!dialog.open)resetChat();
  open();source=file;$('#fp-name').textContent=file.name;render(1);
 }
 function edit(image,request,layout){
  open();source=null;drawing=false;fileKind=null;$('#fp-name').textContent=t('preview');resetChat();brief.value=request;sync();
  const id=++ticket;status.classList.add('fp-loading');status.textContent=t('read');
  show(image,1,1,id).catch(()=>{if(id===ticket)status.textContent=t('failed')}).finally(()=>{if(id===ticket)status.classList.remove('fp-loading')});
 }
 function clear(){
  status.classList.remove('fp-loading');ticket++;controller?.abort();controller=null;source=null;picture.removeAttribute('src');
  $('#fp-name').textContent='';overview='';panels=[];picking=false;$('#fp-sheets').replaceChildren();resetChat();review.hidden=true;crop(false);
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
 create.onclick=()=>{
  if(create.disabled||review.hidden||picking)return;
  const image=selectedImage(),request=transcript();
  if(request.length>8000){feedback.textContent=t('long');return;}
  dialog.close();submit(image,request,'auto');
 };
 document.addEventListener('spaces:locale',e=>language(e.detail?.language));
 language();button.disabled=false;
 return {load,edit};
}
// Locate repeated sheet borders in a horizontal or vertical plot strip.
// Coordinates include preview margins, matching the native reader's viewport.
export function sheetAreas(data,width,height){
 const vertical=height>width,n=vertical?height:width,m=vertical?width:height;
 const ink=new Uint32Array(n),rows=new Uint32Array(m);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const k=(y*width+x)*4;
  if(data[k+3]>80&&data[k]+data[k+1]+data[k+2]<660){ink[vertical?y:x]++;rows[vertical?x:y]++;}
 }
 const lo=ink.findIndex(v=>v>1),hi=ink.findLastIndex(v=>v>1)+1;
 const a=rows.findIndex(v=>v>1),b=rows.findLastIndex(v=>v>1)+1,h=b-a,w=hi-lo;
 if(h<12||w<3.15*h)return [];
 const marks=[lo];
 for(let i=lo+1;i<hi;i++){
  if(ink[i]<h*.9||hi-i<=.65*h)continue;
  if(i-marks.at(-1)>.28*h)marks.push(i);
  else if(marks.length>1)marks[marks.length-1]=i;
 }
 // Discard title-block dividers. A sheet should cover at least 0.8 of its height.
 let edges=[lo];
 for(const x of marks.slice(1))if(x-edges.at(-1)>.82*h&&hi-x>.82*h)edges.push(x);
 edges.push(hi);
 let overlap=.035;
 if(edges.length<3||edges.some((x,i)=>i&&x-edges[i-1]>3*h)){
  // Use inter-sheet whitespace where no border was plotted.
  edges=[lo];
  for(let i=lo;i<hi;i++){
   if(ink[i])continue;
   const start=i;while(i<hi&&!ink[i])i++;
   const x=(start+i)/2;
   if(i-start>.035*h&&x-edges.at(-1)>.82*h&&hi-x>.82*h)edges.push(x);
  }
  edges.push(hi);
  if(edges.length<3||edges.some((x,i)=>i&&x-edges[i-1]>3*h)){
   const count=Math.min(20,Math.round(w/(2.1*h)));
   edges=Array.from({length:count+1},(_,i)=>lo+i*w/count);overlap=.2;
  }
 }
 if(edges.length>31)return [];
 return edges.slice(1).map((end,i)=>{
  const x=Math.max(0,edges[i]-overlap*h)/n,u=Math.min(n,end+overlap*h)/n;
  const y=Math.max(0,a-.045*h)/m,v=Math.min(m,b+.045*h)/m;
  return vertical?{left:y,top:x,w:v-y,h:u-x}:{left:x,top:y,w:u-x,h:v-y};
 });
}
