import { Injectable } from '@nestjs/common';
import {
  FieldKeyType,
  HttpErrorCode,
  NotificationSeverityEnum,
  NotificationTypeEnum,
  generateNotificationId,
  type IAttachmentCellValue,
  type IAttachmentCellValueRo,
  type FieldType,
  type IFieldVo,
  type IUserCellValue,
} from '@teable/core';
import { PrismaService } from '@teable/db-main-prisma';
import type {
  INotificationWorkOrderAssignmentVo,
  ISubmitNotificationWorkOrderAssignmentRo,
  IWorkOrderAssignmentRole,
} from '@teable/openapi';
import { CustomHttpException } from '../../custom.exception';
import { FieldOpenApiService } from '../field/open-api/field-open-api.service';
import { RecordOpenApiService } from '../record/open-api/record-open-api.service';
import { RecordService } from '../record/record.service';
import {
  canStageStart,
  canStageSubmit,
  type IInspectionWorkOrderStage,
  type IStartableWorkOrderStage,
  type ISubmittableWorkOrderStage,
  isInspectionStage,
  PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME,
  PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME,
  PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME,
  WORK_ORDER_STAGES,
  type IWorkOrderStage,
} from './form-submission-schema';

type IWorkOrderAssignmentTaskState = 'pending' | 'submitted' | 'expired';

type INotificationMessagePayload = {
  i18nKey?: string;
  context?: Record<string, unknown>;
};

type IWorkOrderAssignmentContext = {
  kind: 'workOrderAssignment';
  tableId: string;
  recordId: string;
  process: string;
  sourceProcess?: string;
  shotNo?: string;
  dispatchDate?: string;
  eventType?: 'assign' | 'submit' | 'rework' | 'checkOk' | 'review';
  // 收件人在这条通知里的角色（issue #159 stage2）；缺省 worker，兼容既有通知。
  role?: IWorkOrderAssignmentRole;
  fieldName: string;
  assignedAt: string;
  taskState: IWorkOrderAssignmentTaskState;
  taskStateTime?: string;
};

type IAssignmentField = {
  name: string;
  type: FieldType;
  value: unknown;
  editable: boolean;
};

type IAssignmentSection = {
  process: string;
  fields: IAssignmentField[];
};

type IResolvedAssignment = {
  notification: {
    id: string;
    fromUserId: string;
    toUserId: string;
    isRead: boolean;
    messageI18n: string | null;
    createdTime: Date;
  };
  context: IWorkOrderAssignmentContext;
  effectiveTaskState: IWorkOrderAssignmentTaskState;
  baseId: string;
  tableName: string;
  record: {
    id: string;
    fields: Record<string, unknown>;
  };
  stage: IWorkOrderStage;
  currentStage: IAssignmentSection;
  previousStages: IAssignmentSection[];
  allStages: IAssignmentSection[];
  existingArtifacts: IAttachmentCellValue;
  assigner: {
    id: string;
    name: string;
    avatarUrl: string | null;
  } | null;
};

const workOrderAssignmentKind = 'workOrderAssignment';
const workOrderSubmittedStatus = '已提交';
const workOrderCheckOkStatus = '检查ok';
const workOrderReworkStatus = '返修中';

@Injectable()
export class WorkOrderAssignmentNotificationService {
  constructor(
    private readonly prismaService: PrismaService,
    private readonly fieldOpenApiService: FieldOpenApiService,
    private readonly recordService: RecordService,
    private readonly recordOpenApiService: RecordOpenApiService
  ) {}

  async getAssignment(
    userId: string,
    notificationId: string
  ): Promise<INotificationWorkOrderAssignmentVo> {
    const resolved = await this.resolveAssignment(userId, notificationId);
    return this.buildAssignmentVo(resolved);
  }

