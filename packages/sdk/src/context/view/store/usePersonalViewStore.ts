import { useContext } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { LocalStorageKeys } from '../../../config';
import { AppContext } from '../../app/AppContext';
import type { IPersonalViewStoreApi } from './ShareSessionViewStore';
import { useShareSessionViewStore } from './ShareSessionViewStore';

interface IPersonalViewState {
  personalViewMap: Record<string, Record<string, unknown>>;
  personalViewArchive: Record<string, Record<string, unknown>>;
  isPersonalView: (viewId: string) => boolean;
  setPersonalViewMap: (
    viewId: string,
    updater: (prev: Record<string, unknown>) => Record<string, unknown>
  ) => void;
  removePersonalView: (viewId: string) => void;
  restorePersonalView: (viewId: string) => boolean;
}

/**
 * In share/template mode, use the non-persisted session store (memory only).
 * Otherwise, use the localStorage-persisted store.
 */
export const useResolvedPersonalViewStore = (): IPersonalViewStoreApi => {
  const { shareId, template } = useContext(AppContext) || {};
  const sessionStore = useShareSessionViewStore();
  const zustandStore = usePersonalViewStore();
  return shareId || template ? sessionStore : zustandStore;
};

export const usePersonalViewStore = create<IPersonalViewState>()(
  persist(
    (set, get) => ({
      personalViewMap: {},
      personalViewArchive: {},
      isPersonalView: (viewId) => {
        const state = get();
        return Boolean(state.personalViewMap[viewId]);
      },
      setPersonalViewMap: (viewId, updater) =>
        set((state) => ({
          personalViewMap: {
            ...state.personalViewMap,
            [viewId]: updater(state.personalViewMap[viewId] ?? {}),
          },
        })),
      // Archive the config on close instead of discarding it, so toggling personal view
      // off and back on can restore the previous configuration (see restorePersonalView).
      removePersonalView: (viewId) =>
        set((state) => {
          const { [viewId]: removed, ...rest } = state.personalViewMap;
          return {
            personalViewMap: rest,
            personalViewArchive: removed
              ? { ...state.personalViewArchive, [viewId]: removed }
              : state.personalViewArchive,
          };
        }),
      // Move a previously archived config back into the active map. Returns false when
      // nothing is archived (first time opening personal view for this view).
      restorePersonalView: (viewId) => {
        const archived = get().personalViewArchive[viewId];
        if (!archived) return false;
        set((state) => {
          const { [viewId]: _, ...restArchive } = state.personalViewArchive;
          return {
            personalViewMap: { ...state.personalViewMap, [viewId]: archived },
            personalViewArchive: restArchive,
          };
        });
        return true;
      },
    }),
    {
      name: LocalStorageKeys.PersonalViewMap,
    }
  )
);
