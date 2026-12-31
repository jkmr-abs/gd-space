// Each destination has its own sky, landmark and flyover terrain. Decoration stays off the maths lane.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SphereGeometry, SRGBColorSpace, Vector3,
} from 'three';

export const SECTORS = [
  { id: 'earth', n: 'EARTH', ta: 'பூமி', rim: 0x94d6ff, key: 0xffedca, fog: 0x253c56, dust: 0x9fd4ff, sky: [26, 89, 148], body: [-46, 23, -130, 27], seed: 47 },
  { id: 'moon', n: 'MOON', ta: 'நிலா', rim: 0xadbce4, key: 0xf4f0e4, fog: 0x292a36, dust: 0xaeb8cf, sky: [41, 44, 70], seed: 161, soil: [0x30303a, 0x787682, 0xb0adb0] },
  { id: 'mars', n: 'MARS', ta: 'செவ்வாய்', rim: 0xffa77a, key: 0xffcda2, fog: 0x6d392c, dust: 0xf8ae7d, sky: [211, 100, 59], seed: 124, soil: [0x512820, 0xa45334, 0xcd8757] },
  { id: 'mercury', n: 'MERCURY', ta: 'புதன்', rim: 0xb1bcc8, key: 0xffdf9d, fog: 0x282333, dust: 0xcebbaf, sky: [67, 47, 79], seed: 224, soil: [0x252631, 0x625750, 0x9a8a72] },
  { id: 'sun', n: 'SUN', ta: 'சூரியன்', rim: 0xff8c38, key: 0xffd291, fog: 0x472018, dust: 0xffaf53, sky: [123, 37, 52], body: [-68, 26, -135, 39], seed: 99 },
];

export const randSeed = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
const clamp = x => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a + (b - a) * t;
export function field(seed) {
  const samples = Float32Array.from({length:1024}, randSeed(seed));
  const at = (x,y) => samples[(x*8797+y*21247+x*y*29)&1023];
  return (x,y) => {
    const ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy;
    const a = u*u*(3-2*u), b = v*v*(3-2*v);
    return mix(mix(at(ix,iy),at(ix+1,iy),a),mix(at(ix,iy+1),at(ix+1,iy+1),a),b);
  };
}
export function texture(w, h, draw, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'),w,h); const t = new CanvasTexture(c);
  if (color) t.colorSpace = SRGBColorSpace;
  return t;
}

function skyMap(s) {
  const n = field(s.seed), rand = randSeed(s.seed + 344);
  return texture(896,448,(g,w,h) => {
    const im = g.createImageData(w,h);
    for (let y=0;y<h;y++) for (let x=0;x<w;x++) {
      const u=x/w, v=y/h, band=Math.max(0,1-Math.abs(v-(.49+.20*Math.sin(u*5.7+s.seed)))*3.2);
      const cloud=n(x*.008,y*.013)*.58+n(x*.021+y*.010,y*.034)*.29+n(x*.063,y*.086)*.13;
      const haze=clamp((cloud-.18)*band)*.74 + v**5*.29 + (s.id==='mars' ? Math.exp(-((v-.58)**2)*26)*.37 : 0);
      const p=(y*w+x)*4;
      for (let k=0;k<3;k++) im.data[p+k]=[4,8,16][k]+s.sky[k]*haze;
      im.data[p+3]=255;
    }
    g.putImageData(im,0,0);
    for (let i=0;i<770;i++) {
      const x=rand()*w,y=rand()*h,r=rand();
      g.fillStyle=i%3?`rgba(225,238,255,${.14+r*.53})`:`rgba(254,222,177,${.18+r*.53})`;
      g.fillRect(x,y,.4+r**5*1.5,.4+r**5*1.5);
    }
  });
}

function craterField(seed, count, xr, zr, lo, hi, edge = 0) {
  const rand = randSeed(seed);
  return Array.from({ length:count }, () => {
    const r=mix(lo,hi,rand()**2);
    return [rand()*xr,edge+rand()*(zr-edge*2),r];
  });
}
function impact(d) {
  if (d>=1.4) return 0;
  return -.56*Math.max(0,1-d*d)**1.25 + Math.exp(-((d-.94)**2)*43)*.20 - Math.max(0,d-.98)*Math.max(0,1.4-d)*.15;
}

