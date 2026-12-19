(()=>{
'use strict';
const api='https://api.findzia.com/api/listings';
const topics=[
 ['audio','سماعات','Headphones','M4 15v-3a8 8 0 1 1 16 0v3M4 14a2 2 0 0 1 2-2h2v8H6a2 2 0 0 1-2-2zm16 0a2 2 0 0 0-2-2h-2v8h2a2 2 0 0 0 2-2z'],
 ['watch','ساعات','Watches','M7 6l1-4h8l1 4M7 18l1 4h8l1-4M5 10q0-4 4-4h6q4 0 4 4v4q0 4-4 4H9q-4 0-4-4zM12 9v3l2 1'],
 ['perfume','عطور','Perfume','M9 2h6v3H9zM11 5v3h2V5M5 11q0-3 3-3h8q3 0 3 3v8q0 2-2 2H7q-2 0-2-2zM9 12h6v5H9z'],
 ['bag','حقائب','Bags','M5 8h14l2 13H3zM9 10V6a3 3 0 1 1 6 0v4'],
 ['sofa','كنب','Sofas','M5 11V8q0-3 3-3h8q3 0 3 3v3M3 16v-3a2 2 0 1 1 4 0v1h10v-1a2 2 0 1 1 4 0v3q0 2-2 2H5q-2 0-2-2M5 18v2m14-2v2'],
 ['shoes','أحذية','Shoes','M3 17v-6l2-5 5 4 4-2 2 4 5 2v4H4q-1 0-1-1M3 15h18M11 10l-1 2m4-2-1 2'],
 ['coffee','مكائن قهوة','Coffee makers','M5 3h14v5H5zM6 8v13h13M10 8v3m-1 2h8v2a4 4 0 0 1-8 0zM17 13h1a2 2 0 1 1 0 4h-1'],
 ['lighting','إضاءة','Lighting','M8 3h8l4 11H4zM12 14v7m-5 0h10m-1-7v3']
];
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n};
let context,version=0,browse=false,results=[],chosen='';
function show(lang,country){
 const area=$('discover');
 if(!area||context===lang+country)return;
 context=lang+country;version++;browse=false;results=[];chosen='';
 const ar=lang==='ar',heading=node('h2',ar?'اكتشف المنتجات':'Discover products');
 const rail=node('div','','discover-topics'),cards=node('div','','discover-cards'),state=node('div','','discover-state');
 state.setAttribute('role','status');
 area.replaceChildren(heading,rail,state,cards);
 function prefill(value){
  const input=$('app-text');input.value=value;input.focus();input.dispatchEvent(new Event('input'));
 }
 function render(items){
  cards.replaceChildren();state.replaceChildren();
  for(const item of items){
   const price=Number(item.price);
   if(!/^https:\/\//i.test(item.url)||!/^https:\/\//i.test(item.image)||!(price>0)||!Number.isFinite(price)||!/^[A-Z]{3}$/.test(item.currency))continue;
   const a=node('a','');a.href=item.url;a.target='_blank';a.rel='noopener noreferrer';
   const image=new Image();image.loading='lazy';image.alt='';image.referrerPolicy='no-referrer';image.src=item.image;
   const title=node('strong',item.title);title.dir='auto';
   const scope=item.scope==='global'?(ar?'عالمي':'International'):item.scope==='local'?(ar?'محلي':'Local'):'';
   const shop=node('small',item.merchant+(scope?' · '+scope:'')+' ↗');shop.dir='auto';
   const money=new Intl.NumberFormat(lang,{style:'currency',currency:item.currency,minimumFractionDigits:0}).format(price);
   a.append(image,node('bdi',money),title,shop);cards.append(a);
  }
  cards.scrollLeft=0;
 }
 async function load(topic='',label=''){
  const seq=++version;
  if(topic){cards.replaceChildren();state.textContent=ar?'نبحث في المتاجر…':'Checking stores…'}
  try{
   const response=await fetch(api+'/discover?'+new URLSearchParams({country,lang,topic}),{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
   if(!response.ok)throw Error();
   const data=await response.json();
   if(seq!==version)return;
   if(!topic){browse=data.browse;results=data.items}
   render(data.items);
  }catch{if(seq!==version)return;render([])}
  if(topic&&!cards.childElementCount){
   const b=node('button',ar?'ابحث عن «'+label+'» في كل المتاجر':'Search all stores for '+label);
   b.onclick=()=>prefill(label);state.replaceChildren(b);
  }
 }
 for(const [key,arabic,english,path] of topics){
  const label=ar?arabic:english;
  const b=node('button','');
  b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
  b.append(node('span',label));
  b.onclick=()=>{
   if(!browse){prefill(label);return}
   chosen=chosen===key?'':key;
   for(const option of rail.children)option.setAttribute('aria-pressed',String(option===b&&!!chosen));
   if(chosen)void load(key,label);else{version++;render(results)}
  };
  rail.append(b);
 }
 void load();
}
let last='',checked=0,work=0;
function session(){
 try{const s=JSON.parse(sessionStorage.getItem('findzia-account-v1-session'));return s?.expires_at*1000>Date.now()?s.access_token:''}catch{return ''}
}
async function badge(){
 const button=$('open-menu');
 if(!button||document.hidden)return;
 const access=session();
 if(access!==last){button.removeAttribute('data-new-messages');last=access;checked=0}
 if(!access||Date.now()-checked<20000)return;
 checked=Date.now();const seq=++work;
 try{
  const response=await fetch(api+'/chat/unread',{headers:{Authorization:'Bearer '+access},credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)});
  const data=await response.json();
  if(seq===work&&access===session())button.toggleAttribute('data-new-messages',response.ok&&data.unread===true);
 }catch{}
}
window.FindziaDiscover={show,badge};
document.addEventListener('visibilitychange',badge);
window.addEventListener('pageshow',()=>{checked=0;void badge()});
setInterval(badge,30000);
})();
