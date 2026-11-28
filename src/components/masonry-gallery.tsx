"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { GardenMedia } from "@/lib/garden-media";
import { MediaImage } from "@/components/media-image";

/** How long a tapped image keeps its colour on touch screens. */
const TAP_REVEAL_MS = 3000;

interface MasonryGalleryProps {
  media: readonly GardenMedia[];
}

export function MasonryGallery({ media }: MasonryGalleryProps) {
  // Touch has no hover, so a tap reveals what hover would (HIG: hover-revealed
  // content appears on tap and hides again after a few seconds).
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const timeoutRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timeoutRef.current), []);

  function handlePointerUp(event: PointerEvent<HTMLDivElement>, id: string) {
    if (event.pointerType !== "touch") return;

    window.clearTimeout(timeoutRef.current);
    setRevealedId(id);
    timeoutRef.current = window.setTimeout(
      () => setRevealedId(null),
      TAP_REVEAL_MS,
    );
  }

  return (
    <div className="w-full columns-2 gap-0 md:columns-3">
      {media.map((item) => (
        <div
          key={item.id}
          className="group break-inside-avoid"
          data-revealed={revealedId === item.id}
          onPointerUp={(event) => handlePointerUp(event, item.id)}
        >
          <MediaImage
            media={item}
            width={item.width}
            height={item.height}
            sizes="(min-width: 96rem) 16rem, (min-width: 80rem) 17vw, (min-width: 48rem) calc((100vw - 4rem) / 3), calc((100vw - 4rem) / 2)"
            className="block h-auto w-full bg-bg-raised object-contain grayscale contrast-125 brightness-90 transition-[filter] duration-150 ease-out group-hover:grayscale-0 group-hover:contrast-100 group-hover:brightness-100 group-data-[revealed=true]:grayscale-0 group-data-[revealed=true]:contrast-100 group-data-[revealed=true]:brightness-100"
          />
        </div>
      ))}
    </div>
  );
}
