import type { Metadata } from "next";
import Doorbell from "../Doorbell";
import ProjectsShell from "../ProjectsShell";
import SoftwareDemo from "../SoftwareDemo";

export const metadata: Metadata = {
  title: "Software Projects — Atharva Rao",
};

export default function SoftwareProjects() {
  return (
    <ProjectsShell active="software">
      <section className="project">
        <SoftwareDemo />
        <div className="project-copy">
          <h2>CHIP-8</h2>
          <p>
            <a href="https://github.com/atharvarao123/chip8" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </p>
        </div>
      </section>
      <section className="project">
        <Doorbell />
        <div className="project-copy">
          <h2>Smart Doorbell</h2>
          <p>
            <a href="https://github.com/atharvarao123/smart-doorbell" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </p>
        </div>
      </section>
    </ProjectsShell>
  );
}
