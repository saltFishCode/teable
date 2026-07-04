/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  Controller,
  HttpCode,
  Post,
  Res,
  UseGuards,
  Request,
  Get,
  Body,
  Query,
  Param,
} from '@nestjs/common';
import {
  attachmentCellValueRoSchema,
  HttpErrorCode,
  IGetFieldsQuery,
  getFieldsQuerySchema,
} from '@teable/core';
import {
  ShareViewFormSubmitRo,
  shareViewFormSubmitRoSchema,
  shareViewRowCountRoSchema,
  shareViewAggregationsRoSchema,
  shareViewGroupPointsRoSchema,
  shareViewRecordsRoSchema,
  IShareViewRowCountRo,
  IShareViewGroupPointsRo,
  IShareViewAggregationsRo,
  IShareViewRecordsRo,
  rangesQuerySchema,
  IRangesRo,
  shareViewLinkRecordsRoSchema,
  IShareViewLinkRecordsRo,
  shareViewCollaboratorsRoSchema,
  IShareViewCollaboratorsRo,
  getRecordsRoSchema,
  IGetRecordsRo,
  shareViewCalendarDailyCollectionRoSchema,
  IShareViewCalendarDailyCollectionRo,
  searchCountRoSchema,
  ISearchCountRo,
  ISearchIndexByQueryRo,
  searchIndexByQueryRoSchema,
  z,
} from '@teable/openapi';
import type {
  IRecord,
  IAggregationVo,
  IRowCountVo,
  IGroupPointsVo,
  ICopyVo,
  ShareViewGetVo,
  IShareViewLinkRecordsVo,
  IShareViewCollaboratorsVo,
  ICalendarDailyCollectionVo,
  ISearchCountVo,
  ISearchIndexVo,
  IButtonClickVo,
  IRecordsVo,
} from '@teable/openapi';
import { Response } from 'express';
import { CustomHttpException } from '../../custom.exception';
import { ZodValidationPipe } from '../../zod.validation.pipe';
import { AllowAnonymous } from '../auth/decorators/allow-anonymous.decorator';
import { Public } from '../auth/decorators/public.decorator';
import type {
  IWorkOrderLookupResult,
  IWorkOrderOptions,
  IWorkOrderSubmitResult,
} from '../form-submission/form-submission.service';
import { FormSubmissionService } from '../form-submission/form-submission.service';
import { TqlPipe } from '../record/open-api/tql.pipe';
import { ShareAuthGuard } from './guard/auth.guard';
import { ShareLinkView } from './guard/link-view.decorator';
import { ShareAuthLocalGuard } from './guard/share-auth-local.guard';
import { ShareSubmit } from './guard/submit.decorator';
import type { IShareViewInfo } from './share-auth.service';
import { ShareAuthService } from './share-auth.service';
import { ShareSocketService } from './share-socket.service';
import { ShareService } from './share.service';

// 工单模式(路线A):分享表单走「制片模板工单」逻辑的请求体。
const shareWorkOrderLookupRoSchema = z.object({
  shotNo: z.string().trim().min(1),
  project: z.string().optional(),
  dispatchDate: z.string().optional(),
});
const shareWorkOrderSubmitRoSchema = z.object({
  shotNo: z.string().trim().min(1),
  project: z.string().optional(),
  dispatchDate: z.string().optional(),
  process: z.string().trim().min(1),
  remark: z.string().optional(),
  piecework: z.number().nonnegative().optional(),
  attachments: attachmentCellValueRoSchema.optional(),
});
type IShareWorkOrderLookupRo = z.infer<typeof shareWorkOrderLookupRoSchema>;
type IShareWorkOrderSubmitRo = z.infer<typeof shareWorkOrderSubmitRoSchema>;

@Controller('api/share')
@Public()
export class ShareController {
  constructor(
    private readonly shareService: ShareService,
    private readonly shareAuthService: ShareAuthService,
    private readonly shareSocketService: ShareSocketService,
    private readonly formSubmissionService: FormSubmissionService
  ) {}

  @HttpCode(200)
  @UseGuards(ShareAuthLocalGuard)
  @Post('/:shareId/view/auth')
  async auth(@Request() req: any, @Res({ passthrough: true }) res: Response) {
    const shareId = req.shareId;
    const password = req.password;
    const token = await this.shareAuthService.authToken({ shareId, password });
    res.cookie(shareId, token, {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 7,
    });
    return { token };
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Get('/:shareId/view')
  async getShareView(@Request() req?: any): Promise<ShareViewGetVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.getShareView(shareInfo);
  }

