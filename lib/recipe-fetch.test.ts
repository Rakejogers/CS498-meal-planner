// @vitest-environment node
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRecipePage } from "./recipe-fetch";

const { lookup, httpRequest, httpsRequest } = vi.hoisted(() => ({
  lookup: vi.fn(),
  httpRequest: vi.fn(),
  httpsRequest: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("node:dns/promises", () => ({ lookup }));
vi.mock("node:http", () => ({ request: httpRequest }));
vi.mock("node:https", () => ({ request: httpsRequest }));

const PUBLIC_V4 = { address: "93.184.216.34", family: 4 };
const PUBLIC_V6 = { address: "2606:4700::6810:84e5", family: 6 };

function reply(statusCode: number, headers: Record<string, string>, body = "") {
  return (_options: unknown, deliver: (response: Readable) => void) => {
    const request = new EventEmitter();
    return Object.assign(request, {
      end() {
        deliver(Object.assign(Readable.from([Buffer.from(body)]), { statusCode, headers }));
      },
    });
  };
}

describe("fetchRecipePage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("dials only the validated address and retains the original HTTPS identity", async () => {
    lookup.mockResolvedValueOnce([PUBLIC_V4]);
    httpsRequest.mockImplementationOnce(reply(200, { "content-type": "text/html" }, "<p>Soup</p>"));

    await expect(fetchRecipePage("https://recipes.example/soup?serves=2")).resolves.toEqual({
      ok: true,
      html: "<p>Soup</p>",
      url: "https://recipes.example/soup?serves=2",
    });
    expect(lookup).toHaveBeenCalledExactlyOnceWith("recipes.example", { all: true });
    expect(httpsRequest).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        hostname: PUBLIC_V4.address,
        family: 4,
        path: "/soup?serves=2",
        agent: false,
        headers: expect.objectContaining({ host: "recipes.example" }),
        servername: "recipes.example",
        rejectUnauthorized: true,
        checkServerIdentity: expect.any(Function),
      }),
      expect.any(Function),
    );
  });

  it("validates each redirect destination and uses its own address", async () => {
    lookup.mockResolvedValueOnce([PUBLIC_V4]).mockResolvedValueOnce([PUBLIC_V6]);
    httpsRequest
      .mockImplementationOnce(reply(302, { location: "https://cookbook.example/dinner" }))
      .mockImplementationOnce(reply(200, { "content-type": "text/html" }, "<p>Dinner</p>"));

    await expect(fetchRecipePage("https://recipes.example/dinner")).resolves.toMatchObject({
      ok: true,
      url: "https://cookbook.example/dinner",
    });
    expect(lookup).toHaveBeenNthCalledWith(2, "cookbook.example", { all: true });
    expect(httpsRequest).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        hostname: PUBLIC_V6.address,
        family: 6,
        servername: "cookbook.example",
      }),
      expect.any(Function),
    );
  });

  it("does not connect when DNS includes a non-public address", async () => {
    lookup.mockResolvedValueOnce([PUBLIC_V4, { address: "192.168.1.1", family: 4 }]);
    await expect(fetchRecipePage("https://recipes.example/dinner")).resolves.toEqual({
      ok: false,
      reason: "blocked",
    });
    expect(httpsRequest).not.toHaveBeenCalled();
    expect(httpRequest).not.toHaveBeenCalled();
  });

  it("does not follow a redirect outside the web URL policy", async () => {
    lookup.mockResolvedValueOnce([PUBLIC_V4]);
    httpsRequest.mockImplementationOnce(reply(302, { location: "mailto:recipes@example.com" }));
    await expect(fetchRecipePage("https://recipes.example/dinner")).resolves.toEqual({
      ok: false,
      reason: "blocked",
    });
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(httpsRequest).toHaveBeenCalledTimes(1);
  });

  it("rejects HTML bodies above the byte limit", async () => {
    lookup.mockResolvedValueOnce([PUBLIC_V4]);
    httpRequest.mockImplementationOnce(
      reply(200, { "content-type": "text/html" }, "x".repeat(3 * 1024 * 1024 + 1)),
    );
    await expect(fetchRecipePage("http://recipes.example/dinner")).resolves.toEqual({
      ok: false,
      reason: "failed",
    });
  });
});
