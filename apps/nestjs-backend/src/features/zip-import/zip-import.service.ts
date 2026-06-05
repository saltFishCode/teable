import { createWriteStream } from 'node:fs';
import { mkdir, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Injectable, Logger } from '@nestjs/common';
import type { IAttachmentItem } from '@teable/core';
import { FieldKeyType, HttpErrorCode } from '@teable/core';
import jschardet from 'jschardet';
import { lookup as lookupMimeType } from 'mime-types';
import { createExtractorFromData } from 'node-unrar-js';
import * as unzipper from 'unzipper';
import { CustomHttpException } from '../../custom.exception';
import { AttachmentsService } from '../attachments/attachments.service';
import { RecordOpenApiService } from '../record/open-api/record-open-api.service';
import { StatsService } from '../stats/stats.service';
import { DEFAULT_VIEWS } from '../table/constant';
import { TableOpenApiService } from '../table/open-api/table-open-api.service';
import {
  deriveCategory,
  deriveDispatchDate,
  deriveProjectFromName,
  estimateShotCount,
} from './autofill';
import { scanDelivery } from './parser/delivery-scanner';
import type { ShotFile, ShotFolder } from './parser/delivery-types';
import {
  buildShotTableFields,
  CATEGORY_FIELD_NAME,
  DISPATCH_DATE_FIELD_NAME,
  EPISODE_FIELD_NAME,
  KEYFRAME_COUNT_FIELD_NAME,
  PROCESS_FIELD_NAME,
  PROJECT_FIELD_NAME,
  SEQ_FIELD_NAME,
  SHOT_NO_FIELD_NAME,
  SHOT_TABLE_NAME,
  SOURCE_PATH_FIELD_NAME,
  STATUS_FIELD_NAME,
} from './shot-table-schema';

export interface ZipImportSummary {
  tableId: string;
  tableName: string;
  shotCount: number;
  recordCount: number;
  attachmentCount: number;
  billingTableId?: string;
}

const RECORD_BATCH_SIZE = 50;

@Injectable()
export class ZipImportService {
  private readonly logger = new Logger(ZipImportService.name);

  constructor(
    private readonly tableOpenApiService: TableOpenApiService,
    private readonly recordOpenApiService: RecordOpenApiService,
    private readonly attachmentsService: AttachmentsService,
    private readonly statsService: StatsService
  ) {}

