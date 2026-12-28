import { create } from "zustand";
import {
  importCsvSession,
  importCsvText,
  importIracingIbt,
  importMotecLd,
  loadDemoCircuit,
  loadDemoSession,
} from "../lib/tauriApi";
import {
  reconcileWorksheetForSession,
  resolveCompLapSelection,
  resolveRefLapSelection,
} from "../lib/sessionStateSync";
import type {
  CustomWorksheet,
  SessionSummary,
  ThemeMode,
  WorkbenchId,
  WorksheetId,
  XAxisMode,
} from "../types/telemetry";

const CUSTOM_WS_STORAGE_KEY = "driver-studio.custom-worksheets";

function loadSavedWorksheets(): CustomWorksheet[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(CUSTOM_WS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistWorksheets(list: CustomWorksheet[]): void {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(CUSTOM_WS_STORAGE_KEY, JSON.stringify(list));
    }
  } catch {
    // Ignore storage quota errors
  }
}

interface TelemetryState {
  theme: ThemeMode;
  activeWorkbench: WorkbenchId;
  activeWorksheet: WorksheetId;
  xAxisMode: XAxisMode;
  sessions: SessionSummary[];
  activeSessionId: string | null;
  refLap: number | null;
  compLap: number | null;
  cursorX: number | null;
  zoomRange: [number, number] | null;
  customChannels: string[];
  customWorksheets: CustomWorksheet[];
  loading: boolean;
  error: string | null;

  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setActiveWorkbench: (wb: WorkbenchId) => void;
  setActiveWorksheet: (ws: WorksheetId) => void;
  setXAxisMode: (axis: XAxisMode) => void;
  setActiveSession: (sessionId: string) => void;
  applyUpdatedSession: (summary: SessionSummary) => void;
  setRefLap: (lap: number) => void;
  setCompLap: (lap: number | null) => void;
  setCursorX: (x: number | null) => void;
  setZoomRange: (range: [number, number] | null) => void;
  toggleCustomChannel: (channelId: string) => void;
  pinChannel: (channelId: string) => void;
  addCustomWorksheet: (name: string, channelIds: string[]) => void;
  deleteCustomWorksheet: (id: string) => void;
  loadDemo: (profile: "Formula" | "GT3" | "MotoGP") => Promise<void>;
  loadCircuitDemo: (track: string, profile: "Formula" | "GT3" | "MotoGP") => Promise<void>;
  importCsv: (path: string) => Promise<void>;
  importCsvContent: (content: string, name: string) => Promise<void>;
  importMotec: (path: string) => Promise<void>;
  importIbt: (path: string) => Promise<void>;
}

function pickInitialLaps(session: SessionSummary): { ref: number | null; comp: number | null } {
  const best = session.best_lap_number ?? session.laps[0]?.lap_number ?? null;
  const second =
    session.laps.find((l) => l.lap_number !== best && l.lap_type === "FlyingLap")?.lap_number ??
    session.laps.find((l) => l.lap_number !== best)?.lap_number ??
    null;
  return { ref: best, comp: second };
}

