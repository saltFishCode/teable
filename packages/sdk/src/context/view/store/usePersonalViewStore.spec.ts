import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { usePersonalViewStore } from './usePersonalViewStore';

const VIEW_ID = 'viwIssue96';
// A representative personal view config blob (shape is opaque to the store).
const CONFIG = {
  id: VIEW_ID,
  type: 'grid',
  filter: { conjunction: 'and', filterSet: [] },
  options: { rowHeight: 'tall' },
  columnMeta: { fldA: { width: 240, order: 1 } },
};

const reset = () => usePersonalViewStore.setState({ personalViewMap: {}, personalViewArchive: {} });

describe('usePersonalViewStore archive/restore (issue #96)', () => {
  beforeEach(reset);
  afterEach(reset);

  it('archives the config on removePersonalView instead of discarding it', () => {
    const store = usePersonalViewStore.getState();
    store.setPersonalViewMap(VIEW_ID, () => CONFIG);
    expect(usePersonalViewStore.getState().isPersonalView(VIEW_ID)).toBe(true);

    store.removePersonalView(VIEW_ID);

    const state = usePersonalViewStore.getState();
    expect(state.isPersonalView(VIEW_ID)).toBe(false);
    expect(state.personalViewMap[VIEW_ID]).toBeUndefined();
    expect(state.personalViewArchive[VIEW_ID]).toEqual(CONFIG);
  });

  it('restores the archived config and clears the archive entry', () => {
    const store = usePersonalViewStore.getState();
    store.setPersonalViewMap(VIEW_ID, () => CONFIG);
    store.removePersonalView(VIEW_ID);

    const restored = usePersonalViewStore.getState().restorePersonalView(VIEW_ID);

    const state = usePersonalViewStore.getState();
    expect(restored).toBe(true);
    expect(state.isPersonalView(VIEW_ID)).toBe(true);
    expect(state.personalViewMap[VIEW_ID]).toEqual(CONFIG);
    expect(state.personalViewArchive[VIEW_ID]).toBeUndefined();
  });

  it('returns false when there is nothing to restore', () => {
    expect(usePersonalViewStore.getState().restorePersonalView('viwNothing')).toBe(false);
  });

  it('keeps the config intact across a full off -> on toggle cycle', () => {
    const store = usePersonalViewStore.getState();
    // open personal view + configure it
    store.setPersonalViewMap(VIEW_ID, () => CONFIG);
    // toggle off to look at the collaborative state
    store.removePersonalView(VIEW_ID);
    expect(usePersonalViewStore.getState().isPersonalView(VIEW_ID)).toBe(false);
    // toggle back on -> previous config is restored, not reset to the collaborative baseline
    usePersonalViewStore.getState().restorePersonalView(VIEW_ID);
    expect(usePersonalViewStore.getState().personalViewMap[VIEW_ID]).toEqual(CONFIG);
  });
});
