import {
  BadRequestException,
  Body,
  Controller,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Permissions } from '../auth/decorators/permissions.decorator';
import { TokenAccess } from '../auth/decorators/token.decorator';
import { PermissionGuard } from '../auth/guard/permission.guard';
import type { ZipImportSummary } from './zip-import.service';
import { ZipImportService } from './zip-import.service';

const MAX_ZIP_SIZE = 500 * 1024 * 1024;

@Controller('api/zip-import')
@UseGuards(PermissionGuard)
export class ZipImportController {
  constructor(private readonly zipImportService: ZipImportService) {}

  @Post(':baseId')
  @Permissions('base|table_import')
  @TokenAccess()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_ZIP_SIZE } }))
  async importZip(
    @Param('baseId') baseId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('autoGenStats') autoGenStats?: string
  ): Promise<ZipImportSummary> {
    if (!file) {
      throw new BadRequestException('Missing zip file (form field "file").');
    }
    // multipart 文本字段是字符串；默认勾选，仅显式 "false" 时关闭。
    return this.zipImportService.importZip(baseId, file.buffer, autoGenStats !== 'false');
  }
}
