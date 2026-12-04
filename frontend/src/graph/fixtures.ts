import type { PathView } from "../types";

// A 3-hop path: payee -> Phone -> Company A -> Address -> Sanctioned Co. Test data only.
export const threeHop: PathView = {
  hops: 3,
  sanctionedName: "Sanctioned Co",
  nodes: [
    { id: "n1", label: "Payee", kind: "Person", partyId: "P-1" },
    { id: "n2", label: "Phone ***42", kind: "Phone", partyId: null },
    { id: "n3", label: "Company A", kind: "Company", partyId: "C-1" },
    { id: "n4", label: "Address (hidden)", kind: "Address", partyId: null },
    { id: "n5", label: "Sanctioned Co", kind: "SanctionedEntity", partyId: null },
  ],
  links: [
    { source: "n1", target: "n2", type: "SHARES_PHONE" },
    { source: "n2", target: "n3", type: "SHARES_PHONE" },
    { source: "n3", target: "n4", type: "REGISTERED_AT" },
    { source: "n4", target: "n5", type: "REGISTERED_AT" },
  ],
};