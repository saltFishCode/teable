import type { IViewVo } from '@teable/core';
import { useCallback, useContext } from 'react';
import { type IProxyPersonalView } from '../context';
import { PersonalViewContext } from '../context/view/PersonalViewContext';
import { useResolvedPersonalViewStore } from '../context/view/store';
import { generatePersonalViewProps, validatePersonalViewProps } from '../utils/personalView';
import { useFields } from './use-fields';
import { useView } from './use-view';

export const usePersonalView = () => {
  const { isPersonalView, personalViewMap, personalViewCommonQuery, personalViewAggregationQuery } =
    useContext(PersonalViewContext);
  const { removePersonalView, setPersonalViewMap, restorePersonalView } =
    useResolvedPersonalViewStore();

  const view = useView();
  const fields = useFields({ withHidden: true, withDenied: true });
  const viewId = view?.id ?? '';

  const closePersonalView = () => {
    removePersonalView(viewId);
  };

  const openPersonalView = useCallback(() => {
    // Restore the previously archived personal config if one exists, so toggling personal
    // view off then on keeps the user's configuration. Re-validate it against the current
    // fields in case fields changed while personal view was closed. Otherwise seed a fresh
    // config from the current (collaborative) view.
    if (restorePersonalView(viewId)) {
      setPersonalViewMap(viewId, (prev) => validatePersonalViewProps(prev as IViewVo, fields));
      return;
    }
    setPersonalViewMap(viewId, (prev) => {
      return { ...prev, ...generatePersonalViewProps(view) };
    });
  }, [viewId, restorePersonalView, setPersonalViewMap, fields, view]);

  const syncViewProperties = async () => {
    await (view as IProxyPersonalView)?.syncViewProperties?.();
  };

  return {
    isPersonalView,
    personalViewMap,
    personalViewCommonQuery,
    personalViewAggregationQuery,
    openPersonalView,
    closePersonalView,
    syncViewProperties,
  };
};