export const useTelemetryStore = create<TelemetryState>((set, get) => ({
  theme: "pitwall-dark",
  activeWorkbench: "analyze",
  activeWorksheet: "driver-inputs",
  xAxisMode: "distance",
  sessions: [],
  activeSessionId: null,
  refLap: null,
  compLap: null,
  cursorX: null,
  zoomRange: null,
  customChannels: [],
  customWorksheets: loadSavedWorksheets(),
  loading: false,
  error: null,

  setTheme: (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
    set({ theme });
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === "pitwall-dark" ? "sunlight-light" : "pitwall-dark";
    document.documentElement.setAttribute("data-theme", next);
    set({ theme: next });
  },

  setActiveWorkbench: (activeWorkbench) => set({ activeWorkbench }),
  setActiveWorksheet: (activeWorksheet) => set({ activeWorksheet }),
  setXAxisMode: (xAxisMode) => set({ xAxisMode, zoomRange: null, cursorX: null }),

  setActiveSession: (sessionId) => {
    const sess = get().sessions.find((s) => s.id === sessionId);
    if (!sess) return;
    const { ref, comp } = pickInitialLaps(sess);
    set({
      activeSessionId: sessionId,
      activeWorksheet: reconcileWorksheetForSession(get().activeWorksheet, sess),
      refLap: ref,
      compLap: comp,
      zoomRange: null,
      cursorX: null,
      customChannels: [],
      error: null,
    });
  },

  applyUpdatedSession: (summary) =>
    set((s) => {
      const sessions = s.sessions.some((x) => x.id === summary.id)
        ? s.sessions.map((x) => (x.id === summary.id ? summary : x))
        : [summary, ...s.sessions];

      if (summary.id !== s.activeSessionId) {
        return { sessions };
      }

      const validLapNums = new Set(summary.laps.map((l) => l.lap_number));
      const validChanIds = new Set(summary.channels.map((c) => c.id));
      const fallbackLaps = pickInitialLaps(summary);
      const nextRef = s.refLap != null && validLapNums.has(s.refLap) ? s.refLap : fallbackLaps.ref;
      const rawComp = s.compLap != null && validLapNums.has(s.compLap) ? s.compLap : fallbackLaps.comp;

      return {
        sessions,
        activeWorksheet: reconcileWorksheetForSession(s.activeWorksheet, summary),
        refLap: nextRef,
        compLap: resolveCompLapSelection(rawComp, nextRef),
        customChannels: s.customChannels.filter((cid) => validChanIds.has(cid)),
      };
    }),

  setRefLap: (refLap) =>
    set((s) => resolveRefLapSelection(refLap, s.refLap, s.compLap)),

  setCompLap: (compLap) =>
    set((s) => ({ compLap: resolveCompLapSelection(compLap, s.refLap) })),
  setCursorX: (cursorX) => set({ cursorX }),
  setZoomRange: (zoomRange) => set({ zoomRange }),

  toggleCustomChannel: (channelId) =>
    set((s) => ({
      customChannels: s.customChannels.includes(channelId)
        ? s.customChannels.filter((c) => c !== channelId)
        : [...s.customChannels, channelId],
    })),

  pinChannel: (channelId) =>
    set((s) => ({
      customChannels: s.customChannels.includes(channelId)
        ? s.customChannels
        : [...s.customChannels, channelId],
    })),

  addCustomWorksheet: (name, channelIds) => {
    const id = `ws-${Date.now()}`;
    const next = [...get().customWorksheets, { id, name: name.trim() || "Custom Worksheet", channelIds }];
    persistWorksheets(next);
    set({ customWorksheets: next, activeWorksheet: id });
  },

  deleteCustomWorksheet: (id) => {
    const next = get().customWorksheets.filter((w) => w.id !== id);
    persistWorksheets(next);
    set((s) => ({
      customWorksheets: next,
      activeWorksheet: s.activeWorksheet === id ? "driver-inputs" : s.activeWorksheet,
    }));
  },

  loadDemo: async (profile) => {
    set({ loading: true, error: null });
    try {
      const summary = await loadDemoSession(profile);
      const existing = get().sessions.filter((s) => s.id !== summary.id);
      const { ref, comp } = pickInitialLaps(summary);
      set({
        sessions: [summary, ...existing],
        activeSessionId: summary.id,
        activeWorksheet: reconcileWorksheetForSession(get().activeWorksheet, summary),
        refLap: ref,
        compLap: comp,
        zoomRange: null,
        cursorX: null,
        customChannels: [],
        loading: false,
      });
    } catch (err) {
      set({ loading: false, error: String(err) });
    }
  },

  loadCircuitDemo: async (track, profile) => {
    set({ loading: true, error: null });
    try {
      const summary = await loadDemoCircuit(track, profile);
      const existing = get().sessions.filter((s) => s.id !== summary.id);
      const { ref, comp } = pickInitialLaps(summary);
      set({
        sessions: [summary, ...existing],
        activeSessionId: summary.id,
        activeWorksheet: reconcileWorksheetForSession(get().activeWorksheet, summary),
        refLap: ref,
        compLap: comp,
        zoomRange: null,
        cursorX: null,
        customChannels: [],
        loading: false,
      });
    } catch (err) {
      set({ loading: false, error: String(err) });
    }
  },

  importCsv: async (path) => {
    set({ loading: true, error: null });
    try {
      const summary = await importCsvSession(path);
      const existing = get().sessions.filter((s) => s.id !== summary.id);
      const { ref, comp } = pickInitialLaps(summary);
      set({
        sessions: [summary, ...existing],
        activeSessionId: summary.id,
        activeWorksheet: reconcileWorksheetForSession(get().activeWorksheet, summary),
        refLap: ref,
        compLap: comp,
        zoomRange: null,
        cursorX: null,
        customChannels: [],
        loading: false,
      });
    } catch (err) {
      set({ loading: false, error: String(err) });
    }
  },

  importCsvContent: async (content, name) => {
    set({ loading: true, error: null });
    try {
      const summary = await importCsvText(content, name);
      const existing = get().sessions.filter((s) => s.id !== summary.id);
      const { ref, comp } = pickInitialLaps(summary);
      set({
        sessions: [summary, ...existing],
        activeSessionId: summary.id,
        activeWorksheet: reconcileWorksheetForSession(get().activeWorksheet, summary),
        refLap: ref,
        compLap: comp,
        zoomRange: null,
        cursorX: null,
        customChannels: [],
        loading: false,
      });
    } catch (err) {
      set({ loading: false, error: String(err) });
    }
  },

  importMotec: async (path) => {
    set({ loading: true, error: null });
    try {
      const summary = await importMotecLd(path);
      const existing = get().sessions.filter((s) => s.id !== summary.id);
      const { ref, comp } = pickInitialLaps(summary);
      set({
        sessions: [summary, ...existing],
        activeSessionId: summary.id,
        activeWorksheet: reconcileWorksheetForSession(get().activeWorksheet, summary),
        refLap: ref,
        compLap: comp,
        zoomRange: null,
        cursorX: null,
        customChannels: [],
        loading: false,
      });
    } catch (err) {
      set({ loading: false, error: String(err) });
    }
  },

  importIbt: async (path) => {
    set({ loading: true, error: null });
    try {
      const summary = await importIracingIbt(path);
      const existing = get().sessions.filter((s) => s.id !== summary.id);
      const { ref, comp } = pickInitialLaps(summary);
      set({
        sessions: [summary, ...existing],
        activeSessionId: summary.id,
        activeWorksheet: reconcileWorksheetForSession(get().activeWorksheet, summary),
        refLap: ref,
        compLap: comp,
        zoomRange: null,
        cursorX: null,
        customChannels: [],
        loading: false,
      });
    } catch (err) {
      set({ loading: false, error: String(err) });
    }
  },
}));
