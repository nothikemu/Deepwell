import * as THREE from "three";
import { createStream } from "../../core/random";
import { parseManifest } from "./manifest";
import { TEXTURES, type TextureName, type TextureSpec } from "./paint";
import { PixelCanvas } from "./pixels";

export interface LoadedTexture {
  map: THREE.Texture;
  normalMap: THREE.Texture | null;
  width: number;
  height: number;
}

export interface AssetFailure {
  name: string;
  reason: string;
}

function pixelTexture(source: TexImageSource, colour: boolean): THREE.Texture {
  const texture = new THREE.Texture(source as HTMLCanvasElement);
  texture.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export class TextureLibrary {
  private readonly loaded = new Map<TextureName, LoadedTexture>();
  private readonly overrides = new Map<TextureName, HTMLImageElement>();
  readonly failures: AssetFailure[] = [];

  /** Fetch replacement art. Failures are reported and the painted version is kept. */
  async loadOverrides(manifestUrl: string): Promise<void> {
    let data: unknown;
    try {
      const response = await fetch(manifestUrl);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      data = await response.json();
    } catch (error) {
      this.failures.push({ name: "manifest.json", reason: String(error) });
      return;
    }
    const { entries, problems } = parseManifest(data);
    for (const problem of problems) this.failures.push({ name: "manifest.json", reason: problem });
    await Promise.all(
      entries.map(async ([name, path]) => {
        const image = new Image();
        image.src = new URL(path, document.baseURI).href;
        try {
          await image.decode();
          this.overrides.set(name, image);
        } catch {
          this.failures.push({ name, reason: `could not load ${path}` });
        }
      }),
    );
  }

  get(name: TextureName): LoadedTexture {
    const cached = this.loaded.get(name);
    if (cached) return cached;

    const spec: TextureSpec = TEXTURES[name];
    const canvas = new PixelCanvas(spec.width, spec.height);
    const stream = createStream(6, `texture:${name}`);
    spec.paint(canvas, () => stream.next());

    const override = this.overrides.get(name);
    const texture: LoadedTexture = {
      map: pixelTexture(override ?? canvas.canvas, true),
      normalMap:
        spec.normal && !override ? pixelTexture(canvas.normalMap(spec.normal), false) : null,
      width: spec.width,
      height: spec.height,
    };
    this.loaded.set(name, texture);
    return texture;
  }

  dispose(): void {
    for (const { map, normalMap } of this.loaded.values()) {
      map.dispose();
      normalMap?.dispose();
    }
    this.loaded.clear();
  }
}
