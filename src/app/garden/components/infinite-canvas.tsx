"use client";

import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { PointerEvent } from "react";
import { Dialog } from "@base-ui-components/react/dialog";
import { MediaImage } from "@/components/media-image";
import { GARDEN_MEDIA, getGardenMediaSize } from "@/lib/garden-media";
import type { GardenMedia } from "@/lib/garden-media";
import {
  AboutDialogContent,
  AboutTrigger,
  ControlBar,
  FirstVisitHint,
  HomeLink,
} from "./garden-chrome";
import {
  prePaintTarget,
  RESTORE_VIEWPORT_SCRIPT,
  viewportCodec,
  WORLD_ORIGIN_X,
} from "./garden-viewport";
import type { Viewport } from "./garden-viewport";

const INITIAL_SCALE = 0.75;
const ZOOM_STEP = 0.1;
const TILE_OVERSCAN = 100;
const PAN_STEP = 80;
const PAN_STEP_LARGE = 320;
const FRAME_MS = 1000 / 60;
const MOMENTUM_KEPT_PER_FRAME = 0.95;
const MOMENTUM_STOP_PX_PER_MS = 0.01;
const FLICK_MAX_IDLE_MS = 80;
const ZOOM_ANIMATION_MS = 150;
const RESET_ANIMATION_MS = 250;
const HINT_STORAGE_KEY = "garden:hint-seen";

type Point = { x: number; y: number };

const INITIAL_VIEWPORT: Viewport = { x: -120, y: -27, scale: INITIAL_SCALE };
const FOCAL_TILE_ID = "1";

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

function getCenterOffset(canvas: HTMLElement, point: Point): Point {
  const rect = canvas.getBoundingClientRect();

  return {
    x: point.x - (rect.left + rect.width * WORLD_ORIGIN_X),
    y: point.y - (rect.top + rect.height / 2),
  };
}

function zoomViewport(
  viewport: Viewport,
  anchor: Point,
  targetScale: number,
): Viewport {
  const scale = viewportCodec.clampScale(targetScale);
  const worldX = (anchor.x - viewport.x) / viewport.scale;
  const worldY = (anchor.y - viewport.y) / viewport.scale;

  return {
    x: anchor.x - worldX * scale,
    y: anchor.y - worldY * scale,
    scale,
  };
}

const noopSubscribe = () => () => {};

function useIsHydrating() {
  return useSyncExternalStore(
    noopSubscribe,
    () => false,
    () => true,
  );
}

