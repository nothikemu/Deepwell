/** One sun or moon, one lamp you switch, one lamp you carry, and a few small fills. */
import * as THREE from "three";
import type { Daylight } from "../daylight";

const shadowed = (light: THREE.SpotLight | THREE.DirectionalLight, size: number) => {
  light.castShadow = true;
  light.shadow.mapSize.set(size, size);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.03;
};

export interface LightFrame {
  daylight: Daylight;
  target: THREE.Vector3;
  lamp: boolean;
  beacon: boolean;
  handLamp: boolean;
  handPosition: THREE.Vector3;
  facing: 1 | -1;
  dt: number;
}

export class LightRig {
  readonly group = new THREE.Group();
  /** Smoothed switch levels, so a filament warms instead of popping. */
  lampLevel = 0;
  handLevel = 0;
  beaconLevel = 0;

  private readonly hemisphere = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  private readonly key = new THREE.DirectionalLight(0xffffff, 1);
  private readonly lamp = new THREE.SpotLight(0xffae58, 0, 13, 1.15, 0.65, 1.4);
  private readonly lampFill = new THREE.PointLight(0xffa04a, 0, 10, 1.6);
  private readonly hand = new THREE.SpotLight(0xffd49a, 0, 9, 0.62, 0.55, 1.2);
  private readonly handFill = new THREE.PointLight(0xffc07a, 0, 4, 1.6);
  private readonly work = new THREE.PointLight(0xffa04a, 6, 9, 1.6);
  private readonly landing = new THREE.PointLight(0xffa04a, 0, 8, 1.6);
  private readonly beacon = new THREE.PointLight(0xffd88d, 0, 9, 1.4);

  constructor() {
    shadowed(this.key, 2048);
    const box = this.key.shadow.camera;
    box.left = -26;
    box.right = 26;
    box.top = 17;
    box.bottom = -17;
    box.near = 1;
    box.far = 120;
    this.key.shadow.radius = 2;

    this.lamp.position.set(44.5, -19.45, -0.9);
    this.lamp.target.position.set(44.5, -23, -1.1);
    shadowed(this.lamp, 1024);
    this.lampFill.position.set(44.5, -19.8, -0.4);

    shadowed(this.hand, 1024);
    this.work.position.set(41.4, -26.8, -1.6);
    this.landing.position.set(85.2, -33.2, -0.8);
    this.beacon.position.set(58, -6.9, -1);

    this.group.add(
      this.hemisphere,
      this.key,
      this.key.target,
      this.lamp,
      this.lamp.target,
      this.lampFill,
      this.hand,
      this.hand.target,
      this.handFill,
      this.work,
      this.landing,
      this.beacon,
    );
  }

  update(frame: LightFrame): void {
    const { daylight: light, target, dt } = frame;
    const warm = (level: number, on: boolean) =>
      level + ((on ? 1 : 0) - level) * Math.min(1, dt * 14);
    this.lampLevel = warm(this.lampLevel, frame.lamp);
    this.handLevel = warm(this.handLevel, frame.handLamp);
    this.beaconLevel = warm(this.beaconLevel, frame.beacon);

    this.hemisphere.color.setHex(light.ambientSky);
    this.hemisphere.groundColor.setHex(light.ambientGround);
    this.hemisphere.intensity = light.ambientIntensity * 1.55;

    const azimuth = (light.keyAzimuth * Math.PI) / 180;
    const elevation = (Math.max(light.keyElevation, 4) * Math.PI) / 180;
    const direction = new THREE.Vector3(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(azimuth) * Math.cos(elevation),
    );
    this.key.position.copy(target).addScaledVector(direction, 60);
    this.key.target.position.copy(target);
    this.key.color.setHex(light.keyColor);
    this.key.intensity = light.keyIntensity * 1.15;

    const night = light.windowGlow;
    this.lamp.intensity = this.lampLevel * 46;
    this.lampFill.intensity = this.lampLevel * (6 + night * 8);
    this.work.intensity = 2.5 + night * 4;
    this.landing.intensity = night * 7;
    this.beacon.intensity = this.beaconLevel * night * 14;

    this.hand.position.copy(frame.handPosition);
    this.hand.target.position.set(
      frame.handPosition.x + frame.facing * 4,
      frame.handPosition.y - 0.55,
      -0.9,
    );
    this.hand.intensity = this.handLevel * 26;
    this.handFill.position.copy(frame.handPosition).add(new THREE.Vector3(0, 0, 0.5));
    this.handFill.intensity = this.handLevel * 2.2;
    // Keep the light count fixed (no shader rebuilds) but skip shadow redraws while dark.
    this.lamp.shadow.autoUpdate = this.lampLevel > 0.01;
    this.hand.shadow.autoUpdate = this.handLevel > 0.01;
  }

  dispose(): void {
    this.key.shadow.map?.dispose();
    this.lamp.shadow.map?.dispose();
    this.hand.shadow.map?.dispose();
  }
}
