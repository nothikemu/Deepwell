/**
 * The sea in cross section. Reads the dive snapshot, streams chunk meshes around the camera and
 * lights them with what is left of the day and whatever lamp the diver carries.
 */
import * as THREE from "three";
import { Animals } from "./animals";
import { Giants } from "./giants";
import { lampReach, type Suit } from "../../content/gear";
import { CHUNK, REGIONS, regionIndexAt, SEA_HALF_WIDTH } from "../../content/sea";
import { chunkKey, terrainFor, type Terrain } from "../../sim/dive/terrain";
import type { DiveState } from "../../sim/dive/dive";
import type { Daylight } from "../daylight";
import type { Materials } from "../materials";
import { DiverModel } from "./diver";
import { DiveEffects, toWorld } from "./effects";
import { at, chunkDecor, SeaFeatures, SwayMaterials } from "./features";
import { chunkScenery } from "./scenery";
import { buildChunk } from "./terrainMesh";

export interface DiveViewFrame {
  dive: DiveState;
  /** Diver position before the latest tick, for interpolation. */
  previous: { x: number; y: number } | null;
  alpha: number;
  suit: Suit;
  lampTier: number;
  tick: number;
  time: number;
  dt: number;
  daylight: Daylight;
  reducedMotion: boolean;
  /** The rig's lamp switch. */
  lamp: boolean;
  /** Render pixels per logical pixel. */
  scale: number;
}

