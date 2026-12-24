/** The boat, the counters, scenes, requests, the ledger, the map and the festival. */
import { getItem, type ItemId } from "../content/items";
import { residentSpec } from "../content/residents";
import {
  FIRST_BOAT,
  LAST_BOAT,
  MARKET_CLOSE,
  personSpec,
  REQUESTS,
  seasonDay,
  seasonOf,
  type PersonId,
} from "../content/town";
import { countItem } from "../sim/inventory/inventory";
import { festivalGift, festivalOn, festivalKey } from "../sim/town/festivals";
import { heartsOf, nextMeeting } from "../sim/town/people";
import { sellPrice } from "../sim/town/prices";
import { requestState } from "../sim/town/requests";
import { factorOf, offers, services } from "../sim/town/shop";
import { radioWorks, sailRefusal, tripPlan } from "../sim/town/travel";
import type { World } from "../sim/world";
import { el } from "./dom";
import type { PanelKit } from "./stationPanels";

export const hhmm = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

export const calendarName = (day: number) => `${seasonOf(day)} ${seasonDay(day)}`;

const hearts = (n: number) => `${"♥".repeat(n)}${"♡".repeat(8 - n)}`;

export function renderTravel(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("travel");
  const plan = tripPlan(world);
  const to = plan.home ? "Station Six" : "Port Remnant";
  panel.append(el("h2", "", `The boat to ${to}`));
  const list = el("dl", "readings");
  const line = (label: string, value: string) =>
    list.append(el("dt", "", label), el("dd", "", value));
  line("Leaves", `now, ${hhmm(plan.leaves % 1440)}`);
  line("Arrives", `${hhmm(plan.arrives % 1440)} after 1 h 30 across`);
  line("Fare", "none, either way");
  line("Last boat home", `${hhmm(plan.lastBoat)} (next at ${hhmm(FIRST_BOAT)})`);
  line("Pack", `${plan.space} slots free`);
  if (plan.jobs.length) line("Left running", plan.jobs.join(", "));
  if (!plan.home) line("On shift", plan.onDuty.length ? plan.onDuty.join(", ") : "nobody");
  line(
    "Weather",
    plan.storm ? (plan.storm.blowing ? "squall blowing" : "a squall is forecast") : "calm",
  );
  panel.append(list);
  if (plan.missed) {
    panel.append(
      el("p", "status warn", "You'd arrive too late for a boat back. You'd sleep in the shed."),
    );
  }
  const refusal = sailRefusal(world);
  if (refusal === "too_late")
    panel.append(el("p", "status warn", "The last boat has gone. The shed by the pier is free."));
  if (refusal === "storm")
    panel.append(el("p", "status bad", "No boats until the squall passes. Wait under cover."));
  if (!plan.home) {
    panel.append(el("h3", "", "Standby watch"));
    const watch: [string, string][] = world.crew.residents.map((r) => [
      `t:watch:${r.id}`,
      residentSpec(r.id).name,
    ]);
    watch.push(["t:watch:none", "Nobody"]);
    const row = kit.buttonRow(watch);
    row.querySelector(`[data-id="t:watch:${world.crew.watch ?? "none"}"]`)?.classList.add("chosen");
    panel.append(row);
  }
  const actions: [string, string][] = refusal ? [] : [["t:sail", "Cast off"]];
  actions.push(["b:close", "Not yet"]);
  panel.append(kit.buttonRow(actions));
}

export function renderHeld(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("held");
  const voyage = world.town.voyage;
  panel.append(
    el("h2", "", "News on the radio"),
    el("p", "status bad", voyage?.held ?? "All quiet."),
    el(
      "p",
      "quiet",
      `${voyage ? voyage.total - voyage.left : 0} minutes out, ${voyage?.left ?? 0} to go.`,
    ),
    kit.buttonRow([
      ["t:voyage:carry", "Carry on"],
      ["t:voyage:back", "Turn back"],
    ]),
  );
  if (radioWorks(world)) {
    const label = world.crew.muster ? "Radio the all clear" : "Radio a muster";
    panel.append(kit.buttonRow([["t:muster", label]]));
  }
}

