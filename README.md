# Atharva Rao

Personal portfolio.

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Projects

`/projects` opens Hardware. `/projects/software` contains CHIP-8 and Smart Doorbell.

The exported board assets are included; Vercel does not need KiCad. To regenerate
only the devboard using KiCad 10 and its installed 3D model library:

```bash
npm run export-boards -- devboard
```

The exporter substitutes the confirmed ESP32-S3-WROOM-1 model in a temporary
copy, leaving the original PCB untouched. The board viewer's material profile
emphasizes surface routing across all boards without making the substrate or
components transparent.

### CHIP-8 demo

`public/chip8/` contains the five unmodified ROMs from [chip8 at 9d227b0](https://github.com/atharvarao123/chip8/tree/9d227b0). The browser build adapts the C interpreter for canvas and keyboard input, including fixes for flag ordering, key release and Snake's score storage.

The compiled module is included. After changing `scripts/chip8/core.c`, rebuild it with Zig 0.14.1:

```bash
zig cc -target wasm32-freestanding -std=c23 -Oz -nostdlib -Wl,--no-entry -Wl,--export-memory -Wl,--strip-all scripts/chip8/core.c -o public/chip8.wasm
```
