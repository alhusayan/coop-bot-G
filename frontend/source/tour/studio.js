import {samplePlan,findStart,free,distance,sizes,footprint,canPlace,furnish,blocksSight} from './plan.js';
import {calibrate} from './calibration.js';
const $=id=>document.getElementById(id);
let preference;try{preference=localStorage.getItem('findzia-lang')}catch{}
const ar=(preference||navigator.language).startsWith('ar');
document.documentElement.lang=ar?'ar':'en';document.documentElement.dir=ar?'rtl':'ltr';
const tr=(en,arabic)=>ar?arabic:en;
const words={
 ceiling:tr('Ceiling height (m)','ارتفاع السقف (م)'),heightSetting:tr('Adjust ceiling height','تعديل ارتفاع السقف'),back:tr('Back','رجوع'),whole:tr('Use whole image','استخدم الصورة كاملة'),readDim:tr('Read printed length','اقرأ البُعد المكتوب'),length:tr('Printed length','الطول المكتوب'),unit:tr('Unit','الوحدة'),furnish:tr('Suggest furniture','اقترح أثاثاً'),staging:tr('Preview with suggested furniture','عرض الجولة مع أثاث مقترح'),credits:tr('Visual credits','حقوق الأصول المرئية'),
 title:tr('Floor plan studio','استوديو المخططات'),design:tr('Back to Design','العودة إلى التصميم'),upload:tr('Upload floor plan','ارفع مخططك'),
 measure:tr('Measure distance','قياس مسافة'),tool:tr('Plan tools','أدوات المخطط'),undo:tr('Undo','تراجع'),start:tr('Starting point','نقطة البداية'),wall:tr('Draw wall','ارسم جداراً'),door:tr('Open doorway','أضف فتحة باب'),erase:tr('Remove wall or piece','احذف جداراً أو قطعة'),
 sofa:tr('Sofa','كنبة'),bed:tr('Bed','سرير'),table:tr('Coffee table','طاولة قهوة'),
 preview:tr('Sample apartment','شقة تجريبية'),mine:tr('Your floor plan','مخططك'),walk:tr('Enter walkthrough','ادخل الجولة'),map:tr('View floor plan','عرض المخطط')
};
const hints={
 measure:tr('Tap two points to measure the distance.','اضغط على نقطتين لقياس المسافة بينهما.'),
 start:tr('Tap the plan to set your starting point.','اضغط على المخطط لاختيار نقطة بداية الجولة.'),
 wall:tr('Tap the two ends of the wall.','اضغط على طرفي الجدار لرسمه.'),
 door:tr('Tap a wall where the door should open.','اضغط على الجدار في مكان فتحة الباب.'),
 erase:tr('Tap the wall or piece you want to remove.','اضغط على الجدار أو القطعة التي تريد حذفها.'),
 item:tr('Tap an open space to place the piece.','اضغط على مساحة خالية لوضع القطعة.'),
 walking:tr('Drag to look around. Use the arrows to move. Tap furniture to shop.','اسحب لتلتفت، واستخدم الأسهم للحركة. اضغط على قطعة أثاث للبحث عنها.')
};
document.title=words.title+' · Findzia';
document.querySelectorAll('[data-t]').forEach(e=>e.textContent=words[e.dataset.t]);
for(const key of ['start','measure','wall','door','sofa','bed','table','erase'])$('tool').add(new Option(words[key],key));
for(const b of document.querySelectorAll('[data-motion]')){
 const labels={forward:tr('Move forward','تقدّم'),back:tr('Move back','ارجع للخلف'),left:tr('Turn left','التفت يساراً'),right:tr('Turn right','التفت يميناً')};
 b.setAttribute('aria-label',labels[b.dataset.motion]);
}
const map=$('map'),view=$('view'),ctx=map.getContext('2d');
map.setAttribute('aria-label',words.map);view.setAttribute('aria-label',words.walk);
let plan=samplePlan(),photo=null,walking=false,scene,selected=0,camera,anchor=null,frame=0,previous=0,loadId=0;
let dismissSetup=null, measureEnd=null, entering=false;
let transform={x:0,y:0,s:1};const changes=[],motions=new Map();
const note=text=>{$('hint').textContent=text};
function drawMap(){
 if(walking||map.clientWidth===0)return;
 const w=map.clientWidth,h=map.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
 map.width=Math.round(w*dpr);map.height=Math.round(h*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
 const s=Math.min((w-32)/plan.w,(h-32)/plan.h),x=(w-s*plan.w)/2,y=(h-s*plan.h)/2;
 transform={x,y,s};ctx.translate(x,y);ctx.scale(s,s);ctx.fillStyle='#fffdf5';ctx.fillRect(0,0,plan.w,plan.h);
 if(photo){ctx.globalAlpha=.53;ctx.drawImage(photo,0,0,plan.w,plan.h);ctx.globalAlpha=1}
 ctx.lineCap='round';ctx.strokeStyle='#313f35';ctx.lineWidth=.095;ctx.beginPath();
 for(const [a,b,c,d] of plan.walls){ctx.moveTo(a,b);ctx.lineTo(c,d)}ctx.stroke();
 for(const item of plan.items){
  ctx.save();ctx.translate(item.x,item.z);ctx.rotate(-(item.angle||0));
  const [a,b]=sizes[item.kind],left=-a/2,top=-b/2;
  ctx.fillStyle={bed:'#d8c9ad',sofa:'#a7b8a3',table:'#bb9979'}[item.kind];ctx.strokeStyle='#647366';ctx.lineWidth=.025;
  ctx.beginPath();ctx.roundRect(left,top,a,b,.09);ctx.fill();ctx.stroke();
  if(item.kind==='bed'){ctx.fillStyle='#f6f1e7';for(const n of [.09,.84])ctx.fillRect(left+n,top+.1,.64,.36)}
  if(item.kind==='sofa'){ctx.strokeRect(left+.14,top+.16,a-.28,b-.26);ctx.beginPath();ctx.moveTo(0,top+.16);ctx.lineTo(0,top+b-.1);ctx.stroke()}
  ctx.restore();
 }
 if(plan.start){ctx.fillStyle='#bc652f';ctx.strokeStyle='white';ctx.lineWidth=.045;ctx.beginPath();ctx.arc(...plan.start,.15,0,Math.PI*2);ctx.fill();ctx.stroke()}
 if(anchor&&measureEnd){ctx.strokeStyle='#ac4f2d';ctx.lineWidth=.045;ctx.beginPath();ctx.moveTo(...anchor);ctx.lineTo(...measureEnd);ctx.stroke()}
 if(anchor){ctx.fillStyle='#bc652f';ctx.beginPath();ctx.arc(...anchor,.1,0,7);ctx.fill()}
}
function refresh(){
 $('name').textContent=plan.sample?words.preview:words.mine;$('swap').textContent=walking?words.map:words.walk;
 $('swap').disabled=!walking&&(!plan.walls.length||!plan.start);
 $('furnish').hidden=walking||plan.sample||!plan.walls.length||plan.items.length>0;
 $('undo').disabled=!changes.length;drawMap();
}
function remember(){changes.push(structuredClone(plan));if(changes.length>32)changes.shift()}
function nearestWall(x,z){
 let index=-1,best=.38;plan.walls.forEach((wall,i)=>{const d=distance(x,z,wall);if(d<best){index=i;best=d}});return index;
}
map.addEventListener('click',e=>{
 const rect=map.getBoundingClientRect(),x=(e.clientX-rect.left-transform.x)/transform.s,z=(e.clientY-rect.top-transform.y)/transform.s;
 if(x<0||z<0||x>plan.w||z>plan.h)return;
 const tool=$('tool').value,wall=nearestWall(x,z);
 if(tool==='measure'){if(!anchor||measureEnd){anchor=[x,z];measureEnd=null;note(hints.measure)}else{measureEnd=[x,z];note(Math.hypot(x-anchor[0],z-anchor[1]).toLocaleString(ar?'ar':'en',{maximumFractionDigits:2})+tr(' m',' م'))}drawMap();return}
 if(tool==='start'){if(!free(plan,x,z))return note(tr('Choose clear floor space.','اختر مساحة أرضية خالية.'));remember();plan.start=[x,z]}
 if(tool==='wall'){
  if(!anchor){anchor=[x,z];drawMap();return}
  if(Math.hypot(x-anchor[0],z-anchor[1])<.2)return;
  remember();plan.walls.push([...anchor,x,z]);anchor=null;
 }
 if(tool==='door'||tool==='erase'){
  const itemIndex=plan.items.findIndex(i=>Math.abs(x-i.x)<footprint(i)[0]/2&&Math.abs(z-i.z)<footprint(i)[1]/2);
  if(tool==='erase'&&itemIndex>=0){remember();plan.items.splice(itemIndex,1)}
  else if(wall>=0){
   remember();const [a,b,c,d]=plan.walls.splice(wall,1)[0];
   if(tool==='door'){
    const len=Math.hypot(c-a,d-b),u=(c-a)/len,v=(d-b)/len,t=(x-a)*u+(z-b)*v;
    if(t-.48>.1)plan.walls.push([a,b,a+u*(t-.48),b+v*(t-.48)]);
    if(t+.48<len-.1)plan.walls.push([a+u*(t+.48),b+v*(t+.48),c,d]);
   }
  }else return;
 }
 if(sizes[tool]){
  if(plan.items.length>=100||!canPlace(plan,tool,x,z))return note(tr('Choose more open space for this piece.','اختر مساحة أوسع لهذه القطعة.'));
  remember();plan.items.push({kind:tool,x,z});
 }
 if(!plan.start||!free(plan,...plan.start))plan.start=findStart(plan);
 refresh();note(hints[tool]||hints.item);
});
$('tool').onchange=()=>{anchor=null;measureEnd=null;drawMap();note(hints[$('tool').value]||hints.item)};
$('undo').onclick=()=>{if(changes.length){plan=changes.pop();anchor=null;measureEnd=null;refresh();note(hints[$('tool').value]||hints.item)}};
$('file').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 const generation=++loadId;
 if(file.size>16*1024*1024)return note(tr('Choose an image under 16 MB.','اختر صورة أصغر من ١٦ ميغابايت.'));
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();if(generation!==loadId)return;
  dismissSetup?.();if(walking)leave();$('workspace').hidden=true;
  dismissSetup=calibrate(image,{tr,cancel(){dismissSetup=null;$('workspace').hidden=false;refresh()},
   done(next,thumb){
    dismissSetup=null;$('workspace').hidden=false;plan=next;photo=thumb;anchor=measureEnd=null;changes.length=0;if(next.suggestFurniture&&next.walls.length){remember();furnish(next)}$('tool').value=next.walls.length?'start':'wall';refresh();
    note(tr('Scale confirmed','تم تأكيد المقياس')+' · '+plan.reference.length+' '+plan.reference.unit+' · '+(next.walls.length?(next.items.length?tr('Review traced walls and suggested furniture.','راجع الجدران والأثاث المقترح.'):tr('Review the traced walls.','راجع الجدران التي تم تتبّعها.')):tr('Trace the walls to begin.','ارسم الجدران للبدء.')));
   }});

 }catch{if(generation===loadId)note(tr('Choose a readable PNG, JPEG or WebP floor plan.','اختر مخططاً واضحاً بصيغة PNG أو JPEG أو WebP.'))}
 finally{URL.revokeObjectURL(url)}
};
$('furnish').onclick=()=>{remember();furnish(plan);refresh();note(plan.items.length?tr('Suggested furniture added.','أُضيف الأثاث المقترح.'):tr('Place pieces manually in clear space.','ضع القطع يدوياً في مساحة خالية.'))};
function showMode(){
 map.hidden=walking;view.hidden=!walking;$('editor').hidden=walking;$('pad').hidden=!walking;$('shop').hidden=true;refresh();
}
function leave(){walking=false;motions.clear();cancelAnimationFrame(frame);frame=0;showMode();note(hints.start)}
async function enter(){
 if(entering)return;
 entering=true;const generation=loadId;$('swap').disabled=true;note(tr('Preparing the room…','جارٍ تجهيز الجولة…'));
 try{const {renderer}=await import('./view.js');if(generation!==loadId)return;
  scene??=renderer(view);await scene.setPlan(plan);if(generation!==loadId)return;
 }catch{return note(tr('This browser could not start 3D graphics. You can still edit the plan here.','تعذّر تشغيل العرض الثلاثي في هذا المتصفح. يمكنك متابعة تعديل المخطط هنا.'))}finally{entering=false;refresh()}
 const [x,z]=plan.start;
 let aim=plan.items.filter(i=>!plan.walls.some(w=>blocksSight(x,z,i.x,i.z,w))).slice().sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];
 aim=plan.items.find(i=>i.kind==='sofa'&&!plan.walls.some(w=>blocksSight(x,z,i.x,i.z,w)))||aim;
 camera={x,z,yaw:aim?Math.atan2(aim.z-z,aim.x-x):Math.atan2(plan.h/2-z,plan.w/2-x),pitch:-.22};
 walking=true;selected=0;showMode();view.focus({preventScroll:true});scene.draw(camera);note(hints.walking);
}
$('swap').onclick=()=>walking?leave():enter();
function step(dt){
 const active=new Set(motions.values()),diff=(a,b)=>Number(active.has(a))-Number(active.has(b));
 camera.yaw+=diff('right','left')*dt*1.7;
 const move=diff('forward','back')*dt*2.35,nx=camera.x+Math.cos(camera.yaw)*move,nz=camera.z+Math.sin(camera.yaw)*move;
 if(free(plan,nx,camera.z))camera.x=nx;if(free(plan,camera.x,nz))camera.z=nz;
 scene.draw(camera,selected);
}
function animate(time){frame=0;if(!walking||!motions.size)return;step(Math.min(.05,(time-previous)/1000));previous=time;frame=requestAnimationFrame(animate)}
function motion(id,value){motions.set(id,value);if(!frame){previous=performance.now();frame=requestAnimationFrame(animate)}}
for(const b of document.querySelectorAll('[data-motion]')){
 b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);motion(e.pointerId,b.dataset.motion)};
 b.onlostpointercapture=b.onpointercancel=b.onpointerup=e=>motions.delete(e.pointerId);
 b.onclick=e=>{if(e.detail===0){motion('single',b.dataset.motion);step(.14);motions.delete('single')}};
}
const keys={ArrowUp:'forward',ArrowDown:'back',ArrowLeft:'left',ArrowRight:'right',w:'forward',s:'back',a:'left',d:'right'};
addEventListener('keydown',e=>{if(!walking)return;if(e.key==='Escape'){leave();$('swap').focus();return}if(keys[e.key]){e.preventDefault();motion(e.key,keys[e.key])}});
addEventListener('keyup',e=>motions.delete(e.key));addEventListener('blur',()=>motions.clear());
document.addEventListener('visibilitychange',()=>{if(document.hidden)motions.clear()});
let drag;
view.onpointerdown=e=>{if(!e.isPrimary)return;view.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,yaw:camera.yaw,pitch:camera.pitch,moved:false}};
view.onpointermove=e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>4)drag.moved=true;
 camera.yaw=drag.yaw-dx*.006;camera.pitch=Math.max(-1,Math.min(.85,drag.pitch+dy*.005));scene.draw(camera,selected)};
view.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;if(!drag.moved){
 selected=scene.hit(camera,e.clientX,e.clientY);const item=plan.items[selected-1];$('shop').hidden=!item;
 if(item){$('shop').textContent=tr('Shop · ','ابحث عن ')+words[item.kind];$('shop').href='/?project=shop&q='+encodeURIComponent(words[item.kind])}
 scene.draw(camera,selected);
 }drag=null};
view.onpointercancel=view.onlostpointercapture=()=>{drag=null};
view.addEventListener('webglcontextlost',e=>{e.preventDefault();scene=null;leave();note(tr('3D view interrupted. Your plan is still here.','توقف العرض الثلاثي. مخططك ما زال هنا.'))});
new ResizeObserver(()=>{if(walking)scene.draw(camera,selected);else drawMap()}).observe($('stage'));
refresh();note(tr('Explore the sample or upload a clear, top-down floor plan.','استكشف الشقة التجريبية أو ارفع صورة واضحة لمخططك من الأعلى.'));
