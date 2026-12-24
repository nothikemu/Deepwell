/**
 * Geometry helpers. World units are cells; a texture covers 16 texels per unit, so pixels stay the
 * same size on every surface.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** A box whose UVs tile a tw x th texture at 16 texels per unit, aligned to world position. */
export function texturedBox(
  width: number,
  height: number,
  depth: number,
  texture: { width: number; height: number },
  originX = 0,
  originY = 0,
): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  // Face order: +x, -x, +y, -y, +z, -z.
  const sizes: [number, number][] = [
    [depth, height],
    [depth, height],
    [width, depth],
    [width, depth],
    [width, height],
    [width, height],
  ];
  sizes.forEach(([faceWidth, faceHeight], face) => {
    const su = (faceWidth * 16) / texture.width;
    const sv = (faceHeight * 16) / texture.height;
    const ou = face >= 4 ? (originX * 16) / texture.width : 0;
    const ov = face >= 4 ? (originY * 16) / texture.height : 0;
    for (let i = 0; i < 4; i += 1) {
      const at = face * 4 + i;
      uv.setXY(at, uv.getX(at) * su + ou, uv.getY(at) * sv + ov);
    }
  });
  return geometry;
}

export interface Placement {
  x: number;
  y: number;
  z: number;
  rx?: number;
  ry?: number;
  rz?: number;
}

/**
 * Collects static geometry per material and merges it, so the station costs few draw calls. A
 * tint function may fold many flat colours into one vertex coloured material.
 */
/**
 * Anything under about six pixels across casts no shadow anyone could see, so it skips the shadow
 * pass and its draw call.
 */
export function castsVisibleShadow(geometry: THREE.BufferGeometry): boolean {
  geometry.computeBoundingSphere();
  return (geometry.boundingSphere?.radius ?? 0) >= 0.2;
}

export class StaticBatch {
  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();

  constructor(
    private readonly tint: (material: THREE.Material) => THREE.Material | null = () => null,
  ) {}

  add(geometry: THREE.BufferGeometry, material: THREE.Material, at: Placement): void {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(at.x, at.y, at.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(at.rx ?? 0, at.ry ?? 0, at.rz ?? 0)),
      new THREE.Vector3(1, 1, 1),
    );
    // Non indexed throughout, so boxes and polyhedra can share a batch.
    const placed = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(
      matrix,
    );
    geometry.dispose();
    const shared = this.tint(material);
    if (shared) {
      const { color } = material as THREE.MeshStandardMaterial;
      const count = placed.getAttribute("position").count;
      const colours = new Float32Array(count * 3);
      for (let i = 0; i < count; i += 1) colours.set([color.r, color.g, color.b], i * 3);
      placed.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    }
    const target = shared ?? material;
    const list = this.parts.get(target);
    if (list) list.push(placed);
    else this.parts.set(target, [placed]);
  }

  build(options: { cast?: boolean; receive?: boolean } = {}): THREE.Group {
    const group = new THREE.Group();
    for (const [material, geometries] of this.parts) {
      const merged = mergeGeometries(geometries, false);
      for (const geometry of geometries) geometry.dispose();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = options.cast ?? true;
      mesh.receiveShadow = options.receive ?? true;
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

/**
 * Merge the direct mesh children of a rigid group, one mesh per material. Meshes in `keep` stay
 * separate because they move on their own.
 */
export function weld(group: THREE.Object3D, keep: ReadonlySet<THREE.Object3D> = new Set()): void {
  const byMaterial = new Map<
    THREE.Material,
    { geometries: THREE.BufferGeometry[]; cast: boolean }
  >();
  type Plain = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  const collect = (mesh: Plain, matrix: THREE.Matrix4) => {
    const material = mesh.material;
    const source = mesh.geometry;
    const geometry = (source.index ? source.toNonIndexed() : source.clone()).applyMatrix4(matrix);
    const entry = byMaterial.get(material) ?? { geometries: [], cast: mesh.castShadow };
    entry.geometries.push(geometry);
    byMaterial.set(material, entry);
  };
  for (const object of [...group.children]) {
    if (!(object instanceof THREE.Mesh) || keep.has(object)) continue;
    const child = object as Plain;
    child.updateMatrix();
    collect(child, child.matrix);
    for (const nested of child.children) {
      if (!(nested instanceof THREE.Mesh)) continue;
      const inner = nested as Plain;
      inner.updateMatrix();
      collect(inner, child.matrix.clone().multiply(inner.matrix));
      inner.geometry.dispose();
    }
    child.geometry.dispose();
    group.remove(child);
  }
  for (const [material, { geometries, cast }] of byMaterial) {
    const mesh = new THREE.Mesh(mergeGeometries(geometries, false), material);
    for (const geometry of geometries) geometry.dispose();
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
}

/** Dispose every geometry under an object. Materials are owned elsewhere. */
export function disposeGeometries(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
      (object.geometry as THREE.BufferGeometry).dispose();
    }
  });
}
