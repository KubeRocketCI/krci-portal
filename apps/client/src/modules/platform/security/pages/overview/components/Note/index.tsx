import type { ReactNode } from "react";
import { NO_VALUE } from "@/modules/platform/security/components/defectdojo/constants";

export function Note({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground text-sm">{children}</p>;
}

export function NoValue() {
  return <span className="text-muted-foreground text-xs">{NO_VALUE}</span>;
}

export function MutedZero() {
  return <span className="text-muted-foreground text-sm">0</span>;
}
