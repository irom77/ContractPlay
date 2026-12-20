// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FeedbackDiagnostics } from "./diagnostics.js";
import { FeedbackDialog } from "./FeedbackDialog.js";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const diagnostics: FeedbackDiagnostics = {
  appVersion: "0.1.9", capturedAt: "2026-11-30T12:00:00.000Z", url: "https://contractplay.example/#/table/ABC234",
  userAgent: "Bridge browser", tableId: "ABC234", handNumber: 3, phase: "play", currentActor: "east"
};

describe("FeedbackDialog", () => {
  it("offers a category for bidding and play concerns", async () => {
    render(<FeedbackDialog baseUrl="https://contractplay.example" diagnostics={diagnostics} onClose={() => {}} />);
    await userEvent.selectOptions(screen.getByLabelText("Feedback type"), "bridge_issue");
    expect((screen.getByLabelText("Feedback type") as HTMLSelectElement).value).toBe("bridge_issue");
  });

  it("requires a title and description", async () => {
    render(<FeedbackDialog baseUrl="https://contractplay.example" diagnostics={diagnostics} onClose={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(screen.getByRole("alert").textContent).toContain("title and description");
  });

  it("previews and lets the player remove the captured screenshot", async () => {
    render(<FeedbackDialog baseUrl="https://contractplay.example" diagnostics={diagnostics}
      screenshot="data:image/jpeg;base64,Zm9v" onClose={() => {}} />);
    expect(screen.getByRole("img", { name: "Screenshot attached" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Remove screenshot" }));
    expect(screen.queryByRole("img", { name: "Screenshot attached" })).toBeNull();
    expect(screen.getByText("No screenshot attached." )).toBeTruthy();
  });

  it("submits the selected category, screenshot, message, and diagnostics", async () => {
    const fetch = vi.fn(async () => Response.json({ id: "report-1" }, { status: 201 }));
    vi.stubGlobal("fetch", fetch);
    render(<FeedbackDialog baseUrl="https://contractplay.example" diagnostics={diagnostics}
      screenshot="data:image/jpeg;base64,Zm9v" onClose={() => {}} />);
    await userEvent.selectOptions(screen.getByLabelText("Feedback type"), "enhancement");
    await userEvent.type(screen.getByLabelText("Email for follow-up (optional)"), "ann@example.com");
    await userEvent.type(screen.getByLabelText("Title"), "Add a score summary");
    await userEvent.type(screen.getByLabelText("What happened or what would you like?"), "Show the result in the table.");
    await userEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(fetch).toHaveBeenCalledWith("https://contractplay.example/api/feedback", expect.objectContaining({
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "enhancement", contactEmail: "ann@example.com", title: "Add a score summary", description: "Show the result in the table.",
        screenshot: "data:image/jpeg;base64,Zm9v", diagnostics })
    }));
    expect((await screen.findByRole("status")).textContent).toContain("Thanks for your feedback.");
  });

  it("keeps the text when submission fails and tells the player what is shared", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 503 })));
    render(<FeedbackDialog baseUrl="https://contractplay.example" diagnostics={diagnostics} onClose={() => {}} />);
    expect(screen.getByText(/shares your message, screenshot and available game details/i)).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Title"), "It stopped");
    await userEvent.type(screen.getByLabelText("What happened or what would you like?"), "The call did not appear.");
    await userEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't send your feedback");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("It stopped");
    expect((screen.getByLabelText("What happened or what would you like?") as HTMLTextAreaElement).value).toBe("The call did not appear.");
  });

  it("explains the hourly limit instead of blaming the connection", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 429 })));
    render(<FeedbackDialog baseUrl="https://contractplay.example" diagnostics={diagnostics} onClose={() => {}} />);
    await userEvent.type(screen.getByLabelText("Title"), "Another idea");
    await userEvent.type(screen.getByLabelText("What happened or what would you like?"), "One more report.");
    await userEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    const alert = (await screen.findByRole("alert")).textContent ?? "";
    expect(alert).toContain("You've sent a lot of feedback in the last hour");
    expect(alert).not.toContain("connection");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Another idea");
  });
});
