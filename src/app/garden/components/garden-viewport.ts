export type Viewport = { x: number; y: number; scale: number };

export type ZoomLabel = string & { readonly __brand: "ZoomLabel" };

const PRE_PAINT_HOOKS = {
  canvas: "data-garden-canvas",
  world: "data-garden-world",
  zoom: "data-garden-zoom",
} as const;

type PrePaintHook = keyof typeof PRE_PAINT_HOOKS;

export function prePaintTarget(hook: PrePaintHook) {
  return {
    [PRE_PAINT_HOOKS[hook]]: "",
    suppressHydrationWarning: true,
  } as const;
}

type NavigationApi = { currentEntry: { key: string } | null };

type ViewportConfig = {
  storagePrefix: string;
  sharedEntryKey: string;
  minScale: number;
  maxScale: number;
  gridSize: number;
  originX: number;
  hooks: typeof PRE_PAINT_HOOKS;
};

type ViewportStyles = {
  world: { transform: string };
  canvas: { backgroundPosition: string; backgroundSize: string };
};

function createViewportCodec(config: ViewportConfig) {
  function clampScale(scale: number) {
    return Math.min(Math.max(scale, config.minScale), config.maxScale);
  }

  function storageKey() {
    const { navigation } = window as { navigation?: NavigationApi };
    const entryKey = navigation?.currentEntry?.key ?? config.sharedEntryKey;
    return config.storagePrefix + ":" + entryKey;
  }

  function load(): Viewport | null {
    try {
      const stored = JSON.parse(sessionStorage.getItem(storageKey()) ?? "null");
      if (
        stored &&
        Number.isFinite(stored.x) &&
        Number.isFinite(stored.y) &&
        Number.isFinite(stored.scale)
      ) {
        return { x: stored.x, y: stored.y, scale: clampScale(stored.scale) };
      }
    } catch {}
    return null;
  }

  function save(view: Viewport) {
    try {
      sessionStorage.setItem(storageKey(), JSON.stringify(view));
    } catch {}
  }

  function styles(view: Viewport): ViewportStyles {
    const x = Math.round(view.x);
    const y = Math.round(view.y);
    const grid = config.gridSize * view.scale;
    return {
      world: {
        transform:
          "translate(" + x + "px, " + y + "px) scale(" + view.scale + ")",
      },
      canvas: {
        backgroundPosition:
          "calc(" +
          config.originX * 100 +
          "% + " +
          x +
          "px) calc(50% + " +
          y +
          "px)",
        backgroundSize: grid + "px " + grid + "px",
      },
    };
  }

  function paint(
    view: Viewport,
    targets: { canvas: HTMLElement | null; world: HTMLElement | null },
  ) {
    const next = styles(view);
    if (targets.canvas) Object.assign(targets.canvas.style, next.canvas);
    if (targets.world) Object.assign(targets.world.style, next.world);
  }

  function zoomPercent(scale: number) {
    return Math.round(scale * 100);
  }

  function zoomLabel(percent: number) {
    return (percent + "%") as ZoomLabel;
  }

  function restore() {
    const view = load();

    if (!view) return;

    const find = (hook: PrePaintHook) =>
      document.querySelector<HTMLElement>("[" + config.hooks[hook] + "]");

    paint(view, { canvas: find("canvas"), world: find("world") });

    const zoom = find("zoom");

    if (zoom) zoom.textContent = zoomLabel(zoomPercent(view.scale));
  }

  return {
    clampScale,
    load,
    save,
    styles,
    paint,
    zoomPercent,
    zoomLabel,
    restore,
  };
}

const CONFIG = {
  storagePrefix: "garden:viewport",
  sharedEntryKey: "shared",
  minScale: 0.4,
  maxScale: 2,
  gridSize: 40,
  originX: 0.5,
  hooks: PRE_PAINT_HOOKS,
} satisfies ViewportConfig;

export const WORLD_ORIGIN_X = CONFIG.originX;

export const viewportCodec = createViewportCodec(CONFIG);

export const RESTORE_VIEWPORT_SCRIPT = `(${createViewportCodec})(${JSON.stringify(CONFIG)}).restore()`;
