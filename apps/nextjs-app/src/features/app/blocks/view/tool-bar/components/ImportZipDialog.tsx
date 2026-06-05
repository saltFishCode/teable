import { useMutation } from '@tanstack/react-query';
import { axios } from '@teable/openapi';
import { useBaseId } from '@teable/sdk';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Spin,
} from '@teable/ui-lib';
import { toast } from '@teable/ui-lib/shadcn/ui/sonner';
import { useRef, useState } from 'react';

interface IImportZipDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface IZipImportSummary {
  tableId: string;
  tableName: string;
  shotCount: number;
  recordCount: number;
  attachmentCount: number;
  billingTableId?: string;
}

export const ImportZipDialog: React.FC<IImportZipDialogProps> = ({ open, onOpenChange }) => {
  const baseId = useBaseId();
  const [file, setFile] = useState<File | null>(null);
  const [autoGenStats, setAutoGenStats] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const { mutate: importZip, isPending } = useMutation({
    mutationFn: async ({
      baseId,
      file,
      autoGenStats,
    }: {
      baseId: string;
      file: File;
      autoGenStats: boolean;
    }) => {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('autoGenStats', String(autoGenStats));
      const { data } = await axios.post<IZipImportSummary>(`/zip-import/${baseId}`, formData);
      return data;
    },
    onSuccess: (data) => {
      const statsNote = data.billingTableId ? '，已生成请款表' : '';
      toast.success(
        `导入成功：${data.tableName}（${data.shotCount} 个镜头，${data.recordCount} 条记录，${data.attachmentCount} 个附件）${statsNote}`
      );
      setFile(null);
      onOpenChange(false);
    },
    onError: (error: { message?: string }) => {
      toast.error(`导入失败：${error?.message ?? '未知错误'}`);
    },
  });

  const handleImport = () => {
    if (!baseId || !file) {
      return;
    }
    importZip({ baseId, file, autoGenStats });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (isPending) {
          return;
        }
        if (!next) {
          setFile(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="max-w-md"
        onPointerDownOutside={(e) => isPending && e.preventDefault()}
        onInteractOutside={(e) => isPending && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>导入制品包(ZIP / RAR)</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-2">
          <input
            ref={inputRef}
            type="file"
            accept=".zip,.rar,application/zip,application/x-rar-compressed,application/vnd.rar"
            className="hidden"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <Button variant="outline" onClick={() => inputRef.current?.click()} disabled={isPending}>
            {file ? file.name : '选择 .zip / .rar 文件'}
          </Button>
          {file && (
            <p className="text-xs text-muted-foreground">
              大小：{(file.size / 1024 / 1024).toFixed(1)} MB
            </p>
          )}
          <div className="flex items-center gap-2">
            <Checkbox
              id="auto-gen-stats"
              checked={autoGenStats}
              onCheckedChange={(checked) => setAutoGenStats(checked === true)}
              disabled={isPending}
            />
            <Label htmlFor="auto-gen-stats" className="text-sm font-normal">
              导入后自动生成请款表
            </Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={isPending}>
            取消
          </Button>
          <Button onClick={handleImport} disabled={!file || isPending}>
            {isPending && <Spin className="mr-1 size-4" />}
            导入
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
