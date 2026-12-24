/**
 * Small modelling vocabulary. World units are cells; the walking surface of row r is y = -r and the
 * play plane is z = 0 with positive z toward the camera.
 */
import * as THREE from "three";
import { castsVisibleShadow, texturedBox, type Placement, type StaticBatch } from "../geo";
import type { Materials, SurfaceOptions } from "../materials";
import type { TextureName } from "../textures/paint";

export class Kit {
  constructor(
    readonly mats: Materials,
    readonly batch: StaticBatch,
  ) {}

  /** A static untextured box. */
  box(size: [number, number, number], material: THREE.Material, at: Placement): void {
    this.batch.add(new THREE.BoxGeometry(...size), material, at);
  }

  /** A static box with pixel texture tiled at 16 texels per cell. */
  tile(
    size: [number, number, number],
    texture: TextureName,
    at: Placement,
    options: SurfaceOptions = {},
  ): void {
    const material = this.mats.surface(texture, options);
    const info = this.mats.textures.get(texture);
    this.batch.add(
      texturedBox(...size, info, at.x - size[0] / 2, at.y - size[1] / 2),
      material,
      at,
    );
  }

  cylinder(
    radiusTop: number,
    radiusBottom: number,
    height: number,
    material: THREE.Material,
    at: Placement,
    segments = 10,
  ): void {
    this.batch.add(
      new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments),
      material,
      at,
    );
  }

  /** A rod between two points. */
  rod(
    from: [number, number, number],
    to: [number, number, number],
    radius: number,
    material: THREE.Material,
    segments = 6,
  ): void {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const direction = b.clone().sub(a);
    const length = direction.length();
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    );
    const euler = new THREE.Euler().setFromQuaternion(quaternion);
    const middle = a.add(b).multiplyScalar(0.5);
    this.batch.add(new THREE.CylinderGeometry(radius, radius, length, segments), material, {
      x: middle.x,
      y: middle.y,
      z: middle.z,
      rx: euler.x,
      ry: euler.y,
      rz: euler.z,
    });
  }

  /** A textured flat card (decals, cloth, signs). */
  card(
    width: number,
    height: number,
    texture: TextureName,
    at: Placement,
    options: SurfaceOptions = {},
  ): void {
    this.batch.add(
      new THREE.PlaneGeometry(width, height),
      this.mats.surface(texture, { alphaTest: 0.5, ...options }),
      at,
    );
  }

  /** A moving part: its own mesh, not merged. */
  part(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D,
    x = 0,
    y = 0,
    z = 0,
  ): THREE.Mesh {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = castsVisibleShadow(geometry);
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  steel(colour = 0x73808a): THREE.MeshStandardMaterial {
    return this.mats.flat(colour, { roughness: 0.42, metalness: 0.55 });
  }

  paint(colour: number): THREE.MeshStandardMaterial {
    return this.mats.flat(colour, { roughness: 0.75, metalness: 0.1 });
  }
}
