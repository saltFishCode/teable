import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import type { IUserCellValue } from '@teable/core';
import {
  FieldKeyType,
  generateNotificationId,
  NotificationSeverityEnum,
  NotificationTypeEnum,
} from '@teable/core';
import { PrismaService } from '@teable/db-main-prisma';
import { Knex } from 'knex';
import { has, isEmpty, uniq } from 'lodash';
import { InjectModel } from 'nest-knexjs';
import {
  PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME,
  WORK_ORDER_STAGES,
  WORK_ORDER_SUBMITTED_STATUS,
  type IWorkOrderStage,
} from '../../features/form-submission/form-submission-schema';
import { RecordService } from '../../features/record/record.service';
import type { IChangeRecord, IChangeValue, RecordCreateEvent, RecordUpdateEvent } from '../events';
import { Events } from '../events';

type IListenerEvent = RecordCreateEvent | RecordUpdateEvent;

type ITableFieldMeta = {
  baseId: string;
  tableName: string;
  fieldIdToName: Map<string, string>;
};

// 有审核人员且有制作状态的工序（issue #159：一原→二原作监）。
const reviewStages: IWorkOrderStage[] = WORK_ORDER_STAGES.filter(
  (stage) => Boolean(stage.reviewerFieldName) && Boolean(stage.productionStatusFieldName)
);

// SingleSelect 单元格值是选项名字符串；容错处理对象/数组表示。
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

const extractChangedValue = (change: IChangeValue | unknown): unknown =>
  has(change, 'newValue') ? (change as IChangeValue).newValue : change;

const extractOldValue = (change: IChangeValue | unknown): unknown =>
  has(change, 'oldValue') ? (change as IChangeValue).oldValue : undefined;

const getUserIds = (value: unknown): string[] => {
  if (!value) {
    return [];
  }
  const users = Array.isArray(value) ? value : [value];
  return users
    .map((user) =>
      user && typeof user === 'object' && typeof (user as IUserCellValue).id === 'string'
        ? (user as IUserCellValue).id
        : undefined
    )
    .filter((id): id is string => Boolean(id));
};

/**
 * issue #159：工序「制作状态」变为「已提交」时，通知该工序的审核人员。
 * 覆盖所有把状态改成已提交的路径（指派对话框提交 / grid 手改），因为它们最终都提交
 * 记录并触发 TABLE_RECORD_UPDATE。审核人员字段以 shouldNotify:false 建立，指派本身不发通知。
 */
@Injectable()
export class ReviewerNotificationListener {
  private readonly logger = new Logger(ReviewerNotificationListener.name);

  constructor(
    private readonly prismaService: PrismaService,
    private readonly recordService: RecordService,
    @InjectModel('CUSTOM_KNEX') private readonly knex: Knex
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

    // 廉价前置过滤：没有任何单元格被改成「已提交」就直接返回，避免每次记录更新都查库。
    if (!this.hasSubmittedTransition(records)) {
      return;
    }

    const meta = await this.fetchTableFieldMeta(tableId);
    if (!meta || meta.fieldIdToName.size === 0) {
      return;
    }

    const statusFieldNameToStage = new Map(
      reviewStages.map((stage) => [stage.productionStatusFieldName as string, stage])
    );

    // recordId -> 该记录本次刚变成「已提交」的工序集合
    const hitStagesByRecord = new Map<string, Set<IWorkOrderStage>>();
    for (const changeRecord of records) {
      this.collectSubmittedStages(changeRecord, meta, statusFieldNameToStage, hitStagesByRecord);
    }

    if (hitStagesByRecord.size === 0) {
      return;
    }

    const fromUserId = user?.id ?? '';
    for (const [recordId, stages] of hitStagesByRecord) {
      await this.notifyReviewersForRecord(tableId, recordId, [...stages], meta, fromUserId);
    }
  }

  private hasSubmittedTransition(records: IChangeRecord[]): boolean {
    return records.some((changeRecord) =>
      Object.values(changeRecord.fields ?? {}).some(
        (change) => toStatusText(extractChangedValue(change)) === WORK_ORDER_SUBMITTED_STATUS
      )
    );
  }

