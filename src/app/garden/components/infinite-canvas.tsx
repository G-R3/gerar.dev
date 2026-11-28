"use client";

import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { Dialog } from "@base-ui-components/react/dialog";
import { MediaImage } from "@/components/media-image";
import {
  GARDEN_MEDIA,
  getGardenMediaSize,
  type GardenMedia,
} from "@/lib/garden-media";
import {
  AboutDialogContent,
  AboutTrigger,
  ControlBar,
  FirstVisitHint,
  HomeLink,
} from "./garden-chrome";

const INITIAL_SCALE = 0.75;
const MIN_SCALE = 0.4;
const MAX_SCALE = 2;
const ZOOM_STEP = 0.1;
const GRID_SIZE = 40;
const TILE_OVERSCAN = 100;
const WORLD_ORIGIN_X = 0.5;
const PAN_STEP = 80;
const PAN_STEP_LARGE = 320;
/** Velocity kept per 16.7ms frame of glide, applied per millisecond. */
const MOMENTUM_FRICTION = 0.95;
const MOMENTUM_STOP_SPEED = 0.01; // px per ms
/** A release this long after the last move is a stop, not a flick. */
const MOMENTUM_MAX_IDLE_MS = 80;
const ZOOM_ANIMATION_MS = 150;
const RESET_ANIMATION_MS = 250;
const VIEWPORT_STORAGE_KEY = "garden:viewport";
const HINT_STORAGE_KEY = "garden:hint-seen";

type Point = { x: number; y: number };
type Viewport = Point & { scale: number };

// Deliberate camera position, independent of the hand-authored media layout.
const INITIAL_VIEWPORT: Viewport = { x: -120, y: -27, scale: INITIAL_SCALE };
// The focal tile renders on the server before the viewport can be measured.
const INITIAL_VISIBLE_IDS = "1";

function clampScale(scale: number) {
  return Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
}

function getDistance(first: Point, second: Point) {
  return Math.hypot(second.x - first.x, second.y - first.y);
}

