/**
 * Power for one connected network and one environment step (§06.5). Emergency rank first; equal
 * requests rotate so none starves; batteries discharge or charge, never both.
 */
export interface Load {
  id: string;
  demand: number;
  /** 0 emergency, 1 habitation, 2 production, 3 optional. */
  rank: number;
  on: boolean;
  /** Steps since it last switched. */
  since: number;
}

export interface Store {
  id: string;
  charge: number;
  capacity: number;
  /** Most it may move in one step, either way. */
  transfer: number;
}

export interface PowerRequest {
  generation: number;
  loads: readonly Load[];
  stores: readonly Store[];
  rotation: number;
  /** A non-emergency load stays off at least this long, to stop flicker. */
  minOff?: number;
}

export interface PowerResult {
  granted: Set<string>;
  discharged: number;
  charged: number;
  curtailed: number;
  charges: Map<string, number>;
}

export function allocatePower(request: PowerRequest): PowerResult {
  const { generation, loads, stores, rotation, minOff = 0 } = request;
  let available = generation + stores.reduce((sum, s) => sum + Math.min(s.charge, s.transfer), 0);
  const granted = new Set<string>();
  let used = 0;

  const ranks = [...new Set(loads.map((l) => l.rank))].sort((a, b) => a - b);
  for (const rank of ranks) {
    const group = loads.filter((l) => l.rank === rank).sort((a, b) => a.id.localeCompare(b.id));
    const start = rotation % group.length;
    for (const load of [...group.slice(start), ...group.slice(0, start)]) {
      const held = !load.on && load.rank > 0 && load.since < minOff;
      if (held || load.demand > available) continue;
      granted.add(load.id);
      available -= load.demand;
      used += load.demand;
    }
  }

  const charges = new Map(stores.map((s) => [s.id, s.charge]));
  let discharged = 0;
  let charged = 0;
  let curtailed = 0;
  const ordered = [...stores].sort((a, b) => a.id.localeCompare(b.id));
  if (used > generation) {
    let need = used - generation;
    for (const store of ordered) {
      const take = Math.min(need, store.charge, store.transfer);
      charges.set(store.id, store.charge - take);
      discharged += take;
      need -= take;
    }
  } else {
    let surplus = generation - used;
    for (const store of ordered) {
      const put = Math.min(surplus, store.transfer, store.capacity - store.charge);
      charges.set(store.id, store.charge + put);
      charged += put;
      surplus -= put;
    }
    curtailed = surplus;
  }
  if (generation + discharged !== used + charged + curtailed) {
    throw new Error("power ledger does not balance");
  }
  return { granted, discharged, charged, curtailed, charges };
}
