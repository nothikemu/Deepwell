/**
 * The art replacement path: list a PNG in public/assets/textures/manifest.json under a texture
 * name and it replaces the painted version. Collision shapes never come from textures.
 */
import { TEXTURE_NAMES, type TextureName } from "./paint";

export interface ManifestResult {
  entries: [TextureName, string][];
  problems: string[];
}

export function parseManifest(data: unknown): ManifestResult {
  const result: ManifestResult = { entries: [], problems: [] };
  const textures =
    typeof data === "object" && data !== null && !Array.isArray(data)
      ? (data as { textures?: unknown }).textures
      : undefined;
  if (typeof textures !== "object" || textures === null || Array.isArray(textures)) {
    result.problems.push("manifest needs a textures object");
    return result;
  }
  for (const [name, path] of Object.entries(textures)) {
    if (!(TEXTURE_NAMES as string[]).includes(name)) {
      result.problems.push(`unknown texture "${name}"`);
    } else if (typeof path !== "string" || /^[a-z]+:/i.test(path) || path.startsWith("/")) {
      result.problems.push(`"${name}" needs a relative file path`);
    } else {
      result.entries.push([name as TextureName, path]);
    }
  }
  return result;
}
