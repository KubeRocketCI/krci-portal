import { useCallback, useMemo } from "react";
import { useStore } from "@tanstack/react-form";
import type { TileSelection } from "@/modules/platform/security/components/defectdojo/SeverityTiles/tiles";
import { useFindingFilter } from "@/modules/platform/security/components/defectdojo/FindingFilter/hooks/useFindingFilter";
import { selectionOfValues, valuesOfSelection } from "../utils/selection";

/**
 * The severity and the scan the tiles show as pressed, from the filter form, and the write of a press: one write of
 * the URL, which returns the list to its first page.
 */
export function useTileSelection() {
  const { form, patchValues } = useFindingFilter();
  const severity = useStore(form.store, (state) => state.values.severity);
  const scanner = useStore(form.store, (state) => state.values.scanner);

  const selection = useMemo(() => selectionOfValues({ severity, scanner }), [severity, scanner]);
  const select = useCallback((next: TileSelection) => patchValues(valuesOfSelection(next)), [patchValues]);

  return { selection, select };
}
