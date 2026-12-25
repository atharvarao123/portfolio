import type { Metadata } from "next";
import ProjectsShell from "./ProjectsShell";
import ProjectsView from "./ProjectsView";

export const metadata: Metadata = {
  title: "Projects — Atharva Rao",
};

export default function Projects() {
  return (
    <ProjectsShell active="hardware">
      <ProjectsView />
    </ProjectsShell>
  );
}
