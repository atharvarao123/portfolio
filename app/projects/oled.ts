import * as THREE from "three";
import { columns, createLife, rows } from "./life.mjs";

export function mountOled(model: THREE.Object3D) {
  const panel = model.getObjectByName("oled_screen");
  if (!panel) return;

  // Use the exported panel as the anchor. The board is still in world space
  // here, before the viewer centers the whole assembly for orbiting.
  const bounds = new THREE.Box3().setFromObject(panel, true);
  const size = bounds.getSize(new THREE.Vector3());
  panel.visible = false;

  const life = createLife();
  const data = new Uint8Array(columns * rows * 4);
  const texture = new THREE.DataTexture(data, columns, rows);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = true;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(size.x, size.z),
    new THREE.MeshBasicMaterial({ map: texture }),
  );
  screen.rotation.x = -Math.PI / 2;
  bounds.getCenter(screen.position);
  screen.position.y = bounds.max.y;
  model.add(screen);

  function draw() {
    life.cells.forEach((alive: number, i: number) => {
      data[4 * i] = alive ? 101 : 4;
      data[4 * i + 1] = alive ? 237 : 13;
      data[4 * i + 2] = alive ? 255 : 27;
      data[4 * i + 3] = 255;
    });
    texture.needsUpdate = true;
  }
  draw();
  return {
    advance() {
      life.step();
      draw();
    },
    dispose: () => texture.dispose(),
  };
}