// Rough coastline silhouettes in longitude/latitude, drawn into an equirectangular mask.
const continents = [
  [[-168,66],[-155,71],[-135,68],[-119,72],[-101,72],[-89,62],[-75,68],[-61,56],[-54,49],[-69,45],[-76,35],[-81,24],[-91,30],[-97,23],[-87,16],[-78,8],[-84,8],[-104,24],[-117,31],[-125,48],[-132,53],[-150,61],[-163,54],[-166,59]],
  [[-79,9],[-69,12],[-55,7],[-49,0],[-35,-6],[-40,-20],[-48,-28],[-56,-37],[-66,-55],[-74,-51],[-75,-29],[-71,-16],[-81,-5]],
  [[-73,77],[-58,83],[-29,81],[-18,72],[-32,65],[-44,59],[-58,66]],
  [[-10,36],[-10,43],[-4,48],[9,54],[17,55],[11,62],[25,71],[46,70],[66,73],[102,77],[125,73],[150,71],[179,66],[166,58],[149,56],[140,48],[130,43],[122,27],[108,20],[104,9],[97,15],[89,22],[80,8],[72,18],[71,24],[61,24],[54,14],[44,12],[41,28],[32,30],[30,39],[18,42],[12,36],[5,43],[-2,43],[-8,36]],
  [[-17,32],[-5,36],[10,37],[20,32],[32,31],[39,18],[51,12],[43,2],[40,-14],[33,-16],[26,-33],[18,-35],[10,-17],[12,-6],[3,5],[-12,8],[-17,19]],
  [[112,-24],[120,-16],[129,-14],[137,-12],[141,-18],[147,-11],[153,-24],[151,-36],[143,-40],[132,-32],[115,-35]],
  [[95,5],[106,0],[121,1],[132,-4],[150,-7],[151,-11],[130,-8],[111,-7],[105,-5]],
  [[128,34],[134,35],[142,43],[146,44],[141,36],[134,33]], [[48,-12],[50,-17],[45,-26],[43,-23]],
];
function bodyMap(s) {
  const f=field(s.seed), rocky=s.id==='moon';
  const pits=rocky?craterField(142+s.seed,56,512,256,4,44,10):[];
  return texture(512,256,(g,w,h)=>{
    const im=g.createImageData(w,h);
    let landMask;
    if(s.id==='earth') {
      g.fillStyle='#fff';
      for(const coast of continents) {
        g.beginPath(); coast.forEach(([lon,lat],i)=>g[i?'lineTo':'moveTo']((lon+180)/360*w,(90-lat)/180*h)); g.fill();
      }
      landMask=g.getImageData(0,0,w,h).data;
    }
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const u=x/w,v=y/h, a=u*Math.PI*2, c=Math.cos(a), d=Math.sin(a);
      const n=f(c*2.7+v*3.9,d*2.7+v*6)*.60+f(c*7.5+v*11,d*7.5+v*16)*.27+f(c*23+v*20,d*26+v*36)*.13;
      let rgb;
      if(s.id==='earth') {
        const pole=Math.abs(v-.5)*2, t=clamp(n*2-.35), land=[28+t*98,83+t*32,44+t*15];
        const xx=(x+Math.round((n-.5)*14)+w)%w, yy=Math.max(0,Math.min(h-1,y+Math.round((f(c*13+v*25,d*13+v*17)-.5)*7)));
        const alpha=landMask[(yy*w+xx)*4+3]/255;
        rgb=[13+n*17,47+n*52,99+n*82].map((k,i)=>mix(k,land[i],alpha));
        const cirrus=clamp((f(c*6+v*20,d*6+v*29+n*3)*.72+f(c*21+v*46,d*21+v*69)*.28-.60)*3.3);
        rgb=rgb.map((p,i)=>mix(p,[232,246,253][i],Math.max(cirrus*.85,clamp((pole-.86)*8+n*.29))));
      } else if(s.id==='sun') {
        const theta=(v-.5)*Math.PI, sx=c*Math.cos(theta), sy=d*Math.cos(theta), sz=Math.sin(theta);
        const cell=f(sx*33+sz*13,sy*33)*.51+f(sx*22,sy*14+sz*39)*.49;
        const flow=f(sx*15+n*3,sy*7+sz*16+n*4);
        const granule=clamp(.30+cell*.91+flow*.55-n*.59), plume=clamp((flow-.58)*3.1);
        rgb=[238+granule*17,56+granule*142+plume*14,15+granule*55+plume*19];
      } else {
        let relief=0;
        for(const [px,py,pr] of pits) {
          const dx=Math.min(Math.abs(x-px),w-Math.abs(x-px)),dy=y-py;
          if(dx>pr*1.4||Math.abs(dy)>pr*1.4) continue;
          const dist=Math.hypot(dx,dy)/pr;
          relief+=impact(dist)*60 + Math.exp(-((dist-.83)**2)*54)*(dy/pr)*35;
        }
        const mare=clamp((n-.30)*1.83), v0=69+mare*91+relief;
        rgb=[v0,v0*.98,v0*.97];
      }
      const k=(y*w+x)*4; im.data[k]=rgb[0]; im.data[k+1]=rgb[1]; im.data[k+2]=rgb[2]; im.data[k+3]=255;
    }
    g.putImageData(im,0,0);
  });
}

