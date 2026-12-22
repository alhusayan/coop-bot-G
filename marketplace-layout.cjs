// Generate the listing lookup from the existing Marketplace, never the reverse.
// Run node marketplace-layout.cjs --check to detect drift after a storefront change.
const fs=require('node:fs'),path=require('node:path');
const src=file=>path.join(__dirname,'frontend','source',file);
const read=file=>fs.readFileSync(src(file),'utf8');
const js=read('app-discover.js');
const build=Function('return ('+js.slice(js.indexOf('function buildDepartments('),js.indexOf('const departments=')).trim()+')')();
const source=JSON.parse(read('discover-topics.json'));
const market=build(structuredClone(source),JSON.parse(read('discover-options.json')).routes);
// Reuse complete subtrees from the storefront JSON. Only store exceptions for
// regrouped, relabeled and hidden branches of the display hierarchy.
function layout(nodes){
 const out={};
 for(const [id,node] of Object.entries(nodes)){
  let original;
  if(node.topic)for(const part of node.topic.split('.'))original=(original?original.children:source)[part];
  const entry={topic:node.topic||''};
  for(const key of ['en','ar','query'])if(node[key]!==original?.[key])entry[key]=node[key];
  const children=layout(node.children||{});
  const ids=Object.keys(original?.children||{});
  if(ids.length!==Object.keys(children).length||ids.some((k,i)=>Object.keys(children)[i]!==k||children[k]!==node.topic+'.'+k))
    entry.children=children;
  out[id]=Object.keys(entry).length===1?entry.topic:entry;
 }
 return out;
}
const data=JSON.stringify(layout(market),null,2)+'\n';
if(process.argv.includes('--check'))require('node:assert/strict').equal(read('listing-layout.json'),data);
else fs.writeFileSync(src('listing-layout.json'),data);
