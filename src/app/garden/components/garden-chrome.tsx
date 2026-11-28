"use client";

import Link from "next/link";
import type { ReactElement, ReactNode } from "react";
import { Dialog } from "@base-ui-components/react/dialog";
import { Tooltip } from "@base-ui-components/react/tooltip";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Command,
  House,
  Info,
  type LucideIcon,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";

/*
 * Floating chrome for the garden. Every piece shares one shape: 42px tall,
 * 12px radius, opaque surface, subtle edge. Positions respect safe areas.
 */
const chromeClassName = "rounded-lg border border-border-subtle bg-bg-surface";

/** Top inset on phones and desktop, clear of the notch. */
const topInset =
  "top-[calc(1rem+env(safe-area-inset-top))] md:top-[calc(1.5rem+env(safe-area-inset-top))]";
const bottomInset =
  "bottom-[calc(1rem+env(safe-area-inset-bottom))] md:bottom-[calc(1.5rem+env(safe-area-inset-bottom))]";

/*
 * Keycaps. Keys with a symbol (arrows, ⌘, +, −) show a Lucide icon sized to
 * the caption's cap height (12px, 1.25px stroke, matching the 16px chrome
 * icons). Keys whose label is a character (0, ?) stay text.
 * Arrow icons carry their weight in the head, so each moves 0.75px back
 * toward its tail (measured: the blurred ink sat ~0.7px toward the tip).
 */
const KEYS = {
  command: { Icon: Command, label: "Command" },
  left: { Icon: ArrowLeft, label: "Left arrow", nudge: "translate-x-[0.75px]" },
  up: { Icon: ArrowUp, label: "Up arrow", nudge: "translate-y-[0.75px]" },
  right: { Icon: ArrowRight, label: "Right arrow", nudge: "-translate-x-[0.75px]" },
  down: { Icon: ArrowDown, label: "Down arrow", nudge: "-translate-y-[0.75px]" },
  plus: { Icon: Plus, label: "Plus" },
  minus: { Icon: Minus, label: "Minus" },
} satisfies Record<
  string,
  { Icon: LucideIcon; label: string; nudge?: string }
>;

export type KeyName = keyof typeof KEYS;

const kbdSize = {
  md: "size-[22px] bg-bg-raised text-text-primary",
  sm: "size-[18px] text-text-tertiary",
};

export function Kbd({
  name,
  children,
  size = "md",
}: {
  name?: KeyName;
  children?: ReactNode;
  size?: keyof typeof kbdSize;
}) {
  const key = name ? KEYS[name] : null;

  return (
    <kbd
      className={`${kbdSize[size]} inline-grid shrink-0 place-items-center rounded-sm border border-border-subtle font-mono text-caption`}
    >
      {key ? (
        <>
          <key.Icon
            aria-hidden
            className={`size-3 ${"nudge" in key ? key.nudge : ""}`}
            strokeWidth={2.5}
          />
          <span className="sr-only">{key.label}</span>
        </>
      ) : (
        children
      )}
    </kbd>
  );
}

const touchOnly = "hidden [@media(pointer:coarse)]:flex";
const pointerOnly = "flex [@media(pointer:coarse)]:hidden";

export function HomeLink() {
  return (
    <Link
      href="/"
      className={`${chromeClassName} ${topInset} absolute left-[calc(1rem+env(safe-area-inset-left))] z-50 flex h-[42px] items-center gap-2 pr-4 pl-3 text-body text-text-secondary transition-colors duration-150 hover:text-text-primary md:left-[calc(1.5rem+env(safe-area-inset-left))]`}
    >
      <House aria-hidden className="size-4" />
      home
    </Link>
  );
}

export function FirstVisitHint({ visible }: { visible: boolean }) {
  return (
    <div
      aria-hidden
      data-visible={visible}
      className={`${chromeClassName} pointer-events-none absolute bottom-[calc(4.125rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex h-[42px] -translate-x-1/2 items-center px-3 text-caption whitespace-nowrap text-text-secondary opacity-0 transition-opacity duration-150 data-[visible=true]:opacity-100 md:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] md:left-[calc(1.5rem+env(safe-area-inset-left))] md:translate-x-0`}
    >
      {/* Gestures are words; only keys get a keycap. */}
      <span className={`${pointerOnly} items-center gap-2`}>
        drag to pan <span className="text-border-link">·</span>
        <Kbd name="command" /> scroll to zoom
      </span>
      <span className={`${touchOnly} items-center gap-2`}>
        drag to pan <span className="text-border-link">·</span> pinch to zoom
      </span>
    </div>
  );
}

const buttonClassName =
  "relative grid size-8 place-items-center rounded-md text-text-secondary transition-[background-color,color,scale] duration-150 ease-out before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] hover:bg-bg-raised hover:text-text-primary active:scale-[0.97] active:bg-border-subtle";

