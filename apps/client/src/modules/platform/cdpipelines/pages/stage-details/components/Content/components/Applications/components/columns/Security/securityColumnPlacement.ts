import { columnNames } from "../../../constants";

/**
 * The columns with `security` right after Status. The table keeps a floor (`TABLE_WIDTH_DEFAULTS.TABLE_MIN_WIDTH`) and
 * scrolls sideways inside its card, so a column placed behind the wide ones is out of view in a narrow window: the third
 * one is not.
 */
export function placeSecurityColumn<Column extends { id: string }>(
  columns: readonly Column[],
  security: Column
): Column[] {
  const status = columns.findIndex(({ id }) => id === columnNames.STATUS);
  const at = status === -1 ? columns.length : status + 1;
  return [...columns.slice(0, at), security, ...columns.slice(at)];
}
