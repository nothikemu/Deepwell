/**
 * Everything beyond the station, in logical picture pixels with its own camera so each layer can
 * move at its own parallax. The horizon stays put while the rig scrolls.
 */
import * as THREE from "three";
import { createStream } from "../../core/random";
import { DECK } from "../../content/deck";
import { TILE_PX } from "../../core/units";
import type { Daylight } from "../daylight";
import { StaticBatch } from "../geo";
import type { Materials } from "../materials";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from "../viewport";

const REFERENCE_X = (DECK.width * TILE_PX) / 2;
const SEA_PX = DECK.seaLevelRow * TILE_PX;
const BASE_HORIZON = 150;

const SKY_SHADER = {
  vertex: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragment: /* glsl */ `
    uniform vec3 uTop, uHorizon, uSea, uHaze, uSunColor;
    uniform vec2 uSun;
    uniform float uHorizonY, uStars, uTime, uScroll, uMoon, uDay;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec2 px = floor(vUv * vec2(${LOGICAL_WIDTH}.0, ${LOGICAL_HEIGHT}.0)) + 0.5;
      vec3 color;
      float d = distance(px, uSun);
      if (px.y >= uHorizonY) {
        float t = clamp((px.y - uHorizonY) / (${LOGICAL_HEIGHT}.0 - uHorizonY), 0.0, 1.0);
        color = mix(uHorizon, uTop, smoothstep(0.0, 1.0, pow(t, 0.75)));
        vec2 cell = floor(vec2(px.x + uScroll, px.y));
        float star = hash(cell);
        if (star > 0.9965 && t > 0.08) {
          float twinkle = 0.55 + 0.45 * sin(uTime * (1.0 + star * 3.0) + star * 40.0);
          color += vec3(0.75, 0.8, 1.0) * twinkle * uStars;
        }
        if (uMoon < 0.5) {
          color += uSunColor * exp(-d / 34.0) * 0.45;
          if (d < 9.0) color = uSunColor * 2.2;
        } else {
          color += uSunColor * exp(-d / 26.0) * 0.14;
          if (d < 8.0 && distance(px, uSun + vec2(4.0, 2.0)) > 7.0) color = vec3(1.25, 1.35, 1.6);
        }
        color += uHaze * 0.35 * exp(-(px.y - uHorizonY) / 14.0);
      } else {
        float t = clamp((uHorizonY - px.y) / max(uHorizonY, 1.0), 0.0, 1.0);
        color = mix(mix(uSea, uHaze, 0.55), uSea * 0.5, smoothstep(0.0, 0.85, t));
        float row = floor(uHorizonY - px.y);
        float swell = sin(px.x * 0.045 + row * 0.9 + uTime * 0.7) + sin(px.x * 0.017 - uTime * 0.4 + row * 0.31);
        color += uHorizon * 0.09 * step(1.45, swell) * (1.0 - t);
        float column = abs(px.x - uSun.x);
        float spread = 6.0 + row * 0.55;
        float glint = hash(vec2(floor((px.x + uScroll * 0.3) / 3.0), row + floor(uTime * 2.5)));
        if (column < spread && glint > 0.72 && uSun.y > uHorizonY) {
          color += uSunColor * (1.0 - column / spread) * (1.0 - t * 0.7) * (uMoon > 0.5 ? 0.45 : 0.85);
        }
        if (row < 1.0) color = mix(color, uHaze, 0.7);
      }
      gl_FragColor = vec4(color, 1.0);
    }`,
};

export interface BackdropFrame {
  /** Lights over Port Remnant for festivals you joined. */
  festival: readonly number[];
  camX: number;
  camY: number;
  daylight: Daylight;
  time: number;
  dt: number;
  reducedMotion: boolean;
}

interface Layer {
  group: THREE.Group;
  factor: number;
  silhouette: THREE.MeshBasicMaterial;
  lights: THREE.MeshBasicMaterial;
  /** How much the layer keeps its own colour against the haze. */
  depth: number;
}

export class Backdrop {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(0, LOGICAL_WIDTH, LOGICAL_HEIGHT, 0, -1000, 1000);

  private readonly sky: THREE.ShaderMaterial;
  private readonly layers: Layer[] = [];
  private readonly clouds: { mesh: THREE.Mesh; base: number; speed: number }[] = [];
  private readonly cloudMaterial: THREE.MeshBasicMaterial;
  private readonly gulls: THREE.Group[] = [];
  private readonly boat = new THREE.Group();
  private readonly window: THREE.MeshBasicMaterial;