  async submitAssignment(
    userId: string,
    notificationId: string,
    submitRo: ISubmitNotificationWorkOrderAssignmentRo
  ): Promise<INotificationWorkOrderAssignmentVo> {
    const resolved = await this.resolveAssignment(userId, notificationId);
    if (resolved.effectiveTaskState === 'expired') {
      throw new CustomHttpException('当前分配已失效，无法提交', HttpErrorCode.RESTRICTED_RESOURCE);
    }

    const now = new Date().toISOString();
    const action = submitRo.action ?? 'submit';
    const stageValues: Record<string, unknown> = {};
    let nextPendingStage: IWorkOrderStage | undefined;
    let previousPendingStage: IWorkOrderStage | undefined;
    let notifyProducer = false;
    let notifyReworkWorker = false;
    let nextTaskState: IWorkOrderAssignmentTaskState = 'pending';
    let markRead = false;

    if (
      submitRo.remark !== undefined &&
      this.hasStageField(resolved.currentStage, resolved.stage.remarkFieldName)
    ) {
      stageValues[resolved.stage.remarkFieldName!] = submitRo.remark;
    }

    switch (action) {
      case 'start':
        this.assertStartableStage(resolved.stage);
        stageValues[this.getStartStatusFieldName(resolved.stage)] = resolved.stage.startStatus;
        break;
      case 'checkOk':
        this.assertInspectionStage(resolved.stage);
        this.assertStageFieldExists(
          resolved.currentStage,
          resolved.stage.inspectionStatusFieldName
        );
        stageValues[resolved.stage.inspectionStatusFieldName] = workOrderCheckOkStatus;
        notifyProducer = true;
        nextTaskState = 'submitted';
        markRead = true;
        break;
      case 'rework':
        this.assertInspectionStage(resolved.stage);
        this.assertStageFieldExists(
          resolved.currentStage,
          resolved.stage.inspectionStatusFieldName
        );
        previousPendingStage = this.getPreviousStage(resolved.stage);
        if (!previousPendingStage) {
          throw new CustomHttpException(
            `工序「${resolved.stage.stageName}」缺少返修目标工序`,
            HttpErrorCode.VALIDATION_ERROR
          );
        }
        if (!previousPendingStage.productionStatusFieldName) {
          throw new CustomHttpException(
            `工序「${previousPendingStage.stageName}」缺少返修状态字段`,
            HttpErrorCode.VALIDATION_ERROR
          );
        }
        stageValues[resolved.stage.inspectionStatusFieldName] = workOrderReworkStatus;
        stageValues[previousPendingStage.productionStatusFieldName] = workOrderReworkStatus;
        nextTaskState = 'submitted';
        markRead = true;
        break;
      // 审核人员视角（issue #159 stage2）：写本工序「制作状态」，不涉及动检/色检的检查状态字段。
      case 'reviewOk':
      case 'reviewRework': {
        const statusFieldName = this.assertReviewableStage(resolved);
        stageValues[statusFieldName] =
          action === 'reviewOk' ? workOrderCheckOkStatus : workOrderReworkStatus;
        // 返修：把本工序原有人员重新拉回待办（下方 notifyStageAssignee）。
        notifyReworkWorker = action === 'reviewRework';
        nextTaskState = 'submitted';
        markRead = true;
        break;
      }
      case 'submit':
      default: {
        this.assertSubmittableStage(resolved.stage);
        const nextArtifacts = this.mergeAttachments(
          resolved.existingArtifacts,
          submitRo.attachments ?? []
        );
        stageValues[resolved.stage.pieceworkFieldName] =
          submitRo.piecework ??
          this.toNumber(resolved.record.fields[resolved.stage.pieceworkFieldName]);
        stageValues[resolved.stage.artifactFieldName] = nextArtifacts;
        stageValues[resolved.stage.dueFieldName] = now;
        if (resolved.stage.productionStatusFieldName) {
          stageValues[resolved.stage.productionStatusFieldName] = workOrderSubmittedStatus;
        }
        nextPendingStage = this.getNextStage(resolved.stage);
        nextTaskState = 'submitted';
        markRead = true;
        break;
      }
    }

    await this.recordOpenApiService.updateRecord(
      resolved.context.tableId,
      resolved.context.recordId,
      {
        fieldKeyType: FieldKeyType.Name,
        typecast: true,
        record: { fields: stageValues },
      }
    );

    if (markRead || nextTaskState !== 'pending') {
      await this.updateAssignmentNotificationContext(resolved.notification, {
        taskState: nextTaskState,
        taskStateTime: now,
        isRead: markRead,
      });
    }

    if (action === 'submit' && nextPendingStage) {
      await this.notifyStageAssignee(
        resolved,
        nextPendingStage,
        `${resolved.stage.stageName} 已提交`,
        now,
        'submit'
      );
    }

    if (notifyProducer) {
      const producerStage = WORK_ORDER_STAGES.find((stage) => stage.stageName === '制片');
      if (producerStage) {
        await this.notifyStageAssignee(
          resolved,
          producerStage,
          `${resolved.stage.stageName} ${workOrderCheckOkStatus}`,
          now,
          'checkOk'
        );
      }
    }

    if (action === 'rework' && previousPendingStage) {
      await this.notifyStageAssignee(
        resolved,
        previousPendingStage,
        `${resolved.stage.stageName} ${workOrderReworkStatus}`,
        now,
        'rework'
      );
    }

    // 审核返修：通知本工序「原有人员」重新制作（issue #159 stage2）。
    // notifyStageAssignee 读的就是 stage.personFieldName，传本工序即命中原工人。
    if (notifyReworkWorker) {
      await this.notifyStageAssignee(
        resolved,
        resolved.stage,
        `${resolved.stage.stageName} ${workOrderReworkStatus}`,
        now,
        'rework'
      );
    }

    return this.getAssignment(userId, notificationId);
  }

