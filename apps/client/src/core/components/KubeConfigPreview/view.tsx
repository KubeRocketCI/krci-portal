import * as yaml from "js-yaml";
import type { RouterOutput } from "@my-project/trpc";
import CodeEditor from "@/core/components/CodeEditor";
import { Button } from "@/core/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/core/components/ui/dialog";
import { CopyTextButton } from "@/core/components/CopyTextButton";
import { TokenExpiryAlert } from "@/core/components/CallerToken/TokenExpiryAlert";
import { useTokenExpiry } from "@/core/components/CallerToken/useTokenExpiry";
import { ReadFailedAlert } from "@/core/components/CallerToken/ReadFailedAlert";
import { downloadTextFile } from "@/core/utils/download";

export interface KubeConfigPreviewViewProps {
  open: boolean;
  onClose: () => void;
  data: RouterOutput["k8s"]["kubeconfig"] | undefined;
  /** `data` can still hold the answer of an earlier read. */
  readFailed: boolean;
  onRenew: () => void;
}

export function KubeConfigPreviewView({ open, onClose, data, readFailed, onRenew }: KubeConfigPreviewViewProps) {
  const token = data?.config.users[0]?.user.token;
  const expiry = useTokenExpiry(data?.tokenExpiresAt ?? null);
  // CodeEditor shows `yaml.dump` of the same object.
  const kubeconfigYaml = data ? yaml.dump(data.config) : undefined;

  return (
    <Dialog open={open} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-full max-w-4xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Kubeconfig Preview</DialogTitle>
        </DialogHeader>
        <DialogBody>
          {readFailed && (
            <div className="mb-2">
              <ReadFailedAlert message="The Portal could not read your kubeconfig." onRetry={onRenew} />
            </div>
          )}
          {data && (
            <div className="mb-2">
              <TokenExpiryAlert expiry={expiry} onRenew={onRenew} />
            </div>
          )}
          <CodeEditor content={data?.config || {}} height="400px" language="yaml" readOnly onChange={() => {}} />
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button
            variant="default"
            size="sm"
            disabled={!kubeconfigYaml}
            onClick={() => kubeconfigYaml && downloadTextFile(kubeconfigYaml, "kubeconfig.yaml", "text/yaml")}
          >
            Download
          </Button>
          <CopyTextButton text={kubeconfigYaml} label="Copy YAML" />
          <CopyTextButton text={token} label="Copy Token" disabled={expiry.state === "expired"} />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