  private collectSubmittedStages(
    changeRecord: IChangeRecord,
    meta: ITableFieldMeta,
    statusFieldNameToStage: Map<string, IWorkOrderStage>,
    hitStagesByRecord: Map<string, Set<IWorkOrderStage>>
  ): void {
    const recordId = changeRecord.id;
    if (!recordId || !changeRecord.fields) {
      return;
    }
    for (const [fieldId, change] of Object.entries(changeRecord.fields)) {
      const fieldName = meta.fieldIdToName.get(fieldId);
      if (!fieldName) {
        continue;
      }
      const stage = statusFieldNameToStage.get(fieldName);
      if (!stage) {
        continue;
      }
      if (toStatusText(extractChangedValue(change)) !== WORK_ORDER_SUBMITTED_STATUS) {
        continue;
      }
      // 仅在「变成」已提交的跳变时通知：老值已是已提交则跳过（避免其它字段改动时重复通知）。
      if (toStatusText(extractOldValue(change)) === WORK_ORDER_SUBMITTED_STATUS) {
        continue;
      }
      const stages = hitStagesByRecord.get(recordId) ?? new Set<IWorkOrderStage>();
      stages.add(stage);
      hitStagesByRecord.set(recordId, stages);
    }
  }

  private async notifyReviewersForRecord(
    tableId: string,
    recordId: string,
    stages: IWorkOrderStage[],
    meta: ITableFieldMeta,
    fromUserId: string
  ): Promise<void> {
    let recordFields: Record<string, unknown>;
    try {
      const rec = await this.recordService.getRecord(
        tableId,
        recordId,
        { fieldKeyType: FieldKeyType.Name },
        false
      );
      recordFields = rec.fields;
    } catch (error) {
      this.logger.error(`[ReviewerNotification] read record ${recordId} failed`, error as Error);
      return;
    }

    const shotNo =
      typeof recordFields[PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME] === 'string'
        ? (recordFields[PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME] as string).trim()
        : undefined;

    for (const stage of stages) {
      const reviewerIds = uniq(getUserIds(recordFields[stage.reviewerFieldName as string]));
      for (const reviewerId of reviewerIds) {
        // 提交人 == 审核人 时不自通知。
        if (!reviewerId || reviewerId === fromUserId) {
          continue;
        }
        await this.createReviewNotification({
          fromUserId: fromUserId || reviewerId,
          toUserId: reviewerId,
          baseId: meta.baseId,
          tableId,
          recordId,
          stageName: stage.stageName,
          shotNo,
        });
      }
    }
  }

  private async createReviewNotification(params: {
    fromUserId: string;
    toUserId: string;
    baseId: string;
    tableId: string;
    recordId: string;
    stageName: string;
    shotNo?: string;
  }): Promise<void> {
    const prefix = params.shotNo ? `${params.shotNo} · ` : '';
    const message = `${prefix}${params.stageName}已提交，待审核`;
    try {
      await this.prismaService.txClient().notification.create({
        data: {
          id: generateNotificationId(),
          fromUserId: params.fromUserId,
          toUserId: params.toUserId,
          type: NotificationTypeEnum.System,
          message,
          messageI18n: null,
          severity: NotificationSeverityEnum.Info,
          urlPath: `/base/${params.baseId}/table/${params.tableId}?recordId=${params.recordId}`,
          isRead: false,
          createdBy: params.fromUserId,
        },
      });
    } catch (error) {
      this.logger.error('[ReviewerNotification] create notification failed', error as Error);
    }
  }

  private async fetchTableFieldMeta(tableId: string): Promise<ITableFieldMeta | undefined> {
    const sql = this.knex
      .select({
        baseId: 'tm.base_id',
        tableName: 'tm.name',
        fieldId: 'f.id',
        fieldName: 'f.name',
      })
      .from(this.knex.ref('table_meta').as('tm'))
      .join(this.knex.ref('field').as('f'), (clause) => {
        clause.on('tm.id', 'f.table_id').andOnNull('tm.deleted_time').andOnNull('f.deleted_time');
      })
      .where('f.table_id', tableId)
      .toQuery();

    const rows = await this.prismaService
      .txClient()
      .$queryRawUnsafe<
        { baseId: string; tableName: string; fieldId: string; fieldName: string }[]
      >(sql);

    if (isEmpty(rows)) {
      return undefined;
    }

    const fieldIdToName = new Map(rows.map((row) => [row.fieldId, row.fieldName]));
    return {
      baseId: rows[0].baseId,
      tableName: rows[0].tableName,
      fieldIdToName,
    };
  }
}
