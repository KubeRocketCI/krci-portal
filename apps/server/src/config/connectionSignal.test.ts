import Fastify, { type FastifyInstance } from "fastify";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { connectionSignal } from "./connectionSignal.js";

let app: FastifyInstance;
let port: number;
let handlerSignal: Promise<AbortSignal>;

beforeEach(async () => {
  let resolveSignal: (signal: AbortSignal) => void;
  handlerSignal = new Promise((resolve) => (resolveSignal = resolve));

  app = Fastify({ logger: false });
  app.post("/wait", async (_req, res) => {
    const signal = connectionSignal(res);
    resolveSignal(signal);
    await new Promise((resolve) => setTimeout(resolve, 100));
    return { aborted: signal.aborted };
  });
  await app.listen({ host: "127.0.0.1", port: 0 });
  port = (app.server.address() as AddressInfo).port;
});

afterEach(async () => {
  await app.close();
});

function post(body: string) {
  const req = request({
    host: "127.0.0.1",
    port,
    path: "/wait",
    method: "POST",
    headers: { "content-type": "application/json" },
  });
  const answer = new Promise<string>((resolve, reject) => {
    req.on("response", (res) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (text += chunk));
      res.on("end", () => resolve(text));
    });
    req.on("error", reject);
  });
  req.end(body);
  return { req, answer };
}

describe("connectionSignal", () => {
  it("stays open after the server reads a POST body while the client waits", async () => {
    const { answer } = post('{"a":1}');

    expect(JSON.parse(await answer)).toEqual({ aborted: false });
  });

  it("aborts when the client closes the connection before the answer", async () => {
    const { req, answer } = post('{"a":1}');
    answer.catch(() => undefined);

    const signal = await handlerSignal;
    req.destroy();
    if (!signal.aborted) {
      await new Promise((resolve) =>
        signal.addEventListener("abort", resolve, { once: true })
      );
    }

    expect(signal.aborted).toBe(true);
  });
});
