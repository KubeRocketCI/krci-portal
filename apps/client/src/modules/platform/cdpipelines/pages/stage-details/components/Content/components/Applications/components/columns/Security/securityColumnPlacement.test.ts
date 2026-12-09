import { describe, expect, it } from "vitest";
import { columnNames } from "../../../constants";
import { placeSecurityColumn } from "./securityColumnPlacement";

const column = (id: string) => ({ id });
const others = [
  columnNames.NAME,
  columnNames.STATUS,
  columnNames.DEPLOYED_VERSION,
  columnNames.VALUES_OVERRIDE,
  columnNames.PODS,
  columnNames.INGRESS,
].map(column);
const security = column(columnNames.SECURITY);
const ids = (columns: readonly { id: string }[]) => columns.map(({ id }) => id);

describe("placeSecurityColumn", () => {
  it("puts the column right after Status, the third one", () => {
    expect(ids(placeSecurityColumn(others, security))).toEqual([
      "name",
      "status",
      "security",
      "deployedVersion",
      "valuesOverride",
      "pods",
      "ingress",
    ]);
  });

  it("appends the column when Status is missing", () => {
    const withoutStatus = others.filter(({ id }) => id !== columnNames.STATUS);

    expect(ids(placeSecurityColumn(withoutStatus, security)).at(-1)).toBe("security");
  });

  it("leaves the list it was given as it was", () => {
    const given = [...others];

    placeSecurityColumn(given, security);

    expect(given).toEqual(others);
  });
});
