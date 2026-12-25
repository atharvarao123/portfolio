import { useEffect, useRef, useState } from "react";
import type { DemoProps } from "./SoftwareDemo";
import styles from "./demos.module.css";

const roms = {
  snake: "Snake",
  IBM: "IBM",
  corax: "Corax",
  flags: "Flags",
  "6-keypad": "Keypad",
};
type Rom = keyof typeof roms;

// Same physical layout as the SDL build. Snake reads 5, 7, 8 and 9 (WASD).
const layout = "123C456D789EA0BF";
const keyboard = "1234qwerasdfzxcv";
const arrows: Record<string, string> = {
  ArrowUp: "w", ArrowLeft: "a", ArrowDown: "s", ArrowRight: "d",
};

type Cpu = {
  memory: WebAssembly.Memory;
  init(): number;
  keys(): number;
  pixels(): number;
  values(): number;
  address(): number;
  index(): number;
  opcode(): number;
  run(cycles: number): void;
  tick(): void;
};

const hex = (n: number, width = 2) => n.toString(16).toUpperCase().padStart(width, "0");

async function binary(path: string, signal?: AbortSignal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error("CHIP-8 failed to load");
  return response.arrayBuffer();
}

let interpreter: Promise<WebAssembly.Module> | undefined;

function loadInterpreter() {
  interpreter ??= binary("/chip8.wasm")
    .then((bytes) => WebAssembly.compile(bytes))
    .catch((error) => {
      interpreter = undefined;
      throw error;
    });
  return interpreter;
}

function connect(module: WebAssembly.Module, rom: ArrayBuffer, canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d", { alpha: false })!;
  const frame = context.createImageData(64, 32);
  const held = new Uint8Array(16);
  let cpu: Cpu;
  let pixels: Uint8Array;
  let keys: Uint8Array;
  let steppingFromStart = false;

  function draw() {
    for (let i = 0; i < pixels.length; i++) {
      frame.data.fill(pixels[i] ? 255 : 0, i * 4, i * 4 + 3);
      frame.data[i * 4 + 3] = 255;
    }
    context.putImageData(frame, 0, 0);
  }

  function reset(boot = true) {
    steppingFromStart = !boot;
    cpu = new WebAssembly.Instance(module).exports as Cpu;
    const memory = cpu.memory.buffer;
    new Uint8Array(memory, cpu.init(), 4096 - 0x200).set(new Uint8Array(rom));
    pixels = new Uint8Array(memory, cpu.pixels(), 64 * 32);
    keys = new Uint8Array(memory, cpu.keys(), 16);
    held.fill(0);
    // Reach the ROM's title, input loop or test results without a blank preview.
    if (boot) cpu.run(16000);
    draw();
  }

  reset();
  return {
    reset,
    press(key: number) {
      // Keep short taps down long enough for the ROM's polling loop.
      held[key] = 7;
    },
    advance(cycles: number) {
      for (let i = 0; i < held.length; i++) {
        keys[i] = Number(held[i] > 0);
        if (held[i]) held[i]--;
      }
      cpu.run(cycles);
      cpu.tick();
      draw();
    },
    step() {
      cpu.run(1);
      draw();
    },
    inspect: () => ({
      steppingFromStart,
      idle: cpu.opcode() === (0x1000 | cpu.address()) || (cpu.opcode() & 0xf0ff) === 0xf00a,
      pc: hex(cpu.address(), 3),
      index: hex(cpu.index(), 3),
      opcode: hex(cpu.opcode(), 4),
      registers: Array.from(new Uint8Array(cpu.memory.buffer, cpu.values(), 16), (value) => hex(value)),
    }),
  };
}

type Game = ReturnType<typeof connect>;

