// Industrial flight deck, original procedural sky and kit-bashed station props.
import {
  AdditiveBlending, BoxGeometry, Color, CylinderGeometry, DynamicDrawUsage, Group,
  InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry,
  RepeatWrapping, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { field, randSeed as rng, texture as tex } from './sector-visuals.js';

const clamp = (x, l, h) => Math.min(h, Math.max(l, x));

function deckMaps() {
  const noise=field(31), rand=rng(33);
  const base=tex(512,512,(g,w,h)=>{
    const im=g.createImageData(w,h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const k=(y*w+x)*4, n=noise(x*.016,y*.023)*.55+noise(x*.045,y*.064)*.22+rand()*.23;
      const l=42+n*47+(y>=256 ? -3 : 0);
      im.data[k]=l*.90; im.data[k+1]=l; im.data[k+2]=l*1.04; im.data[k+3]=255;
    }
    g.putImageData(im,0,0);
    for(let i=0;i<1300;i++) {
      const x=rand()*w,y=rand()*h,len=rand()*16;
      g.fillStyle=i%4?'rgba(208,221,224,.12)':'rgba(9,14,17,.23)';
      g.fillRect(x,y,len,.3+rand()*.95);
    }
    for(let x=0;x<w;x+=128) {
      g.fillStyle='#202628'; g.fillRect(x,0,4,h); g.fillStyle='#7b8073'; g.fillRect(x+4,0,1,h);
      for(const y of [8,246,266,502]) for(const u of [x+10,x+118]) {
        g.fillStyle='#2c3230'; g.fillRect(u,y,4,4); g.fillStyle='#949a8c'; g.fillRect(u+1,y+1,2,1);
      }
    }
    for(const y of [0,256]) { g.fillStyle='#252b2c'; g.fillRect(0,y,w,5); g.fillStyle='#939486'; g.fillRect(0,y+5,w,1); }
  });
  const relief=tex(256,256,(g,w,h)=>{
    const im=g.createImageData(w,h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const k=(y*w+x)*4, seam=x%64<2||y%128<2, raised=x%64===2||y%128===2;
      const v=seam?55:raised?208:131+noise(x*.05,y*.06)*30 + rand()*12;
      im.data[k]=im.data[k+1]=im.data[k+2]=v; im.data[k+3]=255;
    }
    g.putImageData(im,0,0);
  },false);
  for(const t of [base,relief]) { t.wrapS=t.wrapT=RepeatWrapping; t.repeat.set(6,10); t.anisotropy=4; }
  return {base,relief};
}

export const DECK_Y = -6;
const pose=new Object3D();
const UP = new Vector3(0,1,0);
function set(batch,i,x,y,z,ry=0,s=1) {
  pose.position.set(x,y,z); pose.rotation.set(0,ry,0); pose.scale.setScalar(s); pose.updateMatrix(); batch.setMatrixAt(i,pose.matrix);
}

export function buildSpaceport(scene, sprite, glow) {
  const dock=new Group(); scene.add(dock);

  const {base,relief}=deckMaps();
  const deck=new Mesh(new PlaneGeometry(94,210),new MeshStandardMaterial({ color:0xd5c6a7,map:base,bumpMap:relief,bumpScale:.095,metalness:.44,roughness:.67,roughnessMap:relief,envMapIntensity:.57 }));
  deck.rotation.x=-Math.PI/2; deck.position.set(0,DECK_Y,-57); deck.receiveShadow=true; dock.add(deck);
  const markingsMat = new MeshBasicMaterial({color:0xe6a63f,transparent:true,opacity:.59,depthWrite:false});
  const stripe = new Mesh(new PlaneGeometry(1,1), markingsMat);
  for(const side of [-1,1]) {
    const m=stripe.clone(); m.scale.set(.22,205,1); m.rotation.x=-Math.PI/2; m.position.set(side*12.8,DECK_Y+.022,-54); dock.add(m);
    const n=m.clone(); n.scale.x=.085; n.position.x=side*13.22; dock.add(n);
  }
  const edgeMarkGeo=new PlaneGeometry(2.4,.27).rotateX(-Math.PI/2);
  const edgeMarks=new InstancedMesh(edgeMarkGeo,markingsMat,48); edgeMarks.frustumCulled=false; dock.add(edgeMarks);
  const wear = tex(256,256,(g,w,h)=>{
    const rand=rng(441), grain=field(471), im=g.createImageData(w,h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const k=(y*w+x)*4, dirt=grain(x*.085,y*.027)*.65+grain(x*.029,y*.11)*.25+rand()*.10;
      const v=clamp(173+dirt*76-Math.max(0, .42-dirt)*155,120,249);
      im.data[k]=v; im.data[k+1]=v*.975; im.data[k+2]=v*.92; im.data[k+3]=255;
    }
    g.putImageData(im,0,0);
    for(let i=0;i<460;i++) {
      const x=rand()*w,y=rand()*h, len=.4+rand()*8;
      g.fillStyle=i%2?'#45382b59':'#fff4ce5e'; g.fillRect(x,y,.4+rand()*1.1,len);
    }
  });
  const mats={
    concrete:new MeshStandardMaterial({color:0x4b5555,map:wear,roughness:.83,metalness:.12}),
    iron:new MeshStandardMaterial({color:0x303a38,map:wear,roughness:.59,metalness:.62}),
    enamel:new MeshStandardMaterial({color:0x92b4a0,map:wear,roughness:.55,metalness:.38}),
    alloy:new MeshStandardMaterial({color:0xa7ac9f,map:wear,roughness:.39,metalness:.68}),
    amber:new MeshStandardMaterial({color:0xc98230,map:wear,roughness:.52,metalness:.35}),
    window:new MeshStandardMaterial({color:0x142c2d,roughness:.28,metalness:.62}),
    lamp:new MeshBasicMaterial({color:new Color(0xffb243).multiplyScalar(1.85)}),
    ice:new MeshBasicMaterial({color:new Color(0x70f1ee).multiplyScalar(1.65)}),
  };
  function kit(build) {
    const parts={};
    const add=(mat,geo,x,y,z,rx=0,ry=0,rz=0)=>{
      geo.rotateX(rx); geo.rotateY(ry); geo.rotateZ(rz); geo.translate(x,y,z);
      // Merge only attributes that are shared by all component shapes.
      (parts[mat]??=[]).push(geo);
    };
    const box=(m,x,y,z,a,b,c,r=0)=>add(m,new BoxGeometry(a,b,c),x,y,z,0,r,0);
    const cyl=(m,x,y,z,a,b,h,n=12,r=0)=>add(m,new CylinderGeometry(a,b,h,n),x,y,z,r);
    const tor=(m,x,y,z,r,t,rx=Math.PI/2)=>add(m,new TorusGeometry(r,t,6,24),x,y,z,rx);
    const rod=(m,a,b,d)=>{
      const dV=new Vector3(...b).sub(new Vector3(...a)); const geo=new CylinderGeometry(d,d,dV.length(),5);
      pose.quaternion.setFromUnitVectors(UP,dV.normalize()); pose.position.set(...a).lerp(new Vector3(...b),.5); pose.scale.setScalar(1); pose.updateMatrix(); geo.applyMatrix4(pose.matrix);
      (parts[m]??=[]).push(geo);
    };
    build(box,cyl,tor,rod,add);
    return Object.entries(parts).map(([k,list])=>{
      const geometry=mergeGeometries(list); list.forEach(g=>g.dispose()); return {geo:geometry,mat:mats[k],name:k};
    });
  }
  const towerKit=kit((box,cyl,tor,rod,add)=>{
    box('concrete',0,.35,0,10,.7,8); box('iron',0,1.05,0,7.4,1.1,6.1); cyl('alloy',0,3.4,0,3.1,3.55,4.2,12);
    cyl('iron',0,5.55,0,3.7,3.7,.56,12); tor('amber',0,6.03,0,3.59,.18);
    cyl('amber',0,7.24,0,2.55,2.75,2.65,12);
    const tank=new SphereGeometry(3.65,24,13); tank.scale(1,1.1,1); add('enamel',tank,0,11.12,0);
    tor('alloy',0,11.35,0,3.68,.126); tor('iron',0,9.48,0,3.29,.18); tor('iron',0,13.88,0,2.63,.16);
    tor('iron',0,11.12,0,3.69,.115,0);
    for(const s of [-1,1]) {
      rod('iron',[s*1.62,8.31,2.15],[s*2.74,11.28,2.67],.11);
      rod('alloy',[s*2.74,11.28,2.67],[s*1.28,14.35,1.78],.085);
      box('amber',s*2.25,10.42,2.99,.64,.31,.15,-s*.60);
      tor('iron',s*3.19,7.4,1.59,.62,.10,0);
      rod('iron',[s*1.2,14.6,.82],[s*1.7,17.45,.82],.043);
    }
    box('amber',0,12.2,3.56,1.55,.95,.27); box('iron',0,12.32,3.72,.81,.52,.08);
    box('window',0,7.45,2.75,1.52,1.33,.38); tor('alloy',0,7.47,3.04,.61,.13,0); tor('ice',0,7.47,3.10,.48,.027,0);
    for(const x of [-1,1]) {
      rod('iron',[x*2.4,1.6,2.45],[x*2,5.62,2.7],.34);
      rod('amber',[x*4,1.48,2.9],[x*1.29,5.36,2.8],.21);
      cyl('alloy',x*2.72,7.1,.64,1.02,.96,2.48,12); tor('iron',x*2.72,7.23,.65,1.03,.12);
      box('lamp',x*2.85,5.7,1.89,.36,.22,.14);
      box('ice',x*3.18,1.1,3.01,.75,.11,.075);
      rod('alloy',[x*1.3,14.76,1.24],[x*1.3,16.42,1.24],.052);
      box('lamp',x*1.3,16.43,1.24,.16,.16,.16);
    }
  });
  const cargoKit=kit((box,cyl,tor,rod)=>{
    box('concrete',0,.20,0,7.2,.40,8.2); box('iron',0,1.43,0,5.72,2.05,5.1); box('enamel',0,1.6,2.57,5.32,1.51,.17);
    for(let i=-2;i<=2;i++) { box('alloy',i*.94,1.55,2.70,.10,1.4,.14); box('iron',i*.94,2.57,0,.15,.12,5.05); }
    for(const s of [-1,1]) { box('amber',s*2.9,1.57,1.18,.34,2.29,2.75); box('ice',s*2.22,1.87,2.7,.36,.12,.06); }
    box('iron',1.45,3.13,-.45,2.65,1.12,3.55); box('amber',1.45,3.15,1.34,2.54,.88,.08);
    cyl('iron',-2,3.19,-.3,.46,.55,1.63,10); box('lamp',-2,4.01,-.3,.55,.18,.55);
    rod('alloy',[-2,3.18,-1.3],[-2,6.6,-1.3],.052);
  });
  const lampKit=kit((box,cyl)=>{
    box('iron',0,.18,0,.83,.36,2.28); box('amber',0,.39,-.12,.72,.19,1.75);
    box('ice',0,.50,.31,.48,.09,.78); box('lamp',0,.48,-.73,.33,.1,.35);
  });
  const tankSlots=[[-23,-14,.87],[22,-28,1.16],[-23,-53,.81],[24,-78,.84],[-27,-99,1.02],[23,-120,.92]];
  const cargoSlots=[[18,-4,1],[-17,-20,.88],[18,-46,.78],[-19,-68,1],[18,-89,.98],[-20,-115,1.12]];
  const gantryKit=kit((box,cyl,tor,rod)=>{
    box('concrete',0,.24,0,13,.48,5.4); box('iron',0,1.07,0,12.6,1.46,4.4);
    for(const x of [-5.8,5.8]) {
      box('iron',x,5.82,0,.52,10.25,.58); box('amber',x,1.85,0,.76,3.12,.72);
      box('lamp',x,11,0,.26,.16,.26);
    }
    box('iron',0,10.78,0,12.5,.30,.52); box('iron',0,8.8,0,12.5,.26,.48);
    for(let i=0;i<6;i++) { const x=-5.7+1.9*i; rod('alloy',[x,8.8,.30],[x+1.9,10.74,.30],.067); rod('iron',[x,10.74,-.26],[x+1.9,8.8,-.26],.076); }
    for(const x of [-4,-2,0,2,4]) { box('window',x,1.83,2.21,1.84,.78,.12); box('lamp',x,1.89,2.28,1.24,.13,.032); }
    box('alloy',1.5,8.2,0,1.78,.98,1.21); rod('iron',[1.5,8,0],[1.5,4.65,0],.056); box('amber',1.5,4.45,0,.65,.36,.40);
  });
  const lamps=Array.from({length:22},(_,i)=>[i%2?12.8:-12.8,3-Math.floor(i/2)*12,1]);
  const kitBatch=(kit,slots,cast=false)=>{
    const meshes=kit.map(({geo,mat,name})=>{
      const m=new InstancedMesh(geo,mat,slots.length);
      m.instanceMatrix.setUsage(DynamicDrawUsage); m.frustumCulled=false;
      m.castShadow=cast&&['enamel','iron'].includes(name); m.receiveShadow=cast&&['iron','concrete','enamel'].includes(name);
      dock.add(m); return m;
    });
    return {slots,meshes};
  };
  const stat=[kitBatch(towerKit,tankSlots,true),kitBatch(cargoKit,cargoSlots,true),kitBatch(lampKit,lamps),kitBatch(gantryKit,[[-25,-34,.95],[27,-84,.85]])];
  // An alpha-masked reflection streak moves with the lamp housing. No second camera or mirror buffer.
  const reflection=tex(128,128,(g,w,h)=>{
    const rand=rng(89); g.translate(w/2,0);
    for(let y=0;y<h;y++) {
      const rim=Math.sin(Math.PI*y/h)**1.5, beam=(11+rand()*19)*rim, alpha=rim*(.16+rand()*.58);
      const grd=g.createLinearGradient(-beam,0,beam,0); grd.addColorStop(0,'#fff0');grd.addColorStop(.5,`rgba(255,255,255,${alpha})`);grd.addColorStop(1,'#fff0');
      g.fillStyle=grd; g.fillRect(-beam,y,beam*2,1);
    }
  });
  const flatReflect=new PlaneGeometry(4.1,7.3); flatReflect.rotateX(-Math.PI/2); flatReflect.translate(0,.037,2.95);
  const lightPool=new InstancedMesh(flatReflect,new MeshBasicMaterial({color:0x9ffde5,map:reflection,transparent:true,depthWrite:false,opacity:.58,blending:AdditiveBlending}),lamps.length);
  lightPool.frustumCulled=false; dock.add(lightPool);
  const clumpGeo = new PlaneGeometry(13,17); clumpGeo.rotateX(-Math.PI/2);
  const heatPool=new Mesh(clumpGeo,new MeshBasicMaterial({color:0xff752c,map:glow,transparent:true,depthWrite:false,opacity:.68,blending:AdditiveBlending}));
  heatPool.position.y=DECK_Y+.05; dock.add(heatPool);
  const shipShade=new Mesh(new PlaneGeometry(11,9).rotateX(-Math.PI/2),new MeshBasicMaterial({color:0x090c0a,map:glow,transparent:true,depthWrite:false,opacity:.71}));
  shipShade.position.y=DECK_Y+.014; dock.add(shipShade);
  const heatReflection=new Mesh(new PlaneGeometry(12,18).rotateX(-Math.PI/2),new MeshBasicMaterial({color:0xff8b39,map:reflection,transparent:true,depthWrite:false,opacity:.82,blending:AdditiveBlending}));
  heatReflection.position.y=DECK_Y+.06; dock.add(heatReflection);
  // Paint's diffuse value is enough for terrain. Small lamp sprites are low-opacity and stay at the horizon edges.
  for (const [x,y,z] of [[-21,2,-51],[21,4,-66],[-22,4,-97],[24,3,-119]]) {
    sprite(glow,13,{parent:dock,color:0xf7b865,add:true,op:.18}).position.set(x,y,z);
  }
  let offset=0, flow=0;
  const update=(dt,speed)=>{
    if(!dock.visible) return;
    flow=(flow+dt*speed)%132;
    offset=(offset+dt*speed/21)%1; base.offset.y=relief.offset.y=offset;
    for(let i=0;i<edgeMarks.count;i++) {
      const side=i%2 ? 1 : -1;
      set(edgeMarks,i,side*13.97,DECK_Y+.024,12-((Math.floor(i/2)*5.5-flow+132)%132),side*-.52);
    }
    edgeMarks.instanceMatrix.needsUpdate=true;
    for(const {slots,meshes} of stat) {
      slots.forEach(([x,z,s],i)=>{
        const zy=z+dt*speed;
        slots[i][1]=zy>27?zy-132:zy;
        const ry=(i%2 ? .10 : -.13)*Math.sign(x);
        for(const b of meshes) set(b,i,x,DECK_Y,slots[i][1],ry,s);
      });
      meshes.forEach(b=>{b.instanceMatrix.needsUpdate=true;});
    }
    lamps.forEach(([x,z],i)=>set(lightPool,i,x,DECK_Y,z)); lightPool.instanceMatrix.needsUpdate=true;
  };
  const setVisible = (show) => { dock.visible=show; };
  function frameShip(x,z,boost,visible,yaw=0) {
    shipShade.visible=heatPool.visible=heatReflection.visible=visible;
    shipShade.position.x=x+.8; shipShade.position.z=z-.45; shipShade.rotation.y=yaw;
    const sx=Math.sin(yaw), sz=Math.cos(yaw);
    heatPool.position.x=x+sx*1.7; heatPool.position.z=z+sz*1.7;
    heatReflection.position.x=x+sx*2.65; heatReflection.position.z=z+sz*2.65;
    heatReflection.rotation.y=yaw;
    heatPool.material.opacity=boost ? .95 : .76;
    heatReflection.material.opacity=boost ? .96 : .78;
  }
  update(0,0);
  return {update, setVisible, frameShip};
}