function sellList(kit: PanelKit, panel: HTMLElement, world: World): void {
  const stacks = new Map<ItemId, number>();
  for (const s of world.inventory.containers.pack ?? []) {
    if (s && sellPrice(s.item, factorOf(world, s.item))) {
      stacks.set(s.item, (stacks.get(s.item) ?? 0) + s.count);
    }
  }
  panel.append(el("h3", "", "Sell from your pack"));
  if (!stacks.size) panel.append(el("p", "quiet", "Nothing they'll buy."));
  const rows: [string, string][] = [...stacks].map(([item, count]) => [
    `t:sell:${item}`,
    `${getItem(item).name} ×${count} · ${sellPrice(item, factorOf(world, item))} each`,
  ]);
  for (let i = 0; i < rows.length; i += 2) panel.append(kit.buttonRow(rows.slice(i, i + 2)));
}

export function renderPerson(kit: PanelKit, panel: HTMLElement, world: World, id: PersonId): void {
  panel.classList.add("person");
  const spec = personSpec(id);
  const town = world.town;
  const { minute } = world.calendar.snapshot();
  panel.append(
    el("h2", "", `${spec.name} · ${spec.role}`),
    el("p", "hearts", hearts(heartsOf(town, id))),
    el("p", "quiet", nextMeeting(id, minute)),
  );
  if (heartsOf(town, id) >= 8) panel.append(el("p", "reason", spec.bond));

  panel.append(el("h3", "", `Counter · ${town.chits} chits`));
  for (const offer of offers(world, id)) {
    const item = getItem(offer.item);
    const row = kit.cell(`t:buy:${offer.item}`, "entry");
    row.append(
      kit.icon(offer.item),
      el("strong", "", ` ${item.name}`),
      el("span", "", ` ${offer.price} chits`),
    );
    kit.addRow([`t:buy:${offer.item}`]);
    panel.append(row);
  }
  const wanted = [spec.likes].filter((item) => countItem(world.inventory, item, "pack") > 0);
  const gifts: [string, string][] = wanted.map((item) => [
    `t:gift:${item}`,
    `Give ${getItem(item).name}`,
  ]);
  if (gifts.length) panel.append(kit.buttonRow(gifts));
  sellList(kit, panel, world);
  const asks = REQUESTS.filter((r) => r.issuer === id);
  for (const ask of asks) requestRow(kit, panel, world, ask.id);
  panel.append(kit.buttonRow([["b:close", "Close"]]));
}

function requestRow(kit: PanelKit, panel: HTMLElement, world: World, id: string): void {
  const spec = REQUESTS.find((r) => r.id === id)!;
  const state = requestState(world, id);
  const issuer = personSpec(spec.issuer).name;
  const progress = spec.need
    ? ` ${state?.given ?? 0} of ${spec.need.count}.`
    : spec.species
      ? ` ${Math.min(spec.species, world.dive.journal.fish.length)} of ${spec.species} species noted.`
      : "";
  const by =
    state?.by != null
      ? ` By day ${Math.floor(state.by / 1440) + 1}, ${hhmm(state.by % 1440)}.`
      : "";
  panel.append(
    el("h3", "", `${spec.title} · ${issuer}`),
    el("p", "", spec.reason),
    el("p", "quiet", `${spec.chits} chits.${state?.status === "open" ? progress : ""}${by}`),
  );
  if (!state) panel.append(kit.buttonRow([[`t:accept:${id}`, "Take it on"]]));
  else if (state.status === "open") {
    const verb = spec.kind === "survey" || spec.kind === "visit" ? "Report back" : "Hand in";
    panel.append(
      kit.buttonRow([
        [`t:deliver:${id}`, verb],
        [`t:abandon:${id}`, "Let it go"],
      ]),
    );
  } else panel.append(el("p", "status good", state.status === "done" ? "Done." : "It lapsed."));
}

