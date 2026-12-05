export type Tone = "red" | "green" | "orange" | "grey";

const LABELS: Record<string, { text: string; tone: Tone }> = {
  HELD: { text: "Held", tone: "red" },
  AUTO_CLEARED: { text: "Auto-cleared", tone: "green" },
  RELEASED: { text: "Released", tone: "green" },
  REJECTED: { text: "Rejected", tone: "orange" },
};

/** The colour is never the only signal: the text says the status too. */
export default function StatusBadge({ status }: { status: string | null }) {
  const known = status ? LABELS[status] : undefined;
  const tone: Tone = known?.tone ?? "grey";
  const text = known?.text ?? status ?? "Unknown";
  return <span className={`badge badge-${tone}`} data-tone={tone}>{text}</span>;
}