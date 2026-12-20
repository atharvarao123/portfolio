import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

// Physical switch references run down each column, not across each row.
const keys = {
  SW1: ["CODE", ["......#....", "..#...#.#..", ".#...#...#.", "#....#....#", ".#...#...#.", "..#.#...#..", "....#......"]],
  SW2: ["ITERM", ["#.......", ".#......", "..#.....", "...#....", "..#.....", ".#......", "#...####"]],
  SW3: ["FINDER", ["....#...", "...#....", ".#.#..#.", "...#....", "...##...", ".#..#.#.", "..####.."]],
  SW4: ["CLAUDE", [".#..#..#.", "..#.#.#..", "#..###..#", ".#######.", "#..###..#", "..#.#.#..", ".#..#..#."]],
  SW5: ["BRAVE", ["..####..", ".#....#.", "##.##.##", ".#.##.#.", ".#....#.", "..#..#..", "...##..."]],
  SW6: ["PHOTO", ["...###...", ".#######.", "#.......#", "#..###..#", "#..#.#..#", "#..###..#", ".#######."]],
  SW7: ["KICAD", ["..#.#.#..", ".#######.", "##.....##", ".#.###.#.", "##.....##", ".#######.", "..#.#.#.."]],
  SW8: ["SLACK", ["..#..#..", "..#..#..", "########", "..#..#..", "########", "..#..#..", "..#..#.."]],
  SW9: ["MSGS", [".#######.", "#.......#", "#.......#", "#.#.#.#.#", "#.......#", ".#######.", "..#......"]],
};

// Five columns per glyph, low bit at the top. Reused for module markings.
const font = {
  A: [126, 9, 9, 9, 126], B: [127, 73, 73, 73, 54], C: [62, 65, 65, 65, 34],
  D: [127, 65, 65, 34, 28], E: [127, 73, 73, 73, 65], F: [127, 9, 9, 9, 1],
  G: [62, 65, 73, 73, 122], H: [127, 8, 8, 8, 127], I: [65, 65, 127, 65, 65],
  K: [127, 8, 20, 34, 65], L: [127, 64, 64, 64, 64], M: [127, 2, 12, 2, 127],
  N: [127, 4, 8, 16, 127], O: [62, 65, 65, 65, 62], P: [127, 9, 9, 9, 6],
  R: [127, 9, 25, 41, 70], S: [38, 73, 73, 73, 50], T: [1, 1, 127, 1, 1],
  U: [63, 64, 64, 64, 63], V: [31, 32, 64, 32, 31], W: [63, 64, 56, 64, 63],
  2: [98, 81, 73, 73, 70], 3: [34, 65, 73, 73, 54],
};

export function textPixels(text) {
  const columns = [...text].flatMap((letter) => [...font[letter], 0]);
  columns.pop();
  return Array.from({ length: 7 }, (_, y) =>
    columns.map((column) => column & (1 << y) ? "#" : ".").join(""),
  );
}

export function printPixels(pattern, pitch, centerX, centerY, height) {
  const faces = [];
  const vertex = (col, row) => {
    const x = centerX + (col - pattern[0].length / 2) * pitch;
    const y = centerY + (pattern.length / 2 - row) * pitch;
    return [x, y, height(x, y)];
  };
  pattern.forEach((line, y) => {
    for (let x = 0; x < line.length; x++) {
      if (line[x] !== "#") continue;
      const a = vertex(x, y), b = vertex(x, y + 1);
      const c = vertex(x + 1, y + 1), d = vertex(x + 1, y);
      faces.push([a, b, c], [a, c, d]);
    }
  });
  return faces;
}

export function keycapModels(stl) {
  const geometry = new STLLoader().parse(stl.buffer.slice(stl.byteOffset, stl.byteOffset + stl.byteLength));
  geometry.rotateX(Math.PI / 2); // STL is Y-up; KiCad models are Z-up.
  const cap = new Mesh(geometry, new MeshBasicMaterial());
  const positions = geometry.getAttribute("position");
  const faces = [];
  for (let i = 0; i < positions.count; i += 3) {
    faces.push([0, 1, 2].map((j) => new Vector3().fromBufferAttribute(positions, i + j).toArray()));
  }

  // Project the ink onto the supplied dished cap, including its slight tilt.
  const ray = new Raycaster(new Vector3(), new Vector3(0, 0, -1));
  const surface = (x, y) => {
    ray.ray.origin.set(x, y, 12);
    return ray.intersectObject(cap)[0].point.z + 0.025;
  };
  const models = { keycap: [{ faces, color: [0.78, 0.77, 0.73] }] };
  for (const [ref, [name, icon]] of Object.entries(keys)) {
    const label = textPixels(name);
    models[ref] = [{
      color: [0.09, 0.11, 0.14],
      faces: [
        ...printPixels(icon, 0.76, 0, 2.15, surface),
        ...printPixels(label, Math.min(0.41, 11.1 / label[0].length), 0, -2.9, surface),
      ],
    }];
  }
  return models;
}