export function renderRequests(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("requests");
  panel.append(
    el("h2", "", "Requests"),
    el("p", "quiet", `Stalls take deliveries until ${hhmm(MARKET_CLOSE)}.`),
  );
  for (const ask of REQUESTS) requestRow(kit, panel, world, ask.id);
  panel.append(kit.buttonRow([["b:close", "Close"]]));
}

export function renderLedger(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("ledger");
  panel.append(
    el("h2", "", "The public ledger"),
    el("p", "reason", `You hold ${world.town.chits} chits.`),
  );
  const list = el("ul", "log");
  for (const line of world.town.ledger.slice(-12).reverse()) {
    list.append(el("li", "", `${calendarName(line.day)}  ${line.text}`));
  }
  panel.append(world.town.ledger.length ? list : el("p", "quiet", "Nothing under your name yet."));
  panel.append(kit.buttonRow([["b:close", "Close"]]));
}

export function renderMap(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("map");
  panel.append(
    el("h2", "", "Port Remnant"),
    el("p", "quiet", `Last boat home ${hhmm(LAST_BOAT)}, from the pier on your left.`),
  );
  const list = el("dl", "readings");
  for (const s of services(world)) {
    list.append(el("dt", "", `${s.name}, ${s.role.toLowerCase()}`), el("dd", "", s.when));
  }
  panel.append(list, kit.buttonRow([["b:close", "Close"]]));
}

export function renderFestival(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("festival");
  const { day } = world.calendar.snapshot();
  const festival = festivalOn(day);
  if (!festival) {
    panel.append(el("h2", "", "Nothing on today"), kit.buttonRow([["b:close", "Close"]]));
    return;
  }
  panel.append(el("h2", "", festival.name), el("p", "reason", festival.ask));
  const joined = world.town.festivals.includes(festivalKey(day));
  const gift = festival.gift === "none" ? null : festivalGift(world, festival);
  if (joined) panel.append(el("p", "status good", festival.thanks));
  else if (festival.gift !== "none" && !gift) {
    panel.append(
      el(
        "p",
        "quiet",
        festival.gift === "seed" ? "Bring a seed packet." : "Bring something grown.",
      ),
    );
  }
  const actions: [string, string][] =
    joined || (festival.gift !== "none" && !gift)
      ? []
      : [["t:festival", gift ? `Join with ${getItem(gift).name}` : "Join in"]];
  actions.push(["b:close", "Close"]);
  panel.append(kit.buttonRow(actions));
}

export function renderScene(kit: PanelKit, panel: HTMLElement, world: World): void {
  panel.classList.add("scene");
  const scene = world.town.scene;
  if (!scene) {
    panel.append(kit.buttonRow([["b:close", "Close"]]));
    return;
  }
  const spec = personSpec(scene.who);
  const told = spec.scenes[scene.scene];
  panel.append(el("h2", "", spec.name));
  for (const line of told.lines.slice(0, scene.line + 1)) panel.append(el("p", "speech", line));
  if (scene.line < told.lines.length - 1) {
    panel.append(kit.buttonRow([["t:next", "Go on"]]));
  } else if (scene.line < told.lines.length) {
    panel.append(kit.buttonRow([["t:next", "And?"]]));
  } else {
    panel.append(el("p", "reason", told.choice.prompt));
    for (const option of told.choice.options) {
      panel.append(kit.buttonRow([[`t:choose:${option.id}`, option.label]]));
    }
  }
}

export function renderShed(kit: PanelKit, panel: HTMLElement): void {
  panel.classList.add("shed");
  panel.append(
    el("h2", "", "The public shed"),
    el("p", "reason", `A bench, a blanket box and the morning boat at ${hhmm(FIRST_BOAT)}.`),
    kit.buttonRow([
      ["t:shed", "Sleep till morning"],
      ["b:close", "Not tired"],
    ]),
  );
}
