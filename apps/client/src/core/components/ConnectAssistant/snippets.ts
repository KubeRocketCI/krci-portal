export type AssistantHost = "Claude Code" | "VS Code" | "Codex";

export interface AssistantSnippet {
  host: AssistantHost;
  file: string;
  /** Monaco language id; Monaco has no TOML mode, `ini` highlights it. */
  language: "json" | "ini";
  text: string;
}

const SERVER_NAME = "krci";
const COMMAND = "krci-mcp-server";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * No snippet holds a token value. Codex passes a stdio server only its default variables plus the names in
 * `env_vars`. VS Code keeps a `promptString` input value after the token expires.
 */
export function assistantSnippets(apiUrl: string): AssistantSnippet[] {
  return [
    {
      host: "Claude Code",
      file: ".mcp.json",
      language: "json",
      text: json({
        mcpServers: {
          [SERVER_NAME]: {
            type: "stdio",
            command: COMMAND,
            env: { KRCI_API_URL: apiUrl, KRCI_TOKEN: "${KRCI_TOKEN}" },
          },
        },
      }),
    },
    {
      host: "VS Code",
      file: ".vscode/mcp.json",
      language: "json",
      text: json({
        servers: {
          [SERVER_NAME]: {
            type: "stdio",
            command: COMMAND,
            env: { KRCI_API_URL: apiUrl, KRCI_TOKEN: "${env:KRCI_TOKEN}" },
          },
        },
      }),
    },
    {
      host: "Codex",
      file: "~/.codex/config.toml",
      language: "ini",
      text: [
        `[mcp_servers.${SERVER_NAME}]`,
        `command = ${JSON.stringify(COMMAND)}`,
        'env_vars = ["KRCI_TOKEN"]',
        "",
        `[mcp_servers.${SERVER_NAME}.env]`,
        `KRCI_API_URL = ${JSON.stringify(apiUrl)}`,
        "",
      ].join("\n"),
    },
  ];
}
