import * as THREE from "three";
import type { TextureLibrary } from "./textures/library";
import type { TextureName } from "./textures/paint";

export interface SurfaceOptions {
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  alphaTest?: number;
  transparent?: boolean;
  side?: THREE.Side;
  colour?: number;
}

/** Shared, cached materials. Painted metal keeps a little reflectivity so light moves across it. */
export class Materials {
  private readonly cache = new Map<string, THREE.Material>();
  private readonly owned: THREE.Material[] = [];

  constructor(readonly textures: TextureLibrary) {}

  surface(name: TextureName, options: SurfaceOptions = {}): THREE.MeshStandardMaterial {
    const key = `${name}:${JSON.stringify(options)}`;
    const cached = this.cache.get(key);
    if (cached) return cached as THREE.MeshStandardMaterial;
    const texture = this.textures.get(name);
    const material = new THREE.MeshStandardMaterial({
      map: texture.map,
      normalMap: texture.normalMap,
      roughness: options.roughness ?? 0.82,
      metalness: options.metalness ?? 0.1,
      color: options.colour ?? 0xffffff,
      emissive: options.emissive ?? 0x000000,
      emissiveIntensity: options.emissiveIntensity ?? 1,
      alphaTest: options.alphaTest ?? 0,
      transparent: options.transparent ?? false,
      side: options.side ?? THREE.FrontSide,
    });
    if (material.emissive.getHex() !== 0) material.emissiveMap = texture.map;
    this.cache.set(key, material);
    return material;
  }

  flat(colour: number, options: SurfaceOptions = {}): THREE.MeshStandardMaterial {
    const key = `flat:${colour}:${JSON.stringify(options)}`;
    const cached = this.cache.get(key);
    if (cached) return cached as THREE.MeshStandardMaterial;
    const material = new THREE.MeshStandardMaterial({
      color: colour,
      roughness: options.roughness ?? 0.85,
      metalness: options.metalness ?? 0.05,
      emissive: options.emissive ?? 0x000000,
      emissiveIntensity: options.emissiveIntensity ?? 1,
      transparent: options.transparent ?? false,
      side: options.side ?? THREE.FrontSide,
    });
    material.userData.flat = true;
    this.cache.set(key, material);
    return material;
  }

  /** The shared vertex coloured material that can stand in for a flat one, if it is flat. */
  readonly tinted = (material: THREE.Material): THREE.MeshStandardMaterial | null => {
    if (!material.userData.flat) return null;
    const flat = material as THREE.MeshStandardMaterial;
    const key = `tint:${flat.roughness}:${flat.metalness}:${flat.emissive.getHex()}:${flat.emissiveIntensity}:${flat.side}`;
    const cached = this.cache.get(key);
    if (cached) return cached as THREE.MeshStandardMaterial;
    const shared = flat.clone();
    shared.userData = {};
    shared.color.set(0xffffff);
    shared.vertexColors = true;
    this.cache.set(key, shared);
    return shared;
  };

  /** A material that is changed at run time, so it must not be shared. */
  own<M extends THREE.Material>(material: M): M {
    this.owned.push(material);
    return material;
  }

  dispose(): void {
    for (const material of this.cache.values()) material.dispose();
    for (const material of this.owned) material.dispose();
    this.cache.clear();
    this.owned.length = 0;
  }
}