  private async resolveAssignment(
    userId: string,
    notificationId: string
  ): Promise<IResolvedAssignment> {
    const { notification, context } = await this.getAssignmentNotification(userId, notificationId);
    const stage = this.resolveStage(context.process);
    const [fields, record, tableMeta, assigner] = await Promise.all([
      this.fieldOpenApiService.getFields(context.tableId, { filterHidden: false }),
      this.recordService.getRecord(
        context.tableId,
        context.recordId,
        {
          fieldKeyType: FieldKeyType.Name,
        },
        false
      ),
      this.prismaService.tableMeta.findUnique({
        where: { id: context.tableId },
        select: { baseId: true, name: true },
      }),
      notification.fromUserId
        ? this.prismaService.user.findUnique({
            where: { id: notification.fromUserId },
            select: { id: true, name: true, avatar: true },
          })
        : null,
    ]);

    const fieldMap = new Map(fields.map((field) => [field.name, field]));
    this.assertAssignmentField(fieldMap, stage.personFieldName);
    if (canStageSubmit(stage)) {
      this.assertAssignmentField(fieldMap, stage.pieceworkFieldName);
      this.assertAssignmentField(fieldMap, stage.artifactFieldName);
      this.assertAssignmentField(fieldMap, stage.dueFieldName);
    }
    if (stage.productionStatusFieldName) {
      this.assertAssignmentField(fieldMap, stage.productionStatusFieldName);
    }

    const assigneeIds = this.getUserIds(record.fields[stage.personFieldName]);
    const effectiveTaskState: IWorkOrderAssignmentTaskState = assigneeIds.includes(userId)
      ? context.taskState
      : 'expired';
    let taskStateTime = context.taskStateTime;

    if (effectiveTaskState === 'expired' && context.taskState !== 'expired') {
      taskStateTime = new Date().toISOString();
      await this.updateAssignmentNotificationContext(notification, {
        taskState: 'expired',
        taskStateTime,
      });
    }

    const role = context.role ?? 'worker';
    const allStages = WORK_ORDER_STAGES.map((item) =>
      this.buildAssignmentSection(item, fields, record.fields, stage, role)
    );
    const currentStage =
      allStages.find((item) => item.process === stage.stageName) ??
      this.buildAssignmentSection(stage, fields, record.fields, stage, role);
    const previousStages = allStages.slice(
      0,
      WORK_ORDER_STAGES.findIndex((item) => item.stageName === stage.stageName)
    );

    return {
      notification,
      context: {
        ...context,
        taskState: effectiveTaskState,
        taskStateTime,
      },
      effectiveTaskState,
      baseId: tableMeta?.baseId ?? '',
      tableName: tableMeta?.name ?? '',
      record: {
        id: record.id,
        fields: record.fields,
      },
      stage,
      currentStage,
      previousStages,
      allStages,
      existingArtifacts: stage.artifactFieldName
        ? this.getAttachmentValue(record.fields[stage.artifactFieldName])
        : [],
      assigner: assigner
        ? {
            id: assigner.id,
            name: assigner.name,
            avatarUrl: assigner.avatar,
          }
        : null,
    };
  }