  async importZip(
    baseId: string,
    zipBuffer: Buffer,
    autoGenStats = true
  ): Promise<ZipImportSummary> {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'zip-import-'));
    const extractDir = path.join(tempDir, 'extracted');

    try {
      await this.extractArchive(zipBuffer, tempDir, extractDir);

      const { shots, deliveryRootPath } = await scanDelivery(extractDir);
      if (shots.length === 0) {
        throw new CustomHttpException(
          'No shot folders (e.g. GC_04_*) found in the zip.',
          HttpErrorCode.VALIDATION_ERROR
        );
      }

      const rootName = path.basename(deliveryRootPath);
      const project = deriveProjectFromName(rootName);
      const dispatchDate = deriveDispatchDate(rootName);
      const category = deriveCategory(rootName);
      const episodes = [...new Set(shots.map((shot) => shot.parsed.episode))];
      const table = await this.tableOpenApiService.createTable(baseId, {
        name: SHOT_TABLE_NAME,
        fields: buildShotTableFields(episodes),
        views: DEFAULT_VIEWS,
        records: [],
      });

      let attachmentCount = 0;
      const records: { fields: Record<string, unknown> }[] = [];

      let seq = 0;
      for (const shot of shots) {
        seq += 1;
        this.logger.log(`Uploading attachments for ${shot.parsed.cardNo}`);
        const attachments = await this.uploadShotAttachments(shot);
        attachmentCount += Object.values(attachments).reduce((sum, list) => sum + list.length, 0);
        records.push({
          fields: this.buildRecordFields(shot, attachments, seq, project, dispatchDate, category),
        });
      }

      let recordCount = 0;
      for (let i = 0; i < records.length; i += RECORD_BATCH_SIZE) {
        const batch = records.slice(i, i + RECORD_BATCH_SIZE);
        const result = await this.recordOpenApiService.createRecords(table.id, {
          fieldKeyType: FieldKeyType.Name,
          typecast: true,
          records: batch,
        });
        recordCount += result.records.length;
      }

      let billingTableId: string | undefined;
      if (autoGenStats) {
        const billing = await this.statsService.generateBilling(baseId);
        billingTableId = billing.billingTableId;
      }

      return {
        tableId: table.id,
        tableName: table.name,
        shotCount: shots.length,
        recordCount,
        attachmentCount,
        billingTableId,
      };
    } finally {
      await rm(tempDir, { force: true, recursive: true }).catch((e) => {
        this.logger.warn(`Failed to clean up temp dir ${tempDir}`, e);
      });
    }
  }

  private detectArchiveKind(buffer: Buffer): 'zip' | 'rar' | 'unknown' {
    // ZIP local-file / empty / spanned signatures all start with "PK".
    if (buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
      return 'zip';
    }
    // RAR4 and RAR5 share the first 6 bytes: "Rar!\x1a\x07".
    const rarSig = [0x52, 0x61, 0x72, 0x21, 0x1a, 0x07];
    if (buffer.length >= rarSig.length && rarSig.every((b, i) => buffer[i] === b)) {
      return 'rar';
    }
    return 'unknown';
  }

  private async extractArchive(buffer: Buffer, tempDir: string, extractDir: string): Promise<void> {
    const kind = this.detectArchiveKind(buffer);
    if (kind === 'zip') {
      const zipPath = path.join(tempDir, 'delivery.zip');
      await writeFile(zipPath, buffer);
      await this.extractZip(zipPath, extractDir);
      return;
    }
    if (kind === 'rar') {
      await this.extractRar(buffer, extractDir);
      return;
    }
    throw new CustomHttpException(
      'Unsupported archive format. Only .zip and .rar are supported.',
      HttpErrorCode.VALIDATION_ERROR
    );
  }

  private async extractZip(zipPath: string, extractDir: string): Promise<void> {
    const resolvedRoot = path.resolve(extractDir);
    // unzipper.Extract decodes every entry name as UTF-8 regardless of the
    // archive's encoding, which mangles GBK/CP936 names from Chinese Windows
    // zips. Read the central directory ourselves so we can honour the per-entry
    // encoding flag (and fall back to GBK) before writing each file to disk.
    const directory = await unzipper.Open.file(zipPath);

    for (const file of directory.files) {
      if (file.type === 'Directory') {
        continue;
      }
      const name = this.decodeZipEntryName(file.pathBuffer, Boolean(file.isUnicode));
      const normalizedName = name.replace(/\\/g, '/');
      const destPath = path.resolve(extractDir, normalizedName);
      // Guard against zip-slip (entries escaping the extract dir).
      if (destPath !== resolvedRoot && !destPath.startsWith(resolvedRoot + path.sep)) {
        this.logger.warn(`Skipping zip entry outside extract dir: ${name}`);
        continue;
      }
      await mkdir(path.dirname(destPath), { recursive: true });
      await pipeline(file.stream(), createWriteStream(destPath));
    }
  }

  private decodeZipEntryName(pathBuffer: Buffer, isUnicode: boolean): string {
    // The EFS (general-purpose bit 0x800) flag is authoritative: name is UTF-8.
    if (isUnicode) {
      return pathBuffer.toString('utf8');
    }
    // Pure ASCII is unambiguous.
    if (pathBuffer.every((byte) => byte < 0x80)) {
      return pathBuffer.toString('latin1');
    }
    // Some archivers store UTF-8 names without setting the flag; trust a strict
    // UTF-8 decode when it round-trips, otherwise fall back to the Windows OEM
    // codepage — Chinese delivery packages from Windows use GBK/CP936.
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(pathBuffer);
    } catch {
      const { encoding } = jschardet.detect(pathBuffer);
      const label = encoding && encoding.toLowerCase() !== 'ascii' ? encoding : 'gbk';
      try {
        return new TextDecoder(label, { fatal: false }).decode(pathBuffer);
      } catch {
        return new TextDecoder('gbk', { fatal: false }).decode(pathBuffer);
      }
    }
  }

  private async extractRar(buffer: Buffer, extractDir: string): Promise<void> {
    // node-unrar-js needs a standalone ArrayBuffer (no view offset).
    const data = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
    const extractor = await createExtractorFromData({ data });
    const extracted = extractor.extract();
    const resolvedRoot = path.resolve(extractDir);

    // Iterating the generator is what performs the actual extraction.
    for (const file of extracted.files) {
      if (file.fileHeader.flags.directory) {
        continue;
      }
      const content = file.extraction;
      if (!content) {
        continue;
      }
      const normalizedName = file.fileHeader.name.replace(/\\/g, '/');
      const destPath = path.resolve(extractDir, normalizedName);
      // Guard against rar-slip (entries escaping the extract dir).
      if (destPath !== resolvedRoot && !destPath.startsWith(resolvedRoot + path.sep)) {
        this.logger.warn(`Skipping rar entry outside extract dir: ${file.fileHeader.name}`);
        continue;
      }
      await mkdir(path.dirname(destPath), { recursive: true });
      await writeFile(destPath, Buffer.from(content));
    }
  }

  private async uploadShotAttachments(
    shot: ShotFolder
  ): Promise<Record<string, IAttachmentItem[]>> {
    const uploadMany = async (files: ShotFile[]): Promise<IAttachmentItem[]> => {
      const items: IAttachmentItem[] = [];
      for (const file of files) {
        items.push(await this.uploadFile(file));
      }
      return items;
    };

    return {
      bg: await uploadMany(shot.files.bg),
      engine: await uploadMany(shot.files.engine),
      lo: await uploadMany(shot.files.lo),
      other: await uploadMany(shot.files.other),
      preview: await uploadMany(shot.files.preview),
    };
  }

  private async uploadFile(file: ShotFile): Promise<IAttachmentItem> {
    const buffer = await readFile(file.absolutePath);
    const mimetype = lookupMimeType(file.name) || 'application/octet-stream';
    // AttachmentsService.uploadFile re-decodes originalname latin1 -> utf-8,
    // so encode the real utf-8 name as latin1 to round-trip non-ASCII names.
    const originalname = Buffer.from(file.name, 'utf-8').toString('latin1');

    return this.attachmentsService.uploadFile({
      buffer,
      size: buffer.byteLength,
      mimetype,
      originalname,
    } as Express.Multer.File);
  }

  // 只填制品包机械能确定的列（序号 / 镜头号 / 项目 / 下发日期 / 分类 / 集数 / 工序 / 关键帧张数初值 /
  // 附件 / 源包路径）。总表里靠人填的生产列（人员 / AI 指标 / 纳期 / 单价…）只建表头、留空。
  private buildRecordFields(
    shot: ShotFolder,
    attachments: Record<string, IAttachmentItem[]>,
    seq: number,
    project: string,
    dispatchDate: string,
    category: string
  ): Record<string, unknown> {
    return {
      [SEQ_FIELD_NAME]: seq,
      [SHOT_NO_FIELD_NAME]: shot.parsed.rawName,
      [PROJECT_FIELD_NAME]: project,
      [DISPATCH_DATE_FIELD_NAME]: dispatchDate,
      [CATEGORY_FIELD_NAME]: category,
      [EPISODE_FIELD_NAME]: shot.parsed.episode,
      [PROCESS_FIELD_NAME]: [...shot.parsed.processes],
      [KEYFRAME_COUNT_FIELD_NAME]: estimateShotCount(shot),
      LO缩略: attachments.lo,
      BG: attachments.bg,
      预览视频: attachments.preview,
      工程文件: attachments.engine,
      其它: attachments.other,
      [STATUS_FIELD_NAME]: '待录入',
      [SOURCE_PATH_FIELD_NAME]: shot.relativePath,
    };
  }
}
