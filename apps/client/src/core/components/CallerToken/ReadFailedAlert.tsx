import { Alert } from "@/core/components/ui/alert";
import { Button } from "@/core/components/ui/button";

interface ReadFailedAlertProps {
  message: string;
  onRetry: () => void;
}

export function ReadFailedAlert({ message, onRetry }: ReadFailedAlertProps) {
  return (
    <Alert variant="destructive">
      <span>{message}</span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </Alert>
  );
}
