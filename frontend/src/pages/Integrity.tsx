import ChainVerifier from "../components/ChainVerifier";
import HashChainDemo from "../components/HashChainDemo";
import { api } from "../api/client";

export default function Integrity() {
  return (
    <div>
      <p className="muted">
        Every decision and every release or reject is written to a hash chain: each record stores the hash of the one
        before it, so changing an old record breaks every record after it. These checks re-compute the chains from the stored data.
      </p>
      <ChainVerifier title="Decision log" text="Checks the chain of screening decisions (what was decided, and why)." run={() => api.verify()} />
      <ChainVerifier title="Audit trail" text="Checks the chain of review events (who released or rejected which payment)." run={() => api.auditVerify()} />
      <HashChainDemo />
    </div>
  );
}