  private async getAssignmentNotification(userId: string, notificationId: string) {
    const notification = await this.prismaService.notification.findFirst({
      where: {
        id: notificationId,
        toUserId: userId,
      },
      select: {
        id: true,
        fromUserId: true,
        toUserId: true,
        isRead: true,
        messageI18n: true,
        createdTime: true,
      },
    });

    if (!notification) {
      throw new CustomHttpException('通知不存在', HttpErrorCode.NOT_FOUND);
    }

    const context = this.parseAssignmentContext(notification.messageI18n);
    if (!context) {
      throw new CustomHttpException('该通知暂不支持作品提交', HttpErrorCode.VALIDATION_ERROR);
    }

    return { notification, context };
  }

  private parseAssignmentContext(messageI18n?: string | null): IWorkOrderAssignmentContext | null {
    if (!messageI18n) {
      return null;
    }

    try {
      const parsed = JSON.parse(messageI18n) as INotificationMessagePayload;
      const context = parsed?.context;
      if (!context || context.kind !== workOrderAssignmentKind) {
        return null;
      }
      const { tableId, recordId, process, fieldName, assignedAt, taskState, taskStateTime, role } =
        context;
      if (
        typeof tableId !== 'string' ||
        typeof recordId !== 'string' ||
        typeof process !== 'string' ||
        typeof fieldName !== 'string' ||
        typeof assignedAt !== 'string'
      ) {
        return null;
      }

      return {
        kind: workOrderAssignmentKind,
        tableId,
        recordId,
        process,
        fieldName,
        assignedAt,
        taskState: this.normalizeTaskState(taskState),
        taskStateTime: typeof taskStateTime === 'string' ? taskStateTime : undefined,
        // issue #159 stage2：审核视角标记，缺省 worker（既有通知无此字段）。
        role: role === 'reviewer' ? 'reviewer' : 'worker',
      };
    } catch {
      return null;
    }
  }

  private normalizeTaskState(value: unknown): IWorkOrderAssignmentTaskState {
    return value === 'submitted' || value === 'expired' ? value : 'pending';
  }

  private resolveStage(process: string): IWorkOrderStage {
    const stage = WORK_ORDER_STAGES.find((item) => item.stageName === process);
    if (!stage) {
      throw new CustomHttpException(`未知分配阶段「${process}」`, HttpErrorCode.VALIDATION_ERROR);
    }
    return stage;
  }

