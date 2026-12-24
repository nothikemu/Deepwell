/**
 * Port Remnant: the flooded rail terminus in side view. A train shed over the market, the crane and
 * its ramp, destination boards, the seed roof, the quiet mezzanine and the row of little lights
 * where the tracks disappear.
 */
import * as THREE from "three";
import { MARKET_CLOSE, PEOPLE, TOWN_DECK, type PersonId } from "../../content/town";
import { peopleAt } from "../../sim/town/people";
import { festivalOn } from "../../sim/town/festivals";
import type { Daylight } from "../daylight";
import { StaticBatch } from "../geo";
import type { Materials } from "../materials";
import { Kit } from "../models/kit";
import { Watchkeeper, type Pose } from "../models/watchkeeper";

export interface TownFrame {
  /** Feet position of the watchkeeper in world units, and which way they face. */
  player: { x: number; y: number; pose: Omit<Pose, "time" | "dt"> };
  day: number;
  minute: number;
  lights: number[];
  lampFixed: boolean;
  daylight: Daylight;
  time: number;
  dt: number;
  reducedMotion: boolean;
  focus: THREE.Vector3;
}

const floorY = (row: number) => -row;
const GROUND = floorY(30);
const MEZZ = floorY(23);
const ROOF = floorY(16);
const SEA = floorY(30) - 0.72;

export class TownScene {
  readonly scene = new THREE.Scene();
  private readonly people = new Map<PersonId, Watchkeeper>();
  private readonly player: Watchkeeper;
  private readonly hemisphere = new THREE.HemisphereLight(0xbfd4e8, 0x3a3440, 1);
  private readonly sun = new THREE.DirectionalLight(0xffe2ba, 1);
  private readonly stallLights: THREE.PointLight[] = [];
  private readonly lamps: THREE.InstancedMesh;
  private readonly pierLamp: THREE.MeshStandardMaterial;
  private readonly bunting = new THREE.Group();
  private readonly sky: THREE.ShaderMaterial;
  private readonly water: THREE.MeshStandardMaterial;

