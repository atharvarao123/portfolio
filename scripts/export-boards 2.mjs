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
import { dedup, meshopt, prune, weld } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";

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

function parseBinaryStl(path) {
  const data = readFileSync(path);
  const triangles = data.readUInt32LE(80);
  const faces = [];
  let offset = 84;
  for (let i = 0; i < triangles; i += 1) {
    offset += 12;
    const verts = [];
    for (let v = 0; v < 3; v += 1) {
      verts.push([
        data.readFloatLE(offset),
        data.readFloatLE(offset + 4),
        data.readFloatLE(offset + 8),
      ]);
      offset += 12;
    }
    faces.push(verts);
    offset += 2;
  }
  return faces;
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

function writeGeneratedModels() {
  const rawKeycapFaces = parseBinaryStl(join(boardsDir, "models", "keycap_1u.stl"));
  let keycapMinZ = Infinity;
  const keycapFaces = rawKeycapFaces.map((face) =>
    face.map(([x, y, z]) => {
      // STL is Y-up millimetres. Flip so the sculpted top faces +Z.
      const point = [x, -z, -y];
      keycapMinZ = Math.min(keycapMinZ, point[2]);
      return point;
    }),
  );
  for (const face of keycapFaces) {
    for (const point of face) point[2] -= keycapMinZ;
  }
  writeVrml(join(workDir, "keycap_1u.wrl"), [
    { faces: keycapFaces, color: [0.08, 0.08, 0.09] },
  ]);

  writeVrml(join(workDir, "esp32_devkit.wrl"), [
    {
      faces: boxFaces(12.7, 22.85, 4.3, 27.9, 47.4, 1.6),
      color: [0.05, 0.05, 0.055],
    },
    {
      faces: boxFaces(12.7, 45.4, 6.4, 8.0, 6.2, 3.2),
      color: [0.72, 0.73, 0.75],
    },
  ]);

  writeVrml(join(workDir, "oled_096.wrl"), [
    {
      faces: boxFaces(0, -10.4, 9.4, 27.3, 27.8, 1.2),
      color: [0.04, 0.05, 0.08],
    },
    {
      faces: boxFaces(0, -11.2, 10.15, 23.0, 12.5, 0.4),
      color: [0.01, 0.01, 0.015],
    },
  ]);
}

function injectMacropadModels(source, target) {
  let pcb = readFileSync(source, "utf8");
  const switchModels =
    modelBlock(join(boardsDir, "models", "SW_Cherry_MX_PCB.step")) +
    modelBlock(join(workDir, "keycap_1u.wrl"), [0, 0, 7.4]);

  pcb = pcb.replace(
    /(\(footprint "MacroPad:SW_MX"[\s\S]*?\(embedded_fonts no\))\n\t\)/g,
    `$1${switchModels}\n\t)`,
  );

  const espModels =
    modelBlock(join(workDir, "esp32_devkit.wrl")) +
    modelBlock(wroomStep, [12.7, 6.4, 5.1]);
  pcb = pcb.replace(
    /(\(footprint "PCM_Espressif:ESP32-DevKitC"[\s\S]*?\(embedded_fonts no\))\n\t\)/,
    `$1${espModels}\n\t)`,
  );

  pcb = pcb.replace(
    /(\(footprint "Connector_PinSocket_2.54mm:PinSocket_1x04_P2.54mm_Vertical"[\s\S]*?\(embedded_fonts no\))\n\t\)/,
    `$1${modelBlock(join(workDir, "oled_096.wrl"))}\n\t)`,
  );

  writeFileSync(target, pcb);
}

async function optimize(glbPath) {
  await MeshoptEncoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const document = await io.read(glbPath);
  await document.transform(
    weld(),
    dedup(),
    prune(),
    meshopt({ encoder: MeshoptEncoder }),
  );
  await io.write(glbPath, document);
}

function exportBoard(pcbPath, glbPath) {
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
    "1400",
    "--height",
    "1100",
    "--perspective",
    "--zoom",
    "0.78",
    "--rotate",
    "-35,0,25",
    "-o",
    pngPath,
    pcbPath,
  ]);
}

async function main() {
  mkdirSync(workDir, { recursive: true });
  mkdirSync(outDir, { recursive: true });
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
