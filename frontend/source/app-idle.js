// One inactivity clock for a browsing page, including its active same-origin frame.
// Track activity without allocating a timer on every scroll or pointer move.
window.FindziaIdle=function(onIdle,currentFrame=()=>null){
 const limit=30*60*1000,watched=new WeakSet();
 let last=Date.now(),timer;
 function reset(){last=Date.now()}
 function watch(doc){
  if(!doc||watched.has(doc))return;
  watched.add(doc);
  const record=()=>{if(doc===document||doc===currentFrame()?.contentDocument)reset()};
  for(const type of ['pointerdown','pointermove','keydown','input','scroll','wheel','touchmove','click']){
   doc.addEventListener(type,record,{capture:true,passive:true});
  }
 }
 function check(){
  clearTimeout(timer);
  // Background time counts, but never navigate a hidden tab.
  if(document.hidden)return;
  const remaining=last+limit-Date.now();
  timer=setTimeout(check,remaining>0?remaining:limit);
  if(remaining>0)return;
  reset();
  if(currentFrame()?.contentDocument?.querySelector('dialog[data-offer-preview][open]'))return;
  if(!document.querySelector('dialog[open]:not(#project-layer)'))onIdle();
 }
 watch(document);
 document.addEventListener('visibilitychange',check);
 window.addEventListener('pageshow',check);
 timer=setTimeout(check,limit);
 return {watch,reset};
};
