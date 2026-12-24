/**
 * A tiny pixel painter with a height channel, so rivets and seams catch moving light. Everything
 * wraps, which keeps painted tiles seamless.
 */
export class PixelCanvas {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly heights: Float32Array;

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is not available");
    this.ctx = ctx;
    this.heights = new Float32Array(width * height);
  }

  private index(x: number, y: number): number {
    const wx = ((x % this.width) + this.width) % this.width;
    const wy = ((y % this.height) + this.height) % this.height;
    return wy * this.width + wx;
  }

  px(x: number, y: number, colour: string, lift?: number): void {
    const i = this.index(Math.floor(x), Math.floor(y));
    this.ctx.fillStyle = colour;
    this.ctx.fillRect(i % this.width, Math.floor(i / this.width), 1, 1);
    if (lift !== undefined) this.heights[i] = lift;
  }

  rect(x: number, y: number, w: number, h: number, colour: string, lift?: number): void {
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) this.px(x + dx, y + dy, colour, lift);
    }
  }

  fill(colour: string, lift = 0): void {
    this.rect(0, 0, this.width, this.height, colour, lift);
  }

  clear(): void {
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.heights.fill(0);
  }

  /** Punch a transparent pixel. */
  erase(x: number, y: number): void {
    const i = this.index(Math.floor(x), Math.floor(y));
    this.ctx.clearRect(i % this.width, Math.floor(i / this.width), 1, 1);
    this.heights[i] = 0;
  }

  /** Scatter single pixels, deterministically for a given random stream. */
  speckle(colour: string, count: number, random: () => number, lift?: number): void {
    for (let i = 0; i < count; i += 1) {
      this.px(random() * this.width, random() * this.height, colour, lift);
    }
  }

  /** A small irregular patch grown outward from a seed pixel. */
  patch(x: number, y: number, size: number, colour: string, random: () => number, lift?: number) {
    let cx = x;
    let cy = y;
    for (let i = 0; i < size; i += 1) {
      this.px(cx, cy, colour, lift);
      const turn = Math.floor(random() * 4);
      cx += turn === 0 ? 1 : turn === 1 ? -1 : 0;
      cy += turn === 2 ? 1 : turn === 3 ? -1 : 0;
    }
  }

  rivet(x: number, y: number, light: string, dark: string): void {
    this.px(x, y, light, 2.2);
    this.px(x + 1, y, light, 1.8);
    this.px(x, y + 1, dark, 1.4);
    this.px(x + 1, y + 1, dark, 1.4);
  }

  /** Tangent-space normals derived from the painted heights. */
  normalMap(strength = 1): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is not available");
    const image = ctx.createImageData(this.width, this.height);
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const h = (dx: number, dy: number) => this.heights[this.index(x + dx, y + dy)] ?? 0;
        const nx = (h(-1, 0) - h(1, 0)) * strength * 0.5;
        // Canvas y grows downward, texture v grows upward.
        const ny = (h(0, 1) - h(0, -1)) * strength * 0.5;
        const length = Math.hypot(nx, ny, 1);
        const at = (y * this.width + x) * 4;
        image.data[at] = Math.round(((nx / length) * 0.5 + 0.5) * 255);
        image.data[at + 1] = Math.round(((ny / length) * 0.5 + 0.5) * 255);
        image.data[at + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
        image.data[at + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
}
