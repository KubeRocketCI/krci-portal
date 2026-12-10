import type { RouterOutput } from "@my-project/trpc";
import { Button } from "@/core/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/core/components/ui/tabs";
import { CopyButton } from "@/core/components/CopyButton";
import { CopyTextButton } from "@/core/components/CopyTextButton";
import { TokenExpiryAlert } from "@/core/components/CallerToken/TokenExpiryAlert";
import { useTokenExpiry } from "@/core/components/CallerToken/useTokenExpiry";
import { ReadFailedAlert } from "@/core/components/CallerToken/ReadFailedAlert";
import { MonacoEditor } from "@/core/components/CodeEditor/monaco";
import { assistantSnippets } from "./snippets";

/** Fits the longest snippet, 12 lines: one height for each tab. */
const SNIPPET_EDITOR_HEIGHT = "240px";

export interface ConnectAssistantViewProps {
  open: boolean;
  onClose: () => void;
  data: RouterOutput["auth"]["assistantConnection"] | undefined;
  /** `data` can still hold the answer of an earlier read. */
  readFailed: boolean;
  onRenew: () => void;
}

export function ConnectAssistantView({ open, onClose, data, readFailed, onRenew }: ConnectAssistantViewProps) {
  const expiry = useTokenExpiry(data?.tokenExpiresAt ?? null);
  const snippets = data ? assistantSnippets(data.apiUrl) : [];

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-full max-w-3xl">
        <DialogHeader>
          <DialogTitle>Connect an AI assistant</DialogTitle>
          <DialogDescription>
            <code>krci-mcp-server</code> gives an AI assistant the KubeRocketCI tools over stdio. It reads the API
            address from <code>KRCI_API_URL</code> and your token from <code>KRCI_TOKEN</code>.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="flex flex-col gap-4">
          {readFailed && <ReadFailedAlert message="The Portal could not read your token." onRetry={onRenew} />}
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">1. Add the server to the configuration of your host</h3>
            {data && (
              <Tabs defaultValue={snippets[0].host}>
                <TabsList>
                  {snippets.map(({ host }) => (
                    <TabsTrigger key={host} value={host}>
                      {host}
                    </TabsTrigger>
                  ))}
                </TabsList>
                {snippets.map(({ host, file, language, text }) => (
                  <TabsContent key={host} value={host} className="flex flex-col gap-1">
                    <p className="text-muted-foreground text-xs">
                      File: <code>{file}</code>
                    </p>
                    <div className="relative overflow-hidden rounded border">
                      <MonacoEditor
                        height={SNIPPET_EDITOR_HEIGHT}
                        language={language}
                        value={text}
                        options={{ readOnly: true, scrollBeyondLastLine: false }}
                      />
                      <div className="absolute top-1 right-4 z-10">
                        <CopyButton text={text} size="medium" label={`Copy the ${host} snippet`} />
                      </div>
                    </div>
                  </TabsContent>
                ))}
              </Tabs>
            )}
          </section>
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">2. Give the server your token</h3>
            <p className="text-muted-foreground text-sm">
              Each host reads <code>KRCI_TOKEN</code> from its environment: set it before you start the host. The server
              does not renew the token: when it expires, copy a new token, set it and start the host again.
            </p>
            {data && <TokenExpiryAlert expiry={expiry} onRenew={onRenew} />}
          </section>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
          <CopyTextButton text={data?.token} label="Copy Token" disabled={expiry.state === "expired"} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