function getMidpoint(first: Point, second: Point): Point {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function easeOut(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Zooms so the world point under `anchor` stays under `anchor`. Anchors are
// offsets from the world origin's on-screen position.
function zoomViewport(
  viewport: Viewport,
  anchor: Point,
  targetScale: number,
): Viewport {
  const scale = clampScale(targetScale);
  const worldX = (anchor.x - viewport.x) / viewport.scale;
  const worldY = (anchor.y - viewport.y) / viewport.scale;

  return {
    x: anchor.x - worldX * scale,
    y: anchor.y - worldY * scale,
    scale,
  };
}

function readStoredViewport(): Viewport | null {
  try {
    const stored = JSON.parse(
      sessionStorage.getItem(VIEWPORT_STORAGE_KEY) ?? "null",
    );
    if (
      stored &&
      Number.isFinite(stored.x) &&
      Number.isFinite(stored.y) &&
      Number.isFinite(stored.scale)
    ) {
      return { x: stored.x, y: stored.y, scale: clampScale(stored.scale) };
    }
  } catch {
    // Storage can be unavailable (private mode); the default view is fine.
  }
  return null;
}

const MediaTile = memo(function MediaTile({
  media,
  full,
}: {
  media: GardenMedia;
  full: boolean;
}) {
  const size = getGardenMediaSize(media);

  return (
    <div
      className="absolute"
      style={{
        width: size.width,
        transform: `translate(${media.x}px, ${media.y}px)`,
      }}
    >
      <div
        className="scale-95 overflow-hidden rounded-sm bg-bg-raised opacity-0 outline-1 -outline-offset-1 outline-outline-image transition-[opacity,scale] duration-[400ms] ease-out data-[visible=true]:scale-100 data-[visible=true]:opacity-100 motion-reduce:scale-100 motion-reduce:opacity-100 motion-reduce:transition-none"
        data-garden-tile
        data-media-id={media.id}
        data-visible={media.id === "1" ? "true" : undefined}
      >
        <MediaImage
          media={media}
          width={size.width}
          height={size.height}
          sizes={`${size.width}px`}
          loading="eager"
          full={full}
          className="block h-auto w-full"
        />
      </div>
    </div>
  );
});

export function InfiniteCanvas() {
  const viewportRef = useRef<Viewport>(INITIAL_VIEWPORT);
  const canvasRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const canvasSizeRef = useRef<{ width: number; height: number } | null>(null);
  const commitFrameRef = useRef<number | undefined>(undefined);
  const animationFrameRef = useRef<number | undefined>(undefined);
  const saveTimeoutRef = useRef<number | undefined>(undefined);
  const seenTilesRef = useRef(new Set<string>());
  const pointersRef = useRef(new Map<number, Point>());
  const panRef = useRef<{ startPoint: Point; startViewport: Viewport } | null>(
    null,
  );
  const pinchRef = useRef<
    { distance: number; anchor: Point; viewport: Viewport } | undefined
  >(undefined);
  const velocityRef = useRef<Point>({ x: 0, y: 0 });
  const lastMoveTimeRef = useRef(0);
  const hintActiveRef = useRef(false);

  // React state only for what the page has to re-render: which tiles exist
  // and the zoom label. The transform itself is written straight to the DOM.
  const [visibleIds, setVisibleIds] = useState(INITIAL_VISIBLE_IDS);
  const [zoomPercent, setZoomPercent] = useState(
    Math.round(INITIAL_SCALE * 100),
  );
  const [hintVisible, setHintVisible] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  const commit = useCallback(() => {
    commitFrameRef.current = undefined;
    const viewport = viewportRef.current;
    const x = Math.round(viewport.x);
    const y = Math.round(viewport.y);

    if (worldRef.current) {
      worldRef.current.style.transform = `translate(${x}px, ${y}px) scale(${viewport.scale})`;
    }
    if (canvasRef.current) {
      const grid = GRID_SIZE * viewport.scale;
      canvasRef.current.style.backgroundPosition = `calc(${WORLD_ORIGIN_X * 100}% + ${x}px) calc(50% + ${y}px)`;
      canvasRef.current.style.backgroundSize = `${grid}px ${grid}px`;
    }

    setZoomPercent(Math.round(viewport.scale * 100));

    const size = canvasSizeRef.current;
    if (size) {
      const ids = GARDEN_MEDIA.filter((media) => {
        const tile = getGardenMediaSize(media);
        const left = size.width * WORLD_ORIGIN_X + x + media.x * viewport.scale;
        const top = size.height / 2 + y + media.y * viewport.scale;

        return (
          left + tile.width * viewport.scale > -TILE_OVERSCAN &&
          left < size.width + TILE_OVERSCAN &&
          top + tile.height * viewport.scale > -TILE_OVERSCAN &&
          top < size.height + TILE_OVERSCAN
        );
      })
        .map((media) => media.id)
        .join(",");
      setVisibleIds(ids);
    }

    window.clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = window.setTimeout(() => {
      try {
        sessionStorage.setItem(VIEWPORT_STORAGE_KEY, JSON.stringify(viewport));
      } catch {
        // Not saving the view only costs the restore.
      }
    }, 200);
  }, []);

  const scheduleCommit = useCallback(() => {
    if (commitFrameRef.current === undefined) {
      commitFrameRef.current = requestAnimationFrame(commit);
    }
  }, [commit]);

  const dismissHint = useCallback(() => {
    if (!hintActiveRef.current) return;
    hintActiveRef.current = false;
    setHintVisible(false);
    try {
      sessionStorage.setItem(HINT_STORAGE_KEY, "1");
    } catch {
      // The hint returning next visit is harmless.
    }
  }, []);

  const setViewport = useCallback(
    (next: Viewport) => {
      viewportRef.current = next;
      scheduleCommit();
      dismissHint();
    },
    [scheduleCommit, dismissHint],
  );

  const cancelAnimation = useCallback(() => {
    if (animationFrameRef.current !== undefined) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = undefined;
    }
  }, []);

  /** Eases to a target view; reduced motion jumps. Interrupted by any input. */
  const animateTo = useCallback(
    (target: Viewport, duration: number, ease: (t: number) => number) => {
      cancelAnimation();
      if (prefersReducedMotion()) {
        setViewport(target);
        return;
      }

      const from = viewportRef.current;
      const start = performance.now();
      const step = (now: number) => {
        const t = Math.min((now - start) / duration, 1);
        const k = ease(t);
        setViewport({
          x: from.x + (target.x - from.x) * k,
          y: from.y + (target.y - from.y) * k,
          scale: from.scale + (target.scale - from.scale) * k,
        });
        animationFrameRef.current =
          t < 1 ? requestAnimationFrame(step) : undefined;
      };
      animationFrameRef.current = requestAnimationFrame(step);
    },
    [cancelAnimation, setViewport],
  );

  // Zoom around the middle of the viewport, which is the world origin's
  // anchor, so no measurement is needed.
  const zoomBy = useCallback(
    (delta: number, animate: boolean) => {
      const base = viewportRef.current;
      const target = zoomViewport(base, { x: 0, y: 0 }, base.scale + delta);
      if (animate) animateTo(target, ZOOM_ANIMATION_MS, easeOut);
      else {
        cancelAnimation();
        setViewport(target);
      }
    },
    [animateTo, cancelAnimation, setViewport],
  );

  const resetView = useCallback(
    (animate: boolean) => {
      if (animate) animateTo(INITIAL_VIEWPORT, RESET_ANIMATION_MS, easeInOut);
      else {
        cancelAnimation();
        setViewport(INITIAL_VIEWPORT);
      }
    },
    [animateTo, cancelAnimation, setViewport],
  );

  function getCenterOffset(point: Point): Point {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: point.x - (rect.left + rect.width * WORLD_ORIGIN_X),
      y: point.y - (rect.top + rect.height / 2),
    };
  }

  function startMomentum() {
    // Under reduced motion the drag stays 1:1 and stops where the finger stops.
    if (prefersReducedMotion()) return;
    if (performance.now() - lastMoveTimeRef.current > MOMENTUM_MAX_IDLE_MS) {
      return;
    }

    cancelAnimation();
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(now - last, 64);
      last = now;
      const decay = Math.pow(MOMENTUM_FRICTION, dt / 16.67);
      const velocity = {
        x: velocityRef.current.x * decay,
        y: velocityRef.current.y * decay,
      };
      velocityRef.current = velocity;

      if (
        Math.abs(velocity.x) < MOMENTUM_STOP_SPEED &&
        Math.abs(velocity.y) < MOMENTUM_STOP_SPEED
      ) {
        animationFrameRef.current = undefined;
        return;
      }

      const viewport = viewportRef.current;
      setViewport({
        ...viewport,
        x: viewport.x + velocity.x * dt,
        y: viewport.y + velocity.y * dt,
      });
      animationFrameRef.current = requestAnimationFrame(step);
    };
    animationFrameRef.current = requestAnimationFrame(step);
  }

  function startPan(point: Point) {
    panRef.current = { startPoint: point, startViewport: viewportRef.current };
    pinchRef.current = undefined;
    velocityRef.current = { x: 0, y: 0 };
    lastMoveTimeRef.current = performance.now();
  }

  function startPinch() {
    const points = [...pointersRef.current.values()];
    if (points.length < 2) return;

    const [first, second] = points;
    pinchRef.current = {
      distance: getDistance(first, second),
      anchor: getCenterOffset(getMidpoint(first, second)),
      viewport: viewportRef.current,
    };
    panRef.current = null;
    velocityRef.current = { x: 0, y: 0 };
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    cancelAnimation();

    if (pointersRef.current.size === 1) {
      startPan({ x: event.clientX, y: event.clientY });
    } else {
      startPinch();
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const previousPoint = pointersRef.current.get(event.pointerId);
    if (!previousPoint) return;

    const point = { x: event.clientX, y: event.clientY };
    pointersRef.current.set(event.pointerId, point);

    if (pinchRef.current) {
      const points = [...pointersRef.current.values()];
      if (points.length < 2) return;

      const [first, second] = points;
      const pinch = pinchRef.current;
      const anchor = getCenterOffset(getMidpoint(first, second));
      const scale = clampScale(
        pinch.viewport.scale * (getDistance(first, second) / pinch.distance),
      );
      // Anchor on the gesture's starting midpoint so the pinch zooms around the
      // content the fingers grabbed, then follow the midpoint as it drifts.
      const zoomed = zoomViewport(pinch.viewport, pinch.anchor, scale);
      setViewport({
        x: zoomed.x + (anchor.x - pinch.anchor.x),
        y: zoomed.y + (anchor.y - pinch.anchor.y),
        scale: zoomed.scale,
      });
      return;
    }

    if (!panRef.current) return;

    // Velocity in px per ms, smoothed so one jittery event can't fling.
    const now = performance.now();
    const dt = Math.max(now - lastMoveTimeRef.current, 1);
    lastMoveTimeRef.current = now;
    const instant = {
      x: (point.x - previousPoint.x) / dt,
      y: (point.y - previousPoint.y) / dt,
    };
    velocityRef.current = {
      x: velocityRef.current.x * 0.2 + instant.x * 0.8,
      y: velocityRef.current.y * 0.2 + instant.y * 0.8,
    };

    const { startPoint, startViewport } = panRef.current;
    setViewport({
      ...startViewport,
      x: startViewport.x + (point.x - startPoint.x),
      y: startViewport.y + (point.y - startPoint.y),
    });
  }

  function handlePointerEnd(
    event: PointerEvent<HTMLDivElement>,
    shouldApplyMomentum: boolean,
  ) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const wasPanning = panRef.current !== null;
    pointersRef.current.delete(event.pointerId);

    if (pointersRef.current.size === 0) {
      panRef.current = null;
      pinchRef.current = undefined;
      if (wasPanning && shouldApplyMomentum) startMomentum();
      return;
    }

    if (pointersRef.current.size === 1) {
      startPan([...pointersRef.current.values()][0]);
      return;
    }

    startPinch();
  }

  // Restore the session's view, show the hint on a first visit, and track
  // the canvas size for tile culling.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const stored = readStoredViewport();
    if (stored) viewportRef.current = stored;

    let hintFrame: number | undefined;
    try {
      if (!sessionStorage.getItem(HINT_STORAGE_KEY)) {
        hintActiveRef.current = true;
        // Next frame, so the hint fades in rather than appearing with the page.
        hintFrame = requestAnimationFrame(() => setHintVisible(true));
      }
    } catch {
      // No storage: skip the hint rather than show it on every visit.
    }

    const observer = new ResizeObserver(() => {
      canvasSizeRef.current = {
        width: canvas.clientWidth,
        height: canvas.clientHeight,
      };
      scheduleCommit();
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      if (hintFrame !== undefined) cancelAnimationFrame(hintFrame);
    };
  }, [scheduleCommit]);

  // Two-finger scroll pans; pinch (ctrlKey) or ⌘/Ctrl + wheel zooms toward
  // the pointer. Registered natively because React attaches `wheel` passively.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelAnimation();

      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      const viewport = viewportRef.current;

      if (event.ctrlKey || event.metaKey) {
        // Trackpad pinch reports small ctrlKey deltas; mouse wheels large ones.
        const sensitivity = event.ctrlKey ? 0.01 : 0.002;
        setViewport(
          zoomViewport(
            viewport,
            getCenterOffset({ x: event.clientX, y: event.clientY }),
            viewport.scale * Math.exp(-dy * sensitivity),
          ),
        );
        return;
      }

      setViewport({ ...viewport, x: viewport.x - dx, y: viewport.y - dy });
    };

    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [cancelAnimation, setViewport]);

  // Keyboard: arrows pan (shift for larger steps), + and − zoom, 0 resets,
  // ? opens the about dialog. Keyboard actions are instant by design.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      if (
        aboutOpen ||
        target?.closest(
          '[role="dialog"], input, textarea, select, [contenteditable="true"]',
        )
      ) {
        return;
      }

      const step = event.shiftKey ? PAN_STEP_LARGE : PAN_STEP;
      const viewport = viewportRef.current;
      const pans: Record<string, Point> = {
        ArrowLeft: { x: step, y: 0 },
        ArrowRight: { x: -step, y: 0 },
        ArrowUp: { x: 0, y: step },
        ArrowDown: { x: 0, y: -step },
      };

      if (event.key in pans) {
        event.preventDefault();
        cancelAnimation();
        const pan = pans[event.key];
        setViewport({
          ...viewport,
          x: viewport.x + pan.x,
          y: viewport.y + pan.y,
        });
      } else if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        zoomBy(ZOOM_STEP, false);
      } else if (event.key === "-" || event.key === "_") {
        event.preventDefault();
        zoomBy(-ZOOM_STEP, false);
      } else if (event.key === "0") {
        event.preventDefault();
        resetView(false);
      } else if (event.key === "?") {
        event.preventDefault();
        setAboutOpen(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [aboutOpen, cancelAnimation, resetView, setViewport, zoomBy]);

  // Tiles fade in once, the first time they come into view.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;

          const tile = entry.target as HTMLElement;
          observer.unobserve(tile);
          if (tile.dataset.mediaId) {
            seenTilesRef.current.add(tile.dataset.mediaId);
          }
          requestAnimationFrame(() => {
            tile.dataset.visible = "true";
          });
        }
      },
      { rootMargin: "100px", threshold: 0.1 },
    );

    canvas
      .querySelectorAll<HTMLElement>("[data-garden-tile]")
      .forEach((tile) => {
        const id = tile.dataset.mediaId;
        if (id && seenTilesRef.current.has(id)) tile.dataset.visible = "true";
        else observer.observe(tile);
      });

    return () => observer.disconnect();
  }, [visibleIds]);

  useEffect(() => {
    return () => {
      cancelAnimation();
      if (commitFrameRef.current !== undefined) {
        cancelAnimationFrame(commitFrameRef.current);
      }
      window.clearTimeout(saveTimeoutRef.current);
    };
  }, [cancelAnimation]);

  const visibleMedia = GARDEN_MEDIA.filter((media) =>
    visibleIds.split(",").includes(media.id),
  );
  const showFullSize = zoomPercent > 100;

  return (
    <main className="relative h-dvh w-full overflow-hidden overscroll-none bg-bg-base text-text-secondary">
      <h1 className="sr-only">garden</h1>
      <p id="garden-instructions" className="sr-only">
        A canvas of {GARDEN_MEDIA.length} images. Drag or use the arrow keys to
        pan. Pinch, Command and scroll, or the plus and minus keys zoom. Zero
        resets the view, question mark opens details.
      </p>

      <HomeLink />

      <div
        ref={canvasRef}
        tabIndex={0}
        role="region"
        aria-roledescription="canvas"
        aria-label="garden"
        aria-describedby="garden-instructions"
        className="h-full w-full cursor-grab touch-none select-none focus-visible:outline-offset-[-2px] active:cursor-grabbing"
        onPointerCancel={(event) => handlePointerEnd(event, false)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => handlePointerEnd(event, true)}
        style={{
          backgroundImage:
            "radial-gradient(circle, color-mix(in srgb, var(--color-border-link) 22%, transparent) 1px, transparent 1px)",
          backgroundPosition: `calc(${WORLD_ORIGIN_X * 100}% + ${INITIAL_VIEWPORT.x}px) calc(50% + ${INITIAL_VIEWPORT.y}px)`,
          backgroundSize: `${GRID_SIZE * INITIAL_SCALE}px ${GRID_SIZE * INITIAL_SCALE}px`,
        }}
      >
        <div
          ref={worldRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2"
          style={{
            left: `${WORLD_ORIGIN_X * 100}%`,
            transform: `translate(${INITIAL_VIEWPORT.x}px, ${INITIAL_VIEWPORT.y}px) scale(${INITIAL_SCALE})`,
            transformOrigin: "0 0",
          }}
        >
          {visibleMedia.map((media) => (
            <MediaTile key={media.id} media={media} full={showFullSize} />
          ))}
        </div>
      </div>
      <FirstVisitHint visible={hintVisible} />

      <Dialog.Root open={aboutOpen} onOpenChange={setAboutOpen}>
        <ControlBar
          zoomPercent={zoomPercent}
          onZoomIn={() => zoomBy(ZOOM_STEP, true)}
          onZoomOut={() => zoomBy(-ZOOM_STEP, true)}
          onReset={() => resetView(true)}
          aboutTrigger={<AboutTrigger />}
        />
        <AboutDialogContent />
      </Dialog.Root>
    </main>
  );
}