  @UseGuards(ShareAuthGuard)
  @Get('/:shareId/view/aggregations')
  async getViewAggregations(
    @Request() req: any,
    @Query(new ZodValidationPipe(shareViewAggregationsRoSchema), TqlPipe)
    query?: IShareViewAggregationsRo
  ): Promise<IAggregationVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.getViewAggregations(shareInfo, query);
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Get('/:shareId/view/row-count')
  async getViewRowCount(
    @Request() req: any,
    @Query(new ZodValidationPipe(shareViewRowCountRoSchema), TqlPipe)
    query?: IShareViewRowCountRo
  ): Promise<IRowCountVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.getViewRowCount(shareInfo, query);
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Get('/:shareId/view/records')
  async getViewRecords(
    @Request() req: any,
    @Query(new ZodValidationPipe(shareViewRecordsRoSchema), TqlPipe)
    query?: IShareViewRecordsRo
  ): Promise<IRecordsVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.getViewRecords(shareInfo, query);
  }

  @ShareSubmit()
  @UseGuards(ShareAuthGuard)
  @Post('/:shareId/view/form-submit')
  async submitRecord(
    @Request() req: any,
    @Body(new ZodValidationPipe(shareViewFormSubmitRoSchema))
    shareViewFormSubmitRo: ShareViewFormSubmitRo
  ): Promise<IRecord> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.formSubmit(shareInfo, shareViewFormSubmitRo);
  }

  // 仅当该分享视图确实开启了工单模式才放行 work-order 端点,防止用任意「允许提交」的普通分享表单 id 调用工单写逻辑。
  private assertWorkOrderShare(shareInfo: IShareViewInfo): void {
    const enabled = (shareInfo.view?.options as { workOrderMode?: boolean } | undefined)
      ?.workOrderMode;
    if (!enabled) {
      throw new CustomHttpException('该分享表单未启用工单模式', HttpErrorCode.RESTRICTED_RESOURCE);
    }
  }

  // 工单模式(路线A):复用 FormSubmissionService,tableId 从 shareId 解析;requireLogin 下 cls 为真实用户。
  @ShareSubmit()
  @UseGuards(ShareAuthGuard)
  @Post('/:shareId/view/work-order/options')
  async workOrderOptions(@Request() req: any): Promise<IWorkOrderOptions> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    this.assertWorkOrderShare(shareInfo);
    return this.formSubmissionService.getOptions(shareInfo.tableId);
  }

  @ShareSubmit()
  @UseGuards(ShareAuthGuard)
  @Post('/:shareId/view/work-order/lookup')
  async workOrderLookup(
    @Request() req: any,
    @Body(new ZodValidationPipe(shareWorkOrderLookupRoSchema)) ro: IShareWorkOrderLookupRo
  ): Promise<IWorkOrderLookupResult> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    this.assertWorkOrderShare(shareInfo);
    return this.formSubmissionService.lookup(
      shareInfo.tableId,
      ro.shotNo,
      ro.project,
      ro.dispatchDate
    );
  }

  @ShareSubmit()
  @UseGuards(ShareAuthGuard)
  @Post('/:shareId/view/work-order/submit')
  async workOrderSubmit(
    @Request() req: any,
    @Body(new ZodValidationPipe(shareWorkOrderSubmitRoSchema)) ro: IShareWorkOrderSubmitRo
  ): Promise<IWorkOrderSubmitResult> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    this.assertWorkOrderShare(shareInfo);
    return this.formSubmissionService.submit({
      tableId: shareInfo.tableId,
      shotNo: ro.shotNo,
      project: ro.project,
      dispatchDate: ro.dispatchDate,
      process: ro.process,
      remark: ro.remark,
      piecework: ro.piecework,
      attachments: ro.attachments,
    });
  }

  @UseGuards(ShareAuthGuard)
  @Get('/:shareId/view/copy')
  async copy(
    @Request() req: any,
    @Query(new ZodValidationPipe(rangesQuerySchema), TqlPipe) shareViewCopyRo: IRangesRo
  ): Promise<ICopyVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.copy(shareInfo, shareViewCopyRo);
  }

  @UseGuards(ShareAuthGuard)
  @Get('/:shareId/view/group-points')
  async getViewGroupPoints(
    @Request() req: any,
    @Query(new ZodValidationPipe(shareViewGroupPointsRoSchema))
    query?: IShareViewGroupPointsRo
  ): Promise<IGroupPointsVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.getViewGroupPoints(shareInfo, query);
  }

  @UseGuards(ShareAuthGuard)
  @Get('/:shareId/view/calendar-daily-collection')
  async getViewCalendarDailyCollection(
    @Request() req: any,
    @Query(new ZodValidationPipe(shareViewCalendarDailyCollectionRoSchema))
    query: IShareViewCalendarDailyCollectionRo
  ): Promise<ICalendarDailyCollectionVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.getViewCalendarDailyCollection(shareInfo, query);
  }

  @UseGuards(ShareAuthGuard)
  @Get('/:shareId/view/link-records')
  async viewLinkRecords(
    @Request() req: any,
    @Query(new ZodValidationPipe(shareViewLinkRecordsRoSchema))
    shareViewLinkRecordsRo: IShareViewLinkRecordsRo
  ): Promise<IShareViewLinkRecordsVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.getViewLinkRecords(shareInfo, shareViewLinkRecordsRo);
  }

  @UseGuards(ShareAuthGuard)
  @Get('/:shareId/view/collaborators')
  async getViewCollaborators(
    @Request() req: any,
    @Query(new ZodValidationPipe(shareViewCollaboratorsRoSchema)) query: IShareViewCollaboratorsRo
  ): Promise<IShareViewCollaboratorsVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareService.getViewCollaborators(shareInfo, query);
  }

  @UseGuards(ShareAuthGuard)
  @Get('/:shareId/view/search-count')
  async getSearchCount(
    @Request() req: any,
    @Query(new ZodValidationPipe(searchCountRoSchema))
    queryRo: ISearchCountRo
  ): Promise<ISearchCountVo> {
    const { tableId, view } = req.shareInfo as IShareViewInfo;
    return this.shareService.getShareSearchCount(tableId, { ...queryRo, viewId: view?.id });
  }

  @UseGuards(ShareAuthGuard)
  @Get('/:shareId/view/search-index')
  async getSearchIndex(
    @Request() req: any,
    @Query(new ZodValidationPipe(searchIndexByQueryRoSchema))
    queryRo: ISearchIndexByQueryRo
  ): Promise<ISearchIndexVo> {
    const { tableId, view } = req.shareInfo as IShareViewInfo;
    return this.shareService.getShareSearchIndex(tableId, { ...queryRo, viewId: view?.id });
  }

  @UseGuards(ShareAuthGuard)
  @Post('/:shareId/view/record/:recordId/:fieldId/button-click')
  async buttonClick(
    @Request() req: any,
    @Param('recordId') recordId: string,
    @Param('fieldId') fieldId: string
  ): Promise<IButtonClickVo> {
    const shareInfo = req.shareInfo as IShareViewInfo;
    const result = await this.shareService.buttonClick(shareInfo, recordId, fieldId);
    return { ...result, runId: '' };
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Get('/:shareId/socket/view/snapshot-bulk')
  async getViewSnapshotBulk(@Request() req: any, @Query('ids') ids: string[]) {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareSocketService.getViewSnapshotBulk(shareInfo, ids);
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Get('/:shareId/socket/view/doc-ids')
  async getViewDocIds(@Request() req: any) {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareSocketService.getViewDocIdsByQuery(shareInfo);
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Get('/:shareId/socket/field/snapshot-bulk')
  async getFieldSnapshotBulk(@Request() req: any, @Query('ids') ids: string[]) {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareSocketService.getFieldSnapshotBulk(shareInfo, ids);
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Get('/:shareId/socket/field/doc-ids')
  async getFieldDocIds(
    @Request() req: any,
    @Query(new ZodValidationPipe(getFieldsQuerySchema)) query: IGetFieldsQuery
  ) {
    const shareInfo = req.shareInfo as IShareViewInfo;

    return this.shareSocketService.getFieldDocIdsByQuery(shareInfo, query);
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Get('/:shareId/socket/record/snapshot-bulk')
  async getRecordSnapshotBulk(@Request() req: any, @Query('ids') ids: string[]) {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareSocketService.getRecordSnapshotBulk(shareInfo, ids, true);
  }

  @ShareLinkView()
  @UseGuards(ShareAuthGuard)
  @AllowAnonymous()
  @Post('/:shareId/socket/record/doc-ids')
  async getRecordDocIds(
    @Request() req: any,
    @Body(new ZodValidationPipe(getRecordsRoSchema), TqlPipe) query: IGetRecordsRo
  ) {
    const shareInfo = req.shareInfo as IShareViewInfo;
    return this.shareSocketService.getRecordDocIdsByQuery(shareInfo, query, true);
  }
}
