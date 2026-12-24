/**
 * Presentation facade. It reads snapshots and events and never writes to the world.
 * Composition order: backdrop, station, water, bloom, tone map, grade.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { TOWN_DECK } from "../content/town";
import { DECK, type FixtureSpec } from "../content/deck";
import { TICK_HZ, TILE_PX, subToPx } from "../core/units";
import { CellFlag, type Grid } from "../sim/grid/Grid";
import type { MotionState } from "../sim/motion/motion";
import type { StationState } from "../sim/station/state";
import { TICKS_PER_MINUTE } from "../sim/calendar";
import { overcast, daylight } from "./daylight";
import { followCamera, snapCamera, type CameraState } from "./follow";
import { disposeGeometries } from "./geo";
import { Materials } from "./materials";
import { REACH_SECONDS, Watchkeeper } from "./models/watchkeeper";
import { pickFixture } from "./pick";
import { GradePass } from "./post/grade";
import { WaterPass } from "./post/water";
import { DiveScene } from "./dive/DiveScene";
import type { DiveState } from "../sim/dive/dive";
import type { Suit } from "../content/gear";
import { Backdrop } from "./scene/backdrop";
import { LightRig } from "./scene/lights";
import { NearCables } from "./scene/cables";
import type { Mark, Overlay, Trace } from "./marks";
import type { CrewState } from "../sim/crew/state";
import { CrewScene } from "./scene/crew";
import { Perils } from "./scene/perils";
import { Yours } from "./scene/yours";
import type { World } from "../sim/world";
import { TownScene, type TownFrame } from "./town/TownScene";
import type { HazardState } from "../sim/hazard/state";
import { Machines } from "./scene/machines";
import { Station } from "./scene/station";
import { BeaconBeam, LampCone, SeaMist, SunShafts } from "./fx/volumetrics";
import type { TextureLibrary } from "./textures/library";
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, type Viewport } from "./viewport";

/** A slight downward look shows deck tops and grounds the figure while staying a side view. */
export const CAMERA_PITCH = THREE.MathUtils.degToRad(8);
const VIEW_UNITS_WIDE = LOGICAL_WIDTH / TILE_PX;
/** Brings the model to the 32 px frame height of the art spec. */
const FIGURE_SCALE = 1.1;
/** Frustum height chosen so one cell of height at the play plane is exactly 16 logical pixels. */
const VIEW_UNITS_HIGH = (LOGICAL_HEIGHT / TILE_PX) * Math.cos(CAMERA_PITCH);

export interface ViewFrame {
  motion: MotionState;
  previous: MotionState;
  alpha: number;
  devices: { lamp: boolean; beacon: boolean; handLamp: boolean };
  minute: number;
  tick: number;
  openContainer: string | null;
  focusId: string | null;
  station: StationState;
  /** Everything that can be walked up to, for the focus marker and the pointer. */
  targets: readonly FixtureSpec[];
  lampLit: boolean;
  overlay: Overlay;
  marks: readonly Mark[];
  trace: Trace | null;
  /** True for one frame when the figure reaches for something. */
  reached: boolean;
  dt: number;
  time: number;
  reducedMotion: boolean;
  showGrid: boolean;
  crew: CrewState;
  hazards: HazardState;
  world: World;
  /** Set in Port Remnant: the town is drawn instead of the rig. */
  town: Omit<TownFrame, "daylight" | "time" | "dt" | "reducedMotion" | "focus"> | null;
  /** Set on the crossing: how far the town boat is from the landing. */
  ferry: number | null;
  festivalLights: readonly number[];
  previousCrew: Record<string, { x: number; y: number }> | null;
  freshNote: boolean;
  /** Set while diving: the sea is drawn instead of the rig. */
  sea: {
    dive: DiveState;
    previous: { x: number; y: number } | null;
    suit: Suit;
    lampTier: number;
  } | null;
}

/** How far behind the walking plane the cables and pipes hang, in cells. */
const BACK_WALL_DEPTH = 2.6;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function environment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(20, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      vertexShader: `varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 vDir;
        void main() {
          vec3 sky = mix(vec3(0.55, 0.62, 0.72), vec3(0.14, 0.24, 0.44), clamp(vDir.y, 0.0, 1.0));
          vec3 sea = mix(vec3(0.12, 0.2, 0.28), vec3(0.02, 0.04, 0.07), clamp(-vDir.y * 2.0, 0.0, 1.0));
          gl_FragColor = vec4(vDir.y > 0.0 ? sky : sea, 1.0);
        }`,
    }),
  );
  scene.add(sphere);
  for (const [x, y, z, colour] of [
    [-12, 5, 9, 0xffe0b0],
    [14, 2, 6, 0x9fc4ff],
  ] as const) {
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 3),
      new THREE.MeshBasicMaterial({ color: colour }),
    );
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    scene.add(panel);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      (object.geometry as THREE.BufferGeometry).dispose();
      (object.material as THREE.Material).dispose();
    }
  });
  return texture;
}

