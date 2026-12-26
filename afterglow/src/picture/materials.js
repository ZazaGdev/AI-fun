import { DoubleSide, MeshBasicMaterial, MeshStandardMaterial } from 'three';

// Adds a part of the surface's own colour as light, for what would else be muddy: the inside of the carriage and the bots.
export function lifted(material, amount) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLift = { value: amount };
    shader.fragmentShader = `uniform float uLift;\n${shader.fragmentShader}`
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uLift;');
  };
  material.customProgramCacheKey = () => 'lifted';
  return material;
}

// What the sunny ground and the city throw onto walls in shade. Lights cannot tell a wall in shade from one in the sun, and
// the sunny parts and the stripes on the floor must not change, so it is added only where little light arrives directly.
const THROWN_ON_WALLS = 'vec3(0.14, 0.19, 0.26)';

export function thrownOnWalls(material) {
  const before = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      float sunned = dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(diffuseColor.rgb, vec3(1.0)), 0.05);
      float upward = dot(normal, viewMatrix[1].xyz);
      reflectedLight.indirectDiffuse += diffuseColor.rgb * ${THROWN_ON_WALLS} * (1.0 - upward * upward) * (1.0 - smoothstep(0.24, 0.6, sunned));`);
  };
  material.customProgramCacheKey = () => `walls ${key}`;
  return material;
}

// `walls` is off for what stands in the hand's own scene, where up is not up.
export function createMaterials(env, { walls = true } = {}) {
  const standard = (more) => new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...more });
  const shiny = (more) => standard({ envMap: env, ...more });
  const shaded = walls ? thrownOnWalls : (material) => material;
  const materials = {
    paint: shaded(standard()),
    satin: shaded(shiny({ roughness: 0.42, envMapIntensity: 0.35 })),
    metal: shiny({ roughness: 0.34, metalness: 0.75, envMapIntensity: 1.1 }),
    glass: shiny({ roughness: 0.03, metalness: 0.2, envMapIntensity: 1.25, transparent: true, opacity: 0.14, depthWrite: false, side: DoubleSide }),
    // The train's near windows: over an orange bot the bluish sheen of `glass` turns it red-pink.
    pane: shiny({ roughness: 0.03, metalness: 0.2, envMapIntensity: 1.25, transparent: true, opacity: 0.04, depthWrite: false }),
    screen: shaded(shiny({ roughness: 0.12, envMapIntensity: 0.8 })),
    inner: shaded(lifted(standard(), 0.34)),
    leaf: shaded(standard({ roughness: 0.8, side: DoubleSide })),
    lamp: new MeshBasicMaterial({ vertexColors: true }),
  };
  materials.lamp.userData.noShadow = true;
  return materials;
}
