import { CARD_KEYS, STAGE_HEIGHT, type Scene } from "./scenes";

const SCALE = 0.25;

/** A small still picture of one tutorial step, drawn with plain boxes and no text, for the format picker. */
export function MiniScene({ scene }: { scene: Scene }) {
  return (
    <div className="fmt-mini" style={{ height: STAGE_HEIGHT * SCALE }} aria-hidden="true">
      {scene.labels.map((l, i) => {
        if (l.kind === "plain" || l.kind === "cat" || l.kind === "open" || l.kind === "pill") return null;
        const cls = l.kind === "res" ? "fmt-mini-hot" : l.kind === "box" ? "fmt-mini-area" : l.kind === "busy" ? "fmt-mini-busy" : "fmt-mini-line";
        const h = l.kind === "res" ? 18 : l.kind === "now" || l.kind === "bar" ? 1.5 : (l.h ?? 40) * SCALE;
        return <div key={`l${i}`} className={cls} style={{ left: `${l.x * 100}%`, top: l.y * SCALE, width: `${l.w * 100}%`, height: h }} />;
      })}
      {CARD_KEYS.map((k) => {
        const p = scene.cards[k];
        if (!p || p.c?.includes("gone")) return null;
        const cls = p.c?.includes("hot") ? "fmt-mini-hot" : p.c?.includes("done") ? "fmt-mini-done" : p.c?.includes("dim") ? "fmt-mini-dim" : "";
        return <div key={k} className={cls} style={{ left: `${p.x * 100}%`, top: p.y * SCALE, width: `${p.w * 100}%`, height: Math.max(3, p.h * SCALE - 1) }} />;
      })}
    </div>
  );
}
