// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Admin } from "./Admin.js";
import { CallsAdmin, CallsBanner, type CallsStatus } from "./CallsAdmin.js";
import { FeedbackAdmin } from "./FeedbackAdmin.js";
import type { AdminAccounts, PlayersAdminApi } from "./PlayersAdmin.js";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); history.replaceState(null, "", "/admin"); });

const accounts: AdminAccounts = { users: [], blocked: [], signups: [{ email: "a@example.com", displayName: "A", requestedAt: 1 }, { email: "b@example.com", displayName: "B", requestedAt: 2 }] };
const players: PlayersAdminApi = { load: async () => accounts, setAdmin: async () => {}, approve: async () => ({ emailed: true }), deny: async () => ({ emailed: true }), block: async () => {}, unblock: async () => {} };

const callsStatus: CallsStatus = { month: "2026-12", limitGb: 1000, standingLimitGb: 1000, raisedGb: null, paused: false, usedBytes: 12e9, forecastBytes: 20e9,
  measuredAt: 1, checkedAt: 1, level: 0, calls: 1, people: 2, configured: true, adminsOnly: false, measuring: "ok" };

function stubService() {
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const path = input.toString();
    if (path.endsWith("/api/admin/tables")) return Response.json({ tables: [] });
    if (path.endsWith("/api/admin/calls")) return Response.json(callsStatus);
    if (path.includes("/profiles")) return Response.json({ profiles: [] });
    if (path.includes("/cohorts")) return Response.json({ cohorts: [] });
    if (path.includes("/jobs")) return Response.json({ jobs: [] });
    return Response.json({ imports: [] });
  }));
}

