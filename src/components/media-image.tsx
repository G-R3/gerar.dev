import Image from "next/image";
import type { GardenMedia } from "@/lib/garden-media";

interface MediaImageProps {
  media: GardenMedia;
  width: number;
  height: number;
  sizes: string;
  className?: string;
  loading?: "eager" | "lazy";
  /** Use the larger source when one exists, for the zoomed-in canvas. */
  full?: boolean;
}

/**
 * Renders a garden piece. Animated pieces autoplay only when the reader has
 * not asked for reduced motion; otherwise the browser picks the still frame
 * and never downloads the animation.
 */
export function MediaImage({
  media,
  width,
  height,
  sizes,
  className,
  loading,
  full = false,
}: MediaImageProps) {
  const src = full ? (media.fullSrc ?? media.src) : media.src;

  if (media.type === "animated" && media.stillSrc) {
    const still = full
      ? (media.fullStillSrc ?? media.stillSrc)
      : media.stillSrc;

    return (
      <picture>
        <source media="(prefers-reduced-motion: no-preference)" srcSet={src} />
        <img
          alt=""
          className={className}
          decoding="async"
          draggable={false}
          height={height}
          loading={loading}
          src={still}
          width={width}
        />
      </picture>
    );
  }

  return (
    <Image
      alt=""
      className={className}
      draggable={false}
      height={height}
      loading={loading}
      sizes={sizes}
      src={src}
      unoptimized={media.type === "animated"}
      width={width}
    />
  );
}
