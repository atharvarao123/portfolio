"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { mountOled } from "./oled";

type BoardViewerProps = {
  src: string;
  poster: string;
  label: string;
  eager?: boolean;
};

function disposeModel(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    geometries.add(object.geometry);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });
  textures.forEach((texture) => texture.dispose());
  materials.forEach((material) => material.dispose());
  geometries.forEach((geometry) => geometry.dispose());
}

export default function BoardViewer({
  src,
  poster,
  label,
  eager = false,
}: BoardViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const posterRef = useRef<HTMLImageElement>(null);
  const [active, setActive] = useState(eager);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setActive(true);
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !active) return;
    // Activity preserves state but disposes effects on route changes. Restore
    // the poster until this new renderer has produced its first complete frame.
    const poster = posterRef.current!;
    poster.hidden = false;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000000);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }
    renderer.setClearColor(0x000000, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    host.appendChild(renderer.domElement);

    const hemi = new THREE.HemisphereLight(0xffffff, 0xbac4d8, 1.1);
    const key = new THREE.DirectionalLight(0xfff9ee, 2.25);
    key.position.set(-0.5, 0.9, -0.35);
    const fill = new THREE.DirectionalLight(0xf2f7ff, 0.7);
    fill.position.set(0.8, 0.35, 0.6);
    const rim = new THREE.DirectionalLight(0xffffff, 1.45);
    rim.position.set(0.1, -0.95, -0.3);
    scene.add(hemi, key, fill, rim);

    // KiCad exports the component face toward +Y and the board's top edge toward -Z.
    camera.up.set(0, 0, -1);
    camera.position.set(0, 1, 0);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.16;
    controls.rotateSpeed = 0.9;
    controls.zoomSpeed = 0.85;
    controls.enablePan = false;
    controls.enabled = false;
    controls.touches.ONE = THREE.TOUCH.ROTATE;
    controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;

    let frame = 0;
    let firstFrame = true;
    let visible = false;
    let disposed = false;
    let radius = 0;
    let mobilePixelRatio = 2;
    const modelSize = new THREE.Vector3();
    let fitDistance = 0;
    let oled: ReturnType<typeof mountOled>;
    let timer: number | undefined;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    // OrbitControls emits changes while damping. Once settled, only the
    // Macropad needs a new frame, and only when its OLED changes.
    const requestFrame = () => {
      if (disposed || !visible || !radius || frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        controls.update();
        renderer.render(scene, camera);
        if (firstFrame) {
          firstFrame = false;
          poster.hidden = true;
        }
      });
    };
    controls.addEventListener("change", requestFrame);

    const updatePlayback = () => {
      window.clearInterval(timer);
      if (!visible || document.hidden || reducedMotion.matches || !oled) return;
      timer = window.setInterval(() => {
        oled?.advance();
        requestFrame();
      }, 500);
    };
    reducedMotion.addEventListener("change", updatePlayback);
    document.addEventListener("visibilitychange", updatePlayback);

    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (!width || !height || !radius) return;
      const mobile = window.innerWidth < 720;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? mobilePixelRatio : 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const zoom = fitDistance ? camera.position.length() / fitDistance : 1;
      fitDistance = 1.12 * Math.max(modelSize.z / 2 / Math.tan(halfFov),
        modelSize.x / 2 / (Math.tan(halfFov) * camera.aspect)) + modelSize.y / 2;
      controls.minDistance = radius * 1.25;
      controls.maxDistance = fitDistance * 2.5;
      camera.near = radius * 0.2;
      camera.far = controls.maxDistance + radius * 1.1;
      camera.position.setLength(fitDistance * zoom);
      camera.updateProjectionMatrix();
      controls.update();
      requestFrame();
    };

    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updatePlayback();
      if (visible) requestFrame();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    });
    visibility.observe(host);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loader.load(src, (gltf) => {
      if (disposed) {
        disposeModel(gltf.scene);
        return;
      }
      const model = gltf.scene;
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        // Older exports preserve copper identity on the mesh, not the node.
        // Resolve it from glTF metadata without rebuilding or enlarging assets.
        const meshIndex = gltf.parser.associations.get(object)?.meshes;
        const meshName: string = meshIndex === undefined
          ? object.name
          : gltf.parser.json.meshes[meshIndex].name ?? object.name;
        const isSilk = meshName.endsWith("_silkscreen");
        const isMask = meshName.includes("_soldermask");
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material];
        for (const material of materials) {
          if ("metalness" in material) {
            // KiCad GLBs mark every surface metallic, which goes black without an env map.
            material.metalness = 0.08;
            material.roughness = 0.68;
          }
          // Only the mask should blend. The substrate and ink must occlude
          // it by depth, not change order as the viewpoint crosses the board.
          if (isSilk || meshName.endsWith("_PCB")) {
            material.transparent = false;
            material.opacity = 1;
            material.depthWrite = true;
          }
          if (isSilk) {
            material.polygonOffset = true;
            material.polygonOffsetFactor = -1;
            material.polygonOffsetUnits = -4;
          }
          if (isMask) {
            material.depthWrite = false;
            material.opacity = 0.62;
            material.color.setHex(0x426b4c);
          }
          if (material instanceof THREE.MeshStandardMaterial) {
            if (meshName.endsWith("_copper") || meshName.endsWith("_via")) {
              material.color.setHex(0x91a67a);
              material.metalness = 0;
            } else if (meshName.endsWith("_PCB")) {
              material.color.setHex(0x314632);
              material.metalness = 0;
            }
          }
        }
        if (isSilk) object.renderOrder = 1;
      });
      scene.add(model);

      const box = new THREE.Box3().setFromObject(model);
      box.getSize(modelSize);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      radius = sphere.radius;
      oled = mountOled(model);
      // The Macropad's dense keycaps and OLED retain their existing mobile
      // render budget; sharper copper comes from materials, not extra polygons.
      if (oled) mobilePixelRatio = 1.5;
      model.position.sub(sphere.center);

      controls.enabled = true;
      resize();
      updatePlayback();
    });

    const sizing = new ResizeObserver(resize);
    sizing.observe(host);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
      reducedMotion.removeEventListener("change", updatePlayback);
      document.removeEventListener("visibilitychange", updatePlayback);
      oled?.dispose();
      visibility.disconnect();
      sizing.disconnect();
      controls.removeEventListener("change", requestFrame);
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      disposeModel(scene);
      poster.hidden = false;
    };
  }, [active, src]);

  return (
    <div className="viewer" ref={hostRef} aria-label={label}>
      {/* Poster remains available when Activity restarts the renderer. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={posterRef} src={poster} alt="" />
    </div>
  );
}
