import Link from "next/link";
import type { ReactNode } from "react";

export default function ProjectsShell({
  active,
  children,
}: {
  active: "hardware" | "software";
  children: ReactNode;
}) {
  return (
    <main className="projects">
      <header className="projects-header">
        <p className="projects-back">
          <Link href="/" prefetch={false}>Back</Link>
        </p>
        <nav className="projects-nav" aria-label="Project categories">
          <Link
            href="/projects"
            prefetch={false}
            aria-current={active === "hardware" ? "page" : undefined}
          >
            Hardware
          </Link>
          <Link
            href="/projects/software"
            prefetch={false}
            aria-current={active === "software" ? "page" : undefined}
          >
            Software
          </Link>
        </nav>
      </header>
      {children}
      <p className="projects-contact">
        contact:{" "}
        <a href="mailto:atharvaurao@gmail.com">atharvaurao@gmail.com</a>
      </p>
    </main>
  );
}
