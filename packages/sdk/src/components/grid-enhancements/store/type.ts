import type { IGroupHeaderRef } from '@teable/openapi';
import type { IFieldInstance, Record } from '../../../model';
import type { IPosition, IRectangle } from '../../grid/interface';

export interface IHeaderMenu {
  fields: IFieldInstance[];
  position: IPosition;
  aiEnable?: boolean;
  onAutoFill?: (fieldId: string) => void;
  onSelectionClear?: () => void;
  addToChat?: () => void;
}

export interface IRecordMenu {
  // only single select record
  record?: Record;
  neighborRecords?: (Record | null)[];
  isMultipleSelected?: boolean;
  position: IPosition;
  deleteRecords?: () => Promise<void>;
  insertRecord?: (anchorId: string, position: 'before' | 'after', num: number) => void;
  duplicateRecord?: () => Promise<void>;
  copyRecordUrl?: () => Promise<void>;
  viewRecordHistory?: () => Promise<void>;
  addRecordComment?: () => Promise<void>;
  addToChat?: () => void;
  // Current background color token of the single selected record (a `Colors` enum value), if any.
  rowColor?: string;
  // Set (color token) or clear (null) the background color of the targeted row(s).
  setRowColor?: (color: string | null) => Promise<void> | void;
  // Current background color token of the single selected cell (a `Colors` enum value), if any.
  cellColor?: string;
  // Set (color token) or clear (null) the background color of the targeted cell(s). Only present for cell selections.
  setCellColor?: (color: string | null) => Promise<void> | void;
}

export interface IStatisticMenu {
  fieldId: string;
  position: IRectangle;
}

export interface IGroupHeaderMenu {
  groupId: string;
  position: IPosition;
  allGroupHeaderRefs: IGroupHeaderRef[] | null;
}