  constructor(mats: Materials, environment: THREE.Texture) {
    this.scene.environment = environment;
    this.sky = new THREE.ShaderMaterial({
      uniforms: { uTop: { value: new THREE.Color() }, uLow: { value: new THREE.Color() } },
      vertexShader:
        "varying float vY; void main() { vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "uniform vec3 uTop, uLow; varying float vY; void main() { gl_FragColor = vec4(mix(uLow, uTop, clamp((vY + 8.0) / 30.0, 0.0, 1.0)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
    });
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(200, 90), this.sky);
    sky.position.set(48, -18, -30);
    this.scene.add(sky);
    this.water = mats.own(
      new THREE.MeshStandardMaterial({ color: 0x214365, roughness: 0.15, metalness: 0.4 }),
    );
    const sea = new THREE.Mesh(new THREE.BoxGeometry(160, 8, 30), this.water);
    sea.position.set(48, SEA - 4, -14);
    this.scene.add(sea);

    const batch = new StaticBatch(mats.tinted);
    const kit = new Kit(mats, batch);
    this.build(kit);
    const built = batch.build();
    built.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.scene.add(built);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const shadow = this.sun.shadow.camera;
    shadow.left = -24;
    shadow.right = 24;
    shadow.top = 18;
    shadow.bottom = -18;
    this.scene.add(this.hemisphere, this.sun, this.sun.target);
    for (const [x, y] of [
      [32, GROUND + 3],
      [48, GROUND + 3],
      [70, GROUND + 3],
      [50, MEZZ + 3],
    ] as const) {
      const light = new THREE.PointLight(0xffb866, 0, 9, 1.4);
      light.position.set(x, y, 0.5);
      this.stallLights.push(light);
      this.scene.add(light);
    }

    for (const spec of PEOPLE) {
      const figure = new Watchkeeper(mats, { look: spec.look });
      figure.root.scale.setScalar(1.05);
      this.people.set(spec.id, figure);
      this.scene.add(figure.root);
    }
    this.player = new Watchkeeper(mats);
    this.player.root.scale.setScalar(1.05);
    this.scene.add(this.player.root);

    this.lamps = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.14, 8, 6),
      mats.own(new THREE.MeshBasicMaterial({ toneMapped: false })),
      24,
    );
    this.lamps.frustumCulled = false;
    this.scene.add(this.lamps);

    this.pierLamp = mats.own(
      new THREE.MeshStandardMaterial({ color: 0x3a3020, emissive: 0xffc870, emissiveIntensity: 0 }),
    );
    const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), this.pierLamp);
    lantern.position.set(23.5, GROUND + 2.9, -1.5);
    this.scene.add(lantern);

    for (let i = 0; i < 40; i += 1) {
      const flag = new THREE.Mesh(
        new THREE.ConeGeometry(0.18, 0.36, 3),
        mats.flat([0xc44757, 0xf7bf4e, 0x73e0d4, 0xf4ebd0][i % 4]!),
      );
      flag.rotation.z = Math.PI;
      flag.position.set(
        36 + i * 0.8,
        GROUND + 4.6 - Math.sin(((i % 10) / 10) * Math.PI) * 0.5,
        -0.8,
      );
      this.bunting.add(flag);
    }
    this.scene.add(this.bunting);
  }

  private build(kit: Kit): void {
    // The far shore: blocks, a water tower and a gantry against the sky.
    for (let i = 0; i < 26; i += 1) {
      const h = 3 + ((i * 7) % 5);
      kit.box([3 + (i % 3), h, 1], kit.paint(i % 2 ? 0x55606e : 0x485262), {
        x: -4 + i * 4.4,
        y: SEA + h / 2,
        z: -22,
      });
    }
    // The back wall of the train shed, with its tall arched windows.
    for (let x = 30; x <= 76; x += 4) {
      kit.tile([2.2, 9, 0.4], "crate", { x: x + 0.1, y: GROUND + 4.5, z: -4.6 });
      kit.box([1.9, 6.2, 0.2], kit.mats.flat(0x2b4456, { roughness: 0.3, emissive: 0x1a1204 }), {
        x: x + 2.2,
        y: GROUND + 3.6,
        z: -4.7,
      });
      kit.cylinder(
        0.95,
        0.95,
        0.22,
        kit.mats.flat(0x2b4456, { roughness: 0.3, emissive: 0x1a1204 }),
        {
          x: x + 2.2,
          y: GROUND + 6.7,
          z: -4.7,
          rx: Math.PI / 2,
        },
      );
      for (const dx of [1.6, 2.8]) {
        kit.box([0.06, 6.4, 0.05], kit.steel(0x394a55), { x: x + dx, y: GROUND + 3.6, z: -4.55 });
      }
      kit.box([4.2, 0.6, 0.45], kit.paint(0x522e32), { x: x + 1.2, y: GROUND + 9.2, z: -4.55 });
    }
    // Lanterns strung along the market.
    for (let x = 34; x <= 74; x += 5) {
      kit.rod([x, GROUND + 9, -1.4], [x, GROUND + 5.6, -1.4], 0.025, kit.steel(0x394a55));
      kit.box([0.34, 0.45, 0.34], kit.mats.flat(0xf7bf4e, { emissive: 0x8a5a10 }), {
        x,
        y: GROUND + 5.4,
        z: -1.4,
      });
    }
    // Crates, barrels and coils the porters left.
    for (const [x, s] of [
      [19, 0.9],
      [55, 0.7],
      [59, 1],
      [66, 0.8],
      [80, 0.9],
    ] as const) {
      kit.tile([s, s, s], "crate", { x, y: GROUND + s / 2, z: -2.4 });
      kit.cylinder(s / 2.6, s / 2.6, s, kit.paint(0x2f5d77), {
        x: x + s,
        y: GROUND + s / 2,
        z: -2.5,
      });
    }
    // Platforms, the mezzanine and the seed roof, each a plank deck over steel.
    for (const floor of TOWN_DECK.floors) {
      const width = floor.to - floor.from + 1;
      const x = floor.from + width / 2;
      const y = floorY(floor.row);
      kit.tile([width, 0.35, 3], floor.row === 30 ? "wood" : "crate", { x, y: y - 0.18, z: -1.2 });
      kit.box([width, 0.25, 3.05], kit.steel(0x394a55), { x, y: y - 0.48, z: -1.2 });
    }
    // Piers down into the flood.
    for (let x = 4; x <= 92; x += 8) {
      kit.cylinder(0.35, 0.45, 6, kit.paint(0x522e32), { x, y: GROUND - 3.4, z: -2 });
    }
    // Drowned rails running off to the right.
    for (const z of [-3.6, -4.4]) {
      kit.box([80, 0.1, 0.14], kit.steel(0x73808a), { x: 56, y: GROUND - 1.1, z });
    }
    for (let x = 18; x < 96; x += 1.4) {
      kit.box([0.35, 0.08, 1.4], kit.paint(0x4c3428), { x, y: GROUND - 1.2, z: -4 });
    }
    // Ladders.
    for (const ladder of TOWN_DECK.ladders) {
      const top = floorY(ladder.stations[0]!);
      const bottom = floorY(ladder.stations.at(-1)!);
      for (const dx of [0.2, 0.8]) {
        kit.box([0.08, top - bottom + 1, 0.08], kit.steel(), {
          x: ladder.column + dx,
          y: (top + bottom) / 2 + 0.5,
          z: -0.6,
        });
      }
      for (let y = bottom + 0.4; y < top + 1; y += 0.45) {
        kit.box([0.6, 0.07, 0.07], kit.steel(), { x: ladder.column + 0.5, y, z: -0.6 });
      }
    }
    // The train shed: columns and long arches over the market.
    for (let x = 30; x <= 78; x += 8) {
      kit.box([0.45, 14.5, 0.45], kit.paint(0x2f4a5a), { x, y: GROUND + 7.2, z: -3.2 });
    }
    for (let i = 0; i < 48; i += 1) {
      const x = 30 + i + 0.5;
      const arch = GROUND + 14 + Math.sin((((x - 30) % 16) / 16) * Math.PI) * 1.6;
      kit.box([1.1, 0.3, 4], kit.paint(i % 16 < 8 ? 0x394a55 : 0x2b343c), { x, y: arch, z: -2.4 });
    }
    // Destination boards: platform numbers are tide heights now.
    for (const [x, y] of [
      [14, GROUND + 4],
      [62, GROUND + 9],
      [86, GROUND + 4],
    ] as const) {
      kit.box([3.2, 1.3, 0.2], kit.paint(0x17212b), { x, y, z: -2.6 });
      for (let k = 0; k < 3; k += 1) {
        kit.box([2.4, 0.16, 0.03], kit.paint([0xf7bf4e, 0xf4ebd0, 0x73e0d4][k]!), {
          x: x - 0.15,
          y: y + 0.34 - k * 0.34,
          z: -2.48,
        });
      }
      kit.box([0.1, 1.6, 0.1], kit.steel(), { x, y: y - 1.4, z: -2.6 });
    }
    // The station clock over Oona's bench.
    kit.cylinder(
      0.9,
      0.9,
      0.15,
      kit.paint(0xf4ebd0),
      { x: 32.5, y: GROUND + 5.4, z: -2.4, rx: Math.PI / 2 },
      20,
    );
    kit.box([0.08, 0.6, 0.02], kit.paint(0x17212b), { x: 32.5, y: GROUND + 5.65, z: -2.3 });
    kit.box([0.45, 0.08, 0.02], kit.paint(0x17212b), { x: 32.7, y: GROUND + 5.4, z: -2.3 });
    kit.box([2.2, 0.9, 0.9], kit.paint(0x6e4a32), { x: 32.5, y: GROUND + 0.45, z: -1.9 });
    for (const dx of [-0.7, 0, 0.7]) {
      kit.cylinder(
        0.18,
        0.18,
        1.1,
        kit.paint([0x8b4a62, 0x399a8a, 0xc9ad7a][Math.round(dx / 0.7) + 1]!),
        {
          x: 32.5 + dx,
          y: GROUND + 1.1,
          z: -2,
          rz: Math.PI / 2,
        },
      );
    }
    // The crane and the ferry ramp it lowers through the roof.
    kit.box([0.6, 12, 0.6], kit.paint(0xd68c40), { x: 27, y: GROUND + 6, z: -3 });
    kit.box([9, 0.4, 0.4], kit.paint(0xd68c40), { x: 23, y: GROUND + 12, z: -3 });
    kit.rod([19, GROUND + 11.8, -3], [19, GROUND + 2, -3], 0.05, kit.steel());
    kit.box([3, 0.25, 1.2], kit.paint(0x73808a), { x: 19, y: GROUND + 1.8, z: -3 });
    // Dispatch board and the steps.
    kit.box([2.4, 1.8, 0.2], kit.paint(0x2f5d77), { x: 9.5, y: GROUND + 2.6, z: -2.2 });
    for (let i = 0; i < 4; i += 1) {
      kit.box([1.6, 0.18, 0.03], kit.paint(0xf4ebd0), {
        x: 9.4,
        y: GROUND + 3.2 - i * 0.38,
        z: -2.08,
      });
    }
    // The public shed.
    kit.tile([3.6, 2.8, 1.4], "crate", { x: 16.5, y: GROUND + 1.4, z: -2.6 });
    kit.box([4.2, 0.25, 1.9], kit.paint(0x522e32), { x: 16.5, y: GROUND + 2.95, z: -2.4 });
    kit.box([1, 1.9, 0.1], kit.paint(0x17212b), { x: 16.5, y: GROUND + 0.95, z: -1.86 });
    // Pier lamp post.
    kit.box([0.14, 2.7, 0.14], kit.steel(0x394a55), { x: 23.5, y: GROUND + 1.35, z: -1.5 });
    // Request and ledger boards.
    for (const [x, colour] of [
      [36.5, 0x6e4a32],
      [38.8, 0x394a55],
    ] as const) {
      kit.box([1.7, 1.5, 0.14], kit.paint(colour), { x, y: GROUND + 2, z: -2 });
      for (let i = 0; i < 4; i += 1) {
        kit.box([0.55, 0.42, 0.02], kit.paint(0xf4ebd0), {
          x: x - 0.35 + (i % 2) * 0.7,
          y: GROUND + 2.3 - Math.floor(i / 2) * 0.55,
          z: -1.9,
        });
      }
      kit.box([0.12, 1.3, 0.12], kit.steel(), { x, y: GROUND + 0.65, z: -2 });
    }
    // Market stalls with striped awnings.
    for (const [x, colour] of [
      [44, 0xc44757],
      [48, 0x4f8360],
      [62, 0xd68c40],
    ] as const) {
      kit.box([2.8, 0.9, 0.9], kit.paint(0x6e4a32), { x: x + 0.5, y: GROUND + 0.45, z: -1.8 });
      for (const dx of [-1.3, 1.3]) {
        kit.box([0.1, 2.6, 0.1], kit.paint(0x4c3428), {
          x: x + 0.5 + dx,
          y: GROUND + 1.3,
          z: -1.4,
        });
      }
      for (let i = 0; i < 7; i += 1) {
        kit.box([0.42, 0.14, 1.3], kit.paint(i % 2 ? colour : 0xf4ebd0), {
          x: x - 0.8 + i * 0.43,
          y: GROUND + 2.7,
          z: -1.6,
          rx: 0.25,
        });
      }
      for (let i = 0; i < 9; i += 1) {
        kit.cylinder(0.12, 0.14, 0.22, kit.paint([0x4f8360, 0xa9523c, 0xd68c40][i % 3]!), {
          x: x - 0.6 + i * 0.27,
          y: GROUND + 1.02,
          z: -1.6,
        });
      }
    }
    // The long kitchen.
    kit.tile([4.4, 1.1, 1.1], "crate", { x: 70.5, y: GROUND + 0.55, z: -2 });
    for (const dx of [-1.3, 0, 1.3]) {
      kit.cylinder(
        0.45,
        0.4,
        0.6,
        kit.steel(0x73808a),
        { x: 70.5 + dx, y: GROUND + 1.4, z: -2 },
        14,
      );
    }
    kit.box([0.35, 4, 0.35], kit.steel(0x17212b), { x: 73, y: GROUND + 2, z: -2.6 });
    // The quiet mezzanine: shelves of files and an empty chair.
    for (let x = 46; x <= 56; x += 2) {
      kit.box([1.6, 2.6, 0.5], kit.paint(0x4c3428), { x, y: MEZZ + 1.3, z: -2.4 });
      for (let i = 0; i < 12; i += 1) {
        kit.box([0.14, 0.55, 0.36], kit.paint([0x8b4a62, 0x2f6f6a, 0xc9ad7a, 0x394a55][i % 4]!), {
          x: x - 0.62 + (i % 6) * 0.25,
          y: MEZZ + 0.55 + Math.floor(i / 6) * 1.05,
          z: -2.15,
        });
      }
    }
    kit.box([0.8, 0.1, 0.7], kit.paint(0x6e4a32), { x: 52.5, y: MEZZ + 0.7, z: -1.2 });
    kit.box([0.1, 1, 0.7], kit.paint(0x6e4a32), { x: 52.9, y: MEZZ + 1.15, z: -1.2 });
    // The seed roof: tubs, pots and a tired vine on a frame.
    for (let x = 11; x <= 31; x += 2.2) {
      kit.cylinder(0.55, 0.45, 0.7, kit.paint(0xa9523c), { x, y: ROOF + 0.35, z: -1.8 });
      for (let i = 0; i < 6; i += 1) {
        kit.batch.add(
          new THREE.IcosahedronGeometry(0.2 + (i % 3) * 0.05, 0),
          kit.paint(i % 2 ? 0x4f8360 : 0xa6c680),
          { x: x - 0.3 + i * 0.12, y: ROOF + 0.9 + (i % 2) * 0.2, z: -1.8 + (i % 3) * 0.15 },
        );
      }
    }
    for (const x of [13, 17])
      kit.box([0.1, 3, 0.1], kit.paint(0x4c3428), { x, y: ROOF + 1.5, z: -2.6 });
    kit.box([4.2, 0.1, 0.1], kit.paint(0x4c3428), { x: 15, y: ROOF + 3, z: -2.6 });
    for (let i = 0; i < 18; i += 1) {
      kit.batch.add(new THREE.IcosahedronGeometry(0.17, 0), kit.paint(0x3d6b4e), {
        x: 13 + i * 0.23,
        y: ROOF + 3 - (i % 3) * 0.3,
        z: -2.5,
      });
    }
    // The boat at the pier.
    kit.box([3.6, 0.8, 1.1], kit.paint(0xa9523c), { x: 3.4, y: SEA + 0.4, z: -0.2 });
    kit.box([1.4, 0.9, 0.8], kit.paint(0xf4ebd0), { x: 2.8, y: SEA + 1.2, z: -0.4 });
    kit.cylinder(0.05, 0.05, 2.4, kit.steel(), { x: 4.4, y: SEA + 2, z: -0.2 });
    // The observation deck rails at the flooded end.
    for (let x = 84; x <= 93; x += 1) {
      kit.box([0.08, 1.1, 0.08], kit.steel(), { x, y: GROUND + 0.55, z: -0.2 });
    }
    kit.box([9.2, 0.08, 0.08], kit.steel(), { x: 88.5, y: GROUND + 1.1, z: -0.2 });
  }

  update(frame: TownFrame, camera: THREE.OrthographicCamera, pitch: number): void {
    const { daylight: light, time, dt } = frame;
    const night = light.windowGlow;
    camera.position.set(frame.focus.x, frame.focus.y + Math.sin(pitch) * 90, Math.cos(pitch) * 90);
    camera.lookAt(frame.focus);
    (this.sky.uniforms.uTop!.value as THREE.Color).setHex(light.skyTop);
    (this.sky.uniforms.uLow!.value as THREE.Color).setHex(light.skyHorizon);
    this.water.color.setHex(light.sea);
    this.hemisphere.color.setHex(light.ambientSky);
    this.hemisphere.groundColor.setHex(light.ambientGround);
    this.hemisphere.intensity = light.ambientIntensity * 1.5 + 0.3;
    this.sun.color.setHex(light.keyColor);
    this.sun.intensity = light.keyIntensity;
    this.sun.position.set(frame.focus.x - 8, frame.focus.y + 20, 16);
    this.sun.target.position.copy(frame.focus);
    const open = frame.minute < MARKET_CLOSE;
    for (const lamp of this.stallLights) lamp.intensity = night * (open ? 10 : 4);

    const present = new Set(peopleAt(frame.minute).map((p) => p.spec.id));
    for (const { spec, stop } of peopleAt(frame.minute)) {
      const figure = this.people.get(spec.id)!;
      const x = stop.column + 0.5;
      const near = Math.abs(frame.player.x - x) < 4;
      figure.root.position.set(x, floorY(stop.floorRow), -0.5);
      figure.update({
        mode: "ground",
        vx: 0,
        vy: 0,
        facing: near && frame.player.x < x ? -1 : 1,
        walkPx: 0,
        climbPx: 0,
        landTicks: 0,
        reach: 0,
        handLamp: false,
        time: time + spec.id.length,
        dt,
        action: near ? "talk" : "work",
      });
    }
    for (const [id, figure] of this.people) figure.root.visible = present.has(id);

    this.player.root.position.set(frame.player.x, frame.player.y, 0);
    this.player.update({ ...frame.player.pose, time, dt });

    // The lights where the tracks disappear, with one more for each festival joined.
    const dummy = new THREE.Object3D();
    const colour = new THREE.Color();
    frame.lights.forEach((hex, i) => {
      dummy.position.set(74 + i * 1.3, GROUND + 7 - i * 0.12, -20);
      dummy.scale.setScalar(1 + (i % 3) * 0.2);
      dummy.updateMatrix();
      this.lamps.setMatrixAt(i, dummy.matrix);
      const flicker = frame.reducedMotion ? 1 : 0.85 + Math.sin(time * 2 + i * 1.7) * 0.15;
      this.lamps.setColorAt(i, colour.setHex(hex).multiplyScalar((0.45 + night * 0.9) * flicker));
    });
    this.lamps.count = frame.lights.length;
    this.lamps.instanceMatrix.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;

    this.pierLamp.emissiveIntensity = frame.lampFixed ? 1.5 + night : 0;
    this.bunting.visible = festivalOn(frame.day) !== null;
  }
}
