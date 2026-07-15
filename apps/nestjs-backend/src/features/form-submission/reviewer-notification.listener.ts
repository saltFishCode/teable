import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { has } from 'lodash';
import type {
  IChangeRecord,
  IChangeValue,
  RecordCreateEvent,
  RecordUpdateEvent,
} from '../../event-emitter/events';
import { Events } from '../../event-emitter/events';
import { FieldOpenApiService } from '../field/open-api/field-open-api.service';
import {
  WORK_ORDER_STAGES,
  WORK_ORDER_SUBMITTED_STATUS,
  type IWorkOrderStage,
} from './form-submission-schema';
import { WorkOrderAssignmentNotificationService } from './work-order-assignment-notification.service';

type IListenerEvent = RecordCreateEvent | RecordUpdateEvent;

// 有审核人员且有制作状态的工序（issue #159：一原→二原作监）。
const reviewStages: IWorkOrderStage[] = WORK_ORDER_STAGES.filter(
  (stage) => Boolean(stage.reviewerFieldName) && Boolean(stage.productionStatusFieldName)
);

// SingleSelect 单元格值是选项名字符串；容错处理对象表示。
const toStatusText = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    return value;
  }
  if (value && typeof value === 'object' && 'title' in value) {
    const title = (value as { title?: unknown }).title;
    return typeof title === 'string' ? title : undefined;
  }
  return undefined;
};

const extractNewValue = (change: IChangeValue | unknown): unknown =>
  has(change, 'newValue') ? (change as IChangeValue).newValue : change;

const extractOldValue = (change: IChangeValue | unknown): unknown =>
  has(change, 'oldValue') ? (change as IChangeValue).oldValue : undefined;

/**
 * issue #159：工序「制作状态」变为「已提交」时通知该工序的审核人员。
 * 覆盖所有把状态改成已提交的路径（工单对话框提交 / 表格里手改），因为它们最终都提交记录
 * 并触发 TABLE_RECORD_UPDATE。审核人员字段以 shouldNotify:false 建立，指派本身不发通知。
 */
@Injectable()
export class ReviewerNotificationListener {
  private readonly logger = new Logger(ReviewerNotificationListener.name);

  constructor(
    private readonly fieldOpenApiService: FieldOpenApiService,
    private readonly workOrderAssignmentNotificationService: WorkOrderAssignmentNotificationService
  ) {}

  @OnEvent(Events.TABLE_RECORD_CREATE, { async: true })
  @OnEvent(Events.TABLE_RECORD_UPDATE, { async: true })
  private async listener(listenerEvent: IListenerEvent): Promise<void> {
    if (!reviewStages.length) {
      return;
    }

    const {
      payload: { tableId, record },
      context: { user },
    } = listenerEvent;
    const records = (Array.isArray(record) ? record : [record]).filter(Boolean) as IChangeRecord[];

    // 廉价前置过滤：没有任何单元格被改成「已提交」就直接返回，避免每次记录更新都查字段。
    if (!this.hasSubmittedValue(records)) {
      return;
    }

    try {
      const hits = await this.collectSubmittedStages(tableId, records);
      const fromUserId = user?.id ?? '';
      for (const { recordId, stage } of hits) {
        await this.workOrderAssignmentNotificationService.notifyReviewerForSubmittedStage({
          tableId,
          recordId,
          stage,
          fromUserId,
        });
      }
    } catch (error) {
      // 通知是副作用，不能影响主流程。
      this.logger.error('[ReviewerNotification] notify reviewers failed', error as Error);
    }
  }

  private hasSubmittedValue(records: IChangeRecord[]): boolean {
    return records.some((changeRecord) =>
      Object.values(changeRecord.fields ?? {}).some(
        (change) => toStatusText(extractNewValue(change)) === WORK_ORDER_SUBMITTED_STATUS
      )
    );
  }

  /**
   * 该字段本次是否「刚变成」已提交；是则返回它所属的工序。
   * 老值已是已提交则返回 undefined，避免改其它字段时重复通知。
   */
  private matchSubmittedStage(
    fieldId: string,
    change: unknown,
    fieldIdToName: Map<string, string>,
    statusFieldNameToStage: Map<string, IWorkOrderStage>
  ): IWorkOrderStage | undefined {
    const stage = statusFieldNameToStage.get(fieldIdToName.get(fieldId) ?? '');
    if (!stage) {
      return undefined;
    }
    if (toStatusText(extractNewValue(change)) !== WORK_ORDER_SUBMITTED_STATUS) {
      return undefined;
    }
    if (toStatusText(extractOldValue(change)) === WORK_ORDER_SUBMITTED_STATUS) {
      return undefined;
    }
    return stage;
  }

  private async collectSubmittedStages(
    tableId: string,
    records: IChangeRecord[]
  ): Promise<{ recordId: string; stage: IWorkOrderStage }[]> {
    const fields = await this.fieldOpenApiService.getFields(tableId, { filterHidden: false });
    const fieldIdToName = new Map(fields.map((field) => [field.id, field.name]));
    const statusFieldNameToStage = new Map(
      reviewStages.map((stage) => [stage.productionStatusFieldName as string, stage])
    );

    const hits: { recordId: string; stage: IWorkOrderStage }[] = [];
    for (const changeRecord of records) {
      if (!changeRecord.id || !changeRecord.fields) {
        continue;
      }
      for (const [fieldId, change] of Object.entries(changeRecord.fields)) {
        const stage = this.matchSubmittedStage(
          fieldId,
          change,
          fieldIdToName,
          statusFieldNameToStage
        );
        if (stage) {
          hits.push({ recordId: changeRecord.id, stage });
        }
      }
    }
    return hits;
  }
}
