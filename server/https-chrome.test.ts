import { afterEach, describe, expect, it, vi } from "vitest";

const requestMock = vi.hoisted(() => vi.fn());

vi.mock("node:https", () => ({
  default: { request: requestMock },
}));

type FakeRequest = {
  setTimeout: (ms: number, cb: () => void) => void;
  on: (event: string, cb: (error?: Error) => void) => void;
  write: (chunk: string) => void;
  end: () => void;
  destroy: (error: Error) => void;
};

function fakeResponse(status: number, contentType: string, body: string) {
  return {
    statusCode: status,
    headers: { "content-type": contentType },
    on: (event: string, cb: (chunk?: Buffer) => void) => {
      if (event === "data") cb(Buffer.from(body));
      if (event === "end") setImmediate(() => cb());
    },
  };
}

function stubHttps(response: ReturnType<typeof fakeResponse>, captured: { options?: Record<string, unknown> }) {
  requestMock.mockImplementation((options: Record<string, unknown>, callback: (res: unknown) => void) => {
    captured.options = options;
    const request: FakeRequest = {
      setTimeout: () => {},
      on: () => {},
      write: () => {},
      end: () => setImmediate(() => callback(response)),
      destroy: () => {},
    };
    return request;
  });
}

afterEach(() => {
  requestMock.mockReset();
  vi.restoreAllMocks();
});

describe("chromeRequest — fingerprint TLS de navegador", () => {
  it("usa as cifras, curvas e ALPN do Chrome (sem isso o HLTB bloqueia)", async () => {
    const captured: { options?: Record<string, unknown> } = {};
    stubHttps(fakeResponse(200, "application/json", '{"token":"abc"}'), captured);

    const { chromeJson } = await import("./https-chrome");
    const data = await chromeJson<{ token: string }>("https://howlongtobeat.com/api/search/site/init");

    expect(data.token).toBe("abc");
    const options = captured.options ?? {};

    expect(String(options.ciphers)).toContain("TLS_AES_128_GCM_SHA256");
    expect(options.ecdhCurve).toBe("X25519:P-256:P-384");
    expect(options.ALPNProtocols).toEqual(["http/1.1"]);
    expect(options.minVersion).toBe("TLSv1.2");
    expect(options.method).toBe("GET");
    expect((options.headers as Record<string, string>)["user-agent"]).toContain("Chrome/");
  });

  it("envia corpo com content-length no POST", async () => {
    const captured: { options?: Record<string, unknown> } = {};
    stubHttps(fakeResponse(200, "application/json", "{}"), captured);

    const { chromeJson } = await import("./https-chrome");
    await chromeJson("https://howlongtobeat.com/api/search/site", {
      method: "POST",
      body: '{"q":"x"}',
      headers: { "x-auth-token": "abc" },
    });

    const headers = (captured.options?.headers ?? {}) as Record<string, string>;
    expect(captured.options?.method).toBe("POST");
    expect(headers["content-length"]).toBe(String(Buffer.byteLength('{"q":"x"}')));
    expect(headers["x-auth-token"]).toBe("abc");
  });

  it("lança erro quando o upstream responde não-2xx", async () => {
    const captured: { options?: Record<string, unknown> } = {};
    stubHttps(fakeResponse(403, "text/html", "<!doctype html>"), captured);

    const { chromeJson } = await import("./https-chrome");

    await expect(chromeJson("https://howlongtobeat.com/api/search/site")).rejects.toMatchObject({
      status: 403,
    });
  });
});
