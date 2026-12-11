import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const art='/assets/tour-art-v2/';
const material=(color,options={})=>new T.MeshStandardMaterial({color,roughness:.78,...options});
function mesh(parent,geometry,mat,x,y,z){
 const m=new T.Mesh(geometry,mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;
}
function box(parent,w,h,d,mat,x,y,z,r=0){
 return mesh(parent,r?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),mat,x,y,z);
}
function cylinder(parent,top,bottom,height,mat,x,y,z){
 return mesh(parent,new T.CylinderGeometry(top,bottom,height,48),mat,x,y,z);
}
function vessel(parent,profile,mat,x,y,z){
 return mesh(parent,new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),48),mat,x,y,z);
}
function textile(){
 const c=document.createElement('canvas');c.width=c.height=128;
 const ctx=c.getContext('2d'),pixels=ctx.createImageData(128,128);
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){
  const v=175+22*Math.cos(x*Math.PI/2)+18*Math.sin(y*Math.PI/2+.6*Math.sin(x*Math.PI/2));
  const k=(y*128+x)*4;pixels.data.set([v,v,v,255],k);
 }
 ctx.putImageData(pixels,0,0);const map=new T.CanvasTexture(c);map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(6,6);return map;
}
function shadeTexture(){
 const c=document.createElement('canvas');c.width=c.height=128;
 const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,8,64,64,64);g.addColorStop(0,'rgba(39,23,15,.48)');g.addColorStop(.68,'rgba(45,30,21,.26)');g.addColorStop(1,'rgba(45,30,21,0)');ctx.fillStyle=g;ctx.fillRect(0,0,128,128);return new T.CanvasTexture(c);
}
function shadow(parent,w,d,mat,x,z){
 const m=mesh(parent,new T.PlaneGeometry(w,d),mat,x,.014,z);m.position.y=.027;m.rotation.x=-Math.PI/2;m.castShadow=m.receiveShadow=false;
}
function coffee(parent,m){
 const top=cylinder(parent,.56,.55,.065,m.walnut,0,.38,0);top.scale.set(1.05,1,.65);
 const base=cylinder(parent,.32,.39,.33,m.darkWood,0,.184,0);base.scale.z=.73;
 const book=box(parent,.29,.032,.21,m.linen,.16,.433,.03,.006);book.rotation.y=.24;
 const cover=box(parent,.27,.022,.19,m.olive,.15,.461,.025,.004);cover.rotation.y=.16;
 vessel(parent,[[0,0],[.052,.002],[.074,.045],[.082,.07],[.077,.074],[.048,.034],[0,.029]],m.ceramic,-.18,.414,.018);
}
function bed(parent,m){
 box(parent,1.53,.23,1.93,m.walnut,0,.22,0,.055);box(parent,1.6,.31,1.98,m.linen,0,.43,0,.10);
 box(parent,1.6,.95,.105,m.olive,0,.53,-.95,.052);
 for(const x of [-.39,.39]){const p=box(parent,.68,.17,.39,m.pillow,x,.65,-.65,.08);p.rotation.set(-.14,x*.07,x*.038)}
 const geo=new T.PlaneGeometry(1,1,54,52);geo.rotateX(-Math.PI/2);
 const v=geo.attributes.position;
 for(let i=0;i<v.count;i++){
  const u=v.getX(i)*2,t=v.getZ(i)*2,au=Math.abs(u);
  const x=Math.sign(u)*(.77*Math.min(1,au/.86)+.047*Math.sin(Math.max(0,au-.86)/.14*Math.PI/2));
  const drape=Math.max(0,(au-.86)/.14),foot=Math.max(0,(t-.82)/.18);
  const ripple=.019*Math.sin(u*16+t*4)*(.38+.62*au)+.008*Math.sin(t*19-u*10);
  v.setXYZ(i,x,.62+ripple-.24*drape*drape-.16*foot*foot,.25+t*.75-.045*foot);
 }
 geo.computeVertexNormals();const duvet=mesh(parent,geo,m.duvet,0,0,0);duvet.material.side=T.DoubleSide;
 const fold=box(parent,1.58,.085,.18,m.pillow,0,.636,-.43,.041);fold.rotation.z=.008;
}
function rug(parent,m,x,z){
 box(parent,2.95,.018,1.88,m.rug,x,.014,z,.009);
 for(let i=0;i<4;i++)for(const sign of [-1,1])box(parent,2.85,.002,.009,m.edge,x,.025,z+sign*(.78+i*.028));
}
function lamp(parent,m,x,z){
 cylinder(parent,.15,.17,.042,m.brass,x,.034,z);cylinder(parent,.014,.014,1.14,m.brass,x,.62,z);
 vessel(parent,[[.23,0],[.235,.018],[.174,.34],[.166,.348]],m.shade,x,1.15,z);
}
function print(parent,m,x,z){
 box(parent,1.18,.88,.052,m.walnut,x,1.72,z);
 box(parent,1.13,.83,.03,m.paper,x,1.72,z+.034);
 const disk=cylinder(parent,.215,.215,.012,m.clay,x+.14,1.82,z+.062);disk.rotation.x=Math.PI/2;
 box(parent,.45,.26,.011,m.olive,x-.14,1.53,z+.064);
 box(parent,.14,.44,.011,m.walnut,x-.36,1.66,z+.066);
}
function curtains(parent,m,z1,z2,x){
 for(const z of [z1,z2]){
  const geo=new T.PlaneGeometry(1,1,32,4),pos=geo.attributes.position;
  for(let i=0;i<pos.count;i++){
   const u=pos.getX(i)+.5,v=pos.getY(i)+.5;
   pos.setXYZ(i,.055*Math.sin(u*Math.PI*10)*(1.15-v*.15),.07+v*2.47,z+(u-.5)*.62*(1.09-v*.09));
  }
  geo.computeVertexNormals();mesh(parent,geo,m.curtain,x,0,0).castShadow=false;
 }
}
function exterior(parent,m){
 // The sample has a west-facing window and daylight beyond its glazing.
 const x=.30, a=.88,b=3.88,w=b-a,mid=(a+b)/2;
 box(parent,.12,2.75,a-.30,m.plaster,x,1.375,(.30+a)/2);
 box(parent,.12,2.75,6.7-b,m.plaster,x,1.375,(6.7+b)/2);
 box(parent,.12,.48,w,m.plaster,x,.24,mid);box(parent,.12,.29,w,m.plaster,x,2.605,mid);
 box(parent,.21,.048,w+.12,m.stone,x+.038,.50,mid);
 for(const z of [a,mid,b])box(parent,.055,1.98,.038,m.frame,x,1.49,z);
 for(const y of [.525,2.445])box(parent,.055,.038,w,m.frame,x,y,mid);
 curtains(parent,m,a+.1,b-.1,x+.18);

}
function wallFinish(){
 const mat=material(0xe9dfce);
 mat.onBeforeCompile=shader=>{
  shader.vertexShader='varying float wallHeight;\n'+shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nwallHeight=(modelMatrix * vec4(transformed,1.)).y;');
  shader.fragmentShader='varying float wallHeight;\n'+shader.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= 0.77 + 0.23 * smoothstep(0.0,0.75,wallHeight);');
 };
 return mat;
}
function palette(){
 const weave=textile(),cloth=(color)=>material(color,{bumpMap:weave,bumpScale:.004});
 return {plaster:wallFinish(),base:material(0xd3c7b6),linen:cloth(0xc5b293),pillow:cloth(0xf4ecdd),duvet:cloth(0xd6c7ab),olive:cloth(0x686950),rug:cloth(0xc3ae88),edge:cloth(0x887156),
  walnut:material(0x65402c,{roughness:.44}),darkWood:material(0x4a342a),stone:material(0xddcbb4),paper:material(0xf0dfc6),clay:material(0xac6444),ceramic:material(0x6d705e,{roughness:.36}),
  brass:material(0xb6955f,{metalness:.65,roughness:.33}),frame:material(0x493e32),curtain:material(0xf6efe2,{side:T.DoubleSide,transparent:true,opacity:.82}),shade:material(0xe1c9a3,{side:T.DoubleSide,emissive:0xa8793d,emissiveIntensity:.28}),
  contact:new T.MeshBasicMaterial({map:shadeTexture(),transparent:true,depthWrite:false})};
}
// Static architecture shares draw calls by finish even on large imported plans.
function batch(group){
 group.updateMatrixWorld(true);
 const bins=new Map();
 for(const mesh of [...group.children]){
  if(!mesh.isMesh || mesh.material.transparent || mesh.material.isMeshBasicMaterial)continue;
  const key=mesh.material.uuid;
  if(!bins.has(key))bins.set(key,{mat:mesh.material,geometries:[]});
  mesh.geometry.applyMatrix4(mesh.matrix);bins.get(key).geometries.push(mesh.geometry);group.remove(mesh);
 }
 for(const {mat,geometries} of bins.values()){
  const merged=mergeGeometries(geometries);for(const g of geometries)g.dispose();
  if(merged)mesh(group,merged,mat,0,0,0);
 }
}
export function renderer(canvas){
 const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
 gl.setPixelRatio(Math.min(window.devicePixelRatio||1,1.65));gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap;gl.shadowMap.autoUpdate=false;
 gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.01;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(67,1,.045,420),ray=new T.Raycaster(),m=palette();
 scene.background=new T.Color(0xf0eadc);
 const env=new RoomEnvironment(),pmrem=new T.PMREMGenerator(gl),envMap=pmrem.fromScene(env,.035);
 scene.environment=envMap.texture;scene.environmentIntensity=.45;env.dispose();pmrem.dispose();
 scene.add(new T.HemisphereLight(0xfff9f0,0xb29b87,1.12));
 const sun=new T.DirectionalLight(0xffebcd,3.05);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.025;sun.shadow.bias=-.00018;scene.add(sun,sun.target);
 const loader=new T.TextureLoader(),gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
 let finishes,sky,wood,sofa,content,modelGeometries=new Set(),floorMaterial,lights=[];
 async function loadFinishes(sample){
  finishes??=Promise.all([['walnut',m.walnut,1],['plaster',m.plaster,1],['wool',m.rug,2]].map(async ([name,mat,repeat])=>{
   const tex=await loader.loadAsync(art+name+'.webp');tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(repeat,repeat);tex.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());
   mat.color.set(0xffffff);mat.map=tex;mat.needsUpdate=true;
  })).catch(e=>{finishes=null;throw e});
  if(sample)sky??=loader.loadAsync(art+'garden.webp').then(t=>{t.colorSpace=T.SRGBColorSpace;t.mapping=T.EquirectangularReflectionMapping;return t}).catch(e=>{sky=null;throw e});
  await finishes;scene.background=sample?await sky:new T.Color(0xf0eadc);scene.backgroundRotation.y=1.4;
 }
 async function floor(w,h){
  wood??=Promise.all(['oak','oak-normal','oak-rough'].map(name=>loader.loadAsync(art+name+'.webp'))).catch(e=>{wood=null;throw e});
  const [map,normalMap,roughnessMap]=await wood;map.colorSpace=T.SRGBColorSpace;
  for(const t of [map,normalMap,roughnessMap]){t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(w/2.7,h/2.7);t.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy())}
  floorMaterial??=material(0xffffff,{map,normalMap,roughnessMap,normalScale:new T.Vector2(.55,.55),roughness:.84});
  return floorMaterial;
 }
 async function sofaModel(){
  sofa??=gltf.loadAsync(art+'sofa.glb').then(({scene})=>{
   scene.traverse(o=>{if(o.isMesh){o.castShadow=o.receiveShadow=true;modelGeometries.add(o.geometry)}});
   const bounds=new T.Box3().setFromObject(scene),size=bounds.getSize(new T.Vector3()),ctr=bounds.getCenter(new T.Vector3());
   scene.position.set(-ctr.x,-bounds.min.y,-ctr.z);const g=new T.Group();g.add(scene);g.scale.set(2.1/size.x,.9/size.y,.88/size.z);return g;
  }).catch(e=>{sofa=null;throw e});return sofa;
 }
 function disposeContent(){
  if(!content)return;
  content.traverse(o=>{if(o.geometry&&!modelGeometries.has(o.geometry))o.geometry.dispose();if(o.material?.userData.temporary)o.material.dispose()});
  scene.remove(content);for(const light of lights)scene.remove(light);lights=[];
 }
 async function setPlan(plan){
  const [oak,model]=await Promise.all([floor(plan.w,plan.h),plan.items.some(i=>i.kind==='sofa')?sofaModel():null,loadFinishes(plan.sample)]);
  disposeContent();content=new T.Group();scene.add(content);const structure=new T.Group();content.add(structure);
  const ground=mesh(content,new T.PlaneGeometry(plan.w,plan.h),oak,plan.w/2,0,plan.h/2);ground.rotation.x=-Math.PI/2;ground.castShadow=false;
  const height=plan.heightM||2.75;
  const ceiling=mesh(content,new T.PlaneGeometry(plan.w,plan.h),m.paper,plan.w/2,height,plan.h/2);ceiling.rotation.x=Math.PI/2;ceiling.castShadow=false;
  for(const [a,b,c,d] of plan.walls){
   if(plan.sample&&a===.3&&c===.3){exterior(structure,m);continue}
   const len=Math.hypot(c-a,d-b),midX=(a+c)/2,midZ=(b+d)/2,rot=-Math.atan2(d-b,c-a);
   box(structure,len+.04,height,.12,m.plaster,midX,height/2,midZ).rotation.y=rot;
   box(structure,len+.045,.105,.146,m.base,midX,.0525,midZ).rotation.y=rot;
  }
  if(plan.sample){print(structure,m,2.05,.39);lamp(structure,m,3.55,1.06)}
  batch(structure);
  plan.items.forEach((item,i)=>{
   const group=new T.Group();group.position.set(item.x,0,item.z);group.rotation.y=item.angle||0;group.userData.piece=i+1;content.add(group);
   if(item.kind==='sofa')group.add(model.clone(true));
   if(item.kind==='bed')bed(group,m);
   if(item.kind==='table'){coffee(group,m);if(plan.sample||plan.suggestFurniture){const carpet=new T.Group();carpet.position.copy(group.position);carpet.rotation.y=group.rotation.y;content.add(carpet);rug(carpet,m,0,-.12)}}
   const [w,d]=item.kind==='sofa'?[2.35,1.25]:item.kind==='bed'?[1.95,2.45]:[1.62,1.1];
   shadow(group,w,d,m.contact,0,0);
  });
  // Interior fill from the ceiling, while the sample receives directional window shadows.
  const center=plan.start||[plan.w/2,plan.h/2],reach=Math.min(24,Math.max(6,plan.w,plan.h));
  sun.target.position.set(center[0],0,center[1]);sun.position.set(center[0]-reach,plan.sample?reach*.72:reach*2.6,center[1]-reach*.32);
  Object.assign(sun.shadow.camera,{left:-reach*.8,right:reach*.8,top:reach*.8,bottom:-reach*.8,far:reach*4});sun.shadow.camera.updateProjectionMatrix();
  const fill=new T.PointLight(0xffe4c5,12,14,2);fill.position.set(plan.sample?3.6:center[0],2.46,plan.sample?2.2:center[1]);scene.add(fill);lights.push(fill);
  gl.shadowMap.needsUpdate=true;
 }
 function pose(c){
  camera.position.set(c.x,1.53,c.z);const cp=Math.cos(c.pitch);
  camera.lookAt(c.x+cp*Math.cos(c.yaw),1.53+Math.sin(c.pitch),c.z+cp*Math.sin(c.yaw));camera.updateMatrixWorld();
 }
 function draw(c){
  if(!canvas.clientWidth||!canvas.clientHeight)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;const size=gl.getSize(new T.Vector2());
  if(size.x!==w||size.y!==h){gl.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
  pose(c);gl.render(scene,camera);
 }
 function hit(c,x,y){
  const r=canvas.getBoundingClientRect();pose(c);ray.setFromCamera(new T.Vector2((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2),camera);
  for(const h of ray.intersectObject(content,true)){
   if(h.object.material===m.contact)continue;
   let o=h.object;while(o){if(o.userData.piece)return o.userData.piece;o=o.parent}return 0;
  }
  return 0;
 }
 return {setPlan,draw,hit};
}
