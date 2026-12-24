export const CellFlag = {
  SOLID: 1,
  /** A floor cell a ladder passes through: solid underfoot, passable while climbing. */
  HATCH: 2,
  LADDER: 4,
  WALL: 8,
  GATE: 16,
} as const;

const BLOCKING = CellFlag.SOLID | CellFlag.HATCH | CellFlag.WALL | CellFlag.GATE;

/** Collision grid. Decoration never writes here. */
export class Grid {
  private readonly cells: Uint8Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.cells = new Uint8Array(width * height);
  }

  /** Test helper: '#' solid, '=' hatch, anything else empty. */
  static fromRows(rows: readonly string[]): Grid {
    const grid = new Grid(rows[0]?.length ?? 0, rows.length);
    rows.forEach((row, y) => {
      [...row].forEach((char, x) => {
        if (char === "#") grid.add(x, y, CellFlag.SOLID);
        if (char === "=") grid.add(x, y, CellFlag.HATCH);
      });
    });
    return grid;
  }

  /** The sides and bottom of the world are solid; above is open sky. */
  get(x: number, y: number): number {
    if (x < 0 || x >= this.width) return CellFlag.WALL;
    if (y >= this.height) return CellFlag.SOLID;
    if (y < 0) return 0;
    return this.cells[y * this.width + x] ?? 0;
  }

  set(x: number, y: number, flags: number): void {
    if (x < 0 || x >= this.width || y < 0 || y >= this.height) return;
    this.cells[y * this.width + x] = flags;
  }

  add(x: number, y: number, flag: number): void {
    this.set(x, y, this.get(x, y) | flag);
  }

  isSolid(x: number, y: number): boolean {
    return (this.get(x, y) & CellFlag.SOLID) !== 0;
  }

  isBlocking(x: number, y: number): boolean {
    return (this.get(x, y) & BLOCKING) !== 0;
  }
}