  private assertInspectionStage(
    stage: IWorkOrderStage
  ): asserts stage is IInspectionWorkOrderStage {
    if (!isInspectionStage(stage)) {
      throw new CustomHttpException(
        `工序「${stage.stageName}」不支持检查结果操作`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }
  }

  private assertSubmittableStage(
    stage: IWorkOrderStage
  ): asserts stage is ISubmittableWorkOrderStage {
    if (!canStageSubmit(stage)) {
      throw new CustomHttpException(
        `工序「${stage.stageName}」不支持提交操作`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }
  }

  private assertStartableStage(stage: IWorkOrderStage): asserts stage is IStartableWorkOrderStage {
    if (!canStageStart(stage)) {
      throw new CustomHttpException(
        `工序「${stage.stageName}」不支持开始操作`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }
  }

  /**
   * 审核动作（reviewOk / reviewRework）的前置校验（issue #159 stage2）：
   * 只有「审核人员」角色的通知能调用，且该工序必须有审核人员字段 + 制作状态字段。
   * 返回要写入的「制作状态」字段名。
   */
  private assertReviewableStage(resolved: IResolvedAssignment): string {
    if (resolved.context.role !== 'reviewer') {
      throw new CustomHttpException(
        '当前分配不是审核任务，无法执行审核操作',
        HttpErrorCode.RESTRICTED_RESOURCE
      );
    }
    const { stage } = resolved;
    if (!stage.reviewerFieldName || !stage.productionStatusFieldName) {
      throw new CustomHttpException(
        `工序「${stage.stageName}」不支持审核操作`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }
    this.assertStageFieldExists(resolved.currentStage, stage.productionStatusFieldName);
    return stage.productionStatusFieldName;
  }

  private getStageIndex(stage: IWorkOrderStage) {
    return WORK_ORDER_STAGES.findIndex((item) => item.stageName === stage.stageName);
  }

  private getNextStage(stage: IWorkOrderStage) {
    const index = this.getStageIndex(stage);
    return index >= 0 ? WORK_ORDER_STAGES[index + 1] : undefined;
  }

  private getPreviousStage(stage: IWorkOrderStage) {
    const index = this.getStageIndex(stage);
    return index > 0 ? WORK_ORDER_STAGES[index - 1] : undefined;
  }

  private getStartStatusFieldName(stage: IWorkOrderStage) {
    if (stage.inspectionStatusFieldName) {
      return stage.inspectionStatusFieldName;
    }
    if (stage.productionStatusFieldName) {
      return stage.productionStatusFieldName;
    }
    throw new CustomHttpException(
      `工序「${stage.stageName}」缺少开始状态字段`,
      HttpErrorCode.VALIDATION_ERROR
    );
  }

  private assertAssignmentField(fieldMap: Map<string, IFieldVo>, fieldName: string) {
    if (!fieldMap.has(fieldName)) {
      throw new CustomHttpException(
        `源表缺少必要字段「${fieldName}」，请先执行模板更新`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }
  }

  private hasStageField(section: IAssignmentSection, fieldName?: string): fieldName is string {
    return Boolean(fieldName && section.fields.some((field) => field.name === fieldName));
  }

  private assertStageFieldExists(section: IAssignmentSection, fieldName?: string) {
    if (!this.hasStageField(section, fieldName)) {
      throw new CustomHttpException(
        `源表缺少必要字段「${fieldName}」，请先执行模板更新`,
        HttpErrorCode.VALIDATION_ERROR
      );
    }
  }

  private buildAssignmentSection(
    stage: IWorkOrderStage,
    fields: IFieldVo[],
    recordFields: Record<string, unknown>,
    currentStage: IWorkOrderStage,
    // issue #159 stage2：审核人员只读查看产物/计件/备注，不可编辑。
    role: IWorkOrderAssignmentRole = 'worker'
  ): IAssignmentSection {
    const fieldMap = new Map(fields.map((field) => [field.name, field]));
    return {
      process: stage.stageName,
      fields: stage.sectionFieldNames
        .map((fieldName) => fieldMap.get(fieldName))
        .filter((field): field is IFieldVo => Boolean(field))
        .map((field) => ({
          name: field.name,
          type: field.type,
          value: recordFields[field.name],
          editable:
            role !== 'reviewer' &&
            (field.name === currentStage.pieceworkFieldName ||
              field.name === currentStage.artifactFieldName ||
              field.name === currentStage.remarkFieldName),
        })),
    };
  }

  private getUserIds(value: unknown): string[] {
    if (!value) {
      return [];
    }

    const users = Array.isArray(value) ? value : [value];
    return users
      .map((user) => {
        if (!user || typeof user !== 'object' || !('id' in user)) {
          return undefined;
        }
        const id = (user as IUserCellValue).id;
        return typeof id === 'string' ? id : undefined;
      })
      .filter((id): id is string => Boolean(id));
  }

  private getAttachmentValue(value: unknown): IAttachmentCellValue {
    return Array.isArray(value) ? (value as IAttachmentCellValue) : [];
  }

  private buildAssignmentMessageI18n(
    tableId: string,
    recordId: string,
    stage: IWorkOrderStage,
    assignedAt: string,
    taskState: IWorkOrderAssignmentTaskState,
    taskStateTime: string,
    extraContext?: Partial<IWorkOrderAssignmentContext>
  ) {
    return JSON.stringify({
      context: {
        kind: workOrderAssignmentKind,
        tableId,
        recordId,
        process: stage.stageName,
        fieldName: stage.personFieldName,
        assignedAt,
        taskState,
        taskStateTime,
        ...extraContext,
      } satisfies IWorkOrderAssignmentContext,
    });
  }

  private async findLatestAssignmentNotification(
    toUserId: string,
    tableId: string,
    recordId: string,
    stage: IWorkOrderStage
  ) {
    return this.prismaService.notification.findFirst({
      where: {
        toUserId,
        AND: [
          { messageI18n: { contains: `"kind":"${workOrderAssignmentKind}"` } },
          { messageI18n: { contains: `"tableId":"${tableId}"` } },
          { messageI18n: { contains: `"recordId":"${recordId}"` } },
          { messageI18n: { contains: `"process":"${stage.stageName}"` } },
        ],
      },
      orderBy: { createdTime: 'desc' },
      select: { id: true },
    });
  }

  private async upsertAssignmentNotification(params: {
    fromUserId: string;
    toUserId: string;
    tableId: string;
    baseId: string;
    recordId: string;
    stage: IWorkOrderStage;
    message: string;
    assignedAt: string;
    taskState: IWorkOrderAssignmentTaskState;
    taskStateTime: string;
    extraContext?: Partial<IWorkOrderAssignmentContext>;
  }) {
    const messageI18n = this.buildAssignmentMessageI18n(
      params.tableId,
      params.recordId,
      params.stage,
      params.assignedAt,
      params.taskState,
      params.taskStateTime,
      params.extraContext
    );
    const existing = await this.findLatestAssignmentNotification(
      params.toUserId,
      params.tableId,
      params.recordId,
      params.stage
    );

    if (existing) {
      await this.prismaService.notification.updateMany({
        where: { id: existing.id },
        data: {
          fromUserId: params.fromUserId,
          message: params.message,
          messageI18n,
          isRead: false,
          createdBy: params.fromUserId,
          createdTime: new Date(params.taskStateTime),
        },
      });
      return;
    }

    await this.prismaService.notification.create({
      data: {
        id: generateNotificationId(),
        fromUserId: params.fromUserId,
        toUserId: params.toUserId,
        type: NotificationTypeEnum.CollaboratorCellTag,
        message: params.message,
        messageI18n,
        severity: NotificationSeverityEnum.Info,
        urlPath: `/base/${params.baseId}/table/${params.tableId}?recordId=${params.recordId}`,
        isRead: false,
        createdBy: params.fromUserId,
        createdTime: new Date(params.taskStateTime),
      },
    });
  }

  /**
   * issue #159 stage2：某工序「制作状态」刚变为「已提交」时，通知该工序的审核人员。
   * 通知带 workOrderAssignment context + role:'reviewer'，因此点开是「审核视角」面板
   * （检查通过 / 返修），而非工人的提交面板。由 ReviewerNotificationListener 调用。
   */
  async notifyReviewerForSubmittedStage(params: {
    tableId: string;
    recordId: string;
    stage: IWorkOrderStage;
    fromUserId: string;
  }): Promise<void> {
    const { tableId, recordId, stage, fromUserId } = params;
    if (!stage.reviewerFieldName) {
      return;
    }

    const [record, tableMeta] = await Promise.all([
      this.recordService.getRecord(tableId, recordId, { fieldKeyType: FieldKeyType.Name }, false),
      this.prismaService.tableMeta.findUnique({
        where: { id: tableId },
        select: { baseId: true },
      }),
    ]);
    if (!tableMeta) {
      return;
    }

    const reviewerIds = [...new Set(this.getUserIds(record.fields[stage.reviewerFieldName]))];
    if (!reviewerIds.length) {
      return;
    }

    const now = new Date().toISOString();
    const shotNo = this.toText(record.fields[PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME]) || undefined;
    const dispatchDate =
      this.toText(record.fields[PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME]) || undefined;

    for (const reviewerId of reviewerIds) {
      // 提交人就是审核人时不自通知。
      if (reviewerId === fromUserId) {
        continue;
      }
      await this.upsertAssignmentNotification({
        fromUserId: fromUserId || reviewerId,
        toUserId: reviewerId,
        tableId,
        baseId: tableMeta.baseId,
        recordId,
        stage,
        message: `${stage.stageName} ${workOrderSubmittedStatus}`,
        assignedAt: now,
        taskState: 'pending',
        taskStateTime: now,
        extraContext: {
          role: 'reviewer',
          eventType: 'review',
          fieldName: stage.reviewerFieldName,
          sourceProcess: stage.stageName,
          shotNo,
          dispatchDate,
        },
      });
    }
  }

  private async notifyStageAssignee(
    resolved: IResolvedAssignment,
    stage: IWorkOrderStage,
    message: string,
    assignedAt: string,
    eventType: 'submit' | 'rework' | 'checkOk'
  ) {
    const assignee = this.pickSingleUser(resolved.record.fields[stage.personFieldName]);
    if (!assignee?.id) {
      return;
    }

    await this.upsertAssignmentNotification({
      fromUserId: resolved.notification.toUserId,
      toUserId: assignee.id,
      tableId: resolved.context.tableId,
      baseId: resolved.baseId,
      recordId: resolved.context.recordId,
      stage,
      message,
      assignedAt,
      taskState: 'pending',
      taskStateTime: assignedAt,
      extraContext: {
        eventType,
        sourceProcess: resolved.stage.stageName,
        shotNo:
          this.toText(resolved.record.fields[PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME]) || undefined,
        dispatchDate:
          this.toText(resolved.record.fields[PRODUCTION_TEMPLATE_DISPATCH_DATE_FIELD_NAME]) ||
          undefined,
      },
    });
  }

  private mergeAttachments(
    existing: IAttachmentCellValue,
    incoming: IAttachmentCellValueRo
  ): IAttachmentCellValue {
    const result = [...existing];
    for (const item of incoming) {
      const exists = result.some((current) =>
        item.id ? current.id === item.id : current.token === item.token
      );
      if (!exists) {
        result.push(item as IAttachmentCellValue[number]);
      }
    }
    return result;
  }

  private async updateAssignmentNotificationContext(
    notification: {
      id: string;
      messageI18n: string | null;
    },
    params: {
      taskState: IWorkOrderAssignmentTaskState;
      taskStateTime: string;
      isRead?: boolean;
    }
  ) {
    if (!notification.messageI18n) {
      return;
    }

    let parsed: INotificationMessagePayload;
    const currentContext = this.parseAssignmentContext(notification.messageI18n);
    if (!currentContext) {
      return;
    }

    try {
      parsed = JSON.parse(notification.messageI18n) as INotificationMessagePayload;
    } catch {
      return;
    }

    const nextMessageI18n = JSON.stringify({
      ...parsed,
      context: {
        ...(parsed.context ?? {}),
        ...currentContext,
        taskState: params.taskState,
        taskStateTime: params.taskStateTime,
      },
    });

    const data: {
      messageI18n: string;
      isRead?: boolean;
    } = {
      messageI18n: nextMessageI18n,
    };
    if (params.isRead != null) {
      data.isRead = params.isRead;
    }

    await this.prismaService.notification.updateMany({
      where: { id: notification.id },
      data,
    });
  }

  private buildAssignmentVo(resolved: IResolvedAssignment): INotificationWorkOrderAssignmentVo {
    const currentAssignee = this.pickSingleUser(
      resolved.record.fields[resolved.stage.personFieldName]
    );
    const project = this.toText(resolved.record.fields[PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME]);
    const shotNo = this.toText(resolved.record.fields[PRODUCTION_TEMPLATE_SHOT_NO_FIELD_NAME]);

    return {
      notificationId: resolved.notification.id,
      tableId: resolved.context.tableId,
      tableName: resolved.tableName,
      recordId: resolved.context.recordId,
      process: resolved.context.process,
      fieldName: resolved.context.fieldName,
      assignedAt: resolved.context.assignedAt || resolved.notification.createdTime.toISOString(),
      taskState: resolved.effectiveTaskState,
      taskStateTime: resolved.context.taskStateTime,
      // issue #159 stage2：审核视角走 reviewer，其余保持既有的 worker 行为。
      role: resolved.context.role ?? 'worker',
      assigner: resolved.assigner,
      assignee: {
        id: currentAssignee?.id ?? resolved.notification.toUserId,
        name: currentAssignee?.title ?? '',
        avatarUrl: currentAssignee?.avatarUrl ?? null,
      },
      project: project || undefined,
      shotNo: shotNo || undefined,
      currentStage: resolved.currentStage,
      previousStages: resolved.previousStages,
      allStages: resolved.allStages,
      existingArtifacts: resolved.existingArtifacts,
    };
  }

  private pickSingleUser(value: unknown): IUserCellValue | null {
    if (!value) {
      return null;
    }
    const user = Array.isArray(value) ? value[0] : value;
    return user && typeof user === 'object' ? (user as IUserCellValue) : null;
  }

  private toNumber(value: unknown): number {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n : 0;
  }

  private toText(value: unknown): string {
    if (typeof value === 'string') {
      return value.trim();
    }
    return String(value ?? '').trim();
  }
}
