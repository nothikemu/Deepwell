import { createGame, type Game } from "./app/bootstrap";
import { SavesPort } from "./app/savesPort";
import { createWorld, type World } from "./sim/world";
import "./ui/styles.css";

const root = document.getElementById("app");
if (!root) throw new Error("missing #app");

let game: Game | null = null;
let booting = false;
const saves = new SavesPort();

function screen(title: string, detail: string, error = false): void {
  const box = document.createElement("div");
  box.className = error ? "boot error" : "boot";
  if (error) box.setAttribute("role", "alert");
  const heading = document.createElement("h1");
  heading.textContent = title;
  const text = document.createElement("p");
  text.textContent = detail;
  box.append(heading, text);
  root!.replaceChildren(box);
}

/** With no world given, carry on from the autosave if there is one. */
async function starting(): Promise<{ world: World; note: string | null }> {
  const loaded = await saves.load("auto").catch(() => null);
  if (loaded && typeof loaded !== "string") {
    return { world: loaded.world, note: "Carrying on from your autosave." };
  }
  return { world: createWorld(), note: null };
}

async function boot(given?: { world: World; note: string | null }): Promise<void> {
  if (booting) return;
  booting = true;
  screen("RIG BOTTOM", "Lighting the window…");
  try {
    const start = given ?? (await starting());
    game = await createGame(root!, restart, { ...start, saves });
  } catch (error) {
    console.error(error);
    const detail = error instanceof Error ? error.message : String(error);
    screen(
      "RIG BOTTOM",
      `The station could not start.\n${detail}\nA browser with WebGL 2 is required.`,
      true,
    );
  } finally {
    booting = false;
  }
}

/** A new station, or the one just loaded. Saves are untouched either way. */
function restart(next?: { world: World; note: string }): void {
  game?.destroy();
  game = null;
  void boot(next ?? { world: createWorld(), note: null });
}

void boot();

if (import.meta.hot) import.meta.hot.dispose(() => game?.destroy());
