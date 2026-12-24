/** A soft vignette and a touch of dither, applied after tone mapping. */
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uNight: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uNight;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float d = distance(vUv, vec2(0.5, 0.52));
      float vignette = 1.0 - smoothstep(0.42, 0.86, d) * (0.28 + uNight * 0.12);
      vec3 color = base.rgb * vignette;
      color = mix(color, color * vec3(0.92, 0.97, 1.08), uNight * 0.6);
      color += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
      gl_FragColor = vec4(color, 1.0);
    }`,
};

export class GradePass extends ShaderPass {
  constructor() {
    super(GRADE_SHADER);
  }

  set night(value: number) {
    (this.uniforms as typeof GRADE_SHADER.uniforms).uNight.value = value;
  }
}
