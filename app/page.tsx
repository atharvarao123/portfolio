import Image from "next/image";
import Link from "next/link";

export default function Home() {
  return (
    <main className="stage">
      <Image
        className="creation"
        src="/creation.svg"
        alt=""
        width={1024}
        height={288}
        loading="eager"
        unoptimized
      />
      <div className="block">
        <h1>Atharva Rao</h1>
        <p>Firmware & Low-Level Development</p>
        <p>
          <Link className="projects-link" href="/projects">
            Projects
            <svg aria-hidden="true" viewBox="0 0 18 18" width="18" height="18">
              <path d="M2 9h14m-6-6 6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.35" />
            </svg>
          </Link>
        </p>
        <p>
          contact:{" "}
          <a href="mailto:atharvaurao@gmail.com">atharvaurao@gmail.com</a>
        </p>
      </div>
    </main>
  );
}
