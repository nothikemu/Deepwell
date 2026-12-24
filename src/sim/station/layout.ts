/** Static geometry questions about the station: which room a cell or a person is in. */
import { DOORS, DUCTS, ROOMS, type DoorSpec, type RoomSpec } from "../../content/station";
import { DECK, type DeckPlan } from "../../content/deck";

export const ROOM_COUNT = ROOMS.length;
/** The thermal node that stands for the weather. */
export const OUTDOORS = ROOMS.length;

export const roomIndex = (id: string): number => ROOMS.findIndex((r) => r.id === id);

export function roomAt(x: number, y: number): number {
  return ROOMS.findIndex((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
}

export const cellCount = (room: RoomSpec): number =>
  (room.x1 - room.x0 + 1) * (room.y1 - room.y0 + 1);

/** Where a utility or part can be laid: a room, or the floor and ceiling rows around it. */
export function inStation(x: number, y: number): boolean {
  return ROOMS.some((r) => x >= r.x0 && x <= r.x1 && y >= r.y0 - 1 && y <= r.floorRow);
}

/** The floor you would stand on to work at a cell. */
export function floorRowFor(x: number, y: number): number | null {
  const inside = roomAt(x, y);
  if (inside >= 0) return ROOMS[inside]!.floorRow;
  // Floor rows belong to the room standing on them first, then to the one below.
  const above = ROOMS.find((r) => r.floorRow === y && x >= r.x0 && x <= r.x1);
  if (above) return above.floorRow;
  const below = ROOMS.find((r) => r.y0 - 1 === y && x >= r.x0 && x <= r.x1);
  return below ? below.floorRow : null;
}

export interface Hatch {
  column: number;
  row: number;
  /** Room above and below, or -1 for outdoors. */
  above: number;
  below: number;
}

/** Every floor a ladder passes through that borders a room. */
export function hatches(deck: DeckPlan = DECK): Hatch[] {
  const list: Hatch[] = [];
  for (const ladder of deck.ladders) {
    for (const row of ladder.stations.slice(0, -1)) {
      const above = roomAt(ladder.column, row - 1);
      const below = roomAt(ladder.column, row + 1);
      if (above >= 0 || below >= 0) list.push({ column: ladder.column, row, above, below });
    }
  }
  return list;
}

export const doorRooms = (door: DoorSpec): [number, number] => [
  roomIndex(door.rooms[0]),
  roomIndex(door.rooms[1]),
];

export const hasDuct = (x: number, y: number): boolean => DUCTS.some((d) => d.x === x && d.y === y);

export { DOORS, ROOMS };
