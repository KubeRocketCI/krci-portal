import { KeyRound, Shield, ShieldAlert } from "lucide-react";
import { describe, expect, it } from "vitest";
import { PAGE_ICONS, getIconTypeFromPath } from "./page-icons";

describe("the icons of the Findings pages", () => {
  // A pin stores the key, not the icon, and is drawn from this map: the key must stay and the map must give KeyRound.
  it.each([
    ["/c/$clusterName/security/trivy", "trivy-overview", Shield],
    ["/c/$clusterName/security/trivy/vulnerabilities", "trivy-vulnerabilities", ShieldAlert],
    ["/c/$clusterName/security/container/exposed-secrets", "trivy-exposed-secrets", KeyRound],
  ] as const)("%s keeps its key %s and shows its icon", (path, key, icon) => {
    expect(getIconTypeFromPath(path)).toBe(key);
    expect(PAGE_ICONS[key]).toBe(icon);
  });
});
