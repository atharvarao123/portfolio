import type { Metadata } from "next";
import ProjectsView from "./ProjectsView";

export const metadata: Metadata = {
  title: "Projects — Atharva Rao",
};

export default function Projects() {
  return <ProjectsView />;
}
