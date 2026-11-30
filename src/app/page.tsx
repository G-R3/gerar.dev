import Link from "next/link";
import type { ReactNode } from "react";
import { MasonryGallery } from "@/components/masonry-gallery";
import { HOME_GARDEN_MEDIA } from "@/lib/garden-media";

const ELSEWHERE = [
  { href: "https://github.com/G-R3", label: "github.com/G-R3" },
  {
    href: "https://linkedin.com/in/gerardo-rodri/",
    label: "linkedin.com/in/gerardo-rodri",
  },
];

const THINGS = [
  {
    href: "/garden",
    name: "garden",
    description: "curated collection of aesthetic imagery",
  },
  {
    href: "https://github.com/G-R3/lume",
    name: "lume",
    description: "desktop client for audio files",
  },
  {
    href: "https://diode-rust.vercel.app/",
    name: "diode",
    description: "interactive 3D breadboard simulator in the browser",
  },
  {
    href: "https://github.com/G-R3/reloj",
    name: "reloj",
    description: "arduino-based LCD hardware clock",
  },
  {
    href: "https://github.com/G-R3/role-snippet",
    name: "role-snippet",
    description: "job-post-to-Notion browser extension",
  },
  {
    href: "https://github.com/G-R3/convert",
    name: "convert",
    description: "TIFF converter for film scans",
  },
  {
    href: "https://github.com/G-R3/stash",
    name: "stash",
    description: "fuzzy-search TUI for jumping between side projects",
  },
];

const linkClassName =
  "inline-block w-fit underline decoration-border-link decoration-1 underline-offset-4 transition-[color,text-decoration-color] duration-150 hover:text-text-primary hover:decoration-text-primary";

function TextLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const classes = `${linkClassName} ${className ?? ""}`;

  if (href.startsWith("/")) {
    return (
      <Link href={href} className={classes}>
        {children}
      </Link>
    );
  }

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={classes}
    >
      {children}
      <span className="sr-only"> (opens in new tab)</span>
    </a>
  );
}

function Label({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2
      id={id}
      className="font-mono text-caption tracking-normal text-text-tertiary"
    >
      {children}
    </h2>
  );
}

export default function Home() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-[96rem] px-8 pb-8 xl:grid xl:grid-cols-2 xl:content-center xl:px-0 xl:pb-0">
      <section className="py-8 xl:p-16">
        <div className="flex max-w-xl flex-col gap-12">
          <header className="flex flex-col gap-3">
            <h1 className="-ml-1 text-display-sm text-text-primary italic xl:-ml-1.5 xl:text-display">
              Gerardo
            </h1>
            <p className="text-body text-text-secondary">software engineer</p>
          </header>

          <div className="flex flex-col gap-8 text-body">
            <p>
              i love building, learning, obsessing over pixels, skateboarding,
              and film photography.
            </p>

            <section
              aria-labelledby="elsewhere"
              className="flex flex-col gap-2"
            >
              <Label id="elsewhere">elsewhere</Label>
              <ul className="flex flex-col gap-2">
                {ELSEWHERE.map((link) => (
                  <li key={link.href}>
                    <TextLink href={link.href}>{link.label}</TextLink>
                  </li>
                ))}
              </ul>
            </section>

            <section aria-labelledby="things" className="flex flex-col gap-2">
              <Label id="things">things</Label>
              <ul className="flex flex-col gap-3 sm:gap-2">
                {THINGS.map((thing) => (
                  <li
                    key={thing.href}
                    className="flex flex-col sm:grid sm:grid-cols-[7rem_1fr] sm:items-baseline sm:gap-3"
                  >
                    <TextLink href={thing.href} className="text-text-primary">
                      {thing.name}
                    </TextLink>
                    <p className="text-caption text-text-tertiary">
                      {thing.description}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      </section>

      <section
        aria-label="Garden highlights"
        className="w-full xl:max-w-3xl xl:py-16"
      >
        <MasonryGallery media={HOME_GARDEN_MEDIA} />
      </section>
    </main>
  );
}
