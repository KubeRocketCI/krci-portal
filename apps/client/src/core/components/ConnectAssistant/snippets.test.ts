import { describe, expect, it } from "vitest";
import { assistantSnippets } from "./snippets";

const API_URL = "https://portal.example.com";

const snippetOf = (host: string) => {
  const snippet = assistantSnippets(API_URL).find((item) => item.host === host);
  if (!snippet) throw new Error(`no snippet for ${host}`);
  return snippet;
};

describe("assistantSnippets", () => {
  it("gives one snippet for each of the three hosts", () => {
    expect(assistantSnippets(API_URL).map(({ host, file }) => ({ host, file }))).toEqual([
      { host: "Claude Code", file: ".mcp.json" },
      { host: "VS Code", file: ".vscode/mcp.json" },
      { host: "Codex", file: "~/.codex/config.toml" },
    ]);
  });

  it("Claude Code: starts krci-mcp-server over stdio and reads KRCI_TOKEN from the environment", () => {
    expect(JSON.parse(snippetOf("Claude Code").text)).toEqual({
      mcpServers: {
        krci: {
          type: "stdio",
          command: "krci-mcp-server",
          env: { KRCI_API_URL: API_URL, KRCI_TOKEN: "${KRCI_TOKEN}" },
        },
      },
    });
  });

  it("VS Code: starts krci-mcp-server over stdio and reads KRCI_TOKEN from the environment", () => {
    expect(JSON.parse(snippetOf("VS Code").text)).toEqual({
      servers: {
        krci: {
          type: "stdio",
          command: "krci-mcp-server",
          env: { KRCI_API_URL: API_URL, KRCI_TOKEN: "${env:KRCI_TOKEN}" },
        },
      },
    });
  });

  it("Codex: starts krci-mcp-server and passes KRCI_TOKEN through from the environment", () => {
    expect(snippetOf("Codex").text).toBe(
      [
        "[mcp_servers.krci]",
        'command = "krci-mcp-server"',
        'env_vars = ["KRCI_TOKEN"]',
        "",
        "[mcp_servers.krci.env]",
        'KRCI_API_URL = "https://portal.example.com"',
        "",
      ].join("\n")
    );
  });

  it("puts the API address in each snippet as given", () => {
    for (const { text } of assistantSnippets("https://portal.127.0.0.1.nip.io:8443")) {
      expect(text).toContain('"https://portal.127.0.0.1.nip.io:8443"');
    }
  });
});
