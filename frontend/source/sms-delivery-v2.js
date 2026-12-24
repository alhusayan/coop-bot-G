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
if(location.pathname==='/sms/verify'){
 window.findziaSMS=(config,phone,language)=>sendFirebase(config,phone,language);
}
