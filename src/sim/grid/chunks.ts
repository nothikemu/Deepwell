import { floorDiv, positiveMod } from "../../core/math";

export const CHUNK_SIZE = 32;

export interface ChunkAddress {
  cx: number;
  cy: number;
  lx: number;
  ly: number;
}

/** Cell coordinates to chunk and local index. Cell -1 belongs to chunk -1 at local 31. */
export function chunkOfCell(x: number, y: number): ChunkAddress {
  return {
    cx: floorDiv(x, CHUNK_SIZE),
    cy: floorDiv(y, CHUNK_SIZE),
    lx: positiveMod(x, CHUNK_SIZE),
    ly: positiveMod(y, CHUNK_SIZE),
  };
}
