// No Firebase identity or phone number is persisted on the device.
let loader;
async function prepare(config, language) {
 if(config?.projectId!=='findzia'||!config.apiKey)throw new Error('configuration');
 if(!loader)loader=Promise.all([
  import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
  import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')
 ]).then(([app,sdk])=>{
  const auth=sdk.initializeAuth(app.initializeApp(config,'FindziaSMS'),{persistence:sdk.inMemoryPersistence});
  return {auth,sdk};
 });
 const {auth,sdk}=await loader;
 auth.languageCode=language||'en';
 await sdk.initializeRecaptchaConfig(auth);
 return new sdk.PhoneAuthProvider(auth);
}
async function within(task,delay) {
 let timer;
 try{
  return await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('timeout')),delay)})]);
 }finally{clearTimeout(timer);}
}
function failure(error,beforeSend){
 switch(error?.code){
  case 'auth/too-many-requests':case 'auth/quota-exceeded':return 'otp_limit';
  case 'auth/invalid-phone-number':case 'auth/missing-phone-number':return 'otp_mobile';
  case 'auth/sms-region-not-allowed':return 'otp_route';
  case 'auth/operation-not-allowed':case 'auth/billing-not-enabled':return 'service-disabled';
  case 'auth/invalid-api-key':case 'auth/app-not-authorized':case 'auth/recaptcha-not-enabled':return 'service-configuration';
  case 'auth/network-request-failed':return beforeSend?'sdk-unavailable':'otp_network';
  default:
   if(error?.code?.startsWith('auth/'))return 'otp_captcha';
   return beforeSend?'sdk-unavailable':'otp_network';
 }
}
export async function sendFirebase(config,phone,language,active=()=>true,prepareSDK=prepare){
 let provider;
 try{provider=await within(prepareSDK(config,language),12000);}
 catch(e){return {failure:failure(e,true)};}
 if(!active())return {failure:'cancelled'};
 // Once dispatch has started, a timeout can also mean Google accepted the SMS.
 try{
  const id=await within(provider.verifyPhoneNumber(phone),30000);
  return id?{verification_id:id}:{failure:'otp_network'};
 }catch(e){return {failure:failure(e,false)};}
}
export async function deliverToApp(fragment,post,send=sendFirebase){
 const [ticket,state,language,extra]=fragment.split('.');
 if(!/^[a-f0-9]{64}$/.test(ticket)||!/^[A-Za-z0-9_-]{43}$/.test(state)||
    !['ar','en'].includes(language)||extra!==undefined)return null;
 let result='otp_network';
 try{
  const start=await post('start',{ticket});
  const attempt=await send(start.firebase,start.phone,language);
  const finish=await post('finish',{ticket:start.ticket,language,...attempt});
  if(finish.sent===true)result='sent';
 }catch(e){
  if(/^otp_(captcha|limit|expired|route|mobile|unavailable)$/.test(e?.detail))result=e.detail;
 }
 return 'findzia-ios://sms/complete?'+new URLSearchParams({state,result});
}
async function appFlow(){
 const fragment=location.hash.slice(1);
 history.replaceState(null,'','/sms/verify');
 const status=document.getElementById('sms-status'),link=document.getElementById('sms-return');
 const ar=fragment.endsWith('.ar');
 if(ar){
  document.documentElement.lang='ar';
  document.documentElement.dir='rtl';
  link.textContent='العودة إلى فايندزيا';
 }
 status.textContent=ar?'جارٍ طلب رمز التحقق…':'Requesting your code…';
 const callback=await deliverToApp(fragment,async(step,data)=>{
  const response=await fetch('https://api.findzia.com/api/listings/phone/ios/'+step,{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),
   credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)
  });
  const result=await response.json();
  if(!response.ok)throw result;
  return result;
 });
 status.removeAttribute('aria-busy');
 if(!callback){
  status.textContent=ar?'اطلب الرمز من التطبيق.':'Request your code from the Findzia app.';
  return;
 }
 if(new URL(callback).searchParams.get('result')==='sent'){
  status.classList.add('sent');
  status.textContent=ar?'تم إرسال الرمز':'Code sent';
 }else status.textContent=ar?'تابع في تطبيق فايندزيا.':'Continue in the Findzia app.';
 link.href=callback;link.hidden=false;
 location.replace(callback);
}
if(location.pathname==='/sms/verify')void appFlow();
