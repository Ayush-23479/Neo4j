import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import { useState } from "react";
import { SAMPLE, buildChain, firstBroken, tamper, type Block } from "../lib/chainDemo";

/** A model of tamper detection. Synthetic blocks in this page only: nothing is read or written on the server. */
export default function HashChainDemo() {
  const [blocks, setBlocks] = useState<Block[]>(() => buildChain(SAMPLE));
  const bad = firstBroken(blocks);
  return (
    <section className="card" aria-labelledby="demo-title">
      <h3 id="demo-title">See how tampering is caught</h3>
      <p className="muted">Each block stores the hash of the one before it. Change block 3 and every block from there on stops checking out.</p>
      <Box sx={{ display: "flex", gap: 1.5, overflowX: "auto", pb: 1 }} role="list" aria-label="Sample hash chain">
        {blocks.map((b) => {
          const red = bad !== -1 && b.index >= bad;
          return (
            <Box key={b.index} role="listitem"
              sx={{ minWidth: 150, p: 1.5, borderRadius: 3, border: 2, borderColor: red ? "error.main" : "success.main", bgcolor: red ? "rgba(185,28,28,.07)" : "rgba(21,128,61,.07)" }}>
              <strong>Block {b.index + 1}</strong>
              <div className="small">{b.data}</div>
              <div className="mono small muted">prev {b.prev}</div>
              <div className="mono small muted">hash {b.hash}</div>
              <div className="small" style={{ fontWeight: 700, color: red ? "#B91C1C" : "#15803D" }}>{red ? "Does not verify" : "Verifies"}</div>
            </Box>
          );
        })}
      </Box>
      <div className="row" style={{ marginTop: 8 }}>
        <Button variant="outlined" color="error" onClick={() => setBlocks((bs) => tamper(bs, 2))} disabled={bad !== -1}>Edit block 3</Button>
        <Button variant="outlined" color="inherit" onClick={() => setBlocks(buildChain(SAMPLE))}>Reset</Button>
      </div>
      <p aria-live="polite" className="small">{bad === -1 ? "All blocks verify." : `The chain breaks at block ${bad + 1}.`}</p>
      <p className="small muted">This is a model of how tampering is detected. The real chain is verified above.</p>
    </section>
  );
}
