// Shared Cytoscape styles. The path graph keeps exactly the look it had; the explorer adds a few rules.
import type { StylesheetJson } from "cytoscape";

export const PATH_STYLE: StylesheetJson = [
  { selector: "node", style: { label: "data(label)", "font-size": 12, "text-wrap": "wrap", "text-max-width": "100px", "background-color": "#64748b", color: "#0f172a", "text-valign": "bottom", "text-margin-y": 6, width: 26, height: 26 } },
  { selector: 'node[kind = "SanctionedEntity"]', style: { "background-color": "#b91c1c", width: 34, height: 34 } },
  { selector: 'node[kind = "Person"]', style: { "background-color": "#4338ca" } },
  { selector: 'node[kind = "Company"]', style: { "background-color": "#0f766e" } },
  { selector: "edge", style: { width: 3, "line-color": "#dc2626", "curve-style": "bezier", label: "data(label)", "font-size": 10, color: "#7f1d1d", "text-background-color": "#ffffff", "text-background-opacity": 0.9, "text-background-padding": "2px" } },
  { selector: ":selected", style: { "border-width": 3, "border-color": "#111827" } },
];

// Explorer: same node colours, but only links on a path to a sanctioned entity are red.
export const EXPLORER_STYLE: StylesheetJson = [
  ...PATH_STYLE.slice(0, 4),
  { selector: 'node[kind = "BankAccount"]', style: { "background-color": "#b45309" } },
  { selector: "node[?isRoot]", style: { "border-width": 4, "border-color": "#1a73e8", width: 32, height: 32 } },
  { selector: "edge", style: { width: 2, "line-color": "#94a3b8", "curve-style": "bezier", label: "data(label)", "font-size": 10, color: "#475569", "text-background-color": "#ffffff", "text-background-opacity": 0.9, "text-background-padding": "2px" } },
  { selector: "edge[?red]", style: { width: 4, "line-color": "#dc2626", color: "#7f1d1d" } },
  { selector: ".faded", style: { opacity: 0.18 } },
  { selector: ":selected", style: { "border-width": 3, "border-color": "#111827" } },
];

export const LEGEND: { label: string; color: string }[] = [
  { label: "Person", color: "#4338ca" },
  { label: "Company", color: "#0f766e" },
  { label: "Address or phone", color: "#64748b" },
  { label: "Bank account", color: "#b45309" },
  { label: "Sanctioned entity", color: "#b91c1c" },
];
