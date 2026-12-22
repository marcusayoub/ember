"use client";

import Link from "next/link";
import type React from "react";
import { useState, useSyncExternalStore } from "react";

/**
 * The page's main action, at most one per page: a dark button whose edge carries a slow turning ember arc.
 * Pressing it brightens the arc and wakes the inner glow (a phone has no hover). Reduced motion stops every animation.
 * The look lives in globals.css under .shiny and its colours in theme.css; the props below override them per button.
 */

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function prefersReducedMotion() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches ?? false;
}

function subscribeToReducedMotion(callback: () => void) {
  if (typeof window === "undefined") return () => {};
  const mediaQueryList = window.matchMedia(REDUCED_MOTION_QUERY);
  mediaQueryList.addEventListener("change", callback);
  return () => mediaQueryList.removeEventListener("change", callback);
}

function getServerReducedMotionSnapshot() {
  return false;
}

function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribeToReducedMotion, prefersReducedMotion, getServerReducedMotionSnapshot);
}

interface ShinyLook {
  /** Shown before the label. */
  icon?: React.ReactNode;
  /** header: 44 px tall, for a page title row. default: 48 px, for the foot of a form. */
  size?: "default" | "header";
  className?: string;
  fillColor?: string;
  labelColor?: string;
  accentColor?: string;
  accentSoftColor?: string;
  /** Seconds for one turn of the edge arc. */
  sweepDuration?: number;
  /** Seconds for the arc to widen or settle when pressed. */
  easeDuration?: number;
  /** Width of the arc, in percent of a turn. */
  arcWidth?: number;
  cornerRadius?: number;
  showSheen?: boolean;
  children: React.ReactNode;
}

type ButtonProps = ShinyLook & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children" | "className"> & { href?: undefined };
type LinkProps = ShinyLook & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "children" | "className" | "href"> & { href: string };

export type ShinyButtonProps = ButtonProps | LinkProps;

export function ShinyButton(props: ShinyButtonProps) {
  const {
    icon,
    size = "default",
    className = "",
    fillColor,
    labelColor,
    accentColor,
    accentSoftColor,
    sweepDuration,
    easeDuration,
    arcWidth,
    cornerRadius,
    showSheen = true,
    children,
    style,
    ...rest
  } = props;
  const reducedMotion = usePrefersReducedMotion();
  const [pressed, setPressed] = useState(false);

  // Only the values a button sets are written, so the rest come from the theme.
  const vars: Record<string, string> = {};
  if (fillColor) vars["--shiny-fill"] = fillColor;
  if (labelColor) vars["--shiny-label"] = labelColor;
  if (accentColor) vars["--shiny-accent"] = accentColor;
  if (accentSoftColor) vars["--shiny-accent-soft"] = accentSoftColor;
  if (sweepDuration !== undefined) vars["--shiny-duration"] = `${sweepDuration}s`;
  if (easeDuration !== undefined) vars["--shiny-ease"] = `${easeDuration}s`;
  if (arcWidth !== undefined) vars["--shiny-arc"] = `${arcWidth}%`;
  if (cornerRadius !== undefined) vars["--shiny-radius"] = `${cornerRadius}px`;
  if (!showSheen) vars["--shiny-sheen"] = "0";

  const shared = {
    className: `shiny ${size === "header" ? "shiny-header" : ""} ${className}`,
    style: { ...vars, ...style } as React.CSSProperties,
    "data-pressed": pressed ? "true" : undefined,
    "data-reduced-motion": reducedMotion ? "true" : undefined,
  };
  const content = (
    <span>
      {icon}
      {children}
    </span>
  );

  if (rest.href !== undefined) {
    const { href, onPointerDown, onPointerUp, onPointerCancel, onPointerLeave, ...anchor } = rest as LinkProps;
    return (
      <Link
        href={href}
        {...anchor}
        {...shared}
        onPointerDown={(e) => {
          setPressed(true);
          onPointerDown?.(e);
        }}
        onPointerUp={(e) => {
          setPressed(false);
          onPointerUp?.(e);
        }}
        onPointerCancel={(e) => {
          setPressed(false);
          onPointerCancel?.(e);
        }}
        onPointerLeave={(e) => {
          setPressed(false);
          onPointerLeave?.(e);
        }}
      >
        {content}
      </Link>
    );
  }

  const { type = "button", onPointerDown, onPointerUp, onPointerCancel, onPointerLeave, ...button } = rest as ButtonProps;
  return (
    <button
      type={type}
      {...button}
      {...shared}
      onPointerDown={(e) => {
        if (!button.disabled) setPressed(true);
        onPointerDown?.(e);
      }}
      onPointerUp={(e) => {
        setPressed(false);
        onPointerUp?.(e);
      }}
      onPointerCancel={(e) => {
        setPressed(false);
        onPointerCancel?.(e);
      }}
      onPointerLeave={(e) => {
        setPressed(false);
        onPointerLeave?.(e);
      }}
    >
      {content}
    </button>
  );
}

export default ShinyButton;
