import type { SVGProps } from "react";

export const iconPaths = {
  mic: "M9 3h6v10H9z M5 11v2a7 7 0 0 0 14 0v-2 M12 20v2 M8 22h8",
  stop: "M6 6h12v12H6z",
  keyboard: "M2 6h20v12H2z M6 10h2 M10 10h2 M14 10h4 M6 14h12",
  settings: "M4 6h10 M18 6h2 M14 4h4v4h-4z M4 12h2 M10 12h10 M6 10h4v4H6z M4 18h8 M16 18h4 M12 16h4v4h-4z",
  check: "M4 12l5 5L20 6",
  checkin: "M4 3h16v18H4z M8 9l2 2 4-4 M8 16h8",
  plus: "M12 4v16 M4 12h16",
  close: "M5 5l14 14 M19 5L5 19",
  trash: "M4 7h16 M9 7V4h6v3 M6 7l1 14h10l1-14 M10 11v6 M14 11v6",
  edit: "M4 20h4L19 9l-4-4L4 16z M13 7l4 4",
  back: "M15 4l-8 8 8 8",
  forward: "M9 4l8 8-8 8",
  up: "M4 15l8-8 8 8",
  undo: "M4 9h11a5 5 0 0 1 0 10H9 M8 5L4 9l4 4",
  send: "M3 12h14 M12 5l7 7-7 7",
  search: "M4 4h10v10H4z M14 14l6 6",
  calendar: "M3 5h18v16H3z M3 10h18 M8 3v4 M16 3v4",
  home: "M3 11L12 3l9 8 M5 10v11h5v-6h4v6h5V10",
  habits: "M4 11V6h14 M15 3l3 3-3 3 M20 13v5H6 M9 21l-3-3 3-3",
  tasks: "M3 4h6v6H3z M13 7h8 M3 14h6v6H3z M13 17h8",
  more: "M4 6h16 M4 12h16 M4 18h16",
  /** Drag handle: two bars, so it never reads as the three bar More icon. */
  grip: "M5 9h14 M5 15h14",
  goals: "M4 21V3 M4 4h14l-3 5 3 5H4",
  train: "M2 10v4 M5 7v10 M5 12h14 M19 7v10 M22 10v4",
  journal: "M5 3h12l2 2v16H5z M9 8h6 M9 12h6 M9 16h4",
  library: "M4 3h4v18H4z M10 3h4v18h-4z M16 4l4 1-3 16-4-1z",
  activity: "M3 12h4l3-7 4 14 3-7h4",
  lock: "M6 11h12v10H6z M8 11V7a4 4 0 0 1 8 0v4",
  share: "M4 13v7h16v-7 M12 15V4 M7 9l5-5 5 5",
  heart: "M12 20L4 12V7l3-3h3l2 2 2-2h3l3 3v5z",
  memory: "M6 3h12v18l-6-4-6 4z M10 8h4",
} as const;

export type IconName = keyof typeof iconPaths;

export function Icon({ name, size = 24, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <path d={iconPaths[name]} />
    </svg>
  );
}
