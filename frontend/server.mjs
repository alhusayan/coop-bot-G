// Dedicated static storefront. Never install this server in the existing API service.
import http from 'node:http';
import https from 'node:https';
import {isSpacePath,proxySpace} from './spaces-proxy.mjs';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync, constants as zlibConstants } from 'node:zlib';

const base = resolve(dirname(fileURLToPath(import.meta.url)), 'public');
const manifest = JSON.parse(readFileSync(resolve(base, 'release.json'), 'utf8'));
const association = '/.well-known/apple-developer-merchantid-domain-association';
const routes = new Map();
const csp = "default-src 'self'; script-src 'self' 'unsafe-inline' https://*.myfatoorah.com https://cdn.paddle.com https://www.googletagmanager.com https://www.googleadservices.com https://www.google.com https://googleads.g.doubleclick.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' https://*.google-analytics.com https://analytics.google.com https://api.findzia.com https://*.myfatoorah.com https://*.paddle.com https://www.googletagmanager.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://pagead2.googlesyndication.com https://www.google.com https://www.google.com.kw https://www.google.com.sa https://ad.doubleclick.net; img-src 'self' https: data: blob:; frame-src 'self' https://*.myfatoorah.com https://*.paddle.com https://www.googletagmanager.com; media-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://*.myfatoorah.com https://*.paddle.com";
const common = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  // The PSP SDK uses a payment iframe. Do not restrict payment to self.
  'Permissions-Policy': 'payment=*, camera=(self), microphone=(self)',
  'Content-Security-Policy': csp,
};
const types = {webp:'image/webp',html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8', css:'text/css; charset=utf-8', json:'application/json; charset=utf-8', txt:'text/plain; charset=utf-8', xml:'application/xml; charset=utf-8', svg:'image/svg+xml'};
for (const [url, entry] of Object.entries(manifest.routes)) {
  // Load only build-manifest entries, never a path supplied by an HTTP client.
  const path = resolve(base, entry.file);
  if (!path.startsWith(base + '/')) throw Error('Invalid build manifest');
  const body = readFileSync(path), hash = createHash('sha256').update(body).digest('hex');
  if (hash !== entry.sha256) throw Error('Build integrity mismatch: ' + entry.file);
  // Precompress the complete language bundle once, never on each visitor request.
  const encoded = entry.type==='js' && entry.file.includes('findzia-i18n.') ? {
    br: brotliCompressSync(body,{params:{[zlibConstants.BROTLI_PARAM_QUALITY]:5}}),
    gzip: gzipSync(body),
  } : null;
  routes.set(url, {body, hash, encoded, type: types[entry.type], immutable: entry.immutable === true, preview: entry.preview === true});
}
if (routes.get(association)?.hash !== manifest.apple_pay_file_sha256) throw Error('Verification file mismatch');

const applePayFiles = new Map();
for (const provider of ['paddle','myfatoorah']) {
  const entry = manifest.apple_pay_files?.[provider];
  if (!entry || entry.file !== 'apple-pay/'+provider) throw Error('Missing Apple Pay file: '+provider);
  const body = readFileSync(resolve(base,entry.file));
  const hash = createHash('sha256').update(body).digest('hex');
  if (hash !== entry.sha256) throw Error('Apple Pay file integrity mismatch: '+provider);
  applePayFiles.set(provider,{body,hash,type:types.txt,immutable:false});
}

function encodingFor(header) {
  const accepted = new Map(String(header||'').toLowerCase().split(',').map(part=>{
    const [name,...params]=part.trim().split(';');
    const value=params.find(p=>p.trim().startsWith('q='));
    const quality=value ? Number(value.trim().slice(2)) : 1;
    return [name,Number.isFinite(quality) && quality>=0 && quality<=1 ? quality : 0];
  }));
  return ['br','gzip'].map(name=>({name,q:accepted.get(name)??accepted.get('*')??0}))
    .filter(item=>item.q>0).sort((a,b)=>b.q-a.q)[0]?.name;
}

// The active Gulf Instagram boost uses a locked, untagged seller URL.
// Expire the fallback at the end of its last day in Kuwait.
function gulfStoryLanding(params, headers, now) {
  if (now >= Date.parse('2026-12-28T00:00:00+03:00') ||
      params.get('kind') !== 'product' || params.getAll('kind').length !== 1) return '';
  const campaign = '120262076940450059', ad = '120262076945370059';
  const tags = new URLSearchParams();
  for (const [key, value] of params) {
    if (key === 'kind') continue;
    if (!/^(?:utm_[a-z_]+|fbclid|igsh|igshid|campaign_id|ad_id|adset_id)$/.test(key) || tags.has(key)) return '';
    tags.set(key, value);
  }
  const source = (tags.get('utm_source') || '').toLowerCase();
  if (source && !['ig','instagram','meta','fb','facebook'].includes(source)) return '';
  for (const key of ['campaign_id','utm_id','utm_campaign']) {
    if (tags.has(key) && ![campaign,'findzia_sellers_gcc'].includes(tags.get(key))) return '';
  }
  if (tags.has('ad_id') && tags.get('ad_id') !== ad) return '';
  if (/^\d{12,}$/.test(tags.get('utm_content')) && tags.get('utm_content') !== ad) return '';
  const tagged = tags.has('campaign_id') || tags.has('utm_id') || tags.has('utm_campaign') ||
    tags.has('ad_id') || tags.get('utm_content') === ad;
  let ref = '';
  try { if (headers.referer) ref = new URL(headers.referer).hostname; } catch { return ''; }
  if (/(^|\.)findzia\.com$/.test(ref) || ['same-origin','same-site'].includes(headers['sec-fetch-site'])) return '';
  const instagram = /(^|\.)instagram\.com$/.test(ref) || (!ref && /\bInstagram\b/i.test(headers['user-agent'] || ''));
  const click = tags.get('fbclid') && !ref && !['fb','facebook'].includes(source);
  if (!(tagged || instagram || ['ig','instagram'].includes(source) || click)) return '';
  return '/sell/start' + (tags.size ? '?' + tags.toString() : '');
}

export function createServer(env=process.env, now=Date.now) {
  const spaces=env.SPACES_PUBLIC_LAUNCH==='true';
  const instagramEnabled=env.FINDZIA_INSTAGRAM_IMPORT_ENABLED==='true';
  // When direct login is off, keep only the local ZIP option in the listing picker.
  const siteRoutes=new Map(routes);
  if(!instagramEnabled){
    for(const [url,entry] of routes){
      if(entry.type!==types.html || !entry.body.includes('import=instagram'))continue;
      const body=Buffer.from(entry.body.toString().replace(/<a href="[^"]*import=instagram[^"]*"[^>]*>[\s\S]*?<\/a>/g,
        link=>link.includes('pick-instagram')?link.replace('import=instagram','import=ig-zip').replace('importIgHint','importIgZipHint'):''));
      siteRoutes.set(url,{...entry,body,hash:createHash('sha256').update(body).digest('hex')});
    }
  }
  const provider = String(env.FINDZIA_PAYMENT_PROVIDER ?? 'paddle').trim().toLowerCase();
  if (!applePayFiles.has(provider)) throw Error('FINDZIA_PAYMENT_PROVIDER must be paddle or myfatoorah');
  const measurementId=String(env.FINDZIA_GA4_MEASUREMENT_ID||'').trim();
  if(measurementId&&!/^G-[A-Z0-9]{5,20}$/.test(measurementId))throw Error('Invalid FINDZIA_GA4_MEASUREMENT_ID');
  const analyticsBody=Buffer.from(JSON.stringify({measurement_id:measurementId}));
  const analyticsEntry={body:analyticsBody,hash:createHash('sha256').update(analyticsBody).digest('hex'),type:types.json,immutable:false};
  const selectedFile = applePayFiles.get(provider);
  const health = Buffer.from(JSON.stringify({...JSON.parse(routes.get('/healthz').body),
    spaces_public:spaces,original_url:'/trial/original',payment_provider:provider,apple_pay_file_sha256:selectedFile.hash,apple_pay_switch:'railway-variable-v1'}));
  const healthEntry = {body:health,hash:createHash('sha256').update(health).digest('hex'),type:types.json,immutable:false};
  console.log(`FINDZIA_APPLE_PAY_FILE provider=${provider} sha256=${selectedFile.hash}`);
  return http.createServer({maxHeaderSize: 16384, requestTimeout: 30000, headersTimeout: 10000}, (req, res) => {
    const requestPath=(req.url||'/').split('?')[0];
    if (requestPath.startsWith('/trial/price/')) {
      const key = /^\/trial\/price\/([a-f0-9]{40})\/?$/.exec(requestPath)?.[1];
      const valid = key && createHash('sha256').update(key).digest('hex') === 'b51539f4fecbc1da682d54a7a63232437afabc9711131ef4b2d33a4f653fb3d2';
      const headers = {...common, 'X-Robots-Tag':'noindex, nofollow, noarchive',
        'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer','Content-Type':types.html};
      if (!valid || !['GET','HEAD'].includes(req.method)) {
        res.writeHead(404,headers); res.end(); return;
      }
      res.writeHead(200,headers);
      res.end(req.method === 'HEAD' ? undefined : readFileSync(resolve(base,'price-lab.html')));
      return;
    }
    if (['GET', 'HEAD'].includes(req.method) && ['/floor-plan', '/floor-plan/'].includes(requestPath)) {
      res.writeHead(302, {...common, Location:'/?project=space', 'Cache-Control':'no-store'});
      res.end();
      return;
    }
    if(!instagramEnabled && ['GET','HEAD'].includes(req.method)){
      const query=new URLSearchParams(req.url.split('?').slice(1).join('?'));
      if(['/preview/instagram','/preview/instagram/','/instagram/callback','/instagram/callback/'].includes(requestPath) ||
          (['/sell','/sell/','/listing','/listing/'].includes(requestPath) && query.getAll('import').includes('instagram'))){
        res.writeHead(302,{...common,Location:'/marketplace'+(query.get('lang')==='ar'?'?lang=ar':''),
          'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'});
        res.end();return;
      }
    }
    if (requestPath==='/instagram/callback' && req.method==='GET') {
      // One-time same-tab handoff, with a separate popup relay for signed-in sellers.
      const relay=`const q=new URLSearchParams(location.search);
        history.replaceState(null,'',location.pathname);
        const state=q.get('state');
        if(/^[A-Za-z0-9_-]{43}$/.test(state||'')){
          let pending;
          try{pending=JSON.parse(sessionStorage.getItem('fz-ig-start'));}catch{}
          if(pending?.state===state){
            sessionStorage.removeItem('fz-ig-start');
            sessionStorage.setItem('fz-ig-return',JSON.stringify({...pending,code:q.get('code')||''}));
            location.replace('/sell?kind=bulk&import=instagram&from=market'+(pending.ar?'&lang=ar':''));
          }else{
            const channel=new BroadcastChannel('fz-ig-'+state);
            channel.postMessage({state,code:q.get('code')||''});
            channel.close();
            setTimeout(()=>window.close(),200);
          }
        }`;
      const hash=createHash('sha256').update(relay).digest('base64');
      res.writeHead(200,{...common,'Content-Type':types.html,'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
        'Content-Security-Policy':"default-src 'none'; script-src 'sha256-"+hash+"'; frame-ancestors 'none'; base-uri 'none'"});
      res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Findzia</title><p dir="rtl">ارجع إلى نافذة فايندزيا لإكمال الخطوات.</p><p>Return to the Findzia tab to continue.</p><script>'+relay+'</script>');
      return;
    }
    if(!routes.has(requestPath)&&isSpacePath(requestPath)){proxySpace(req,res,manifest.hubBridge);return;}
    if(spaces&&(requestPath==='/'||requestPath==='/account'||(!routes.has(requestPath)&&requestPath!=='/trial/original'&&requestPath!=='/trial/original/'&&requestPath!=='/analytics-config.json'))){
      // Fixed owned upstream. Preserve streaming uploads, cookies and origin;
      // never accept a client supplied proxy destination or forwarding identity.
      const pass={};for(const name of ['accept','accept-language','content-type','content-length','cookie','authorization','origin','idempotency-key','if-none-match','sec-fetch-site','sec-fetch-mode'])if(req.headers[name])pass[name]=req.headers[name];
      const upstream=https.request({hostname:'findzia-spaces-production.up.railway.app',port:443,method:req.method,path:req.url,headers:pass,timeout:180000},reply=>{
        const out={...reply.headers};for(const key of ['connection','keep-alive','transfer-encoding','upgrade'])delete out[key];
        res.writeHead(reply.statusCode||502,out);reply.pipe(res);
      });
      const fail=()=>{if(!res.headersSent)res.writeHead(502,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});res.end('Temporarily unavailable. Please try again.');};
      upstream.on('error',fail);upstream.on('timeout',()=>upstream.destroy());req.on('aborted',()=>upstream.destroy());res.on('close',()=>{if(!res.writableEnded)upstream.destroy();});req.pipe(upstream);return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(405, {...common, Allow:'GET, HEAD', 'Cache-Control':'no-store'}); res.end(); return;
    }
    // No canonical-domain, slash or HTTPS redirects here: the provider must
    // receive the file itself on each HTTPS host, not a redirected document.
    const path = (req.url || '/').split('?')[0];
    // Existing payment return URLs must still reach the original billing client.
    const returnParams = new URLSearchParams((req.url || '/').split('?').slice(1).join('?'));
    // Keep existing bookmarks working without asking for the former owner login.
    if (path === '/preview/instagram' || path === '/preview/instagram/') {
      const target='/sell?kind=bulk&import=instagram&from=market'+(returnParams.get('lang')==='ar'?'&lang=ar':'');
      res.writeHead(302,{...common,Location:target,'Cache-Control':'private, no-store'});
      res.end();return;
    }
    if (path === '/sell' || path === '/sell/') {
      const landing = gulfStoryLanding(returnParams, req.headers, now());
      if (landing) {
        res.writeHead(302, {...common, Location:landing, 'Cache-Control':'private, no-store'});
        res.end();
        return;
      }
    }
    const paymentReturn = ['/', '/home', '/home/'].includes(path) && (returnParams.has('fz_mf_intent') || returnParams.has('paymentId'));
    const entry = paymentReturn ? (routes.get('/search') || routes.get('/')) : path==='/analytics-config.json' ? analyticsEntry : path===association ? selectedFile : path==='/healthz' ? healthEntry : ['/trial/original','/trial/original/'].includes(path) ? {...(routes.get('/search')||routes.get('/')),preview:true} : siteRoutes.get(path);
    if (!entry) {
      const page = routes.get('/404.html');
      res.writeHead(404, {...common, 'Content-Type':types.html, 'Cache-Control':'no-store', 'Content-Length':page.body.length});
      res.end(req.method === 'HEAD' ? undefined : page.body); return;
    }
    const encoding=entry.encoded && encodingFor(req.headers['accept-encoding']);
    const body=encoding ? entry.encoded[encoding] : entry.body;
    const headers = {...common, 'Content-Type':entry.type, 'Content-Length':body.length,
      'Cache-Control': (path === association || path === '/analytics-config.json') ? 'no-store' : entry.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      ETag:'"'+entry.hash+(encoding?'.'+encoding:'')+'"', 'X-Findzia-Build':manifest.version};
    if(entry.type===types.html && ['/sell','/sell/','/listing','/listing/'].includes(path)){
      headers['Content-Security-Policy']=csp
        .replace("script-src 'self'", "script-src 'self' https://www.gstatic.com https://www.recaptcha.net")
        .replace("frame-src 'self'", "frame-src 'self' https://www.google.com https://recaptcha.google.com https://www.recaptcha.net")
        .replace("connect-src 'self'", "connect-src 'self' https://identitytoolkit.googleapis.com https://recaptchaenterprise.googleapis.com https://www.gstatic.com https://www.recaptcha.net");
    }
    if(path==='/sms/verify'){
      headers['X-Robots-Tag']='noindex, nofollow';
      headers['Cache-Control']='no-store';
      headers['Content-Security-Policy']="default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; script-src 'self' https://www.gstatic.com https://www.google.com/recaptcha/ https://www.recaptcha.net/recaptcha/; connect-src https://api.findzia.com https://identitytoolkit.googleapis.com https://www.google.com https://www.recaptcha.net https://www.gstatic.com https://recaptchaenterprise.googleapis.com; frame-src https://www.google.com https://recaptcha.google.com https://www.recaptcha.net; style-src 'unsafe-inline'; img-src data: https://www.gstatic.com https://www.google.com";
    }
    if(path==='/trial/services'||path==='/trial/services/'){headers['Content-Security-Policy']=csp.replace("connect-src 'self'","connect-src 'self' https://api.bigdatacloud.net");headers['Permissions-Policy']+=', geolocation=(self)';}
    if(entry.type===types.html&&['/search','/search/','/trial/original','/trial/original/','/pages/findzia','/jp','/jp/','/trial/one-55321448a0352f1ff18b','/trial/one-55321448a0352f1ff18b/','/trial/services','/trial/services/'].includes(path)){headers['X-Frame-Options']='SAMEORIGIN';headers['Content-Security-Policy']=headers['Content-Security-Policy'].replace("frame-ancestors 'none'","frame-ancestors 'self'");}
    if(entry.preview){headers['X-Robots-Tag']='noindex, nofollow, noarchive';headers['Cache-Control']='no-store';headers['Referrer-Policy']='no-referrer';}
    if(entry.encoded)headers.Vary='Accept-Encoding';
    if(encoding)headers['Content-Encoding']=encoding;
    if (!['findzia.com','www.findzia.com'].includes((req.headers.host || '').toLowerCase().split(':')[0])) {
      headers['X-Robots-Tag'] = 'noindex, nofollow';
    }
    // Always return the association bytes, even if a browser sends an old ETag.
    if (path !== association && req.headers['if-none-match'] === headers.ETag) {
      delete headers['Content-Length']; res.writeHead(304, headers); res.end(); return;
    }
    res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : body);
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8080), server = createServer();
  server.listen(port, '0.0.0.0', () => console.log(`FINDZIA_FRONTEND build=${manifest.version} port=${port}`));
  for (const signal of ['SIGTERM','SIGINT']) process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 8000).unref();
  });
}
