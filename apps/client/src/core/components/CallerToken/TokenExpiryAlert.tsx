import { Alert } from "@/core/components/ui/alert";
import { Button } from "@/core/components/ui/button";
import { formatUnixTimestamp } from "@/core/utils/date-humanize";
import type { TokenExpiry } from "./expiry";

interface TokenExpiryAlertProps {
  expiry: TokenExpiry;
  onRenew: () => void;
}

export function TokenExpiryAlert({ expiry, onRenew }: TokenExpiryAlertProps) {
  switch (expiry.state) {
    case "valid":
      return (
        <Alert>
          The token expires in {expiry.timeLeft}, at {formatUnixTimestamp(expiry.expiresAt)}.
        </Alert>
      );
    case "expired":
      return (
        <Alert variant="destructive">
          <span>The token expired at {formatUnixTimestamp(expiry.expiresAt)}.</span>
          <Button variant="outline" size="sm" onClick={onRenew}>
            Get a new token
          </Button>
        </Alert>
      );
    case "none":
      return <Alert>The token states no expiry time.</Alert>;
  }
}