const TILE=76, WIDTH=156;
function ground(s, group) {
  const n=field(s.seed+209), mars=s.id==='mars', mercury=s.id==='mercury';
  const craters=craterField(s.seed+21,mars?9:25,WIDTH,TILE,1.6,mars?4.7:12,0);
  if(s.id==='moon') craters.push([WIDTH/2-16,30,13], [WIDTH/2+15,59,10]);
  // Periodic along the flight axis, so scrolling tiles meet without a jump.
  const h=(x,z)=>{
    const a=z/TILE*Math.PI*2, b=Math.cos(a), c=Math.sin(a);
    const wide=n(x*.080+b*2,c*2.5)*.69+n(x*.218+b*4.7,c*5)*.31;
    const edge=clamp((Math.abs(x-WIDTH/2)-18)/47);
    let y=(wide-.5)*(mars?7:mercury?7.5:2.3) - 8.1;
    const peaks=n(x*.078-c*2,b*2.6);
    y+=edge*(mars?33:mercury?24:7)*clamp((peaks-.36)*(mars?2.75:2.0))**(mars?.72:1.4);
    for(const [px,pz,r] of craters) {
      const dx=x-px,dz0=Math.abs(z-pz),dz=Math.min(dz0,TILE-dz0);
      if(Math.abs(dx)<r*1.4&&dz<r*1.4) y+=impact(Math.hypot(dx,dz)/r)*r*(mercury?.92:.64);
    }
    // Even the spread-out incoming orbs should clear the terrain in the central corridor.
    return mix(Math.min(-6.3,y),y,clamp((Math.abs(x-WIDTH/2)-21)/8));
  };
  const geo=new PlaneGeometry(WIDTH,TILE,104,58).rotateX(-Math.PI/2), pos=geo.getAttribute('position');
  const shades=s.soil.map(c=>new Color(c)), light=new Color(), colors=[];
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i)+WIDTH/2,z=pos.getZ(i)+TILE/2, y=h(x,z), a=z/TILE*Math.PI*2;
    pos.setY(i,y);
    let t=n(x*.28+Math.cos(a)*3.6,Math.sin(a)*3.6)*.72+n(x*.57+Math.cos(a)*9,Math.sin(a)*9)*.28;
    const layers=mars?.065*Math.sin(y*2.1+x*.025+n(x*.10,z*.11)*.47):0;
    t=clamp(t+(y+8.1)*(mars?.062:.055)+layers);
    light.copy(t<.54?shades[0]:shades[1]).lerp(t<.54?shades[1]:shades[2],t<.54?t/.54:(t-.54)/.46);
    colors.push(light.r,light.g,light.b);
  }
  // Use periodic central differences for matching normals at tile seams.
  const normals=geo.getAttribute('normal'), dir=new Vector3();
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i)+WIDTH/2,z=pos.getZ(i)+TILE/2, d=.32;
    dir.set(h(x-d,z)-h(x+d,z),d*2,h(x,(z-d+TILE)%TILE)-h(x,(z+d)%TILE)).normalize();
    normals.setXYZ(i,dir.x,dir.y,dir.z);
  }
  geo.setAttribute('color', new BufferAttribute(new Float32Array(colors),3)); geo.computeBoundingSphere();
  const rand=randSeed(s.seed+10);
  const grit=texture(128,128,(g,w,h)=>{
    const im=g.createImageData(w,h);
    for(let k=0;k<im.data.length;k+=4) {const t=163+rand()*92; im.data[k]=im.data[k+1]=im.data[k+2]=t; im.data[k+3]=255;}
    g.putImageData(im,0,0);
  });
  grit.wrapS=grit.wrapT=RepeatWrapping;
  const uv=geo.getAttribute('uv');
  for(let i=0;i<uv.count;i++) uv.setXY(i,uv.getX(i)*20,uv.getY(i)*10);
  const mat=new MeshStandardMaterial({vertexColors:true,map:grit,roughness:1,envMapIntensity:.18});
  const tiles=Array.from({length:4},()=>{const m=new Mesh(geo,mat);m.receiveShadow=true;group.add(m);return m;});
  let scroll=0;
  return (dt,speed)=>{scroll=(scroll+dt*speed)%TILE;tiles.forEach((m,i)=>{m.position.z=22+scroll-i*TILE;});};
}

