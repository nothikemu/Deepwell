/** Light you can see in the air: lamp cones with dust, the beacon sweep, sun shafts and sea mist. */
import * as THREE from "three";
import { createStream } from "../../core/random";
import type { Materials } from "../materials";

const NOISE = /* glsl */ `
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;

const additive = (uniforms: Record<string, THREE.IUniform>, vertex: string, fragment: string) =>
  new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

function coneMaterial(colour: number): THREE.ShaderMaterial {
  return additive(
    {
      uColour: { value: new THREE.Color(colour) },
      uIntensity: { value: 0 },
      uTime: { value: 0 },
    },
    /* glsl */ `
      varying vec3 vNormal, vView, vWorld;
      varying float vAlong;
      uniform float uTime;
      void main() {
        vAlong = uv.y;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 view = viewMatrix * world;
        vNormal = normalize(normalMatrix * normal);
        vView = -view.xyz;
        gl_Position = projectionMatrix * view;
      }`,
    /* glsl */ `
      uniform vec3 uColour;
      uniform float uIntensity, uTime;
      varying vec3 vNormal, vView, vWorld;
      varying float vAlong;
      ${NOISE}
      void main() {
        float soft = pow(abs(dot(normalize(vNormal), normalize(vView))), 1.6);
        float fade = pow(vAlong, 1.5);
        float dust = 0.72 + 0.56 * noise(vWorld * 1.7 + vec3(uTime * 0.12, -uTime * 0.21, 0.0));
        gl_FragColor = vec4(uColour * uIntensity * soft * fade * dust, 1.0);
      }`,
  );
}

/** A cone with its point at the origin, opening downward (or along +x for a beam). */
function coneGeometry(radius: number, length: number): THREE.ConeGeometry {
  const geometry = new THREE.ConeGeometry(radius, length, 24, 1, true);
  geometry.translate(0, -length / 2, 0);
  return geometry;
}

export class LampCone {
  readonly group = new THREE.Group();
  private readonly cone: THREE.ShaderMaterial;
  private readonly motes: THREE.ShaderMaterial;

  constructor(mats: Materials, colour: number, radius: number, length: number, seed: number) {
    this.cone = mats.own(coneMaterial(colour));
    this.group.add(new THREE.Mesh(coneGeometry(radius, length), this.cone));

    const stream = createStream(seed, "motes");
    const count = 46;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const depth = stream.next();
      const spread = radius * depth * Math.sqrt(stream.next());
      const angle = stream.next() * Math.PI * 2;
      positions.set(
        [Math.cos(angle) * spread, -depth * length, Math.sin(angle) * spread * 0.5],
        i * 3,
      );
      phases[i] = stream.next() * Math.PI * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
    this.motes = mats.own(
      additive(
        {
          uColour: { value: new THREE.Color(colour) },
          uIntensity: { value: 0 },
          uTime: { value: 0 },
          uSize: { value: 2 },
        },
        /* glsl */ `
          attribute float phase;
          uniform float uTime, uSize;
          varying float vTwinkle;
          void main() {
            vec3 p = position;
            p.x += sin(uTime * 0.31 + phase) * 0.22;
            p.y += sin(uTime * 0.23 + phase * 2.0) * 0.18;
            vTwinkle = 0.35 + 0.65 * abs(sin(uTime * 0.9 + phase * 3.0));
            gl_PointSize = uSize;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        /* glsl */ `
          uniform vec3 uColour;
          uniform float uIntensity;
          varying float vTwinkle;
          void main() { gl_FragColor = vec4(uColour * uIntensity * vTwinkle * 2.2, 1.0); }`,
      ),
    );
    this.group.add(new THREE.Points(geometry, this.motes));
  }

  update(level: number, time: number, pixelSize: number): void {
    this.group.visible = level > 0.01;
    this.cone.uniforms.uIntensity!.value = level * 0.24;
    this.cone.uniforms.uTime!.value = time;
    this.motes.uniforms.uIntensity!.value = level * 0.12;
    this.motes.uniforms.uTime!.value = time;
    this.motes.uniforms.uSize!.value = pixelSize;
    this.motes.visible = pixelSize > 0;
  }
}

/** A lighthouse pair of beams turning about the vertical, so they sweep past the viewer. */
export class BeaconBeam {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;

