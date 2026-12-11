import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import App from "../App";
import { SessionProvider, useSession } from "../session";
import { ToastProvider } from "../toast";
import type { QueueItem, Role } from "../types";
import { checkBody } from "./Ingest";
import { viewItems } from "./Queue";

function SignInAs({ role }: { role: Role }) {
  const { signIn } = useSession();
  useEffect(() => { signIn(role, 900, "tester"); }, [role, signIn]);
  return null;
}

function renderApp(path: string, role?: Role) {
  return render(
    <ToastProvider>
      <SessionProvider>
        {role && <SignInAs role={role} />}
        <MemoryRouter initialEntries={[path]}><App /></MemoryRouter>
      </SessionProvider>
    </ToastProvider>,
  );
}

describe("route guards", () => {
  it("sends a signed-out visitor from /app to the sign-in page", async () => {
    renderApp("/app");
    expect(await screen.findByRole("heading", { name: /log in to glassrail/i })).toBeInTheDocument();
  });

  it("shows the landing page with Log in and Sign up", () => {
    renderApp("/");
    expect(screen.getAllByRole("link", { name: /log in/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: /sign up/i }).length).toBeGreaterThan(0);
  });

  it("shows a viewer the read-only notice and no ingest link", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "ok", graph: "ok", held: 0, autoCleared: 0, released: 0, rejected: 0, pending: 0, total: 0 }), { status: 200 })));
    renderApp("/app", "viewer");
    expect(await screen.findByText(/read-only account/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /sandbox ingest/i })).toBeNull();
    vi.unstubAllGlobals();
  });

  it("keeps a viewer out of /app/ingest", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "ok", graph: "ok", held: 0, autoCleared: 0, released: 0, rejected: 0, pending: 0, total: 0 }), { status: 200 })));
    renderApp("/app/ingest", "viewer");
    await waitFor(() => expect(screen.queryByRole("heading", { name: /sandbox ingest/i })).toBeNull());
    expect(await screen.findByText(/held payments/i)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("shows an analyst the ingest link", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ status: "ok", graph: "ok", held: 1, autoCleared: 0, released: 0, rejected: 0, pending: 0, total: 1 }), { status: 200 })));
    renderApp("/app", "analyst");
    expect((await screen.findAllByRole("link", { name: /sandbox ingest/i })).length).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  it("answers an unknown address with a not-found page", () => {
    renderApp("/nope");
    expect(screen.getByRole("heading", { name: /page not found/i })).toBeInTheDocument();
  });
});

describe("sign-in form", () => {
  it("shows the server's error and signs nobody in", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ message: "Wrong username or password." }), { status: 401 })));
    renderApp("/signin");
    await userEvent.type(screen.getByLabelText(/username/i), "analyst");
    await userEvent.type(screen.getByLabelText(/password/i), "bad");
    await userEvent.click(screen.getByRole("button", { name: /^log in$/i }));
    expect(await screen.findByText(/wrong username or password/i)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("queue view", () => {
  const items: QueueItem[] = [
    { uetr: "aaa", amount: "100.00", currency: "USD", createdAt: "2026-11-20T10:00:00Z", explanation: "phone link" },
    { uetr: "bbb", amount: "900.00", currency: "EUR", createdAt: "2026-11-21T10:00:00Z", explanation: "address link" },
  ];
  it("filters by currency and text", () => {
    expect(viewItems(items, "EUR", "", "createdAt", "desc").map((i) => i.uetr)).toEqual(["bbb"]);
    expect(viewItems(items, "", "PHONE", "createdAt", "desc").map((i) => i.uetr)).toEqual(["aaa"]);
  });
  it("sorts by amount and by date", () => {
    expect(viewItems(items, "", "", "amount", "desc").map((i) => i.uetr)).toEqual(["bbb", "aaa"]);
    expect(viewItems(items, "", "", "createdAt", "asc").map((i) => i.uetr)).toEqual(["aaa", "bbb"]);
  });
});

describe("ingest checks", () => {
  const json = { id: "payment" as const, label: "x", max: 100, example: "" };
  it("refuses empty, invalid and oversized bodies", () => {
    expect(checkBody(json, "  ")).not.toBeNull();
    expect(checkBody(json, "{nope")).not.toBeNull();
    expect(checkBody(json, JSON.stringify({ a: "x".repeat(200) }))).not.toBeNull();
    expect(checkBody(json, '{"a":1}')).toBeNull();
  });
  it("wants XML for the XML tab", () => {
    const xml = { id: "bank-message-xml" as const, label: "x", max: 1000, example: "" };
    expect(checkBody(xml, '{"a":1}')).not.toBeNull();
    expect(checkBody(xml, "<Document/>")).toBeNull();
  });
});

describe("graph explorer page", () => {
  async function stubGraph() {
    const { mockApi } = await import("../api/mock");
    const graph = await mockApi.neighborhood("P-HA-001", 3);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(
      String(url).includes("/graph/neighborhood") ? graph
        : { status: "ok", graph: "ok", held: 0, autoCleared: 0, released: 0, rejected: 0, pending: 0, total: 0 },
    ), { status: 200 })));
  }

  it("opens from the menu, shows an empty state, then lists the connections as text", async () => {
    await stubGraph();
    renderApp("/app", "viewer");
    await userEvent.click((await screen.findAllByRole("link", { name: /^graph$/i }))[0]);
    expect(await screen.findByRole("heading", { name: /see how parties are connected/i })).toBeInTheDocument();
    expect(screen.getByText(/pick an example above/i)).toBeInTheDocument();
    await userEvent.click(screen.getByText(/hidden address link/i));
    const list = await screen.findByRole("list", { name: /connections/i }, { timeout: 4000 });
    expect(list.textContent).toMatch(/Northwind Export/);
    expect(list.textContent).toMatch(/on a path to a sanctioned entity/i);
    vi.unstubAllGlobals();
  });

  it("filters the list when a link type is switched off", async () => {
    await stubGraph();
    renderApp("/app", "analyst");
    await userEvent.click((await screen.findAllByRole("link", { name: /^graph$/i }))[0]);
    await userEvent.click(await screen.findByText(/hidden address link/i));
    const box = await screen.findByRole("checkbox", { name: /ownership/i }, { timeout: 4000 });
    await userEvent.click(box);
    await waitFor(() => {
      const list = screen.getByRole("list", { name: /connections/i });
      expect(list.textContent).not.toMatch(/Northwind Export/);
    });
    vi.unstubAllGlobals();
  });

  it("shows the server's error for an unknown id", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).includes("/graph/")
      ? new Response(JSON.stringify({ message: "No such party or payment." }), { status: 404 })
      : new Response(JSON.stringify({ status: "ok", graph: "ok", held: 0, autoCleared: 0, released: 0, rejected: 0, pending: 0, total: 0 }), { status: 200 })));
    renderApp("/app", "viewer");
    await userEvent.click((await screen.findAllByRole("link", { name: /^graph$/i }))[0]);
    await userEvent.type(await screen.findByLabelText(/party id or payment id/i), "NOPE-1");
    await userEvent.click(screen.getByRole("button", { name: /explore/i }));
    expect(await screen.findByText(/no such party or payment/i)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