export default function Chip8({ visible, reducedMotion }: DemoProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const session = useRef<{ rom: Rom; game: Game } | null>(null);
  const [rom, setRom] = useState<Rom>("snake");
  const [game, setGame] = useState<Game>();
  const [failed, setFailed] = useState(false);
  const [inspect, setInspect] = useState<ReturnType<Game["inspect"]>>();
  const [paused, setPaused] = useState<boolean>();
  const snake = rom === "snake";
  const keypad = rom === "6-keypad";
  const stopped = paused ?? (snake || reducedMotion);

  useEffect(() => {
    // Activity restarts effects but preserves state and the canvas. Keep the
    // same CPU so resumed timers and the inspector still refer to that state.
    if (session.current?.rom === rom) return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([
      loadInterpreter(),
      binary(`/chip8/${rom}.ch8`, signal),
    ]).then(([module, bytes]) => {
      if (canvas.current && !signal.aborted) {
        const nextGame = connect(module, bytes, canvas.current);
        session.current = { rom, game: nextGame };
        setGame(nextGame);
      }
    }).catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [rom]);

  useEffect(() => {
    if (!game || !visible || stopped || inspect || (!snake && !keypad)) return;
    const timer = window.setInterval(() => game.advance(snake ? 12 : 80), 1000 / 60);
    return () => clearInterval(timer);
  }, [game, visible, stopped, inspect, snake, keypad]);

  useEffect(() => {
    if (!visible || !game || inspect || (!snake && !keypad)) return;
    function keydown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target !== canvas.current && event.target !== document.body) return;
      const arrow = snake && arrows[event.key];
      if (arrow && event.target !== canvas.current) {
        const bounds = canvas.current?.getBoundingClientRect();
        if (!bounds || bounds.top < 0 || bounds.bottom > window.innerHeight) return;
      }
      const key = arrow || event.key.toLowerCase();
      const index = keyboard.indexOf(key);
      if (index < 0 || (snake && !"wasd".includes(key))) return;
      event.preventDefault();
      if (event.repeat) return;
      canvas.current?.focus({ preventScroll: true });
      game?.press(parseInt(layout[index], 16));
      setPaused(false);
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [visible, game, inspect, snake, keypad]);

  function press(key: number) {
    if (!game || inspect) return;
    game.press(key);
    setPaused(false);
  }

  return (
    <div className={styles.arcade}>
      {failed ? <p>ROM unavailable. Try another program below.</p> : (
        <canvas
          ref={canvas}
          className={styles.display}
          width={64}
          height={32}
          tabIndex={snake || keypad ? 0 : undefined}
          aria-label={snake ? "Snake. Use WASD, arrow keys or swipe to move." : roms[rom] + " CHIP-8 ROM"}
          data-snake={snake && !inspect}
          onPointerDown={(event) => {
            if (!snake || inspect || !event.isPrimary || event.button !== 0) return;
            event.currentTarget.focus({ preventScroll: true });
            event.currentTarget.setPointerCapture(event.pointerId);
            pointer.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerCancel={() => { pointer.current = null; }}
          onPointerUp={(event) => {
            if (!event.isPrimary || !pointer.current) return;
            let dx = event.clientX - pointer.current.x;
            let dy = event.clientY - pointer.current.y;
            pointer.current = null;
            if (Math.hypot(dx, dy) < 8) {
              const rect = event.currentTarget.getBoundingClientRect();
              dx = (event.clientX - rect.left) / rect.width - 0.5;
              dy = (event.clientY - rect.top) / rect.height - 0.5;
            }
            press(Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 5 : 8) : (dx < 0 ? 7 : 9));
          }}
        />
      )}
      <div className={styles.tools}>
        {inspect && game ? (
          <>
            <button onClick={() => { game.reset(false); setInspect(game.inspect()); }}>From start</button>
            {!inspect.idle && (
              <button onClick={() => { game.step(); setInspect(game.inspect()); }}>Step →</button>
            )}
            <button onClick={() => {
              setInspect(undefined);
              if (inspect.steppingFromStart) {
                game.reset();
                setPaused(undefined);
              }
              canvas.current?.focus({ preventScroll: true });
            }}>Close</button>
          </>
        ) : (
          <>
            <select aria-label="CHIP-8 ROM" value={rom} onChange={(event) => {
              session.current = null;
              pointer.current = null;
              setGame(undefined);
              setInspect(undefined);
              setFailed(false);
              setPaused(undefined);
              setRom(event.target.value as Rom);
            }}>
              {Object.entries(roms).map(([file, name]) => <option key={file} value={file}>{name}</option>)}
            </select>
            {(snake || keypad) && (
              <button disabled={!game} onClick={() => {
                if (snake && paused === undefined) press(9);
                else setPaused(!stopped);
                canvas.current?.focus({ preventScroll: true });
              }}>{stopped ? "Play" : "Pause"}</button>
            )}
            <button disabled={!game} onClick={() => {
              game?.reset();
              setPaused(undefined);
              canvas.current?.focus({ preventScroll: true });
            }}>Reset</button>
            <button disabled={!game} onClick={() => setInspect(game?.inspect())}>Inspect</button>
          </>
        )}
      </div>
      {inspect ? (
        <div className={styles.registers}>
          <div>PC {inspect.pc} · I {inspect.index} · NEXT {inspect.opcode}</div>
          {inspect.registers.map((value, i) => (
            <span key={i}>V{hex(i, 1)} <b>{value}</b></span>
          ))}
        </div>
      ) : keypad ? (
        <div className={styles.keypad}>
          {Array.from(layout, (key) => (
            <button key={key} onClick={() => press(parseInt(key, 16))}>{key}</button>
          ))}
        </div>
      ) : snake && (
        <p className={styles.hint}>
          <span className={styles.mouse}>WASD or arrow keys to steer</span>
          <span className={styles.touch}>Swipe to steer</span>
        </p>
      )}
    </div>
  );
}
