// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { benAvailable, benTransport, CustomEngineField } from "./benBots.js";

afterEach(cleanup);
const request = { endpoint: "play", params: { hand: "AKQ9.T98.765.432", ctx: "P-1S" } } as const;
const live = () => new AbortController().signal;

describe("BEN transport", () => {
  it("asks this site for one answer", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ card: "S3" }));
    expect(await benTransport({ baseUrl: "https://app.example", fetcher })(request, live())).toEqual({ card: "S3" });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe("https://app.example/api/bots/ben/play?hand=AKQ9.T98.765.432&ctx=P-1S");
    expect(init?.credentials).toBe("same-origin");
  });

  it("rests for a minute after two failures in a row", async () => {
    let now = 0, status = 502;
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({ bid: "P" }, { status }));
    const ask = benTransport({ baseUrl: "https://app.example", fetcher, now: () => now });
    const attempt = () => ask(request, live()).then(() => "answered", () => "failed");
    expect(await attempt()).toBe("failed");
    status = 200;
    expect(await attempt()).toBe("answered");
    status = 502;
    expect([await attempt(), await attempt()]).toEqual(["failed", "failed"]);
    expect(fetcher).toHaveBeenCalledTimes(4);
    status = 200;
    now = 59_999;
    expect(await attempt()).toBe("failed");
    expect(fetcher).toHaveBeenCalledTimes(4);
    now = 60_000;
    expect(await attempt()).toBe("answered");
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it("goes straight back to resting if the first try after a rest fails", async () => {
    let now = 0;
    const fetcher = vi.fn<typeof fetch>(async () => { throw new Error("offline"); });
    const ask = benTransport({ baseUrl: "https://app.example", fetcher, now: () => now });
    const attempt = () => ask(request, live()).catch(() => {});
    await attempt(); await attempt();
    now = 60_000;
    await attempt(); await attempt();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("counts a request that took too long as a failure", async () => {
    const fetcher = vi.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => { init!.signal!.addEventListener("abort", () => reject(new Error("aborted"))); }));
    const ask = benTransport({ baseUrl: "https://app.example", fetcher, now: () => 0 });
    for (let turn = 0; turn < 3; turn += 1) {
      const waiting = new AbortController();
      const answer = ask(request, waiting.signal).catch(() => "failed");
      waiting.abort(new DOMException("Too slow", "TimeoutError"));
      expect(await answer).toBe("failed");
    }
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("doesn't hold a dropped turn against BEN", async () => {
    const fetcher = vi.fn<typeof fetch>((_url, init) => new Promise((_resolve, reject) => { init!.signal!.addEventListener("abort", () => reject(new Error("aborted"))); }));
    const ask = benTransport({ baseUrl: "https://app.example", fetcher, now: () => 0 });
    for (let turn = 0; turn < 3; turn += 1) {
      const waiting = new AbortController();
      const answer = ask(request, waiting.signal).catch(() => "failed");
      waiting.abort();
      expect(await answer).toBe("failed");
    }
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("knows whether the site offers BEN", async () => {
    const answering = (body: unknown, status = 200) => benAvailable("https://app.example", async () => Response.json(body, { status }));
    expect(await answering({ available: true })).toBe(true);
    expect(await answering({ available: false })).toBe(false);
    expect(await answering({ error: "unauthenticated" }, 401)).toBe(false);
    expect(await benAvailable("https://app.example", async () => { throw new Error("offline"); })).toBe(false);
  });
});

describe("the custom bots' engine setting", () => {
  it("appears once BEN is known to be available, and explains it when chosen", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<CustomEngineField value="built-in" onChange={onChange} check={async () => true} />);
    const select = await screen.findByRole("combobox", { name: "Custom bots play with" }) as HTMLSelectElement;
    expect([...select.options].map((option) => option.text)).toEqual(["Built-in", "BEN (beta)"]);
    expect(screen.queryByText(/over the internet/)).toBeNull();
    await userEvent.selectOptions(select, "ben");
    expect(onChange).toHaveBeenCalledWith("ben");
    rerender(<CustomEngineField value="ben" onChange={onChange} check={async () => true} />);
    expect(screen.getByText(/over the internet/)).toBeTruthy();
  });

  it("stays away when BEN is not available", async () => {
    const check = vi.fn(async () => false);
    const { container } = render(<CustomEngineField value="ben" onChange={() => {}} check={check} />);
    await waitFor(() => expect(check).toHaveBeenCalled());
    await Promise.resolve();
    expect(container.innerHTML).toBe("");
  });
});
