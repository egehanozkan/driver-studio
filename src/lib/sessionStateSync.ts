import type { SessionSummary, WorksheetId } from "../types/telemetry";

export type KnownCircuitSlug = "imola" | "monza" | "spa" | "istanbul" | "monaco";
export type ActiveCircuitSlug = KnownCircuitSlug | "custom";
export type SelectableVehicleClass = "Formula" | "GT3" | "MotoGP";

/**
 * Derive the circuit slug displayed in the pit-wall top bar directly from the
 * active session so top-bar UI never falls out of sync with `activeSessionId`.
 */
export function inferCircuitSlug(
  session: Pick<SessionSummary, "id" | "track_name" | "name"> | null,
): ActiveCircuitSlug {
  if (!session) return "imola";
  const text = `${session.id} ${session.track_name} ${session.name}`.toLowerCase();
  if (text.includes("monaco")) return "monaco";
  if (text.includes("istanbul")) return "istanbul";
  if (text.includes("spa")) return "spa";
  if (text.includes("monza")) return "monza";
  if (text.includes("imola")) return "imola";
  return "custom";
}

/**
 * Derive the vehicle class highlighted in the top bar directly from the active session.
 */
export function inferVehicleClass(
  session: Pick<SessionSummary, "vehicle_profile"> | null,
): SelectableVehicleClass | null {
  const p = session?.vehicle_profile;
  if (p === "Formula" || p === "GT3" || p === "MotoGP") {
    return p;
  }
  return null;
}

/**
 * Prevent reference lap and comparison lap from pointing to the same lap number
 * by swapping the comparison lap to the previous reference lap on collision.
 */
export function resolveRefLapSelection(
  nextRef: number,
  prevRef: number | null,
  prevComp: number | null,
): { refLap: number; compLap: number | null } {
  if (nextRef === prevComp) {
    return {
      refLap: nextRef,
      compLap: prevRef != null && prevRef !== nextRef ? prevRef : null,
    };
  }
  return { refLap: nextRef, compLap: prevComp };
}

/**
 * Prevent selecting the active reference lap as its own comparison lap.
 */
export function resolveCompLapSelection(
  nextComp: number | null,
  currentRef: number | null,
): number | null {
  if (nextComp != null && nextComp === currentRef) {
    return null;
  }
  return nextComp;
}

/**
 * Reconcile the active worksheet when switching between 4-wheel (F1/GT3) and
 * 2-wheel (MotoGP) sessions so unsupported worksheets (e.g. `tyres-aero`) fallback cleanly.
 */
export function reconcileWorksheetForSession(
  current: WorksheetId,
  session: Pick<SessionSummary, "vehicle_profile"> | null,
): WorksheetId {
  if (session?.vehicle_profile === "MotoGP" && current === "tyres-aero") {
    return "driver-inputs";
  }
  return current;
}
