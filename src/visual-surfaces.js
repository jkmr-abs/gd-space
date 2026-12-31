// Object-space finishes. Rock texture wraps jagged meshes without depending on their UVs.
import { Color, MeshPhysicalMaterial } from 'three';

const noise = /* glsl */`
  float hash3(vec3 p) {
    p = fract(p * .3183099 + vec3(.11,.37,.73)) * 17.;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float grain3(vec3 p) {
    vec3 i = floor(p), u = fract(p);
    u = u*u*(3.-2.*u);
    vec2 a = vec2(mix(hash3(i),hash3(i+vec3(1,0,0)),u.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),u.x));
    i.z += 1.;
    vec2 b = vec2(mix(hash3(i),hash3(i+vec3(1,0,0)),u.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),u.x));
    return mix(mix(a.x,a.y,u.y),mix(b.x,b.y,u.y),u.z);
  }
`;

export function stoneFinish(material, kind) {
  const ore = kind === 'ore', terrain = kind === 'terrain';
  material.customProgramCacheKey = () => `reactor-stone-${kind}`;
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 surfacePoint;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nsurfacePoint = position;');
    shader.fragmentShader = `varying vec3 surfacePoint;\n${noise}\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      #include <color_fragment>
      vec3 stoneP = surfacePoint * ${ore ? '2.9' : '3.7'};
      float stoneBase = grain3(stoneP);
      float stoneFine = grain3(stoneP * 5.);
      float stratum = (stoneP.y + stoneP.x*.39 + stoneP.z*.23) * ${terrain ? '3.6' : '2.3'} + stoneBase*2.5;
      float seams = 1.-smoothstep(.018,.15,abs(fract(stratum)-.5));
      float flecks = smoothstep(.69,.88,stoneFine);
      float stoneHeight = stoneBase*.30 + stoneFine*.08 - seams*.06;
      diffuseColor.rgb *= .59 + stoneBase*.56 + stoneFine*.20 - seams*.18;
      diffuseColor.rgb += diffuseColor.rgb * flecks * .24;
      ${ore ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.27,.62), seams * smoothstep(.48,.78,stoneBase) * .65);' : ''}
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (stoneFine - .5)*.24, .18, 1.);`);
    // Screen derivatives recover the local slope of the stone grain in view space.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */`
      #include <normal_fragment_maps>
      vec3 dxStone = dFdx(-vViewPosition), dyStone = dFdy(-vViewPosition);
      vec3 rxStone = cross(dyStone, normal), ryStone = cross(normal, dxStone);
      float detStone = dot(dxStone, rxStone);
      vec3 gradStone = sign(detStone) * (dFdx(stoneHeight)*rxStone + dFdy(stoneHeight)*ryStone);
      normal = normalize(max(abs(detStone),1e-8)*normal - ${ore ? '.26' : '.15'}*gradStone);
    `);
    if (ore) shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(.27,.065,.24) * seams * smoothstep(.55,.85,stoneBase);');
  };
  return material;
}

export function crystalFinish(color, glow = color) {
  const material = new MeshPhysicalMaterial({ color, emissive: glow, emissiveIntensity: .30, flatShading: true, roughness: .24, metalness: .22, clearcoat: .8, clearcoatRoughness: .16 });
  material.customProgramCacheKey = () => 'reactor-crystal';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 gemPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ngemPoint = position;');
    shader.fragmentShader = 'varying vec3 gemPoint;\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      #include <color_fragment>
      float strata = sin(gemPoint.y*9. + gemPoint.x*2.) * .5 + .5;
      float tip = smoothstep(.1,1.1,gemPoint.y);
      diffuseColor.rgb *= mix(.55,1.35,tip) * mix(.76,1.06,strata);
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= .40 + tip*1.6 + pow(strata,12.)*.46;');
  };
  return material;
}

export function finishShip(model) {
  const materials = new Map();
  model.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const original = mesh.material, name = original.name;
    if (!['white', 'blue', 'navy', 'steel', 'gold', 'glass', 'cyan'].includes(name)) return;
    if (!materials.has(original)) {
      const paint = new MeshPhysicalMaterial({ color: original.color, roughness: original.roughness, metalness: original.metalness, emissive: original.emissive, emissiveIntensity: original.emissiveIntensity, name });
      paint.clearcoat = .40; paint.clearcoatRoughness = .28; paint.envMapIntensity = 1.18;
      if (name === 'white') { paint.color.set(0xc1c0ad); paint.roughness = .43; paint.metalness = .38; }
      if (name === 'blue') { paint.color.set(0x596e63); paint.metalness = .52; paint.roughness = .46; }
      if (name === 'navy') paint.color.set(0x293438);
      if (name === 'steel') { paint.color.set(0x858d89); paint.metalness = .78; }
      if (name === 'gold') { paint.color.set(0xc28635); paint.metalness = .49; }
      if (['white', 'blue', 'navy', 'steel', 'gold'].includes(name)) {
        paint.customProgramCacheKey = () => 'spaceport-brushed-plate';
        paint.onBeforeCompile = (s) => {
          s.vertexShader = 'varying vec3 plateP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nplateP = position;');
          s.fragmentShader = `varying vec3 plateP;\n${noise}\n` + s.fragmentShader.replace('#include <color_fragment>', /* glsl */`
            #include <color_fragment>
            float dirt = grain3(plateP*8.);
            float scratch = smoothstep(.58,.87,grain3(plateP*vec3(14.,54.,97.))) * grain3(plateP*vec3(2.8,19.,23.));
            diffuseColor.rgb *= .73 + dirt*.43;
            diffuseColor.rgb += (.028+diffuseColor.rgb*.22)*scratch;
          `).replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+.29*(dirt-.4)-scratch*.09,.16,.94);');
        };
      }
      if (name === 'cyan') paint.emissiveIntensity = 1.35;
      if (name === 'glass') {
        paint.transparent = true; paint.opacity = .20; paint.depthWrite = false; paint.envMapIntensity = 2.1;
        paint.roughness = .1; paint.clearcoatRoughness = .09;
      }
      materials.set(original, paint);
    }
    mesh.material = materials.get(original);
    if (name === 'glass') mesh.renderOrder = 2;
  });
}

// Colors used by the actual local lights as well as their visible glow.
export const reactorBlue = new Color(0x52bbff);
export const reactorGold = new Color(0xffae3e);