export class GameView {
  readonly canvas = document.createElement("canvas");

  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly rigPasses: { enabled: boolean }[];
  private readonly seaPass: RenderPass;
  private readonly townPass: RenderPass;
  private readonly town: TownScene;
  private townFocus: THREE.Vector3 | null = null;
  private readonly dive: DiveScene;
  private readonly water = new WaterPass();
  private readonly bloom: UnrealBloomPass;
  private readonly grade = new GradePass();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(
    -VIEW_UNITS_WIDE / 2,
    VIEW_UNITS_WIDE / 2,
    VIEW_UNITS_HIGH / 2,
    -VIEW_UNITS_HIGH / 2,
    0.1,
    220,
  );
  private readonly mats: Materials;
  private readonly backdrop: Backdrop;
  private readonly station: Station;
  private readonly watchkeeper: Watchkeeper;
  private readonly lights = new LightRig();
  private readonly lampCone: LampCone;
  private readonly handCone: LampCone;
  private readonly beam: BeaconBeam;
  private readonly shafts: SunShafts;
  private readonly mist: SeaMist;
  private readonly cables: NearCables;
  private readonly machines: Machines;
  private readonly crew: CrewScene;
  private readonly perils: Perils;
  private readonly yours: Yours;
  private gloom = 0;
  private targets: readonly FixtureSpec[] = DECK.fixtures;
  private readonly envMap: THREE.Texture;
  private cameraState: CameraState | null = null;
  private shown: "rig" | "sea" | "town" = "rig";
  private grid: THREE.Group | null = null;
  private renderScale = 1;
  private reach = 0;