const MediaTile = memo(function MediaTile({
  media,
  full,
  enter,
}: {
  media: GardenMedia;
  full: boolean;
  enter: boolean;
}) {
  const size = getGardenMediaSize(media);
  const [entrance] = useState(enter);

  return (
    <div
      className="absolute"
      style={{
        width: size.width,
        transform: `translate(${media.x}px, ${media.y}px)`,
      }}
    >
      <div
        // A CSS animation rather than a transition, so the server-rendered
        // focal tile starts it on first paint, before any script runs. Tiles
        // mounted at hydration run the same animation.
        className={`overflow-hidden rounded-sm bg-bg-raised outline-1 -outline-offset-1 outline-outline-image ${entrance ? "animate-tile-enter motion-reduce:animate-none" : ""}`}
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

  const [tiles, setTiles] = useState({
    visible: FOCAL_TILE_ID,
    seen: "",
  });

  const [zoomPercent, setZoomPercent] = useState(
    viewportCodec.zoomPercent(INITIAL_SCALE),
  );

  const [hintVisible, setHintVisible] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const isHydrating = useIsHydrating();

  const commit = useCallback(() => {
    commitFrameRef.current = undefined;
    const viewport = viewportRef.current;
    const x = Math.round(viewport.x);
    const y = Math.round(viewport.y);

    viewportCodec.paint(viewport, {
      canvas: canvasRef.current,
      world: worldRef.current,
    });
    setZoomPercent(viewportCodec.zoomPercent(viewport.scale));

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

      setTiles((previous) =>
        previous.visible === ids
          ? previous
          : {
              visible: ids,
              seen: [
                ...new Set([
                  ...previous.seen.split(","),
                  ...previous.visible.split(","),
                ]),
              ].join(","),
            },
      );
    }

    window.clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = window.setTimeout(
      () => viewportCodec.save(viewport),
      200,
    );
  }, []);

  const scheduleCommit = useCallback(() => {
    if (commitFrameRef.current === undefined) {
      commitFrameRef.current = requestAnimationFrame(commit);
    }
  }, [commit]);

  const dismissHint = useCallback(() => {
    if (!hintActiveRef.current) {
      return;
    }

    hintActiveRef.current = false;
    setHintVisible(false);

    try {
      sessionStorage.setItem(HINT_STORAGE_KEY, "1");
    } catch {}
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

  const zoomBy = useCallback(
    (delta: number, animate: boolean) => {
      const base = viewportRef.current;
      const target = zoomViewport(base, { x: 0, y: 0 }, base.scale + delta);

      if (animate) {
        animateTo(target, ZOOM_ANIMATION_MS, easeOut);
      } else {
        cancelAnimation();
        setViewport(target);
      }
    },
    [animateTo, cancelAnimation, setViewport],
  );

  const resetView = useCallback(
    (animate: boolean) => {
      if (animate) {
        animateTo(INITIAL_VIEWPORT, RESET_ANIMATION_MS, easeInOut);
      } else {
        cancelAnimation();
        setViewport(INITIAL_VIEWPORT);
      }
    },
    [animateTo, cancelAnimation, setViewport],
  );

  function startMomentum() {
    if (prefersReducedMotion()) {
      return;
    }

    if (performance.now() - lastMoveTimeRef.current > FLICK_MAX_IDLE_MS) {
      return;
    }

    cancelAnimation();
    let last = performance.now();

    const step = (now: number) => {
      const dt = Math.min(now - last, 64);
      last = now;
      const decay = Math.pow(MOMENTUM_KEPT_PER_FRAME, dt / FRAME_MS);

      const velocity = {
        x: velocityRef.current.x * decay,
        y: velocityRef.current.y * decay,
      };

      velocityRef.current = velocity;

      if (
        Math.abs(velocity.x) < MOMENTUM_STOP_PX_PER_MS &&
        Math.abs(velocity.y) < MOMENTUM_STOP_PX_PER_MS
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

  function startPinch(canvas: HTMLElement) {
    const points = [...pointersRef.current.values()];

    if (points.length < 2) {
      return;
    }

    const [first, second] = points;
    pinchRef.current = {
      distance: getDistance(first, second),
      anchor: getCenterOffset(canvas, getMidpoint(first, second)),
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
      startPinch(event.currentTarget);
    }
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const previousPoint = pointersRef.current.get(event.pointerId);

    if (!previousPoint) {
      return;
    }

    const point = { x: event.clientX, y: event.clientY };
    pointersRef.current.set(event.pointerId, point);

    if (pinchRef.current) {
      const points = [...pointersRef.current.values()];

      if (points.length < 2) {
        return;
      }

      const [first, second] = points;
      const pinch = pinchRef.current;

      const anchor = getCenterOffset(
        event.currentTarget,
        getMidpoint(first, second),
      );

      const scale = viewportCodec.clampScale(
        pinch.viewport.scale * (getDistance(first, second) / pinch.distance),
      );

      const zoomed = zoomViewport(pinch.viewport, pinch.anchor, scale);
      setViewport({
        x: zoomed.x + (anchor.x - pinch.anchor.x),
        y: zoomed.y + (anchor.y - pinch.anchor.y),
        scale: zoomed.scale,
      });

      return;
    }

    if (!panRef.current) {
      return;
    }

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

      if (wasPanning && shouldApplyMomentum) {
        startMomentum();
      }

      return;
    }

    if (pointersRef.current.size === 1) {
      startPan([...pointersRef.current.values()][0]);

      return;
    }

    startPinch(event.currentTarget);
  }

  useLayoutEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const stored = viewportCodec.load();

    if (stored) {
      viewportRef.current = stored;
    }

    canvasSizeRef.current = {
      width: canvas.clientWidth,
      height: canvas.clientHeight,
    };
    commit();

    let hintFrame: number | undefined;

    try {
      if (!sessionStorage.getItem(HINT_STORAGE_KEY)) {
        hintActiveRef.current = true;
        hintFrame = requestAnimationFrame(() => setHintVisible(true));
      }
    } catch {}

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

      if (hintFrame !== undefined) {
        cancelAnimationFrame(hintFrame);
      }
    };
  }, [commit, scheduleCommit]);

  // Two-finger scroll pans. A trackpad pinch, which sets ctrlKey, or ⌘/Ctrl
  // with the wheel zooms toward the pointer. The listener is native because
  // React attaches `wheel` listeners as passive, and those can't preventDefault.
  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) {
      return;
    }

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelAnimation();

      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      const dx = event.deltaX * unit;
      const dy = event.deltaY * unit;
      const viewport = viewportRef.current;

      if (event.ctrlKey || event.metaKey) {
        // A trackpad pinch reports small ctrlKey deltas; a mouse wheel reports large ones.
        const sensitivity = event.ctrlKey ? 0.01 : 0.002;
        setViewport(
          zoomViewport(
            viewport,
            getCenterOffset(canvas, { x: event.clientX, y: event.clientY }),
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

      if (
        aboutOpen ||
        document.activeElement?.closest(
          '[role="dialog"], input, textarea, select, [contenteditable="true"]',
        )
      ) {
        return;
      }

      const step = event.shiftKey ? PAN_STEP_LARGE : PAN_STEP;
      const viewport = viewportRef.current;

      const pan = new Map<string, Point>([
        ["ArrowLeft", { x: step, y: 0 }],
        ["ArrowRight", { x: -step, y: 0 }],
        ["ArrowUp", { x: 0, y: step }],
        ["ArrowDown", { x: 0, y: -step }],
      ]).get(event.key);

      if (pan) {
        event.preventDefault();
        cancelAnimation();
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

  useEffect(() => {
    return () => {
      cancelAnimation();

      if (commitFrameRef.current !== undefined) {
        cancelAnimationFrame(commitFrameRef.current);
      }

      window.clearTimeout(saveTimeoutRef.current);
    };
  }, [cancelAnimation]);

  const visibleIds = tiles.visible.split(",");
  const seenIds = tiles.seen.split(",");

  const visibleMedia = GARDEN_MEDIA.filter((media) =>
    visibleIds.includes(media.id),
  );

  const showFullSize = zoomPercent > 100;
  const initialStyles = viewportCodec.styles(INITIAL_VIEWPORT);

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
        {...prePaintTarget("canvas")}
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
          ...initialStyles.canvas,
        }}
      >
        <div
          ref={worldRef}
          {...prePaintTarget("world")}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2"
          style={{
            left: `${WORLD_ORIGIN_X * 100}%`,
            ...initialStyles.world,
            transformOrigin: "0 0",
          }}
        >
          {visibleMedia.map((media) => (
            <MediaTile
              key={media.id}
              media={media}
              full={showFullSize}
              enter={!seenIds.includes(media.id)}
            />
          ))}
        </div>
      </div>
      <FirstVisitHint visible={hintVisible} />

      <Dialog.Root open={aboutOpen} onOpenChange={setAboutOpen}>
        <ControlBar
          zoomLabel={viewportCodec.zoomLabel(zoomPercent)}
          onZoomIn={() => zoomBy(ZOOM_STEP, true)}
          onZoomOut={() => zoomBy(-ZOOM_STEP, true)}
          onReset={() => resetView(true)}
          aboutTrigger={<AboutTrigger />}
        />
        <AboutDialogContent />
      </Dialog.Root>

      {/* Only the server HTML includes this script, because React never runs a script it renders on the client. */}
      {isHydrating && (
        <script dangerouslySetInnerHTML={{ __html: RESTORE_VIEWPORT_SCRIPT }} />
      )}
    </main>
  );
}