const BACKDROP = {
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uWater, uDeep, uSkyTop, uSkyLow;
    uniform float uTime, uLean, uCamX, uSun;
    varying vec3 vWorld;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
    }
    void main() {
      // The plane sits behind the play plane; undo the camera lean so the surface lines up.
      float y = vWorld.y - vWorld.z * uLean;
      float x = floor(vWorld.x * 16.0) / 16.0;
      float wave = sin(x * 0.9 + uTime * 1.6) * 0.09 + sin(x * 0.37 - uTime) * 0.13;
      if (y > wave) {
        vec3 sky = mix(uSkyLow, uSkyTop, clamp(y / 9.0, 0.0, 1.0));
        gl_FragColor = vec4(sky, 1.0);
      } else {
        float depth = -y;
        vec3 colour = mix(uWater, uDeep, clamp(depth / 70.0, 0.0, 1.0));
        // Far stacks of rock drift past more slowly than the near ones.
        float far = noise(vec2((vWorld.x + uCamX * 0.55) * 0.16, y * 0.07));
        colour *= 1.0 - smoothstep(0.55, 0.75, far) * 0.3;
        float shafts = smoothstep(0.55, 1.0, noise(vec2((vWorld.x + y * 0.35) * 0.35 + uTime * 0.11, uTime * 0.07)));
        colour += vec3(0.16, 0.26, 0.24) * shafts * exp(-depth / 16.0) * uSun;
        if (wave - y < 0.12) colour += vec3(0.45, 0.6, 0.6) * uSun;
        gl_FragColor = vec4(colour, 1.0);
      }
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

interface Chunk {
  group: THREE.Group;
  signature: string;
}

const VIEW_PAD = 3;

export class DiveScene {
  readonly scene = new THREE.Scene();
  /** Camera centre in world units. */
  readonly focus = new THREE.Vector3();

  private terrain: Terrain | null = null;
  private features: SeaFeatures | null = null;
  private effects: DiveEffects | null = null;
  private readonly diver: DiverModel;
  private readonly animals: Animals;
  private readonly giants: Giants;
  private readonly chunks = new Map<string, Chunk>();
  private readonly rock: THREE.MeshStandardMaterial;
  private readonly wall: THREE.MeshStandardMaterial;
  private readonly gem: THREE.MeshStandardMaterial;
  private readonly sway: SwayMaterials;
  private readonly backdrop: THREE.Mesh;
  private readonly backdropMaterial: THREE.ShaderMaterial;
  private readonly hemisphere = new THREE.HemisphereLight(0x9fd8e8, 0x1a2a30, 1);
  private readonly sun = new THREE.DirectionalLight(0xbfe8ff, 1);
  private readonly glow = new THREE.PointLight(0xffd9a0, 8, 10, 1.4);
  private readonly beam = new THREE.SpotLight(0xffe2b0, 20, 16, 0.62, 0.6, 1.2);
  private readonly warm: THREE.PointLight[] = [];
  private snap = true;

  constructor(
    private readonly mats: Materials,
    environment: THREE.Texture,
  ) {
    this.scene.environment = environment;
    this.scene.environmentIntensity = 0.12;
    this.diver = new DiverModel(mats);
    this.animals = new Animals(mats);
    this.giants = new Giants(mats);
    const atlas = mats.textures.get("rockAtlas");
    this.rock = mats.own(
      new THREE.MeshStandardMaterial({
        map: atlas.map,
        normalMap: atlas.normalMap,
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.05,
      }),
    );
    this.wall = mats.own(
      new THREE.MeshStandardMaterial({
        map: atlas.map,
        normalMap: atlas.normalMap,
        vertexColors: true,
        roughness: 1,
        metalness: 0,
      }),
    );
    this.gem = mats.own(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.18,
        metalness: 0.35,
        emissive: 0x1a1a1a,
      }),
    );
    this.sway = new SwayMaterials(mats);

    this.backdropMaterial = mats.own(
      new THREE.ShaderMaterial({
        uniforms: {
          uWater: { value: new THREE.Color(0x2f6f73) },
          uDeep: { value: new THREE.Color(0x050a14) },
          uSkyTop: { value: new THREE.Color(0x7fb0d0) },
          uSkyLow: { value: new THREE.Color(0xd8e8f0) },
          uTime: { value: 0 },
          uLean: { value: Math.tan(THREE.MathUtils.degToRad(8)) },
          uCamX: { value: 0 },
          uSun: { value: 1 },
        },
        vertexShader: BACKDROP.vertexShader,
        fragmentShader: BACKDROP.fragmentShader,
      }),
    );
    this.backdrop = new THREE.Mesh(new THREE.PlaneGeometry(64, 40), this.backdropMaterial);
    this.backdrop.renderOrder = -1;

    this.beam.castShadow = true;
    this.beam.shadow.mapSize.set(1024, 1024);
    this.beam.shadow.bias = -0.0006;
    this.beam.shadow.normalBias = 0.04;
    this.sun.position.set(-4, 20, 14);
    for (let i = 0; i < 3; i += 1) this.warm.push(new THREE.PointLight(0xffa04a, 0, 8, 1.5));

    this.scene.add(
      this.backdrop,
      this.hemisphere,
      this.sun,
      this.sun.target,
      this.glow,
      this.beam,
      this.beam.target,
      this.diver.root,
      this.animals.group,
      this.giants.group,
      ...this.warm,
    );
  }

  private useSeed(seed: number): Terrain {
    if (this.terrain?.seed === seed) return this.terrain;
    this.clear();
    this.terrain = terrainFor(seed);
    this.features = new SeaFeatures(this.terrain, this.mats);
    this.effects = new DiveEffects(this.terrain, this.mats);
    this.scene.add(this.features.group, this.effects.group);
    return this.terrain;
  }

  /** Call when the diver goes in, so the camera starts on them. */
  reset(): void {
    this.snap = true;
  }

  private drop(key: string, chunk: Chunk): void {
    this.scene.remove(chunk.group);
    chunk.group.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
    });
    this.chunks.delete(key);
  }

  private signature(dive: DiveState, cx: number, cy: number): string {
    let out = "";
    for (let y = cy - 1; y <= cy + 1; y += 1) {
      for (let x = cx - 1; x <= cx + 1; x += 1)
        out += `${dive.edits.dug[chunkKey(x, y)]?.length ?? 0},`;
    }
    return out + JSON.stringify(dive.edits.switches);
  }

  private stream(dive: DiveState, terrain: Terrain, halfWidth: number, halfHeight: number): void {
    const x0 = Math.floor((this.focus.x - halfWidth - VIEW_PAD) / CHUNK);
    const x1 = Math.floor((this.focus.x + halfWidth + VIEW_PAD) / CHUNK);
    const y0 = Math.max(0, Math.floor((-this.focus.y - halfHeight - VIEW_PAD) / CHUNK));
    const y1 = Math.max(0, Math.floor((-this.focus.y + halfHeight + VIEW_PAD) / CHUNK));
    const wanted = new Set<string>();
    for (let cy = y0; cy <= y1; cy += 1) {
      for (let cx = x0; cx <= x1; cx += 1) {
        const key = chunkKey(cx, cy);
        wanted.add(key);
        const signature = this.signature(dive, cx, cy);
        const existing = this.chunks.get(key);
        if (existing?.signature === signature) continue;
        if (existing) this.drop(key, existing);
        const group = new THREE.Group();
        const { rock, wall } = buildChunk(terrain, dive.edits, cx, cy);
        if (rock) {
          const mesh = new THREE.Mesh(rock, this.rock);
          mesh.receiveShadow = true;
          mesh.castShadow = true;
          group.add(mesh);
        }
        if (wall) {
          const mesh = new THREE.Mesh(wall, this.wall);
          mesh.receiveShadow = true;
          group.add(mesh);
        }
        group.add(chunkDecor(terrain, dive.edits, cx, cy, this.sway, this.gem));
        group.add(chunkScenery(terrain.seed, cx, cy, this.mats));
        this.scene.add(group);
        this.chunks.set(key, { group, signature });
      }
    }
    for (const [key, chunk] of this.chunks) if (!wanted.has(key)) this.drop(key, chunk);
  }

  update(frame: DiveViewFrame, camera: THREE.OrthographicCamera, pitch: number): void {
    const terrain = this.useSeed(frame.dive.seed);
    const d = frame.dive.diver;
    const { dt, time, daylight: light } = frame;
    const calm = frame.reducedMotion;
    this.sway.time.value = calm ? time * 0.25 : time;

    const halfWidth = (camera.right - camera.left) / 2;
    const halfHeight = (camera.top - camera.bottom) / 2;
    let body: THREE.Vector3 | null = null;
    if (d) {
      const from = frame.previous ?? d;
      body = toWorld(from.x + (d.x - from.x) * frame.alpha, from.y + (d.y - from.y) * frame.alpha);
      // Look a little ahead and below: the way on is usually down.
      const goal = new THREE.Vector3(
        Math.max(
          -SEA_HALF_WIDTH + halfWidth - 6,
          Math.min(SEA_HALF_WIDTH - halfWidth + 6, body.x + d.facing * 2),
        ),
        Math.min(-4.5, body.y - 1),
        0,
      );
      if (this.snap || this.focus.distanceTo(goal) > 20) this.focus.copy(goal);
      else this.focus.lerp(goal, 1 - Math.exp(-(calm ? 10 : 5) * dt));
      this.snap = false;
    }
    const pixel = 1 / (16 * frame.scale);
    const centre = new THREE.Vector3(
      Math.round(this.focus.x / pixel) * pixel,
      Math.round(this.focus.y / pixel) * pixel,
      0,
    );
    camera.position.set(centre.x, centre.y + Math.sin(pitch) * 90, Math.cos(pitch) * 90);
    camera.lookAt(centre);

    this.stream(frame.dive, terrain, halfWidth, halfHeight);

    const depth = Math.max(0, -centre.y);
    const region = REGIONS[regionIndexAt(Math.floor(depth))]!;
    const day = Math.min(1, light.keyIntensity / 1.8) * (light.sunIsMoon ? 0.35 : 1);
    // Daylight thins with depth; a little always remains so floors can be read.
    const sunlight = Math.exp(-depth / 45) * (0.25 + 0.75 * day);
    const uniforms = this.backdropMaterial.uniforms;
    const water = uniforms.uWater!.value as THREE.Color;
    water.setHex(region.water).multiplyScalar(0.35 + sunlight * 0.75);
    (uniforms.uDeep!.value as THREE.Color).setHex(region.water).multiplyScalar(0.12);
    (uniforms.uSkyTop!.value as THREE.Color).setHex(light.skyTop);
    (uniforms.uSkyLow!.value as THREE.Color).setHex(light.skyHorizon);
    uniforms.uTime!.value = this.sway.time.value;
    uniforms.uCamX!.value = -centre.x;
    uniforms.uSun!.value = sunlight;
    this.backdrop.position.set(centre.x, centre.y - 2, -14);

    // The floor keeps rock near the diver readable even where no daylight reaches.
    this.hemisphere.intensity = 0.42 + sunlight * 1.9;
    this.sun.intensity = sunlight * 1.7;
    this.sun.position.set(centre.x - 4, centre.y + 20, 14);
    this.sun.target.position.copy(centre);

    const reach = lampReach(frame.lampTier, frame.suit);
    if (body && d) {
      this.diver.root.visible = true;
      this.diver.root.position.copy(body).setZ(0);
      this.diver.update({
        vx: (d.vx * 60) / 57600,
        vy: (-d.vy * 60) / 57600,
        facing: d.facing,
        working: d.mining !== null,
        snagged: d.snagged,
        suit: frame.suit.trait,
        lampTier: frame.lampTier,
        time,
        dt,
      });
      this.diver.root.updateMatrixWorld(true);
      const lamp = new THREE.Vector3().setFromMatrixPosition(this.diver.lampPoint.matrixWorld);
      this.glow.position.set(lamp.x, lamp.y, 1.6);
      this.glow.intensity = 1.8 + reach * 0.45;
      this.glow.distance = reach + 4;
      const aimY = -d.aim[1];
      this.beam.position.set(lamp.x, lamp.y, 0.9);
      this.beam.target.position.set(
        lamp.x + d.facing * (aimY === 0 ? 5 : 1.5),
        lamp.y + aimY * 5 - 0.4,
        0,
      );
      this.beam.intensity = 4 + reach * 1.5;
      this.beam.angle = frame.suit.trait === "listener" ? 0.44 : 0.62;
      this.beam.distance = reach * 2 + 4;
    } else {
      this.diver.root.visible = false;
      this.glow.intensity = 0;
      this.beam.intensity = 0;
    }

    const lamps = [...terrain.layout.shelters, ...terrain.layout.landmarks]
      .map((p) => ({ p, distance: at(p.x, p.y).distanceTo(centre) }))
      .sort((a, b) => a.distance - b.distance);
    this.warm.forEach((lamp, i) => {
      const spot = lamps[i];
      if (!spot || spot.distance > 30) {
        lamp.intensity = 0;
        return;
      }
      lamp.position.copy(at(spot.p.x, spot.p.y, 0.6)).add(new THREE.Vector3(0, 0.5, 0));
      lamp.intensity = 3.5;
    });

    this.animals.update(frame.dive, time);
    this.giants.update(frame.dive, time);
    this.features!.update({
      edits: frame.dive.edits,
      lamp: frame.lamp,
      journal: frame.dive.journal,
      tick: frame.tick,
      time,
      camera: centre,
    });
    this.effects!.update({
      listening: frame.suit.trait === "listener",
      dive: frame.dive,
      diver: body,
      camera: centre,
      tick: frame.tick,
      time,
      dt,
      reducedMotion: calm,
      scale: frame.scale,
    });
  }

  private clear(): void {
    for (const [key, chunk] of this.chunks) this.drop(key, chunk);
    for (const part of [this.features?.group, this.effects?.group]) {
      if (!part) continue;
      this.scene.remove(part);
      part.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) {
          (o.geometry as THREE.BufferGeometry).dispose();
        }
      });
    }
    this.features = null;
    this.effects = null;
    this.terrain = null;
  }

  dispose(): void {
    this.clear();
    this.diver.root.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
    });
    this.backdrop.geometry.dispose();
    this.beam.shadow.map?.dispose();
  }
}
