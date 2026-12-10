import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router-dom";

export function KpiCard({ label, value, tone, to }: { label: string; value: number | string; tone?: string; to?: string }) {
  const body = (
    <div style={{ padding: 16 }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="h4" component="p" sx={{ fontWeight: 800, color: tone }}>{value}</Typography>
    </div>
  );
  return (
    <Card sx={{ flex: "1 1 160px" }}>
      {to ? <CardActionArea component={RouterLink} to={to}>{body}</CardActionArea> : body}
    </Card>
  );
}

export function QuickTile({ label, to, icon }: { label: string; to: string; icon: ReactIcon }) {
  return (
    <CardActionArea component={RouterLink} to={to}
      sx={{ width: 132, textAlign: "center", p: 1.5, borderRadius: 3 }}>
      <div style={{ width: 52, height: 52, margin: "0 auto 8px", borderRadius: "50%", background: "rgba(26,115,232,.1)", display: "grid", placeItems: "center" }}>
        {icon}
      </div>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>{label}</Typography>
    </CardActionArea>
  );
}

type ReactIcon = React.ReactNode;
