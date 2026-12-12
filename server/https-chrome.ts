import https from "node:https";
import type { ConnectionOptions } from "node:tls";
import { BROWSER_HEADERS, UpstreamError } from "./http.js";

/**
 * Cliente HTTPS com o fingerprint TLS de um Chrome real.
 *
 * O HowLongToBeat fica atrás do Cloudflare, que bloqueia o TLS padrão do
 * `fetch` do Node (undici) e devolve uma página HTML anti-bot. Reproduzindo
 * as cifras/curvas/ALPN do Chrome, a API responde JSON normalmente — tanto
 * localmente quanto em produção.
 */
const CHROME_CIPHERS = [
  "TLS_AES_128_GCM_SHA256",
  "TLS_AES_256_GCM_SHA384",
  "TLS_CHACHA20_POLY1305_SHA256",
  "ECDHE-ECDSA-AES128-GCM-SHA256",
  "ECDHE-RSA-AES128-GCM-SHA256",
  "ECDHE-ECDSA-AES256-GCM-SHA384",
  "ECDHE-RSA-AES256-GCM-SHA384",
  "ECDHE-ECDSA-CHACHA20-POLY1305",
  "ECDHE-RSA-CHACHA20-POLY1305",
  "ECDHE-RSA-AES128-SHA",
  "ECDHE-RSA-AES256-SHA",
  "AES128-GCM-SHA256",
  "AES256-GCM-SHA384",
  "AES128-SHA",
  "AES256-SHA",
].join(":");

export type ChromeRequestInit = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
};

export type ChromeResponse = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
};

export function chromeRequest(url: string, init: ChromeRequestInit = {}): Promise<ChromeResponse> {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const body = init.body;
    const headers: Record<string, string> = {
      ...BROWSER_HEADERS,
      ...init.headers,
    };

    if (body !== undefined && !headers["content-length"]) {
      headers["content-length"] = String(Buffer.byteLength(body));
    }

    const requestOptions: https.RequestOptions & ConnectionOptions = {
      protocol: target.protocol,
      hostname: target.hostname,
      port: target.port ? Number(target.port) : 443,
      path: `${target.pathname}${target.search}`,
      method: init.method ?? "GET",
      headers,
      ciphers: CHROME_CIPHERS,
      ecdhCurve: "X25519:P-256:P-384",
      ALPNProtocols: ["http/1.1"],
      minVersion: "TLSv1.2",
      maxVersion: "TLSv1.3",
    };

    const request = https.request(
      requestOptions,
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            headers: response.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );

    request.setTimeout(init.timeoutMs ?? 15_000, () => {
      request.destroy(new Error("Tempo esgotado ao falar com o servidor."));
    });

    request.on("error", reject);

    if (body !== undefined) request.write(body);
    request.end();
  });
}

export async function chromeJson<T>(url: string, init: ChromeRequestInit = {}): Promise<T> {
  const response = await chromeRequest(url, init);

  if (response.status < 200 || response.status >= 300) {
    throw new UpstreamError(response.status, response.body.toString("utf8").slice(0, 300));
  }

  return JSON.parse(response.body.toString("utf8")) as T;
}
