import { createGame, type Game } from "./app/bootstrap";
import "./ui/styles.css";

const root = document.getElementById("app");
if (!root) throw new Error("missing #app");

let game: Game | null = null;
let booting = false;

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

async function boot(): Promise<void> {
  if (booting) return;
  booting = true;
  screen("RIG BOTTOM", "Lighting the window…");
  try {
    game = await createGame(root!, restart);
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

function restart(): void {
  game?.destroy();
  game = null;
  void boot();
}

void boot();

if (import.meta.hot) import.meta.hot.dispose(() => game?.destroy());
