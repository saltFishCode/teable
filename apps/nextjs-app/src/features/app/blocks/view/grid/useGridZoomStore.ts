import { LocalStorageKeys } from '@teable/sdk/config';
import { create } from 'zustand';

// #88 Ctrl+scroll grid zoom. Zoom is a per-view, per-device viewing preference (D2): stored in
// localStorage as { [viewId]: zoom }, never synced to view.options / the server. A value of 1 means
// "no zoom" and is kept OUT of the map so the toolbar indicator (shown when zoom !== 1) stays clean.
export const GRID_ZOOM = {
  min: 0.5,
  max: 2,
  step: 0.1,
};

const clampZoom = (zoom: number) => {
  const rounded = Math.round(zoom * 100) / 100;
  return Math.min(GRID_ZOOM.max, Math.max(GRID_ZOOM.min, rounded));
};

const readZoomMap = (): Record<string, number> => {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LocalStorageKeys.GridZoom);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
};

const writeZoomMap = (zoomMap: Record<string, number>) => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LocalStorageKeys.GridZoom, JSON.stringify(zoomMap));
  } catch {
    // ignore write failures (private mode / quota exceeded)
  }
};

interface IGridZoomState {
  zoomMap: Record<string, number>;
  hydrated: boolean;
  // Hydrate from localStorage once, in an effect, to avoid an SSR/CSR mismatch on first paint.
  hydrate: () => void;
  setZoom: (viewId: string, zoom: number) => void;
  adjustZoom: (viewId: string, delta: number) => void;
  resetZoom: (viewId: string) => void;
}

export const useGridZoomStore = create<IGridZoomState>((set, get) => ({
  zoomMap: {},
  hydrated: false,
  hydrate: () => {
    if (get().hydrated) return;
    set({ zoomMap: readZoomMap(), hydrated: true });
  },
  setZoom: (viewId, zoom) =>
    set((state) => {
      const clamped = clampZoom(zoom);
      const nextZoomMap = { ...state.zoomMap };
      if (clamped === 1) {
        delete nextZoomMap[viewId];
      } else {
        nextZoomMap[viewId] = clamped;
      }
      writeZoomMap(nextZoomMap);
      return { zoomMap: nextZoomMap };
    }),
  adjustZoom: (viewId, delta) => get().setZoom(viewId, (get().zoomMap[viewId] ?? 1) + delta),
  resetZoom: (viewId) => get().setZoom(viewId, 1),
}));
