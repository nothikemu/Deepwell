/** Focus movement over rows of cells, shared by keyboard and controller. */
export type Direction = "left" | "right" | "up" | "down";

export function moveFocus(
  rows: readonly (readonly string[])[],
  current: string,
  direction: Direction,
): string {
  const row = rows.findIndex((cells) => cells.includes(current));
  const cells = rows[row];
  if (!cells) return rows[0]?.[0] ?? current;
  const column = cells.indexOf(current);
  if (direction === "left" || direction === "right") {
    const step = direction === "right" ? 1 : -1;
    return cells[(column + step + cells.length) % cells.length] ?? current;
  }
  const target = rows[row + (direction === "down" ? 1 : -1)];
  if (!target) return current;
  return target[Math.min(column, target.length - 1)] ?? current;
}
