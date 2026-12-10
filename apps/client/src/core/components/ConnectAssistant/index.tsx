import { useQuery } from "@tanstack/react-query";
import { useTRPCClient } from "@/core/providers/trpc";
import { DialogProps } from "@/core/providers/Dialog/types";
import { CALLER_TOKEN_QUERY_OPTIONS } from "@/core/components/CallerToken/queryOptions";
import { ConnectAssistantView } from "./view";

type ConnectAssistantDialogProps = DialogProps<object>;

export default function ConnectAssistantDialog({ state }: ConnectAssistantDialogProps) {
  const { open, closeDialog } = state;
  const trpc = useTRPCClient();

  const { data, isError, refetch } = useQuery({
    queryKey: ["auth.assistantConnection"],
    queryFn: () => trpc.auth.assistantConnection.query(),
    ...CALLER_TOKEN_QUERY_OPTIONS,
  });

  return (
    <ConnectAssistantView
      open={open}
      onClose={closeDialog}
      data={data}
      readFailed={isError}
      onRenew={() => refetch()}
    />
  );
}

ConnectAssistantDialog.displayName = "ConnectAssistantDialog";
