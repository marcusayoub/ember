/** Renders a search excerpt, turning the match markers into highlighted text. Never adds an ellipsis. */
export function Excerpt({ text }: { text: string }) {
  const parts = text.split(/(\u0001[^\u0002]*\u0002)/g).filter(Boolean);
  return (
    <p className="clip-fade text-small text-muted">
      {parts.map((p, i) =>
        p.startsWith("\u0001") ? (
          <mark key={i} className="bg-transparent font-semibold text-text">
            {p.slice(1, -1)}
          </mark>
        ) : (
          <span key={i}>{p.replace(/[\u0001\u0002]/g, "")}</span>
        ),
      )}
    </p>
  );
}
