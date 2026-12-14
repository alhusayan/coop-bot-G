// Stamp the product sheet and its import chain in the built image. A browser
// that cached an earlier module must also fetch the changed child imports.
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync} from 'node:fs';

const root=new URL('../',import.meta.url);
function stamp(parent,pattern,expected=1){
 const file=new URL(parent,root);
 let count=0;
 const out=readFileSync(file,'utf8').replace(pattern,(_,url,quote)=>{
  const path=url.replace(/^\.?\//,'');
  const bytes=readFileSync(new URL('public/'+path,root));
  const revision=createHash('sha256').update(bytes).digest('hex').slice(0,16);
  count++;
  return url+'?v='+revision+quote;
 });
 if(count!==expected)throw Error('Check product sheet asset references in '+parent);
 writeFileSync(file,out);
}

// Stamp leaves before parents so the entry URL reflects every nested change.
stamp('public/product-facts.js',/(\.\/product-summary\.js)(?:\?v=[^'"]*)?(['"])/g);
stamp('public/original-results.js',/(\.\/product-facts\.js)(?:\?v=[^'"]*)?(['"])/g);
stamp('public/app.js',/(\.\/original-results\.js)(?:\?v=[^'"]*)?(['"])/g);
stamp('public/index.html',/(\/app\.js)(?:\?v=[^'"]*)?(['"])/g);
// Both frameDocument and accountDocument must match the same stylesheet URL.
stamp('original-page.mjs',/(\/original-results-frame\.css)(?:\?v=[^'"]*)?(['"])/g,2);
