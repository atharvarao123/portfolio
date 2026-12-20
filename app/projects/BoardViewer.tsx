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

export default function BoardViewer({
  src,
  poster,
  label,
  eager = false,
}: BoardViewerProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(eager);
  const [ready, setReady] = useState(false);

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
          setReady(true);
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
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.5 : 2));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
      const limitingAngle = Math.atan(Math.tan(halfFov) * Math.min(camera.aspect, 1));
      const zoom = fitDistance ? camera.position.length() / fitDistance : 1;
      fitDistance = radius * 1.01 / Math.sin(limitingAngle);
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
      if (disposed) return;
      const model = gltf.scene;
      model.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        const isSilk = object.name.endsWith("_silkscreen");
        const isMask = object.name.includes("_soldermask");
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
          if (isSilk || object.name.endsWith("_PCB")) {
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
            material.opacity = 0.92;
            material.color.setHex(0x15503b);
          }
        }
        if (isSilk) object.renderOrder = 1;
      });
      scene.add(model);

      const box = new THREE.Box3().setFromObject(model);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      radius = sphere.radius;
      oled = mountOled(model);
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
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          for (const material of materials) material.dispose();
        }
      });
    };
  }, [active, src]);

  return (
    <div className="viewer" ref={hostRef} aria-label={label}>
      {!ready && (
        // Poster is a static export of the same board.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt="" />
      )}
    </div>
  );
}
