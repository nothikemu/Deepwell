/**
 * The sea in cross section, composed over the rendered picture: refraction, colour absorption, a
 * rippled reflection of the rig above, caustics and foam where the legs break the surface.
 */
import * as THREE from "three";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../viewport";

const WATER_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uWaterline: { value: -100 },
    uViewLeft: { value: 0 },
    uShallow: { value: new THREE.Color(0x214365) },
    uDeep: { value: new THREE.Color(0x101c30) },
    uSurface: { value: new THREE.Color(0x518399) },
    uFoam: { value: new THREE.Color(0xb9d8d8) },
    uLegs: { value: new THREE.Vector4(-100, -100, -100, -100) },
    uDay: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uWaterline, uViewLeft, uDay;
    uniform vec3 uShallow, uDeep, uSurface, uFoam;
    uniform vec4 uLegs;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5453); }
    float legFoam(float x, float left, float right) {
      if (x < left - 6.0 || x > right + 6.0) return 0.0;
      float edge = min(abs(x - left), abs(x - right));
      return clamp(1.0 - edge / 6.0, 0.25, 1.0);
    }
    void main() {
      vec2 size = vec2(${LOGICAL_WIDTH}.0, ${LOGICAL_HEIGHT}.0);
      vec2 px = floor(vUv * size) + 0.5;
      float wx = px.x + uViewLeft;
      float wave = sin(wx * 0.09 + uTime * 1.7) * 1.2 + sin(wx * 0.031 - uTime * 0.9) * 1.6;
      float surface = floor(uWaterline + wave);
      vec4 base = texture2D(tDiffuse, vUv);
      if (px.y > surface) {
        gl_FragColor = base;
        return;
      }
      float depth = surface - px.y;
      vec2 texel = 1.0 / size;
      float wobble = sin(px.y * 0.35 + uTime * 2.2 + wx * 0.02) * (0.6 + min(depth, 60.0) * 0.035);
      vec3 under = texture2D(tDiffuse, vUv + vec2(wobble * texel.x, 0.0)).rgb;
      vec3 absorb = exp(-vec3(0.03, 0.013, 0.008) * depth);
      vec3 water = mix(uShallow, uDeep, clamp(depth / 140.0, 0.0, 1.0));
      vec3 color = mix(water, under * absorb + water * 0.45, exp(-depth / 110.0));
      float mirror = (2.0 * surface - px.y) / size.y;
      if (mirror < 1.0) {
        float shimmer = sin(px.y * 0.7 + uTime * 3.0 + wx * 0.015) * (1.0 + depth * 0.09);
        vec3 reflected = texture2D(tDiffuse, vec2(vUv.x + shimmer * texel.x, mirror)).rgb;
        float broken = step(0.22, hash(vec2(floor((wx + uTime * 9.0) / 7.0), floor(px.y / 2.0))));
        color = mix(color, reflected * vec3(0.78, 0.92, 1.05), 0.62 * exp(-depth / 36.0) * broken);
      }
      float caustic = smoothstep(0.82, 1.0, sin(wx * 0.11 + sin(px.y * 0.23 + uTime) * 2.0 + uTime * 0.6));
      color += uSurface * caustic * 0.18 * exp(-depth / 42.0) * uDay;
      if (depth < 1.0) {
        float sparkle = step(0.32, hash(vec2(floor(wx / 3.0), floor(uTime * 2.0))));
        color = mix(color, uFoam, 0.45 + 0.35 * sparkle);
      } else if (depth < 2.0) {
        color = mix(color, uSurface, 0.6);
      }
      float leg = max(legFoam(px.x, uLegs.x, uLegs.y), legFoam(px.x, uLegs.z, uLegs.w));
      if (depth < 5.0 && leg > 0.0) {
        float bubbles = step(0.5, hash(vec2(floor(wx / 2.0), floor(px.y / 2.0) + floor(uTime * 3.0))));
        color = mix(color, uFoam, leg * bubbles * (1.0 - depth / 5.0));
      }
      gl_FragColor = vec4(color, 1.0);
    }`,
};

export class WaterPass extends ShaderPass {
  constructor() {
    super(WATER_SHADER);
  }

  set(values: {
    time: number;
    waterline: number;
    viewLeft: number;
    shallow: THREE.Color;
    deep: THREE.Color;
    surface: THREE.Color;
    foam: THREE.Color;
    legs: THREE.Vector4;
    day: number;
  }): void {
    const u = this.uniforms as typeof WATER_SHADER.uniforms;
    u.uTime.value = values.time;
    u.uWaterline.value = values.waterline;
    u.uViewLeft.value = values.viewLeft;
    u.uShallow.value.copy(values.shallow);
    u.uDeep.value.copy(values.deep);
    u.uSurface.value.copy(values.surface);
    u.uFoam.value.copy(values.foam);
    u.uLegs.value.copy(values.legs);
    u.uDay.value = values.day;
  }
}
