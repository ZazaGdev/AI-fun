// The last pass: the bright light folded into what a screen can show, the violet of a lost fight, and a dither against bands in the dark.
export const FinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCold: { value: 0 },
    uExposure: { value: 1.15 },
    uSeed: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uCold;
    uniform float uExposure;
    uniform float uSeed;
    varying vec2 vUv;

    void main() {
      vec3 c = max(texture2D(tDiffuse, vUv).rgb, 0.0) * uExposure;
      float peak = max(c.r, max(c.g, c.b));
      c = mix(c, vec3(peak), smoothstep(1.5, 9.0, peak) * 0.75);
      c = 1.0 - exp(-c);
      float grey = dot(c, vec3(0.3, 0.55, 0.15));
      c = mix(c, pow(grey, 0.8) * vec3(0.8, 0.55, 1.6) + vec3(0.008, 0.003, 0.028), uCold * 0.85);
      vec2 off = vUv - 0.5;
      c *= 1.0 - dot(off, off) * (0.45 + 0.35 * uCold);
      c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      float a = fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453);
      float b = fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(39.3468, 11.135))) * 43758.5453);
      gl_FragColor = vec4(c + (a + b - 1.0) / 255.0, 1.0);
    }
  `,
};
