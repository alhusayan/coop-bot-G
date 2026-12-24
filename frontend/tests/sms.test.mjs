import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location={pathname:'/sell'};
const {sendFirebase}=await import('../source/sms-delivery-v2.js');
const dispatch=async(code)=>sendFirebase({},'sample','ar',()=>true,async()=>({
 verifyPhoneNumber:async()=>{if(code)throw {code};return 'reference'}
}));
test('dispatch once and distinguish pre-send failures from ambiguous sends',async()=>{
 assert.deepEqual(await dispatch(),{verification_id:'reference'});
 assert.equal((await sendFirebase({},'x','ar',()=>true,async()=>{throw Error()})).failure,'sdk-unavailable');
 for(const [code,expected] of Object.entries({'network-request-failed':'otp_network','internal-error':'otp_captcha',
   'captcha-check-failed':'otp_captcha','quota-exceeded':'otp_limit','too-many-requests':'otp_limit',
   'invalid-phone-number':'otp_mobile','sms-region-not-allowed':'otp_route','operation-not-allowed':'service-disabled'})){
  assert.equal((await dispatch('auth/'+code)).failure,expected);
 }
});
