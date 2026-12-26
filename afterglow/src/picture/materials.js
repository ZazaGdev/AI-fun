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

export function createMaterials(env) {
  const standard = (more) => new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, ...more });
  const shiny = (more) => standard({ envMap: env, ...more });
  const materials = {
    paint: standard(),
    satin: shiny({ roughness: 0.42, envMapIntensity: 0.35 }),
    metal: shiny({ roughness: 0.34, metalness: 0.75, envMapIntensity: 1.1 }),
    glass: shiny({ roughness: 0.03, metalness: 0.2, envMapIntensity: 1.25, transparent: true, opacity: 0.14, depthWrite: false, side: DoubleSide }),
    screen: shiny({ roughness: 0.12, envMapIntensity: 0.8 }),
    inner: lifted(standard(), 0.34),
    leaf: standard({ roughness: 0.8, side: DoubleSide }),
    lamp: new MeshBasicMaterial({ vertexColors: true }),
  };
  materials.lamp.userData.noShadow = true;
  return materials;
}