describe("Admin", () => {
  it("shows one box at a time, chosen with tabs that the address remembers", async () => {
    stubService();
    history.replaceState(null, "", "/admin#jobs");
    render(<Admin baseUrl="https://x.test" players={players} />);
    const tabs = within(screen.getByRole("tablist", { name: "Admin sections" }));
    expect(tabs.getAllByRole("tab").map((tab) => tab.firstChild?.textContent)).toEqual(["Players", "Online tables", "Feedback", "Calls", "Profiles", "Cohorts", "Jobs"]);
    expect(tabs.getByRole("tab", { name: "Jobs" }).getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByRole("region", { name: "Benchmark jobs" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Players" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Online tables" })).toBeNull();
    // New players waiting show as a count on the Players tab from any tab.
    expect(await tabs.findByLabelText("2 waiting")).toBeTruthy();
    const user = userEvent.setup();
    await user.click(tabs.getByRole("tab", { name: /^Players/ }));
    expect(screen.getByRole("region", { name: "Players" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Benchmark jobs" })).toBeNull();
    expect(location.hash).toBe("#players");
    await user.click(tabs.getByRole("tab", { name: "Online tables" }));
    expect(await screen.findByText("There are no open tables.")).toBeTruthy();
    expect(location.hash).toBe("#tables");
  });

  it("loads feedback details and screenshot, and deletes a report", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const report = { id, kind: "bug", title: "Cards are missing", description: "North's card disappeared.", contactEmail: "ann@example.com", screenshot: "data:image/jpeg;base64,AAAA", diagnostics: { tableId: "table-1", currentTrick: [] }, createdAt: 1764000000000 };
    const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const path = input.toString();
      if (path.endsWith("/api/admin/tables")) return Response.json({ tables: [] });
      if (path.endsWith("/api/admin/calls")) return Response.json(callsStatus);
    if (path.endsWith("/api/admin/calls")) return Response.json(callsStatus);
      if (path.endsWith("/api/admin/feedback") && init?.method !== "DELETE") return Response.json({ reports: [{ id, kind: "bug", title: report.title, createdAt: report.createdAt }] });
      if (path.endsWith(`/api/admin/feedback/${id}`) && init?.method === "DELETE") return new Response(null, { status: 204 });
      if (path.endsWith(`/api/admin/feedback/${id}`)) return Response.json(report);
      if (path.includes("/profiles")) return Response.json({ profiles: [] });
      if (path.includes("/cohorts")) return Response.json({ cohorts: [] });
      if (path.includes("/jobs")) return Response.json({ jobs: [] });
      return Response.json({ imports: [] });
    });
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("confirm", vi.fn(() => true));
    history.replaceState(null, "", "/admin#feedback");
    render(<Admin baseUrl="https://x.test" players={players} />);
    expect(await screen.findByText("Cards are missing")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Cards are missing/ }));
    expect(await screen.findByText("North's card disappeared.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ann@example.com" }).getAttribute("href")).toBe("mailto:ann@example.com");
    expect(screen.getByRole("img", { name: "Screenshot attached to feedback" })).toBeTruthy();
    expect(screen.getByText(/table-1/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Delete report" }));
    expect(await screen.findByText("No feedback yet.")).toBeTruthy();
  });

  it("cancels edits, keeps failed drafts and updates both inbox and details on retry", async () => {
    const report = { id: "1", title: "Typo", description: "Details", createdAt: 1, kind: "bug" };
    const edits = { title: "Correction", description: "Details corrected" };
    let attempts = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        expect(JSON.parse(String(init.body))).toEqual(edits);
        return ++attempts === 1 ? new Response(null, { status: 500 }) : Response.json(edits);
      }
      return Response.json(input.toString().endsWith("/1") ? report : { reports: [report] });
    }));
    render(<FeedbackAdmin baseUrl="" onDenied={() => {}} />);
    await userEvent.click(await screen.findByText("Typo"));
    await userEvent.click(await screen.findByText("Edit report"));
    await userEvent.clear(screen.getByLabelText("Title"));
    await userEvent.click(screen.getByText("Cancel"));
    await userEvent.click(screen.getByText("Edit report"));
    expect(screen.getByDisplayValue("Typo")).toBeTruthy();
    await userEvent.clear(screen.getByLabelText("Title"));
    await userEvent.type(screen.getByLabelText("Title"), edits.title);
    await userEvent.type(screen.getByLabelText("Description"), " corrected");
    await userEvent.click(screen.getByText("Save changes"));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByDisplayValue(edits.description)).toBeTruthy();
    await userEvent.click(screen.getByText("Save changes"));
    expect(await screen.findByText(edits.description)).toBeTruthy();
    expect(screen.getAllByText(edits.title)).toHaveLength(2);
  });

  it("labels bridge decision reports as bidding or play issues", async () => {
    const id = "10000000-0000-4000-8000-000000000002";
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const path = input.toString();
      if (path.endsWith("/api/admin/feedback")) return Response.json({ reports: [{ id, kind: "bridge_issue", title: "Lead choice", createdAt: 1764000000000 }] });
      if (path.endsWith(`/api/admin/feedback/${id}`)) return Response.json({ id, kind: "bridge_issue", title: "Lead choice", description: "Why the club queen?", screenshot: null, diagnostics: {}, createdAt: 1764000000000 });
      return Response.json({ imports: [] });
    }));
    render(<FeedbackAdmin baseUrl="https://x.test" onDenied={() => {}} />);
    expect(await screen.findByText("Bidding or play issue")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Lead choice/ }));
    expect(await screen.findByText("Why the club queen?")).toBeTruthy();
    expect(screen.getAllByText("Bidding or play issue").length).toBe(2);
  });

  it("shows the existing admin denial screen when the inbox is forbidden", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => input.toString().endsWith("/api/admin/feedback")
      ? new Response(null, { status: 403 }) : Response.json({ tables: [] })));
    history.replaceState(null, "", "/admin#feedback");
    render(<Admin baseUrl="https://x.test" players={players} />);
    expect(await screen.findByText("Your account isn't an admin. Ask an admin to give you admin rights.")).toBeTruthy();
  });
});

describe("Calls admin", () => {
  const show = (change: Partial<CallsStatus> = {}) => {
    const request = vi.fn(async () => {});
    render(<><CallsBanner status={{ ...callsStatus, ...change }} /><CallsAdmin status={{ ...callsStatus, ...change }} error={undefined} busy={false} request={request} /></>);
    return request;
  };

  it("shows usage, and warns only from 70%", () => {
    show();
    expect(screen.getByText("12 GB of 1,000 GB")).toBeTruthy();
    expect(screen.getByText("2 at 1 table")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    cleanup();
    show({ level: 90 });
    expect(screen.getByRole("alert").textContent).toContain("90% of the monthly limit");
    cleanup();
    show({ measuring: "stale" });
    expect(screen.getByRole("alert").textContent).toContain("Cloudflare’s usage count");
    expect(screen.getByText(/our own estimate is used/)).toBeTruthy();
  });

  it("asks before pausing, and states the possible charge before raising the limit", async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal("confirm", confirm);
    const request = show(), user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Pause all calls" }));
    await user.type(screen.getByLabelText(/Raise it for this month/), "1500");
    await user.click(screen.getByRole("button", { name: "Raise this month" }));
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining("up to $25.00"));
    expect(request).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: "Raise this month" }));
    expect(request).toHaveBeenLastCalledWith({ raisedGb: 1500 });
    await user.type(screen.getByLabelText(/Monthly limit/), "2000");
    expect((screen.getByRole("button", { name: "Set limit" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
