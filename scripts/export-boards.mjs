import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, join as batchMeshes, meshopt, prune, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import { ExtrudeGeometry, Path, Shape } from "three";
import { keycapModels, printPixels, textPixels } from "./macropad-legends.mjs";
import { columns, createLife, rows } from "../app/projects/life.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const boardsDir = join(root, "boards");
const workDir = join(boardsDir, ".export-work");
const outDir = join(root, "public", "boards");
const kicadCli =
  process.env.KICAD_CLI ||
  "/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli";
const kicadModels =
  process.env.KICAD10_3DMODEL_DIR ||
  "/Applications/KiCad/KiCad.app/Contents/SharedSupport/3dmodels";
const wroomStep = join(
  kicadModels,
  "RF_Module.3dshapes",
  "ESP32-WROOM-32E.step",
);

function run(command, args, extraEnv = {}) {
  const result = spawnSync(command, args, {
    stdio: "inherit",
    env: { ...process.env, KICAD10_3DMODEL_DIR: kicadModels, ...extraEnv },
  });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

function modelBlock(path, offset = [0, 0, 0], rotate = [0, 0, 0]) {
  return `
		(model "${path}"
			(offset
				(xyz ${offset[0]} ${offset[1]} ${offset[2]})
			)
			(scale
				(xyz 1 1 1)
			)
			(rotate
				(xyz ${rotate[0]} ${rotate[1]} ${rotate[2]})
			)
		)`;
}

function writeVrml(path, shapes) {
  const lines = ["#VRML V2.0 utf8"];
  for (const shape of shapes) {
    const points = [];
    const indices = [];
    for (const face of shape.faces) {
      const start = points.length / 3;
      for (const [x, y, z] of face) {
        // KiCad VRML uses 0.1 inch units and Z-up.
        points.push(x / 2.54, y / 2.54, z / 2.54);
      }
      indices.push(start, start + 1, start + 2, -1);
    }
    const [r, g, b] = shape.color;
    lines.push(`Shape {
  appearance Appearance {
    material Material {
      diffuseColor ${r} ${g} ${b}
      specularColor 0.12 0.12 0.12
      shininess 0.2
    }
  }
  geometry IndexedFaceSet {
    coord Coordinate {
      point [
        ${points.join(" ")}
      ]
    }
    coordIndex [
      ${indices.join(" ")}
    ]
    solid FALSE
  }
}`);
  }
  writeFileSync(path, lines.join("\n"));
}

function boxFaces(cx, cy, cz, sx, sy, sz) {
  const x0 = cx - sx / 2;
  const x1 = cx + sx / 2;
  const y0 = cy - sy / 2;
  const y1 = cy + sy / 2;
  const z0 = cz - sz / 2;
  const z1 = cz + sz / 2;
  const faces = [
    [
      [x0, y0, z1],
      [x1, y0, z1],
      [x1, y1, z1],
      [x0, y1, z1],
    ],
    [
      [x1, y0, z0],
      [x0, y0, z0],
      [x0, y1, z0],
      [x1, y1, z0],
    ],
    [
      [x0, y1, z1],
      [x1, y1, z1],
      [x1, y1, z0],
      [x0, y1, z0],
    ],
    [
      [x0, y0, z0],
      [x1, y0, z0],
      [x1, y0, z1],
      [x0, y0, z1],
    ],
    [
      [x1, y0, z1],
      [x1, y0, z0],
      [x1, y1, z0],
      [x1, y1, z1],
    ],
    [
      [x0, y0, z0],
      [x0, y0, z1],
      [x0, y1, z1],
      [x0, y1, z0],
    ],
  ];
  return faces.flatMap((face) => [
    [face[0], face[1], face[2]],
    [face[0], face[2], face[3]],
  ]);
}

const graphite = [0.085, 0.09, 0.11];
const silver = [0.77, 0.79, 0.81];
const gold = [0.9, 0.68, 0.3];
const ink = [0.86, 0.88, 0.9];
const devTop = 4.2;

// Group details by finish so each colour only adds one draw call.
function assembly() {
  const groups = new Map();
  function add(color, faces) {
    if (!groups.has(color)) groups.set(color, { color, faces: [] });
    groups.get(color).faces.push(...faces);
  }
  function box(color, ...args) {
    add(color, boxFaces(...args));
  }
  function disc(color, x, y, z, radius, inner = 0) {
    const point = (i, r) => [x + r * Math.cos(i * Math.PI / 10), y + r * Math.sin(i * Math.PI / 10), z];
    for (let i = 0; i < 20; i++) {
      add(color, [[point(i, inner), point(i, radius), point(i + 1, radius)]]);
      if (inner) add(color, [[point(i, inner), point(i + 1, radius), point(i + 1, inner)]]);
    }
  }
  return { add, box, disc, groups };
}

function writeDevKit() {
  const { add, box, disc, groups } = assembly();
  // U1 is rotated 180°. Footprint +Y is model -Y: 3V3 at 0, 5V at -45.72.
  box([0.115, 0.105, 0.13], 12.7, -22.84, devTop - 0.8, 27.9, 47.42, 1.6);
  for (const x of [0, 25.4]) {
    box(graphite, x, -22.86, 1.3, 2.45, 47.4, 2.6);
    for (let i = 0; i < 19; i++) {
      const y = -i * 2.54;
      box(gold, x, y, 1.45, 0.58, 0.58, 7.1);
      disc(silver, x, y, devTop + 0.04, 0.86);
      box(ink, x ? x - 1.63 : 1.63, y, devTop + 0.03, 0.78, 0.18, 0.04);
    }
  }

  // Open micro USB shell with inset tongue, EN/BOOT buttons and bridge IC.
  for (const z of [0.12, 2.62]) box(silver, 12.7, -45.8, devTop + z, 7.8, 5.6, 0.24);
  for (const x of [8.95, 16.45]) box(silver, x, -45.8, devTop + 1.37, 0.3, 5.6, 2.3);
  box(graphite, 12.7, -43.5, devTop + 1.37, 7.2, 1, 2.3);
  box(graphite, 12.7, -45.75, devTop + 1.15, 5.6, 4.5, 0.55);
  for (const x of [5, 20.4]) {
    box(silver, x, -43.7, devTop + 0.8, 3.6, 4.4, 1.6);
    box(graphite, x, -43.7, devTop + 2, 2.2, 2.2, 0.8);
    add(ink, printPixels(textPixels(x === 5 ? "EN" : "BOOT"), 0.14, x, -40.45, () => devTop + 0.04));
    for (const y of [-36, -30]) {
      box(silver, x, y, devTop + 0.2, 3.4, 2.1, 0.4);
      box(graphite, x, y, devTop + 0.7, 2.5, 2.7, 1.2);
    }
  }
  box(graphite, 12.7, -35.5, devTop + 0.6, 5, 5, 1.2);
  for (const x of [10, 15.4]) {
    for (let i = 0; i < 8; i++) box(silver, x, -37.6 + i * 0.6, devTop + 0.18, 0.55, 0.3, 0.35);
  }
  box(silver, 12.7, -27.9, devTop + 0.3, 6.4, 3.6, 0.6);
  box(graphite, 12.7, -27.9, devTop + 1, 6.6, 2.6, 1.4);
  for (let i = 0; i < 5; i++) {
    const y = -39 + i * 2.9;
    box(silver, 7.7, y, devTop + 0.25, 1.9, 1.1, 0.5);
    box(i === 1 ? [1, 0.1, 0.06] : [0.52, 0.32, 0.19], 7.7, y, devTop + 0.32, 1.15, 1.14, 0.64);
  }
  // Shield markings on the seated WROOM STEP (3.1 mm tall).
  add(graphite, printPixels(textPixels("ESP32"), 0.35, 12.7, -11.8, () => devTop + 3.14));
  add(graphite, printPixels(textPixels("WROOM"), 0.21, 12.7, -14.3, () => devTop + 3.14));
  writeVrml(join(workDir, "esp32_devkit.wrl"), groups.values());
}

function writeOled() {
  const { box, disc, add, groups } = assembly();
  // Design in display coordinates (X right, Y up) then rotate into J1's frame.
  const toJ1 = (shapes) => Array.from(shapes, ({ color, faces }) => ({
    color,
    faces: faces.map((face) => face.map(([x, y, z]) => [y, -3.81 - x, z])),
  }));
  const pcb = new Shape();
  pcb.moveTo(-13.7, 1.8).lineTo(-13.7, -25.6).lineTo(13.7, -25.6).lineTo(13.7, 1.8).closePath();
  for (const x of [-11.5, 11.5]) {
    for (const y of [-0.6, -23.2]) {
      const hole = new Path();
      hole.absarc(x, y, 1.38, 0, 2 * Math.PI, false);
      pcb.holes.push(hole);
      disc(silver, x, y, 11.94, 1.8, 1.38);
    }
  }
  const board = new ExtrudeGeometry(pcb, { depth: 1.2, bevelEnabled: false, curveSegments: 10 });
  board.translate(0, 0, 10.7);
  const points = board.getAttribute("position");
  const blue = [0.06, 0.18, 0.32];
  for (let i = 0; i < points.count; i += 3) {
    add(blue, [[0, 1, 2].map((n) => [points.getX(i + n), points.getY(i + n), points.getZ(i + n)])]);
  }
  // The existing socket is 8.5 mm tall; the header rests directly on it.
  box(graphite, 0, 0, 9.6, 10.16, 2.54, 2.2);
  for (const x of [-3.81, -1.27, 1.27, 3.81]) {
    box(gold, x, 0, 9.4, 0.64, 0.64, 6.4);
    disc(silver, x, 0, 11.95, 0.87);
  }
  for (const [i, name] of ["GND", "VCC", "SCL", "SDA"].entries()) {
    add(ink, printPixels(textPixels(name), 0.135, (i - 1.5) * 2.54, -2.1, () => 11.95));
  }
  box([0.18, 0.23, 0.29], 0, -11.7, 12.45, 26.6, 16.8, 1.1);
  box([0.045, 0.055, 0.08], 0, -11.7, 13.15, 26.2, 16.4, 0.3);
  box([0.53, 0.28, 0.09], 0, -22.1, 12.14, 10.4, 4, 0.48);
  box(graphite, 0, -21.5, 12.45, 9.4, 3, 0.24);
  writeVrml(join(workDir, "oled_096.wrl"), toJ1(groups.values()));

  // The separate panel gives the viewer the exact physical bounds for its texture.
  const { cells } = createLife();
  const pattern = Array.from({ length: rows }, (_, y) =>
    Array.from(cells.subarray(y * columns, (y + 1) * columns), (v) => v ? "#" : ".").join(""),
  );
  writeVrml(join(workDir, "oled_screen.wrl"), toJ1([
    { color: [0.015, 0.05, 0.1], faces: boxFaces(0, -11.7, 13.35, 21.74, 10.87, 0.1) },
    { color: [0.35, 0.91, 1], faces: printPixels(pattern, 21.74 / columns, 0, -11.7, () => 13.43) },
  ]));
}

function writeGeneratedModels() {
  const models = keycapModels(readFileSync(join(boardsDir, "models", "keycap_1u.stl")));
  for (const [name, shapes] of Object.entries(models)) writeVrml(join(workDir, name + ".wrl"), shapes);
  // Tint only the temporary housing so the poster and GLB use the same smoky finish.
  const mx = readFileSync(join(boardsDir, "models", "SW_Cherry_MX_PCB.step"), "utf8");
  writeFileSync(join(workDir, "SW_Cherry_MX_PCB.step"), mx.replace(
    "DRAUGHTING_PRE_DEFINED_COLOUR('white')", "COLOUR_RGB('',0.24,0.26,0.29)",
  ));
  writeDevKit();
  writeOled();
}

function insertFootprintModels(pcb, footprintName, models) {
  const start = pcb.indexOf(`(footprint "${footprintName}"`);
  if (start < 0) throw new Error(`Missing footprint ${footprintName}`);
  let depth = 0;
  for (let i = start; i < pcb.length; i += 1) {
    if (pcb[i] === "(") depth += 1;
    if (pcb[i] === ")") {
      depth -= 1;
      if (depth === 0) {
        return `${pcb.slice(0, i)}${models}\n\t${pcb.slice(i)}`;
      }
    }
  }
  throw new Error(`Unclosed footprint ${footprintName}`);
}

function injectMacropadModels(source, target) {
  let pcb = readFileSync(source, "utf8");
  const capOffset = [0, 0, 8.8];
  const switchModels =
    modelBlock(join(workDir, "SW_Cherry_MX_PCB.step")) +
    modelBlock(join(workDir, "keycap.wrl"), capOffset);

  pcb = pcb.replace(
    /(\(footprint "MacroPad:SW_MX"[\s\S]*?\(embedded_fonts no\))\n\t\)/g,
    (_, footprint) => {
      const ref = footprint.match(/\(property "Reference" "(SW[1-9])"/)[1];
      const legend = modelBlock(join(workDir, ref + ".wrl"), capOffset);
      return `${footprint}${switchModels}${legend}\n\t)`;
    },
  );

  const espModels =
    modelBlock(join(workDir, "esp32_devkit.wrl")) +
    modelBlock(wroomStep, [12.7, -5.75, devTop]);
  pcb = pcb.replace(
    /(\(footprint "PCM_Espressif:ESP32-DevKitC"[\s\S]*?\(embedded_fonts no\))\n\t\)/,
    `$1${espModels}\n\t)`,
  );

  pcb = insertFootprintModels(
    pcb,
    "Connector_PinSocket_2.54mm:PinSocket_1x04_P2.54mm_Vertical",
    modelBlock(join(workDir, "oled_096.wrl")) + modelBlock(join(workDir, "oled_screen.wrl")),
  );

  writeFileSync(target, pcb);
}

async function optimize(glbPath) {
  await MeshoptEncoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const document = await io.read(glbPath);
  // GLTFLoader replaces single-primitive mesh names with the KiCad reference.
  // Preserve the layer identity across batching and compression.
  for (const node of document.getRoot().listNodes()) {
    const name = node.getMesh()?.getName();
    if (name === "oled_screen" || /_(silkscreen|soldermask|PCB|copper|pad|via)$/.test(name)) node.setName(name);
  }
  await document.transform(
    batchMeshes({ keepMeshes: true }),
    weld(),
    dedup(),
    prune(),
    meshopt({ encoder: MeshoptEncoder }),
  );
  await io.write(glbPath, document);
}

function exportBoard(pcbPath, glbPath, extraArgs = []) {
  run(kicadCli, [
    "pcb",
    "export",
    "glb",
    "--force",
    "--subst-models",
    "--include-silkscreen",
    "--include-soldermask",
    "--include-pads",
    "--include-tracks",
    "--include-zones",
    ...extraArgs,
    "-o",
    glbPath,
    pcbPath,
  ]);
}

function renderPoster(pcbPath, pngPath) {
  run(kicadCli, [
    "pcb",
    "render",
    "--side",
    "top",
    "--background",
    "transparent",
    "--quality",
    "high",
    "--width",
    "1200",
    "--height",
    "1200",
    "--perspective",
    "--zoom",
    "0.74",
    "-o",
    pngPath,
    pcbPath,
  ]);
}

async function main() {
  const selected = process.argv[2];
  if (selected && selected !== "devboard") {
    throw new Error("Usage: node scripts/export-boards.mjs [devboard]");
  }
  mkdirSync(workDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
  if (selected === "devboard") {
    const pcbPath = join(workDir, "devboard.kicad_pcb");
    // The source footprint points to a missing 1U model. The intended module is
    // WROOM-1 (PCB antenna); correct only the rendering copy, not the PCB design.
    const source = readFileSync(join(boardsDir, "devboard.kicad_pcb"), "utf8");
    writeFileSync(pcbPath, source.replace(
      "/ESP32-S3-WROOM-1U.step", "/ESP32-S3-WROOM-1.step",
    ));
    copyFileSync(join(boardsDir, "devboard.kicad_pro"), join(workDir, "devboard.kicad_pro"));
    const glbPath = join(outDir, "devboard.glb");
    exportBoard(pcbPath, glbPath, ["--include-inner-copper", "--cut-vias-in-body"]);
    await optimize(glbPath);
    renderPoster(pcbPath, join(outDir, "devboard.png"));
    if (!process.env.KEEP_EXPORT_WORK) rmSync(workDir, { recursive: true, force: true });
    console.log("Exported devboard to public/boards");
    return;
  }
  mkdirSync(join(boardsDir, "models"), { recursive: true });
  writeGeneratedModels();

  const logicPcb = join(workDir, "logic.kicad_pcb");
  const macropadPcb = join(workDir, "macropadv2.kicad_pcb");
  copyFileSync(join(boardsDir, "logic.kicad_pcb"), logicPcb);
  copyFileSync(join(boardsDir, "logic.kicad_pro"), join(workDir, "logic.kicad_pro"));
  copyFileSync(
    join(boardsDir, "tpd4e1u06dbvr-dbv-etched.step"),
    join(workDir, "tpd4e1u06dbvr-dbv-etched.step"),
  );
  copyFileSync(
    join(boardsDir, "macropadv2.kicad_pro"),
    join(workDir, "macropadv2.kicad_pro"),
  );
  injectMacropadModels(join(boardsDir, "macropadv2.kicad_pcb"), macropadPcb);

  const logicGlb = join(outDir, "logic-analyzer.glb");
  const macropadGlb = join(outDir, "macropad.glb");
  exportBoard(logicPcb, logicGlb);
  exportBoard(macropadPcb, macropadGlb);
  await optimize(logicGlb);
  await optimize(macropadGlb);

  renderPoster(logicPcb, join(outDir, "logic-analyzer.png"));
  renderPoster(macropadPcb, join(outDir, "macropad.png"));

  if (!process.env.KEEP_EXPORT_WORK) {
    rmSync(workDir, { recursive: true, force: true });
  }
  console.log("Exported boards to public/boards");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
