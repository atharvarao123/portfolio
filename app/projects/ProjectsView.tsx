"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import Doorbell from "./Doorbell";
import SoftwareDemo from "./SoftwareDemo";

const BoardViewer = dynamic(() => import("./BoardViewer"), {
  ssr: false,
  loading: () => <div className="viewer" aria-hidden="true" />,
});

const projects = [
  {
    name: "Logic Analyzer",
    line: "Pico logic analyzer",
    github: null,
    model: "/boards/logic-analyzer.glb",
    poster: "/boards/logic-analyzer.png",
    eager: true,
  },
  {
    name: "Macropad",
    line: "3×3 macropad with an OLED",
    github: "https://github.com/atharvarao123/macropadv2",
    model: "/boards/macropad.glb",
    poster: "/boards/macropad.png",
    eager: false,
  },
  {
    name: "CHIP-8",
    line: "A CHIP-8 interpreter in C",
    github: "https://github.com/atharvarao123/chip8",
    demo: "chip8",
  },
  {
    name: "Smart Doorbell",
    line: "When the ultrasonic sensor detects a visitor, both boards start streaming over UDP. They stop when the visitor leaves.",
    github: "https://github.com/atharvarao123/smart-doorbell",
    demo: "doorbell",
  },
] as const;

export default function ProjectsView() {
  return (
    <main className="projects">
      <p className="projects-back">
        <Link href="/">Back</Link>
      </p>
      {projects.map((project) => (
        <section className="project" key={project.name}>
          {"demo" in project ? (
            project.demo === "doorbell" ? <Doorbell /> : <SoftwareDemo />
          ) : (
            <BoardViewer
              src={project.model}
              poster={project.poster}
              label={`${project.name} 3D board`}
              eager={project.eager}
            />
          )}
          <div className="project-copy">
            <h2>{project.name}</h2>
            <p>{project.line}</p>
            {project.github ? (
              <p>
                <a href={project.github} target="_blank" rel="noreferrer">
                  GitHub
                </a>
              </p>
            ) : null}
          </div>
        </section>
      ))}
      <p className="projects-contact">
        contact:{" "}
        <a href="mailto:atharvaurao@gmail.com">atharvaurao@gmail.com</a>
      </p>
    </main>
  );
}
