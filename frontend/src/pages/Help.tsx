import { DETECTORS } from "../lib/scenarios";
import { HOLD_THRESHOLD, POINTS } from "../lib/scoring";

export default function Help() {
  return (
    <div>
      <section className="card"><h2 className="h2s">How a payment is decided</h2>
        <ol className="steps">
          <li><strong>Collect.</strong> PayPal sandbox events, bank messages and ledger entries are joined into one payment by their ids.</li>
          <li><strong>Walk the graph.</strong> From payer and payee we look for a link of up to 3 hops to a sanctioned entity (shared phone, shared address, ownership).</li>
          <li><strong>Check names.</strong> A near name match is only confirmed if birth year, country and other details agree.</li>
          <li><strong>Score.</strong> Evidence adds points (below). {HOLD_THRESHOLD} or more means HOLD. A hold is a recommendation: an analyst decides.</li>
        </ol>
        <ul className="list">{Object.entries(POINTS).map(([c, p]) => <li key={c}><strong>{c}</strong> (+{p.points}): {p.label}</li>)}</ul>
        <p className="small muted">These are starting values and are tuned on the synthetic data.</p>
      </section>
      <section className="card"><h2 className="h2s">What the detectors check</h2>
        <ul className="list">{DETECTORS.map((d) => <li key={d.kind}><strong>{d.kind}</strong>: {d.text}</li>)}</ul>
      </section>
      <section className="card"><h2 className="h2s">Glossary</h2>
        <dl>
          <dt>UETR</dt><dd>Unique end-to-end transaction reference: the id that follows a payment through every bank.</dd>
          <dt>Hold</dt><dd>The payment waits for a human before it is released or rejected.</dd>
          <dt>Hop</dt><dd>One link in the graph, for example "shares a phone with".</dd>
          <dt>Hash chain</dt><dd>Records that each store the hash of the one before, so a change anywhere is detectable.</dd>
        </dl>
      </section>
      <section className="card"><h2 className="h2s">Read the graph yourself</h2>
        <p>The graph can be read through a read-only MCP server or exported to a local Neo4j copy (<code>scripts/export_to_neo4j.py</code>).
          The export is a <strong>copy</strong>: it is not live and it is not the source of truth. See <code>docs/mcp.md</code>.</p>
      </section>
      <section className="card"><h2 className="h2s">About</h2>
        <p>All data is synthetic. PayPal is sandbox only. The layout takes design inspiration from Material Dashboard React (MIT licence, Creative Tim); no template code or external fonts are shipped.</p>
      </section>
    </div>
  );
}