  constructor(
    textures: TextureLibrary,
    private readonly collision: Grid,
  ) {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.info.autoReset = false;
    this.envMap = environment(this.renderer);
    this.scene.environment = this.envMap;

    this.mats = new Materials(textures);
    this.backdrop = new Backdrop(this.mats);
    this.station = new Station(this.mats);
    this.watchkeeper = new Watchkeeper(this.mats);
    this.watchkeeper.root.scale.setScalar(FIGURE_SCALE);
    this.lampCone = new LampCone(this.mats, 0xffb866, 2.9, 3.5, 11);
    this.lampCone.group.position.set(44.5, -19.45, -0.9);
    this.handCone = new LampCone(this.mats, 0xffd49a, 1.6, 6, 12);
    this.beam = new BeaconBeam(this.mats);
    this.beam.group.position.set(58, -6.95, -1.7);
    this.shafts = new SunShafts(this.mats);
    this.mist = new SeaMist(this.mats);
    this.cables = new NearCables(this.mats);
    this.machines = new Machines(this.mats);
    this.crew = new CrewScene(this.mats);
    this.perils = new Perils(this.mats);
    this.yours = new Yours(this.mats);

    this.scene.add(
      this.station.root,
      this.machines.root,
      this.crew.root,
      this.perils.root,
      this.yours.root,
      this.watchkeeper.root,
      this.lights.group,
      this.lampCone.group,
      this.handCone.group,
      this.beam.group,
      this.shafts.group,
      this.mist.group,
      this.cables.group,
    );

    this.composer = new EffectComposer(this.renderer);
    const behind = new RenderPass(this.backdrop.scene, this.backdrop.camera);
    const front = new RenderPass(this.scene, this.camera);
    front.clear = false;
    front.clearDepth = true;
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(LOGICAL_WIDTH, LOGICAL_HEIGHT),
      0.45,
      0.4,
      0.92,
    );
    this.dive = new DiveScene(this.mats, this.envMap);
    this.seaPass = new RenderPass(this.dive.scene, this.camera);
    this.seaPass.enabled = false;
    this.town = new TownScene(this.mats, this.envMap);
    this.townPass = new RenderPass(this.town.scene, this.camera);
    this.townPass.enabled = false;
    this.rigPasses = [behind, front, this.water];
    this.composer.addPass(behind);
    this.composer.addPass(front);
    this.composer.addPass(this.seaPass);
    this.composer.addPass(this.townPass);
    this.composer.addPass(this.water);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(this.grade);
  }

  resize(viewport: Viewport): void {
    this.renderScale = viewport.renderWidth / LOGICAL_WIDTH;
    this.renderer.setSize(viewport.renderWidth, viewport.renderHeight, false);
    this.composer.setSize(viewport.renderWidth, viewport.renderHeight);
    const style = this.canvas.style;
    style.width = `${viewport.cssWidth}px`;
    style.height = `${viewport.cssHeight}px`;
    style.left = `${viewport.left}px`;
    style.top = `${viewport.top}px`;
    style.imageRendering = viewport.integer ? "pixelated" : "auto";
  }

  /** Camera centre in station pixels, for mapping pointers back to the world. */
  get stats(): { calls: number; triangles: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles };
  }

  get cameraCentre(): { x: number; y: number } {
    return this.cameraState ?? { x: 0, y: 0 };
  }

  pickAt(point: { x: number; y: number }): string | null {
    return pickFixture(this.targets, this.cameraCentre, point);
  }

  /** The station cell under a picture point, on the wall where the lines and machines are. */
  cellAt(point: { x: number; y: number }): { x: number; y: number } {
    const camera = this.cameraCentre;
    // The downward look draws the back wall a little high.
    const lean = BACK_WALL_DEPTH * Math.tan(CAMERA_PITCH) * TILE_PX;
    return {
      x: Math.floor((camera.x + point.x - LOGICAL_WIDTH / 2) / TILE_PX),
      y: Math.floor((camera.y + point.y - LOGICAL_HEIGHT / 2 + lean) / TILE_PX),
    };
  }

  private show(place: "rig" | "sea" | "town"): void {
    if (this.shown === place) return;
    this.shown = place;
    this.seaPass.enabled = place === "sea";
    this.townPass.enabled = place === "town";
    for (const pass of this.rigPasses) pass.enabled = place === "rig";
    if (place === "sea") this.dive.reset();
    else this.cameraState = null;
    this.townFocus = null;
  }

  private renderTown(frame: ViewFrame, town: NonNullable<ViewFrame["town"]>): void {
    const { dt, time } = frame;
    const goal = new THREE.Vector3(
      Math.max(21, Math.min(TOWN_DECK.width - 21, town.player.x)),
      town.player.y + 3,
      0,
    );
    if (!this.townFocus) this.townFocus = goal.clone();
    else this.townFocus.lerp(goal, 1 - Math.exp(-6 * dt));
    const pixel = 1 / (TILE_PX * this.renderScale);
    const focus = new THREE.Vector3(
      Math.round(this.townFocus.x / pixel) * pixel,
      Math.round(this.townFocus.y / pixel) * pixel,
      0,
    );
    // Pointer picking reads the camera in picture pixels.
    this.cameraState = snapCamera({
      x: focus.x * TILE_PX,
      y: -focus.y * TILE_PX,
      vx: 0,
      mode: "ground",
    });
    this.targets = frame.targets;
    const minute = frame.minute + (frame.tick % TICKS_PER_MINUTE) / TICKS_PER_MINUTE;
    const light = daylight(minute);
    this.town.update(
      { ...town, daylight: light, time, dt, reducedMotion: frame.reducedMotion, focus },
      this.camera,
      CAMERA_PITCH,
    );
    this.renderer.toneMappingExposure = light.exposure;
    this.grade.night = light.windowGlow;
    this.bloom.strength = 0.35 + light.windowGlow * 0.25;
    this.renderer.info.reset();
    this.composer.render(dt);
  }

  private renderSea(frame: ViewFrame, sea: NonNullable<ViewFrame["sea"]>): void {
    const { dt, time } = frame;
    const minute = frame.minute + (frame.tick % TICKS_PER_MINUTE) / TICKS_PER_MINUTE;
    this.dive.update(
      {
        ...sea,
        alpha: frame.alpha,
        tick: frame.tick,
        time,
        dt,
        daylight: daylight(minute),
        reducedMotion: frame.reducedMotion,
        lamp: frame.devices.lamp,
        scale: this.renderScale,
      },
      this.camera,
      CAMERA_PITCH,
    );
    this.renderer.toneMappingExposure = 1.05;
    this.grade.night = 0.3;
    this.bloom.strength = 0.3;
    this.renderer.info.reset();
    this.composer.render(dt);
  }

  render(frame: ViewFrame): void {
    this.show(frame.sea ? "sea" : frame.town ? "town" : "rig");
    if (frame.sea) return this.renderSea(frame, frame.sea);
    if (frame.town) return this.renderTown(frame, frame.town);
    const { motion, previous, alpha, dt, time } = frame;
    this.watchkeeper.root.visible = frame.ferry === null;
    const x = subToPx(lerp(previous.x, motion.x, alpha));
    const y = subToPx(lerp(previous.y, motion.y, alpha));

    const target = { x, y, vx: subToPx(motion.vx) * TICK_HZ, mode: motion.mode };
    const jumped =
      this.cameraState &&
      (Math.abs(target.x - this.cameraState.x) > 280 ||
        Math.abs(target.y - this.cameraState.y) > 220);
    this.cameraState =
      this.cameraState && !jumped
        ? followCamera(this.cameraState, target, dt, frame.reducedMotion)
        : snapCamera(target);
    // Round once, to whole render pixels, so tiles never shimmer.
    const snap = (value: number) => Math.round(value * this.renderScale) / this.renderScale;
    const camX = snap(this.cameraState.x);
    const camY = snap(this.cameraState.y);
    const focus = new THREE.Vector3(camX / TILE_PX, -camY / TILE_PX, 0);
    this.camera.position.set(
      focus.x,
      focus.y + Math.sin(CAMERA_PITCH) * 90,
      Math.cos(CAMERA_PITCH) * 90,
    );
    this.camera.lookAt(focus);

    // Reduced motion slows every ambient sway and stills the sweeping and drifting bits.
    const calm = frame.reducedMotion;
    const sway = calm ? time * 0.2 : time;
    const minute = frame.minute + (frame.tick % TICKS_PER_MINUTE) / TICKS_PER_MINUTE;
    // Cloud builds as a squall comes on and clears after it.
    const storm = frame.hazards.storm;
    const wanted = storm?.blowing ? 1 : storm?.warned ? 0.55 : 0;
    this.gloom += (wanted - this.gloom) * Math.min(1, dt * 0.8);
    const flash = storm?.blowing && !frame.reducedMotion && time % 7.3 < 0.12 ? 0.9 : 0;
    const light = overcast(daylight(minute), this.gloom);
    this.renderer.toneMappingExposure = light.exposure + flash;
    this.scene.environmentIntensity = 0.18 + light.ambientIntensity * 0.22;

    if (frame.reached) this.reach = REACH_SECONDS;
    this.reach = Math.max(0, this.reach - dt);

    this.watchkeeper.root.position.set(x / TILE_PX, -y / TILE_PX, 0);
    this.watchkeeper.update({
      mode: motion.mode,
      vx: target.vx,
      vy: subToPx(motion.vy) * TICK_HZ,
      facing: motion.facing,
      walkPx: subToPx(motion.walkDistance),
      climbPx: subToPx(motion.climbDistance),
      landTicks: motion.landTicks,
      reach: this.reach,
      handLamp: frame.devices.handLamp,
      time,
      dt,
    });
    this.watchkeeper.root.updateMatrixWorld(true);
    const hand = new THREE.Vector3().setFromMatrixPosition(this.watchkeeper.lampPoint.matrixWorld);
    hand.z = Math.max(hand.z, 0.2);

    this.lights.update({
      daylight: light,
      target: focus,
      lamp: frame.lampLit,
      beacon: frame.devices.beacon,
      handLamp: frame.devices.handLamp && motion.mode !== "ladder",
      handPosition: hand,
      facing: motion.facing,
      dt,
    });
    this.targets = frame.targets;
    this.machines.update({
      station: frame.station,
      overlay: frame.overlay,
      marks: frame.marks,
      trace: frame.trace,
      dt,
      time,
      reducedMotion: frame.reducedMotion,
    });
    this.crew.update({
      crew: frame.crew,
      previous: frame.previousCrew,
      alpha,
      station: frame.station,
      freshNote: frame.freshNote,
      time,
      dt,
      reducedMotion: frame.reducedMotion,
    });
    this.perils.update({
      station: frame.station,
      hazards: frame.hazards,
      focus,
      ferry: frame.ferry,
      time,
      reducedMotion: frame.reducedMotion,
    });
    this.yours.update(frame.world, light.windowGlow, sway);
    this.station.update({
      motion,
      focus: frame.targets.find((t) => t.id === frame.focusId) ?? null,
      lamp: frame.devices.lamp,
      lampLit: frame.lampLit,
      beacon: frame.devices.beacon,
      openContainer: frame.openContainer,
      minute,
      night: light.windowGlow,
      time: sway,
      dt,
    });
    this.cables.update(focus.x, this.watchkeeper.root.position, calm);

    const night = light.windowGlow;
    const motes = calm ? 0 : 1.4 * this.renderScale;
    this.lampCone.update(this.lights.lampLevel * (0.45 + night * 0.55), sway, motes);
    this.handCone.group.position.copy(hand);
    this.handCone.group.rotation.set(
      0,
      0,
      motion.facing > 0 ? Math.PI / 2 - 0.09 : -Math.PI / 2 + 0.09,
    );
    this.handCone.update(this.lights.handLevel * (0.25 + night * 0.5), sway, motes * 0.85);
    this.beam.update(this.lights.beaconLevel * night, calm ? 0 : time);
    const lowSun = 1 - Math.min(1, light.keyElevation / 70);
    this.shafts.update(
      light.sunIsMoon
        ? 0
        : Math.min(1, light.keyIntensity / 1.6) * (0.02 + lowSun * 0.07) * (1 - night),
      light.keyColor,
      light.keyAzimuth,
      sway,
    );
    this.mist.update(light.haze, night, sway);

    this.backdrop.update({
      festival: frame.festivalLights,
      camX,
      camY,
      daylight: light,
      time,
      dt,
      reducedMotion: frame.reducedMotion,
    });
    this.updateWater(camX, camY, light, sway);
    this.grade.night = night;
    this.bloom.strength = 0.35 + night * 0.25;

    this.updateGrid(frame.showGrid);
    this.renderer.info.reset();
    this.composer.render(dt);
  }

  private updateWater(
    camX: number,
    camY: number,
    light: ReturnType<typeof daylight>,
    time: number,
  ) {
    const viewLeft = camX - LOGICAL_WIDTH / 2;
    // The sea surface sits at row 38 on a plane a little in front of the legs.
    const zShift = 1.5 * TILE_PX * Math.tan(CAMERA_PITCH);
    const waterline = LOGICAL_HEIGHT / 2 + camY - DECK.seaLevelRow * TILE_PX - zShift;
    const brightness = 0.3 + 0.7 * Math.min(1, light.keyIntensity / 2.2);
    const colour = (hex: number) => new THREE.Color(hex);
    this.water.set({
      time,
      waterline,
      viewLeft,
      shallow: colour(light.sea)
        .lerp(colour(0x214365), 0.55)
        .multiplyScalar(0.55 + brightness * 0.45),
      deep: colour(0x101c30).multiplyScalar(0.5 + brightness * 0.5),
      surface: colour(0x518399).lerp(colour(light.skyHorizon), 0.35).multiplyScalar(brightness),
      foam: colour(0xcfe6e0).multiplyScalar(0.3 + brightness * 0.7),
      legs: new THREE.Vector4(
        26 * TILE_PX - viewLeft,
        29 * TILE_PX - viewLeft,
        68 * TILE_PX - viewLeft,
        71 * TILE_PX - viewLeft,
      ),
      day: brightness,
    });
  }

  private updateGrid(visible: boolean): void {
    if (!visible) {
      if (this.grid) this.grid.visible = false;
      return;
    }
    if (!this.grid) this.grid = this.buildGrid();
    this.grid.visible = true;
  }

  /** Development overlay of the collision flags. */
  private buildGrid(): THREE.Group {
    const group = new THREE.Group();
    const colours: [number, number][] = [
      [CellFlag.SOLID, 0xc44757],
      [CellFlag.HATCH, 0xf7bf4e],
      [CellFlag.WALL, 0xc070ff],
      [CellFlag.GATE, 0x73e0d4],
      [CellFlag.LADDER, 0x8ce06a],
    ];
    for (const [flag, colour] of colours) {
      const points: number[] = [];
      for (let y = 0; y < this.collision.height; y += 1) {
        for (let x = 0; x < this.collision.width; x += 1) {
          if (!(this.collision.get(x, y) & flag)) continue;
          const inset = flag === CellFlag.LADDER ? 0.25 : 0.06;
          const [l, r, t, b] = [x + inset, x + 1 - inset, -y - inset, -y - 1 + inset];
          points.push(l, t, 1, r, t, 1, r, t, 1, r, b, 1, r, b, 1, l, b, 1, l, b, 1, l, t, 1);
        }
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
      const material = this.mats.own(
        new THREE.LineBasicMaterial({ color: colour, depthTest: false }),
      );
      group.add(new THREE.LineSegments(geometry, material));
    }
    this.scene.add(group);
    return group;
  }

  dispose(): void {
    this.dive.dispose();
    disposeGeometries(this.scene);
    disposeGeometries(this.backdrop.scene);
    this.grid?.traverse((o) => {
      if (o instanceof THREE.LineSegments) (o.geometry as THREE.BufferGeometry).dispose();
    });
    this.mats.dispose();
    this.lights.dispose();
    this.envMap.dispose();
    this.bloom.dispose();
    this.water.dispose();
    this.grade.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}
