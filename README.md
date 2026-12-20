# Atharva Rao

Personal portfolio.

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### CHIP-8 demo

`public/chip8/` contains the five unmodified ROMs from [chip8 at 9d227b0](https://github.com/atharvarao123/chip8/tree/9d227b0). The browser build adapts the C interpreter for canvas and keyboard input, including fixes for flag ordering, key release and Snake's score storage.

The compiled module is included. After changing `scripts/chip8/core.c`, rebuild it with Zig 0.14.1:

```bash
zig cc -target wasm32-freestanding -std=c23 -Oz -nostdlib -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all scripts/chip8/core.c -o public/chip8.wasm
```
