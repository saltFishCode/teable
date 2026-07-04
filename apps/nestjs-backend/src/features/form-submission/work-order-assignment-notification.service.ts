import { Injectable } from '@nestjs/common';
import {
  FieldKeyType,
  HttpErrorCode,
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
} from '@teable/openapi';
import { CustomHttpException } from '../../custom.exception';
import { FieldOpenApiService } from '../field/open-api/field-open-api.service';
import { RecordOpenApiService } from '../record/open-api/record-open-api.service';
import { RecordService } from '../record/record.service';
import {
  PRODUCTION_TEMPLATE_PROJECT_FIELD_NAME,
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

    const nextArtifacts = this.mergeAttachments(
      resolved.existingArtifacts,
      submitRo.attachments ?? []
    );
    const now = new Date().toISOString();
    const stageValues: Record<string, unknown> = {
      [resolved.stage.pieceworkFieldName]:
        submitRo.piecework ??
        this.toNumber(resolved.record.fields[resolved.stage.pieceworkFieldName]),
      [resolved.stage.artifactFieldName]: nextArtifacts,
      [resolved.stage.dueFieldName]: now,
      [resolved.stage.productionStatusFieldName]: workOrderSubmittedStatus,
    };
    if (
      submitRo.remark !== undefined &&
      resolved.currentStage.fields.some((field) => field.name === resolved.stage.remarkFieldName)
    ) {
      stageValues[resolved.stage.remarkFieldName] = submitRo.remark;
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

    await this.updateAssignmentNotificationContext(resolved.notification, {
      taskState: 'submitted',
      taskStateTime: now,
      isRead: true,
    });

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
        select: { name: true },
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
    this.assertAssignmentField(fieldMap, stage.pieceworkFieldName);
    this.assertAssignmentField(fieldMap, stage.artifactFieldName);
    this.assertAssignmentField(fieldMap, stage.dueFieldName);
    this.assertAssignmentField(fieldMap, stage.productionStatusFieldName);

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

    const allStages = WORK_ORDER_STAGES.map((item) =>
      this.buildAssignmentSection(item, fields, record.fields, stage)
    );
    const currentStage =
      allStages.find((item) => item.process === stage.stageName) ??
      this.buildAssignmentSection(stage, fields, record.fields, stage);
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
      tableName: tableMeta?.name ?? '',
      record: {
        id: record.id,
        fields: record.fields,
      },
      stage,
      currentStage,
      previousStages,
      allStages,
      existingArtifacts: this.getAttachmentValue(record.fields[stage.artifactFieldName]),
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
      const { tableId, recordId, process, fieldName, assignedAt, taskState, taskStateTime } =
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

  private assertAssignmentField(fieldMap: Map<string, IFieldVo>, fieldName: string) {
    if (!fieldMap.has(fieldName)) {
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
    currentStage: IWorkOrderStage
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
            field.name === currentStage.pieceworkFieldName ||
            field.name === currentStage.artifactFieldName,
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
