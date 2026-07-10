import { ViewType } from '@teable/core';
import { getFields, getViewList } from '@teable/openapi';

// 导出底部总金额(issue #122):表内存在这些字段名之一时,导出自动附带 summaryFieldId,
// 后端在 CSV 末尾追加汇总行——请款表(合计金额)与外包月产清单(金额（元）)都命中。
export const EXPORT_SUMMARY_FIELD_NAMES = ['合计金额', '金额（元）'];

export const findExportSummaryFieldId = (
  fields: ReadonlyArray<{ id: string; name: string }>
): string | undefined =>
  fields.find((field) => EXPORT_SUMMARY_FIELD_NAMES.includes(field.name))?.id;

// 表级导出入口也按视图导出(issue #122):取该表第一个 grid 视图(隐藏列不导出、列序与网页一致);
// 查询失败时兜底为无参导出(旧行为,全字段),不阻断下载。
export const buildTableCsvExportUrl = async (tableId: string): Promise<string> => {
  const params = new URLSearchParams();
  try {
    const [viewsRes, fieldsRes] = await Promise.all([getViewList(tableId), getFields(tableId)]);
    const gridView = viewsRes.data.find((view) => view.type === ViewType.Grid);
    if (gridView) {
      params.set('viewId', gridView.id);
    }
    const summaryFieldId = findExportSummaryFieldId(fieldsRes.data);
    if (summaryFieldId) {
      params.set('summaryFieldId', summaryFieldId);
    }
  } catch {
    // ignore: fall back to plain export
  }
  const search = params.toString();
  return `/api/export/${tableId}${search ? `?${search}` : ''}`;
};

const DYNAMIC_DOWNLOAD_IFRAME_ID = 'teable_download_iframe_id_dynamic';

// 与 useDownload 同款 iframe 下载,但 URL 运行时计算(useDownload 的 URL 是 hook 期固定的)。
export const triggerCsvDownload = (url: string) => {
  const existing = document.getElementById(DYNAMIC_DOWNLOAD_IFRAME_ID);
  let iframe = existing instanceof HTMLIFrameElement ? existing : null;
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = DYNAMIC_DOWNLOAD_IFRAME_ID;
    iframe.style.display = 'none';
    iframe.title = 'This is for download';
    document.body.appendChild(iframe);
  }
  iframe.src = url;
};
