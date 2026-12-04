import { LINK_NAMES } from "../graph/names";
import type { PathView } from "../types";

interface Props {
  path: PathView;
  onSelect?: (node: PathView["nodes"][number]) => void;
}

/** The accessible version of the evidence path: nodes in order, with the link between them. */
export default function PathList({ path, onSelect }: Props) {
  return (
    <ol className="steps" aria-label="Evidence path, step by step">
      {path.nodes.map((n, i) => (
        <li key={`${n.id}-${i}`}>
          {onSelect ? (
            <button type="button" className="link" onClick={() => onSelect(n)}>{n.label}</button>
          ) : (
            <strong>{n.label}</strong>
          )}
          <span className="muted"> ({n.kind})</span>
          {i < path.links.length && (
            <span className="via"> via {LINK_NAMES[path.links[i].type] ?? path.links[i].type}</span>
          )}
        </li>
      ))}
    </ol>
  );
}