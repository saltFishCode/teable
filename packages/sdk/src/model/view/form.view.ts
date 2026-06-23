import { FormViewCore } from '@teable/core';
import { updateViewOptions } from '@teable/openapi';
import { Mixin } from 'ts-mixer';
import { requestWrap } from '../../utils/requestWrap';
import { View } from './view';

export class FormView extends Mixin(FormViewCore, View) {
  // 只透传调用方显式传入的字段(后端按 {...old, ...new} 合并),避免把未传字段写成 undefined 覆盖其它选项。
  async updateOption(options: Partial<FormView['options']>) {
    return await requestWrap(updateViewOptions)(this.tableId, this.id, { options });
  }
}