export function buildDestinations(scene, sprite, glow) {
  const position=new Vector3(), tmp=new Vector3(), globeGeo=new SphereGeometry(1,56,32);
  const skies = new Map(), landmarks = new Map(), maps = new Map();
  let active, sectorIndex=-1;
  function globe(s,p,r,group,detail=true) {
    if(!maps.has(s.id)) maps.set(s.id,bodyMap(s));
    const map=maps.get(s.id), isSun=s.id==='sun';
    const mat=isSun?new MeshBasicMaterial({map,fog:false}):new MeshStandardMaterial({map,fog:false,roughness:1,envMapIntensity:.15});
    const m=new Mesh(globeGeo,mat); m.scale.setScalar(r); m.position.copy(p); m.rotation.set(.10,s.id==='earth'?-.15:-1.19,-.15); group.add(m);
    if(s.id==='earth'||isSun) {
      const halo=sprite(glow,r*(isSun?4.5:2.5),{parent:group,color:isSun?0xff7a2e:0x46b0ff,add:true,op:isSun?.96:.50});
      // A soft glow behind the edge, without fogging out the foreground.
      halo.position.copy(p).addScaledVector(tmp.copy(p).normalize(),r*.76);
    }
    if(isSun&&detail) {
      const rand=randSeed(993);
      for(let j=0;j<17;j++) {
        const a=rand()*Math.PI*2, span=.11+rand()*.25, height=.09+rand()*.18, pts=[];
        for(let i=0;i<=45;i++) {
          const u=i/45,b=a+span*u, rr=r*(.987+Math.sin(Math.PI*u)**1.1*height);
          pts.push(new Vector3(p.x+rr*Math.cos(b),p.y+rr*Math.sin(b),p.z+4));
        }
        const line=new Line(new BufferGeometry().setFromPoints(pts),new LineBasicMaterial({color:j%3?0xff802f:0xffca70,transparent:true,opacity:.24+rand()*.36,depthWrite:false,blending:AdditiveBlending,fog:false}));
        group.add(line);
      }
    }
    return m;
  }
  function get(i) {
    if(!landmarks.has(i)) {
      const s=SECTORS[i], group=new Group(); scene.add(group);
      const skyline=new Group(), bodies=[]; group.add(skyline);
      const add=(kind,x,y,z,r,detail=true)=>{
        const m=globe(SECTORS[kind],position.set(x,y,z),r,skyline,detail); bodies.push(m); return m;
      };
      if(s.body) add(i,...s.body);
      if(s.id==='earth') add(1,65,28,-155,7);
      if(s.id==='moon') add(0,49,22,-125,17);
      if(s.id==='mars') {
        add(1,-59,30,-151,5.6).scale.y*=.72;
        add(1,-40,34,-151,2.6).scale.y*=.81;
      }
      if(s.id==='mercury') add(4,61,23,-136,12,false);
      const terrain=s.soil?ground(s,group):null;
      landmarks.set(i,{group,skyline,bodies,terrain}); skies.set(i,skyMap(s));
    }
    return landmarks.get(i);
  }
  return {
    set(i) {
      if(i===sectorIndex) return;
      if(active) active.group.visible=false;
      sectorIndex=i; active=get(i); active.group.visible=true; active.terrain?.(0,0);
      scene.background=skies.get(i); scene.fog.color.set(SECTORS[i].fog);
      scene.fog.near=i===0?35:48; scene.fog.far=i===0?153:181;
    },
    update(dt,speed) {
      if(!active) return;
      active.bodies.forEach((body,i)=>{body.rotation.y+=dt*(i?-.011:.014);});
      active.terrain?.(dt,speed);
    },
    fit(aspect,px,py,arena=0) {
      const sky=skies.get(sectorIndex); if(!sky) return;
      // Keep the planetary landmark in frame when the arena camera looks farther down.
      active.skyline.position.y=-arena*(sectorIndex===4?16:10);
      const rx=Math.min(1,aspect/2)*.89, ry=Math.min(1,2/aspect)*.89;
      sky.repeat.set(rx,ry); sky.offset.set((1-rx)*(.5+px*.25),(1-ry)*(.50+py*.29));
    },
  };
}
