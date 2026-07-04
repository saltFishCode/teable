import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { attachmentCellValueRoSchema } from '@teable/core';
import { z } from '@teable/openapi';
import { ZodValidationPipe } from '../../zod.validation.pipe';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { ResourceMeta } from '../auth/decorators/resource_meta.decorator';
import { TokenAccess } from '../auth/decorators/token.decorator';
import { PermissionGuard } from '../auth/guard/permission.guard';
import type {
  IWorkOrderInitColumnsResult,
  IWorkOrderLookupResult,
  IWorkOrderOptions,
  IWorkOrderSubmitResult,
  IWorkOrderTableValidation,
} from './form-submission.service';
import { FormSubmissionService } from './form-submission.service';

const tableRoSchema = z.object({ tableId: z.string() });

const lookupRoSchema = z.object({
  tableId: z.string(),
  shotNo: z.string().trim().min(1),
  project: z.string().optional(),
  dispatchDate: z.string().optional(),
});

const submitRoSchema = z.object({
  tableId: z.string(),
  shotNo: z.string().trim().min(1),
  project: z.string().optional(),
  dispatchDate: z.string().optional(),
  process: z.string().trim().min(1),
  remark: z.string().optional(),
  piecework: z.number().nonnegative().optional(),
  attachments: attachmentCellValueRoSchema.optional(),
});

type ITableRo = z.infer<typeof tableRoSchema>;
type ILookupRo = z.infer<typeof lookupRoSchema>;
type ISubmitRo = z.infer<typeof submitRoSchema>;

// 「工单提交」自定义模块。路由放 :baseId，但用 @ResourceMeta('tableId','body') 让 PermissionGuard
// 以 body 里的 tableId 维度校验 —— 这样即便有人传跨 base 的 tableId，也按该表实际所属 base 的权限判定，
// 杜绝越权写到别的 base。
@Controller('api/form-submission')
@UseGuards(PermissionGuard)
export class FormSubmissionController {
  constructor(private readonly formSubmissionService: FormSubmissionService) {}

  // 校验当前 base 下每张表是否符合制片模板（base 维度权限，无 body → 不用 @ResourceMeta）。
  @Post(':baseId/validate-tables')
  @Permissions('record|read')
  @TokenAccess()
  async validateTables(@Param('baseId') baseId: string): Promise<IWorkOrderTableValidation[]> {
    return this.formSubmissionService.validateTables(baseId);
  }

  @Post(':baseId/options')
  @Permissions('record|read')
  @ResourceMeta('tableId', 'body')
  @TokenAccess()
  async getOptions(
    @Body(new ZodValidationPipe(tableRoSchema)) ro: ITableRo
  ): Promise<IWorkOrderOptions> {
    return this.formSubmissionService.getOptions(ro.tableId);
  }

  @Post(':baseId/lookup')
  @Permissions('record|read')
  @ResourceMeta('tableId', 'body')
  @TokenAccess()
  async lookup(
    @Body(new ZodValidationPipe(lookupRoSchema)) ro: ILookupRo
  ): Promise<IWorkOrderLookupResult> {
    return this.formSubmissionService.lookup(ro.tableId, ro.shotNo, ro.project, ro.dispatchDate);
  }

  // submit 可能走「行更新」(updateRecord) 或「行新增」(createRecords)，故同时要求 create + update 权限。
  @Post(':baseId/submit')
  @Permissions('record|create', 'record|update')
  @ResourceMeta('tableId', 'body')
  @TokenAccess()
  async submit(
    @Body(new ZodValidationPipe(submitRoSchema)) ro: ISubmitRo
  ): Promise<IWorkOrderSubmitResult> {
    return this.formSubmissionService.submit({
      tableId: ro.tableId,
      shotNo: ro.shotNo,
      project: ro.project,
      dispatchDate: ro.dispatchDate,
      process: ro.process,
      remark: ro.remark,
      piecework: ro.piecework,
      attachments: ro.attachments,
    });
  }

  @Post(':baseId/init-template-columns')
  @Permissions('field|create')
  @ResourceMeta('tableId', 'body')
  @TokenAccess()
  async initTemplateColumns(
    @Body(new ZodValidationPipe(tableRoSchema)) ro: ITableRo
  ): Promise<IWorkOrderInitColumnsResult> {
    return this.formSubmissionService.initTemplateColumns(ro.tableId);
  }
}
