// Engine ribbons follow the two moving nozzles in world space.
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';

export function createExhaust(scene, ship, flames) {
  const count = 22, step = 1 / 60;
  const positions = new Float32Array(count * 4 * 3), uvs = new Float32Array(count * 4 * 2), indices = [];
  const points = flames.map(() => Array.from({ length: count }, () => new Vector3()));
  const sockets = flames.map(() => new Vector3()), nozzle = new Vector3(0,0,.13);
  const tail = new Vector3(), driftDir = new Vector3(), side = new Vector3(), up = new Vector3(0,1,0);
  const buffer = new BufferGeometry();
  for (let trail = 0; trail < 2; trail++) for (let i = 0; i < count; i++) {
    const v = (trail * count + i) * 2;
    uvs.set([0, i / (count-1), 1, i / (count-1)], v*2);
    if (i < count-1) indices.push(v,v+1,v+2,v+2,v+1,v+3);
  }
  buffer.setAttribute('position', new BufferAttribute(positions,3).setUsage(DynamicDrawUsage));
  buffer.setAttribute('uv', new BufferAttribute(uvs,2)); buffer.setIndex(indices);
  const mat = new ShaderMaterial({ side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending,
    uniforms: { tint: { value: new Color(0xff8137) }, clock: { value: 0 } },
    vertexShader: 'varying vec2 p; void main(){p=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: /* glsl */`varying vec2 p; uniform vec3 tint; uniform float clock;
      void main(){ float band=max(0.,1.-abs(2.*p.x-1.)); float fade=pow(1.-p.y,1.9);
        float core=pow(band,7.) * (1.-p.y); float flutter=.78+.22*cos(p.y*29.-clock*24.);
        gl_FragColor=vec4(mix(tint, vec3(1.,.92,.78),core*.75), fade * (pow(band,2.6)*.64+core*.23) * flutter);
        #include <colorspace_fragment>
      }` });
  const ribbon = new Mesh(buffer, mat); ribbon.frustumCulled = false; ribbon.renderOrder = 1; scene.add(ribbon);
  let carry = 0, ready = false;
  return (dt, time, speed, boost, visible, arena) => {
    ribbon.visible = visible;
    if (!visible) { ready = false; return; }
    ship.updateMatrixWorld(true);
    tail.set(0,0,1).transformDirection(ship.matrixWorld);
    driftDir.copy(tail); if (!arena) driftDir.set(0,0,1);
    flames.forEach(({ f }, i) => sockets[i].copy(f.position).add(nozzle).applyMatrix4(ship.matrixWorld));
    carry += dt;
    const samples = Math.min(4, Math.floor(carry / step));
    if (!ready || samples) {
      const drift = arena ? 5+speed*.26 : (boost?22:10)+speed*.52;
      points.forEach((line, t) => {
        const p = sockets[t];
        if (!ready || line[0].distanceToSquared(p)>42) line.forEach((v,i) => v.copy(p).addScaledVector(driftDir,i*step*drift));
        else {
          for(let i=count-1;i>=samples;i--) line[i].copy(line[i-samples]).addScaledVector(driftDir,step*samples*drift);
          for(let i=0;i<samples;i++) line[i].copy(p).addScaledVector(driftDir,i*step*drift);
        }
      });
      ready = true; carry %= step;
    }
    sockets.forEach((p,t) => {
      const line = points[t];
      line.forEach((sample,i) => {
        const head = i===0?p:sample, width = (.21+i*.016)*(boost?1.4:1);
        if(arena) {
          side.subVectors(line[Math.min(count-1,i+1)],i>1?line[i-1]:p).cross(up);
          if(side.lengthSq()<1e-6) side.copy(tail).cross(up);
          side.normalize();
        } else side.set(1,0,0);
        positions.set([head.x-width*side.x,head.y,head.z-width*side.z,head.x+width*side.x,head.y,head.z+width*side.z],(t*count+i)*6);
      });
    });
    buffer.attributes.position.needsUpdate = true;
    mat.uniforms.clock.value = time; mat.uniforms.tint.value.setHex(boost ? 0xffbf50 : 0xff7530);
  };
}
