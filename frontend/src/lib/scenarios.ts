// The planted demo cases (see docs/planted-cases.md and data/seed/expected.json). Synthetic data only.
export interface Scenario {
  id: string;
  title: string;
  story: string;
  uetr: string;
  expected: "HELD" | "AUTO_CLEARED";
  hops: number | null;
  findings: string[];
  signal?: string;
}

export const SCENARIOS: Scenario[] = [
  { id: "HIDDEN_ADDRESS", title: "Hidden address link", expected: "HELD", hops: 3, findings: [],
    uetr: "c60fb252-4df7-42ae-a267-e12b65e5f13f",
    story: "A clean-looking payer owns a company registered at an address shared with a sanctioned company. Three hops, no name match." },
  { id: "HIDDEN_PHONE", title: "Hidden phone link", expected: "HELD", hops: 3, findings: [],
    uetr: "4b5f174b-6c26-4b56-aa9e-dda7761ad914",
    story: "The payer shares a phone number with a director of a sanctioned company." },
  { id: "FALSE_ALARM", title: "False alarm (near name)", expected: "AUTO_CLEARED", hops: 0, findings: [],
    uetr: "4a8abb17-309a-483a-8c9e-a060f66c7331",
    story: "A common name matches a watchlist entry, but birth year, country, address and history all differ. Cleared." },
  { id: "MULE_RING", title: "Mule ring signal", expected: "AUTO_CLEARED", hops: null, findings: [], signal: "MULE_RING",
    uetr: "84581f73-b0a0-41cd-8df6-c527eb45bc38",
    story: "Six different senders pay one receiver inside 24 hours. The signal adds to the score but does not hold by itself." },
  { id: "STUCK", title: "Stuck payment", expected: "AUTO_CLEARED", hops: null, findings: ["STUCK"],
    uetr: "74661e6f-e1ee-41f1-b3b1-d0dce552d0a8",
    story: "The instruction was sent, no status reply came back and nothing was booked." },
  { id: "MISSING_LEG", title: "Missing ledger leg", expected: "AUTO_CLEARED", hops: null, findings: ["MISSING_LEG"],
    uetr: "a6091ad0-b114-44aa-92f6-9081400564b8",
    story: "The debit was booked but the matching credit is missing." },
  { id: "DUPLICATE", title: "Duplicate delivery", expected: "AUTO_CLEARED", hops: null, findings: ["DUPLICATE"],
    uetr: "bbb71494-b7e7-47d4-a9fb-832ccbe68571",
    story: "The same credit ledger entry was delivered twice." },
  { id: "AMOUNT_MISMATCH", title: "Amount mismatch", expected: "AUTO_CLEARED", hops: null, findings: ["AMOUNT_MISMATCH"],
    uetr: "730bc657-b4cb-4613-9d39-e9c217584f23",
    story: "Sent minus received is 25.00 more than the declared fee." },
  { id: "OUT_OF_ORDER", title: "Out-of-order messages", expected: "AUTO_CLEARED", hops: null, findings: [],
    uetr: "b5103e9c-8618-440d-95d6-a6585ce9dbbc",
    story: "The status message (pacs.002) arrives before the instruction (pacs.008). The timeline still puts them in order." },
  { id: "CLEAN", title: "Clean payment", expected: "AUTO_CLEARED", hops: 0, findings: [],
    uetr: "82fc9294-f9a6-4522-8a83-5709ba146757",
    story: "A normal payment with a complete chain and no risk links." },
];

export const DETECTORS: { kind: string; text: string }[] = [
  { kind: "STUCK", text: "Instruction sent, but no status reply and nothing booked after the allowed time." },
  { kind: "MISSING_LEG", text: "One side of the ledger (debit or credit) is booked and the other is missing." },
  { kind: "DUPLICATE", text: "The same ledger entry was delivered more than once." },
  { kind: "AMOUNT_MISMATCH", text: "Sent minus received differs from the declared fee." },
];
