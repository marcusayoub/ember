import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { duration, easing } from "@/components/ui/motion";

const css = fs.readFileSync(path.join(process.cwd(), "src/app/globals.css"), "utf8");
const cssVar = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1]?.trim();

describe("one motion setup", () => {
  it("keeps the CSS durations and easings the same as motion.ts", () => {
    for (const [k, ms] of Object.entries(duration)) expect(cssVar(`motion-${k}`), k).toBe(`${ms}ms`);
    for (const [k, curve] of Object.entries(easing)) expect(cssVar(`ease-${k}`), k).toBe(curve);
  });

  it("cuts animations and transitions when the system asks for reduced motion", () => {
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toMatch(/animation-duration:\s*0\.01ms !important/);
    expect(block).toMatch(/animation-iteration-count:\s*1 !important/);
    expect(block).toMatch(/transition-duration:\s*0\.01ms !important/);
  });

  it("uses no stray durations or easings in components, only the shared ones", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (p.endsWith(".tsx")) files.push(p);
      }
    };
    walk(path.join(process.cwd(), "src"));
    for (const f of files) {
      const text = fs.readFileSync(f, "utf8");
      expect(text, f).not.toMatch(/\b(duration|ease)-(\d+|\[|linear|in|out|in-out)\b/);
    }
  });
});
