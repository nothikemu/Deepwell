/** Cutting wears a pick or drill out. The loan pick is bound to the watchkeeper and never breaks. */
import { TOOL_LIFE } from "../../content/hazards";
import type { ItemId } from "../../content/items";
import { takeItems, type InventoryState } from "../inventory/inventory";

export interface ToolUse {
  toolUse: Partial<Record<ItemId, number>>;
}

export function useTool(
  state: ToolUse,
  inventory: InventoryState,
  item: ItemId,
): { inventory: InventoryState; broken: boolean } {
  const used = (state.toolUse[item] ?? 0) + 1;
  if (used < TOOL_LIFE) {
    state.toolUse = { ...state.toolUse, [item]: used };
    return { inventory, broken: false };
  }
  const next = takeItems(inventory, [[item, 1]], ["pack"]);
  const rest = { ...state.toolUse };
  delete rest[item];
  state.toolUse = rest;
  return { inventory: next ?? inventory, broken: next !== null };
}