function ControlTooltip({
  label,
  shortcut,
  children,
}: {
  label: string;
  shortcut: KeyName | "0" | "?";
  children: ReactElement<Record<string, unknown>>;
}) {
  const isNamed = shortcut !== "0" && shortcut !== "?";

  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={8} className="z-[70]">
          <Tooltip.Popup className="flex h-7 origin-[var(--transform-origin)] items-center gap-2 rounded-md border border-border-subtle bg-bg-raised px-2 text-caption text-text-secondary transition-[opacity,scale] duration-150 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[instant]:transition-none data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:data-[ending-style]:scale-100 motion-reduce:data-[starting-style]:scale-100">
            {label}
            {isNamed ? (
              <Kbd name={shortcut} size="sm" />
            ) : (
              <Kbd size="sm">{shortcut}</Kbd>
            )}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

interface ControlBarProps {
  zoomPercent: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  aboutTrigger: ReactElement<Record<string, unknown>>;
}

export function ControlBar({
  zoomPercent,
  onZoomIn,
  onZoomOut,
  onReset,
  aboutTrigger,
}: ControlBarProps) {
  return (
    <Tooltip.Provider delay={500}>
      <div
        role="toolbar"
        aria-label="Canvas controls"
        className={`${chromeClassName} ${bottomInset} absolute left-1/2 z-50 flex -translate-x-1/2 items-center p-1 md:right-[calc(1.5rem+env(safe-area-inset-right))] md:left-auto md:translate-x-0`}
      >
        <span className="w-12 text-center text-caption text-text-secondary tabular-nums">
          {zoomPercent}%
        </span>
        <span aria-hidden className="w-1" />
        <ControlTooltip label="zoom in" shortcut="plus">
          <button
            type="button"
            aria-label="Zoom in"
            className={buttonClassName}
            onClick={onZoomIn}
          >
            <Plus aria-hidden className="size-4" />
          </button>
        </ControlTooltip>
        <ControlTooltip label="zoom out" shortcut="minus">
          <button
            type="button"
            aria-label="Zoom out"
            className={buttonClassName}
            onClick={onZoomOut}
          >
            <Minus aria-hidden className="size-4" />
          </button>
        </ControlTooltip>
        <span aria-hidden className="w-1" />
        <ControlTooltip label="reset view" shortcut="0">
          <button
            type="button"
            aria-label="Reset view"
            className={buttonClassName}
            onClick={onReset}
          >
            <RotateCcw
              aria-hidden
              className="size-4 translate-x-[0.5px] translate-y-[0.5px]"
            />
          </button>
        </ControlTooltip>
        <ControlTooltip label="about the garden" shortcut="?">
          {aboutTrigger}
        </ControlTooltip>
      </div>
    </Tooltip.Provider>
  );
}

/** The dialog's content. Render inside a Dialog.Root that also holds the trigger. */
export function AboutDialogContent() {
  return (
    <Dialog.Portal>
      <Dialog.Backdrop className="fixed inset-0 z-[60] bg-bg-base/80 transition-opacity duration-200 ease-out data-[ending-style]:opacity-0 data-[ending-style]:duration-150 data-[starting-style]:opacity-0" />
      <Dialog.Popup className="fixed top-1/2 left-1/2 z-[61] max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[560px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border-subtle bg-bg-surface p-6 text-text-secondary transition-[opacity,scale] duration-200 ease-out data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[ending-style]:duration-150 data-[starting-style]:scale-95 data-[starting-style]:opacity-0 motion-reduce:data-[ending-style]:scale-100 motion-reduce:data-[starting-style]:scale-100 sm:p-8">
        <Dialog.Title className="text-title-sm text-text-primary italic sm:text-title">
          garden
        </Dialog.Title>
        <Dialog.Description className="mt-3 max-w-lg text-body">
          a curated collection of visuals, motion, and aesthetic imagery. an
          evolving garden i keep tending as i find new pieces.
        </Dialog.Description>

        <dl className="mt-6 flex flex-col gap-2 border-t border-border-subtle pt-6">
          <LegendRow label="pan">
            <Gesture>drag</Gesture>
            <span className={`${pointerOnly} items-center gap-1`}>
              <Or />
              <Kbd name="left" />
              <Kbd name="up" />
              <Kbd name="right" />
              <Kbd name="down" />
            </span>
          </LegendRow>
          <LegendRow label="zoom">
            <span className={touchOnly}>
              <Gesture>pinch</Gesture>
            </span>
            <span className={`${pointerOnly} items-center gap-1`}>
              <Kbd name="command" />
              <Gesture>scroll</Gesture>
              <Or />
              <Kbd name="plus" />
              <Kbd name="minus" />
            </span>
          </LegendRow>
          <LegendRow label="reset view" className={pointerOnly}>
            <Kbd>0</Kbd>
          </LegendRow>
        </dl>

        <Dialog.Close className="mt-8 h-10 w-full rounded-md bg-text-primary text-body text-bg-base transition-[background-color,scale] duration-150 ease-out hover:bg-text-secondary active:scale-[0.97] max-sm:mt-6">
          close
        </Dialog.Close>
      </Dialog.Popup>
    </Dialog.Portal>
  );
}

function Gesture({ children }: { children: ReactNode }) {
  return <span className="px-0.5 text-caption text-text-primary">{children}</span>;
}

function Or() {
  return <span className="px-0.5 text-caption text-border-link">or</span>;
}

function LegendRow({
  label,
  className = "flex",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${className} h-6 items-center justify-between`}>
      <dt className="text-body">{label}</dt>
      <dd className="flex items-center gap-1">{children}</dd>
    </div>
  );
}

/** The info button; opens the dialog through Dialog.Trigger so focus returns to it on close. */
export function AboutTrigger(
  props: React.ComponentPropsWithRef<typeof Dialog.Trigger>,
) {
  // Props (ref included) come from the tooltip that composes onto this trigger.
  return (
    <Dialog.Trigger
      {...props}
      aria-label="About the garden"
      className={buttonClassName}
    >
      <Info aria-hidden className="size-4" />
    </Dialog.Trigger>
  );
}