  constructor(mats: Materials) {
    this.material = mats.own(coneMaterial(0xffe6a8));
    for (const side of [1, -1]) {
      const beam = new THREE.Mesh(coneGeometry(1.5, 16), this.material);
      beam.rotation.z = (side * Math.PI) / 2;
      this.group.add(beam);
    }
  }

  update(level: number, time: number): void {
    this.group.visible = level > 0.01;
    this.group.rotation.y = time * 0.9;
    this.material.uniforms.uIntensity!.value = level * 0.2;
    this.material.uniforms.uTime!.value = time;
  }
}

/** Slanted shafts of sun between the decks, strongest when the sun is low. */
export class SunShafts {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;

  constructor(mats: Materials) {
    this.material = mats.own(
      additive(
        {
          uColour: { value: new THREE.Color(0xffd9a0) },
          uIntensity: { value: 0 },
          uTime: { value: 0 },
        },
        /* glsl */ `
          varying vec2 vUv; varying vec3 vWorld;
          void main() {
            vUv = uv;
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        /* glsl */ `
          uniform vec3 uColour; uniform float uIntensity, uTime;
          varying vec2 vUv; varying vec3 vWorld;
          ${NOISE}
          void main() {
            float across = smoothstep(0.0, 0.5, vUv.x) * smoothstep(1.0, 0.5, vUv.x);
            float along = smoothstep(0.0, 0.7, vUv.y);
            float n = 0.5 + noise(vec3(vWorld.x * 0.8 - uTime * 0.1, vWorld.y * 0.1, 0.0));
            gl_FragColor = vec4(uColour * uIntensity * across * along * n, 1.0);
          }`,
      ),
    );
    const places: [number, number, number, number][] = [
      [20, -11.5, 2.4, 11],
      [33, -12, 1.2, 10],
      [49, -13, 2, 7],
      [58.5, -12.5, 1.1, 8],
      [77, -10.5, 2.6, 12],
      [81.5, -32, 1.6, 9],
    ];
    for (const [x, y, width, height] of places) {
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(width, height), this.material);
      shaft.position.set(x, y, 1.3);
      this.group.add(shaft);
    }
  }

  update(level: number, colour: number, azimuth: number, time: number): void {
    this.group.visible = level > 0.005;
    this.material.uniforms.uIntensity!.value = level;
    (this.material.uniforms.uColour!.value as THREE.Color).setHex(colour);
    this.material.uniforms.uTime!.value = time;
    const tilt = -(azimuth * Math.PI) / 180;
    for (const shaft of this.group.children) shaft.rotation.z = tilt * 0.55;
  }
}

/** Low drifting mist where the sea meets the legs. */
export class SeaMist {
  readonly group = new THREE.Group();
  private readonly material: THREE.ShaderMaterial;

  constructor(mats: Materials) {
    this.material = mats.own(
      new THREE.ShaderMaterial({
        uniforms: {
          uColour: { value: new THREE.Color(0xaecbdc) },
          uIntensity: { value: 0.2 },
          uTime: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv; varying vec3 vWorld;
          void main() {
            vUv = uv;
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uColour; uniform float uIntensity, uTime;
          varying vec2 vUv; varying vec3 vWorld;
          ${NOISE}
          void main() {
            float band = sin(vUv.y * 3.14159);
            float n = noise(vec3(vWorld.x * 0.22 + uTime * 0.18, vWorld.y * 0.9, 0.0));
            float n2 = noise(vec3(vWorld.x * 0.6 - uTime * 0.11, vWorld.y * 1.8, 3.0));
            float alpha = uIntensity * band * smoothstep(0.35, 0.95, n * 0.7 + n2 * 0.5);
            gl_FragColor = vec4(uColour, alpha);
          }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    const mist = new THREE.Mesh(new THREE.PlaneGeometry(130, 3.4), this.material);
    mist.position.set(48, -36.9, 1.6);
    this.group.add(mist);
  }

  update(colour: number, night: number, time: number): void {
    (this.material.uniforms.uColour!.value as THREE.Color).setHex(colour);
    this.material.uniforms.uIntensity!.value = 0.28 + night * 0.12;
    this.material.uniforms.uTime!.value = time;
  }
}
