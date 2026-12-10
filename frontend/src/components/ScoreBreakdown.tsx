import Box from "@mui/material/Box";
import Table from "@mui/material/Table";
import TableBody from "@mui/material/TableBody";
import TableCell from "@mui/material/TableCell";
import TableRow from "@mui/material/TableRow";
import Typography from "@mui/material/Typography";
import { HOLD_THRESHOLD, MAX_SCORE, scoreParts, scoreTotal, verdict } from "../lib/scoring";

const COLORS = ["#1A73E8", "#B45309", "#B91C1C", "#15803D", "#6D28D9", "#0F766E"];

/** How the score is built from the reason codes, and where the hold line sits. */
export default function ScoreBreakdown({ codes, score }: { codes: string[]; score: number }) {
  const parts = scoreParts(codes);
  const total = scoreTotal(parts);
  const matches = Math.abs(total - score) < 0.01;
  return (
    <section className="card" aria-labelledby="score-title">
      <h3 id="score-title">How the score is built</h3>
      {parts.length === 0 ? (
        <p className="muted">No risk evidence was found, so the score is 0.</p>
      ) : (
        <>
          <Box role="img" aria-label={`Score ${total} of ${MAX_SCORE}. Hold line at ${HOLD_THRESHOLD}.`}
            sx={{ position: "relative", display: "flex", height: 22, borderRadius: 999, overflow: "hidden", bgcolor: "action.hover", my: 2 }}>
            {parts.map((p, i) => (
              <Box key={p.code} sx={{ width: `${(p.points / MAX_SCORE) * 100}%`, bgcolor: COLORS[i % COLORS.length] }} />
            ))}
            <Box sx={{ position: "absolute", left: `${HOLD_THRESHOLD}%`, top: 0, bottom: 0, width: 2, bgcolor: "text.primary" }} />
          </Box>
          <Typography variant="caption" color="text.secondary">The dark line is the hold threshold ({HOLD_THRESHOLD}).</Typography>
          <Table size="small" aria-label="Score parts">
            <TableBody>
              {parts.map((p, i) => (
                <TableRow key={p.code}>
                  <TableCell sx={{ width: 16, p: 0 }}><span style={{ display: "block", width: 12, height: 12, borderRadius: 3, background: COLORS[i % COLORS.length] }} /></TableCell>
                  <TableCell><strong>{p.code}</strong><br /><span className="muted small">{p.label}</span></TableCell>
                  <TableCell align="right">+{p.points}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell />
                <TableCell><strong>Total (capped at {MAX_SCORE})</strong></TableCell>
                <TableCell align="right"><strong>{total}</strong></TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </>
      )}
      <p className="small muted" style={{ marginBottom: 0 }}>
        {verdict(total) === "HOLD"
          ? `At or above ${HOLD_THRESHOLD}: the payment is held for a human.`
          : `Below ${HOLD_THRESHOLD}: the payment clears automatically. A higher score needs more evidence.`}
        {!matches && " (The server score differs from this table, so the server value is the one that counts.)"}
      </p>
    </section>
  );
}