  constructor(private readonly mats: Materials) {
    this.sky = mats.own(
      new THREE.ShaderMaterial({
        vertexShader: SKY_SHADER.vertex,
        fragmentShader: SKY_SHADER.fragment,
        depthWrite: false,
        uniforms: {
          uTop: { value: new THREE.Color() },
          uHorizon: { value: new THREE.Color() },
          uSea: { value: new THREE.Color() },
          uHaze: { value: new THREE.Color() },
          uSunColor: { value: new THREE.Color() },
          uSun: { value: new THREE.Vector2(120, 260) },
          uHorizonY: { value: BASE_HORIZON },
          uStars: { value: 0 },
          uTime: { value: 0 },
          uScroll: { value: 0 },
          uMoon: { value: 0 },
          uDay: { value: 1 },
        },
      }),
    );
    const skyMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(LOGICAL_WIDTH, LOGICAL_HEIGHT),
      this.sky,
    );
    skyMesh.position.set(LOGICAL_WIDTH / 2, LOGICAL_HEIGHT / 2, -900);
    this.scene.add(skyMesh);

    const stream = createStream(6, "backdrop");

    this.cloudMaterial = mats.own(
      new THREE.MeshBasicMaterial({
        map: mats.textures.get("cloud").map,
        transparent: true,
        depthWrite: false,
      }),
    );
    for (let i = 0; i < 7; i += 1) {
      const scale = 1 + stream.next() * 1.2;
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(64 * scale, 24 * scale),
        this.cloudMaterial,
      );
      mesh.position.set(0, 70 + stream.next() * 130, -800 + i);
      this.scene.add(mesh);
      this.clouds.push({ mesh, base: stream.next() * 900, speed: 0.8 + stream.next() * 1.6 });
    }

    this.window = mats.own(new THREE.MeshBasicMaterial({ color: 0xffb35e }));
    this.buildCoast(stream);
    this.buildOffshore();
    this.buildBoat();
    this.buildGulls();
    for (const layer of this.layers) this.weld(layer.group);
    // Unwelded, so each can be lit by its festival.
    for (let i = 0; i < 12; i += 1) {
      const lamp = new THREE.Mesh(
        new THREE.BoxGeometry(3, 3, 1),
        this.mats.own(new THREE.MeshBasicMaterial()),
      );
      lamp.position.set(628 + i * 9, 6 + (i % 2) * 2, 1);
      lamp.visible = false;
      this.coast!.group.add(lamp);
      this.festival.push(lamp);
    }
    this.weld(this.boat);
  }

  private coast: Layer | null = null;
  private readonly festival: THREE.Mesh[] = [];

  private layer(factor: number, z: number, depth: number): Layer {
    const group = new THREE.Group();
    group.position.z = z;
    this.scene.add(group);
    const layer: Layer = {
      group,
      factor,
      depth,
      silhouette: this.mats.own(new THREE.MeshBasicMaterial()),
      lights: this.mats.own(new THREE.MeshBasicMaterial({ color: 0xffd88d })),
    };
    this.layers.push(layer);
    return layer;
  }

  private rect(
    layer: Layer,
    x: number,
    y: number,
    w: number,
    h: number,
    material = layer.silhouette,
  ) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1), material);
    mesh.position.set(x + w / 2, y + h / 2, 0);
    layer.group.add(mesh);
    return mesh;
  }

  /** Fold a layer's loose boxes into one mesh per material. */
  private weld(group: THREE.Group): void {
    const batch = new StaticBatch();
    for (const child of [...group.children]) {
      if (!(child instanceof THREE.Mesh)) continue;
      const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      mesh.updateMatrix();
      batch.add(mesh.geometry.applyMatrix4(mesh.matrix), mesh.material, { x: 0, y: 0, z: 0 });
      group.remove(mesh);
    }
    group.add(batch.build({ cast: false, receive: false }));
  }

  private line(layer: Layer, x0: number, y0: number, x1: number, y1: number, width = 1) {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(length, width, 1), layer.silhouette);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
    mesh.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    layer.group.add(mesh);
  }

  /** The coast and Port Remnant: a flooded rail terminus with its row of little gold lights. */
  private buildCoast(stream: ReturnType<typeof createStream>): void {
    const coast = this.layer(0.12, -700, 0.55);
    this.coast = coast;
    for (let x = -140; x < 800; x += 18) {
      const rise = x > 330 ? 3 + stream.next() * 6 : 2 + stream.next() * 4;
      this.rect(coast, x, -2, 20, rise);
    }
    // Town blocks.
    for (let x = 404; x < 620; x += 9) {
      const h = 6 + Math.floor(stream.next() * 12);
      this.rect(coast, x, 2, 8, h);
      if (stream.next() > 0.45) this.rect(coast, x + 2, h + 2, 3, 3);
      for (let k = 0; k < 2; k += 1) {
        if (stream.next() > 0.5)
          this.rect(coast, x + 1 + k * 4, 4 + stream.next() * (h - 5), 2, 2, coast.lights);
      }
    }
    // The train shed arch.
    const arch = new THREE.Mesh(new THREE.TorusGeometry(34, 3, 4, 24, Math.PI), coast.silhouette);
    arch.position.set(520, 6, 1);
    coast.group.add(arch);
    this.rect(coast, 486, 2, 70, 9);
    for (let x = 490; x < 552; x += 7) this.rect(coast, x, 5, 3, 2, coast.lights);
    // Dock crane and water tower.
    this.line(coast, 600, 4, 600, 46, 2);
    this.line(coast, 600, 44, 570, 34, 1);
    this.line(coast, 600, 44, 618, 40, 1);
    this.line(coast, 374, 3, 378, 30);
    this.line(coast, 390, 3, 386, 30);
    this.rect(coast, 372, 28, 20, 10);
    // The quay row of lights along the far tracks.
    for (let x = 402; x < 624; x += 8 + Math.floor(stream.next() * 9)) {
      this.rect(
        coast,
        x,
        1 + Math.floor(stream.next() * 3),
        2,
        stream.next() > 0.8 ? 3 : 2,
        coast.lights,
      );
    }
  }

  private platform(layer: Layer, x: number, scale: number): void {
    const s = (v: number) => v * scale;
    this.line(layer, x - s(14), -s(6), x - s(10), s(18), 2);
    this.line(layer, x + s(14), -s(6), x + s(10), s(18), 2);
    this.line(layer, x - s(12), s(2), x + s(12), s(12), 1);
    this.line(layer, x - s(12), s(12), x + s(12), s(2), 1);
    this.rect(layer, x - s(19), s(18), s(38), s(4));
    this.rect(layer, x - s(14), s(22), s(18), s(8));
    this.rect(layer, x + s(7), s(22), s(9), s(5));
    this.line(layer, x + s(12), s(22), x + s(12), s(44), 1);
    this.line(layer, x + s(12), s(42), x - s(6), s(34), 1);
  }

  private buildOffshore(): void {
    const rigs = this.layer(0.27, -600, 0.75);
    this.platform(rigs, 70, 1.15);
    this.platform(rigs, 318, 0.55);
    // Somebody is still awake.
    const glow = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 1), this.window);
    glow.position.set(70 - 8, 30, 3);
    rigs.group.add(glow);
  }

  private buildBoat(): void {
    const red = this.mats.own(new THREE.MeshBasicMaterial({ color: 0xc44757 }));
    const white = this.mats.own(new THREE.MeshBasicMaterial({ color: 0xf4ebd0 }));
    const dark = this.mats.own(new THREE.MeshBasicMaterial({ color: 0x522e32 }));
    const part = (w: number, h: number, x: number, y: number, material: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 1), material);
      mesh.position.set(x, y, 0);
      this.boat.add(mesh);
    };
    part(30, 5, 0, 0, red);
    part(24, 2, -1, -3.5, dark);
    part(5, 3, 17, 1.5, red);
    part(30, 1, 0, 3, white);
    part(10, 7, -6, 6, white);
    part(12, 2, -6, 10.5, red);
    part(3, 3, -7, 7, dark);
    part(1, 16, 5, 11, dark);
    this.boat.position.z = -500;
    this.boat.scale.setScalar(0.62);
    this.scene.add(this.boat);
  }

  private buildGulls(): void {
    const material = this.mats.own(
      new THREE.MeshBasicMaterial({ color: 0x2b343c, transparent: true }),
    );
    for (let i = 0; i < 4; i += 1) {
      const gull = new THREE.Group();
      for (const side of [-1, 1]) {
        const wing = new THREE.Group();
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(5, 1, 1), material);
        mesh.position.x = side * 2.5;
        wing.add(mesh);
        gull.add(wing);
      }
      gull.userData.offset = i * 173 + (i % 2) * 40;
      gull.userData.height = 210 + (i % 3) * 22;
      gull.position.z = -450;
      this.gulls.push(gull);
      this.scene.add(gull);
    }
  }

  update(frame: BackdropFrame): void {
    const { camX, camY, daylight: light, time, reducedMotion } = frame;
    this.festival.forEach((lamp, i) => {
      const colour = frame.festival[i];
      lamp.visible = colour !== undefined;
      if (colour === undefined) return;
      (lamp.material as THREE.MeshBasicMaterial).color
        .setHex(colour)
        .multiplyScalar(0.5 + light.windowGlow);
    });
    const drift = camX - REFERENCE_X;
    const parallax = reducedMotion ? 0.25 : 1;
    const waterline = LOGICAL_HEIGHT / 2 + camY - SEA_PX;
    const horizon = Math.round(Math.max(BASE_HORIZON, waterline + 12));

    const u = this.sky.uniforms;
    (u.uTop!.value as THREE.Color).setHex(light.skyTop);
    (u.uHorizon!.value as THREE.Color).setHex(light.skyHorizon);
    (u.uSea!.value as THREE.Color).setHex(light.sea);
    (u.uHaze!.value as THREE.Color).setHex(light.haze);
    (u.uSunColor!.value as THREE.Color).setHex(light.keyColor);
    u.uHorizonY!.value = horizon;
    u.uStars!.value = light.stars;
    u.uTime!.value = time;
    u.uScroll!.value = Math.round(drift * 0.04 * parallax);
    u.uMoon!.value = light.sunIsMoon ? 1 : 0;
    const azimuth = (light.keyAzimuth * Math.PI) / 180;
    const elevation = (light.keyElevation * Math.PI) / 180;
    (u.uSun!.value as THREE.Vector2).set(
      Math.round(320 + Math.sin(azimuth) * 250 - drift * 0.02 * parallax),
      Math.round(horizon + Math.sin(elevation) * 205),
    );

    const horizonColour = new THREE.Color(light.skyHorizon);
    const haze = new THREE.Color(light.haze);
    for (const layer of this.layers) {
      layer.group.position.x = Math.round(-drift * layer.factor * parallax);
      layer.group.position.y = horizon;
      layer.silhouette.color
        .copy(haze)
        .lerp(horizonColour, 0.2)
        .multiplyScalar(1 - layer.depth * 0.6);
      layer.lights.color.setRGB(1, 0.62, 0.22).multiplyScalar(0.25 + light.windowGlow * 1.5);
    }
    this.window.color.setRGB(1, 0.55, 0.2).multiplyScalar(0.2 + light.windowGlow * 3);

    const tint = new THREE.Color(0xffffff).lerp(horizonColour, 0.65);
    this.cloudMaterial.color.copy(tint).multiplyScalar(light.sunIsMoon ? 0.45 : 1.05);
    this.cloudMaterial.opacity = light.sunIsMoon ? 0.35 : 0.85;
    for (const cloud of this.clouds) {
      const x = (cloud.base + time * cloud.speed - drift * 0.04 * parallax) % 900;
      cloud.mesh.position.x = Math.round(x - 130);
      cloud.mesh.position.y = horizon + ((cloud.base * 7) % 130) + 46;
    }

    this.boat.position.set(
      Math.round(588 - drift * 0.2 * parallax),
      horizon - 9 + Math.round(Math.sin(time * 1.3) * 1),
      -500,
    );
    this.boat.rotation.z = Math.sin(time * 0.9) * 0.03;

    this.gulls.forEach((gull, i) => {
      const offset = gull.userData.offset as number;
      gull.visible = light.stars < 0.3 && !reducedMotion;
      gull.position.x = ((offset + time * (11 + i * 2)) % 760) - 60;
      gull.position.y = (gull.userData.height as number) + Math.sin(time * 0.8 + i) * 6;
      const flap = Math.sin(time * 5 + i * 2) * 0.45;
      gull.children[0]!.rotation.z = -flap;
      gull.children[1]!.rotation.z = flap;
    });
  }
}
