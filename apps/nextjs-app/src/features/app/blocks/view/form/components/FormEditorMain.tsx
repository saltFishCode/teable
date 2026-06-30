import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { generateAttachmentId } from '@teable/core';
import { Pencil, Plus, Undo2 } from '@teable/icons';
import type { INotifyVo } from '@teable/openapi';
import { UploadType } from '@teable/openapi';
import type { IFile } from '@teable/sdk/components';
import { AttachmentManager } from '@teable/sdk/components';
import { useIsHydrated, useView } from '@teable/sdk/hooks';
import type { FormView, IFieldInstance } from '@teable/sdk/model';
import {
  Button,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Textarea,
  cn,
} from '@teable/ui-lib/shadcn';
import { useTranslation } from 'next-i18next';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FieldOperator } from '@/features/app/components/field-setting';
import { usePreviewUrl } from '@/features/app/hooks/usePreviewUrl';
import { tableConfig } from '@/features/i18n/table.config';
import { useFieldSettingStore } from '../../field/useFieldSettingStore';
import { getEmbedUrl, getShareUrl, ShareViewContent } from '../../tool-bar/ShareViewContent';
import { FORM_EDITOR_DROPPABLE_ID } from '../constant';
import { DroppableContainer } from './Drag';
import { FormFieldEditor } from './FormFieldEditor';
import { SortableItem } from './SortableItem';

const attachmentManager = new AttachmentManager(2);

export const FormEditorMain = (props: { fields: IFieldInstance[] }) => {
  const { fields } = props;
  const view = useView() as FormView | undefined;
  const isHydrated = useIsHydrated();
  const { openSetting } = useFieldSettingStore();

  const coverInput = useRef<HTMLInputElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  const [name, setName] = useState(view?.name ?? '');
  const [isNameEditing, setNameEditing] = useState(false);
  const [description, setDescription] = useState(view?.description ?? '');
  const [coverUrl, setCoverUrl] = useState(view?.options?.coverUrl ?? '');
  const [logoUrl, setLogoUrl] = useState(view?.options?.logoUrl ?? '');
  const [submitLabel, setSubmitLabel] = useState(view?.options?.submitLabel);
  const [workOrderMode, setWorkOrderMode] = useState(view?.options?.workOrderMode ?? false);

  const { setNodeRef } = useDroppable({ id: FORM_EDITOR_DROPPABLE_ID });
  const { t } = useTranslation(tableConfig.i18nNamespaces);
  const previewUrl = usePreviewUrl();
  const sharePreviewUrl = useMemo(() => {
    return view?.shareId ? getEmbedUrl(getShareUrl({ shareId: view.shareId })) : undefined;
  }, [view?.shareId]);

  useEffect(() => {
    if (viewRef.current == null) return;
    const { name = '', description = '', options } = viewRef.current;
    const { coverUrl = '', logoUrl = '', submitLabel, workOrderMode = false } = options ?? {};
    setName(name);
    setNameEditing(false);
    setDescription(description);
    setCoverUrl(coverUrl);
    setLogoUrl(logoUrl);
    setSubmitLabel(submitLabel);
    setWorkOrderMode(workOrderMode);
  }, [view?.id]);

  if (view == null) return null;

  const onNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setName(value);
  };

  const onNameInputBlur = async () => {
    if (name === view.name) return setNameEditing(false);
    if (!name) {
      return setName(view.name);
    }
    await view.updateName(name);
    setNameEditing(false);
  };

  const onDescriptionChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    setDescription(value);
  };

  const onDescriptionBlur = async () => {
    if (description === view.description) return;
    await view.updateDescription(description);
  };

  const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>, type: 'logo' | 'cover') => {
    const fileList = e.target.files;

    if (fileList == null) return;

    const isCover = type === 'cover';
    const files = Array.from(fileList);
    const uploadItem = { instance: files[0], id: generateAttachmentId() };
    attachmentManager.upload([uploadItem], UploadType.Form, {
      successCallback: (_file: IFile, attachment: INotifyVo) => {
        const { path } = attachment;
        const optionProp = isCover ? 'coverUrl' : 'logoUrl';
        isCover ? setCoverUrl(path) : setLogoUrl(path);
        view.updateOption({ [optionProp]: path });
      },
    });
    e.target.value = '';
  };

  const onCoverReset = async () => {
    setCoverUrl('');
    await view.updateOption({ coverUrl: '' });
  };

  const onLogoReset = async () => {
    setLogoUrl('');
    await view.updateOption({ logoUrl: '' });
  };

  const onSubmitTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSubmitLabel(value);
  };

  const onSubmitTextInputBlur = async () => {
    if (submitLabel === view.options?.submitLabel) return;
    if (!submitLabel) {
      await view.updateOption({ submitLabel: t('common:actions.submit') });
      return setSubmitLabel(t('common:actions.submit'));
    }
    await view.updateOption({ submitLabel });
  };

  const onNameClick = () => {
    if (!isNameEditing) {
      setNameEditing(true);
    }
  };

  return (
    <div className="w-full overflow-y-auto bg-muted sm:py-8">
      <div className="relative mx-auto flex w-full max-w-screen-sm flex-col items-center overflow-hidden border bg-background pb-10 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.1),0_5px_15px_-5px_rgba(0,0,0,0.05)] sm:rounded-[16px]">
        {workOrderMode ? (
          <div className="flex w-full flex-col">
            <div className="border-b bg-muted/40 px-8 py-6">
              <div className="text-xl font-semibold">作品提交视图</div>
              <p className="mt-2 text-sm text-muted-foreground">
                配置分享链接后，提交人员通过分享页按项目、镜头号和工序填报作品。
              </p>
            </div>

            <div className="w-full px-8 py-6">
              <div className="rounded-md border bg-background px-4">
                <ShareViewContent forceRequireLoginSubmit />
              </div>

              <div className="mt-6 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium">
                      {t('table:toolbar.others.share.embedPreview')}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      预览提交人员打开分享链接后看到的作品提交页面。
                    </div>
                  </div>
                </div>

                <div className="h-[520px] overflow-hidden rounded-md border bg-background">
                  {view.enableShare && sharePreviewUrl ? (
                    <iframe
                      key={sharePreviewUrl}
                      src={sharePreviewUrl}
                      title="work order share preview"
                      className="size-full"
                      style={{ border: 0 }}
                    />
                  ) : (
                    <div className="flex size-full items-center justify-center px-6 text-center text-sm text-muted-foreground">
                      开启分享后将在这里显示 iframe 预览。
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div
              className={cn(
                'relative h-36 w-full',
                !coverUrl &&
                  'bg-gradient-to-tr from-green-400 via-blue-400 to-blue-600 dark:from-green-600 dark:via-blue-600 dark:to-blue-900'
              )}
            >
              {coverUrl && (
                <img
                  src={previewUrl(coverUrl)}
                  alt="card cover"
                  className="absolute inset-0 size-full object-cover"
                />
              )}
              <div className="absolute right-3 top-3 flex gap-2">
                <Button
                  variant={'ghost'}
                  size={'icon-sm'}
                  className="border bg-background/50 font-normal backdrop-blur-sm hover:bg-background/70"
                  onClick={() => coverInput.current?.click()}
                >
                  <input
                    type="file"
                    className="hidden"
                    ref={coverInput}
                    accept="image/*"
                    onChange={(e) => onFileSelected(e, 'cover')}
                  />
                  <Pencil className="size-4 shrink-0" />
                </Button>
                {coverUrl && (
                  <Button
                    variant={'ghost'}
                    size={'icon-sm'}
                    className="border bg-background/50 font-normal backdrop-blur-sm hover:bg-background/70"
                    onClick={onCoverReset}
                  >
                    <Undo2 className="size-4 shrink-0" />
                  </Button>
                )}
              </div>
            </div>

            <div className="group absolute left-1/2 top-[104px] ml-[-40px] size-20 rounded-lg bg-muted">
              {logoUrl ? (
                <>
                  <img
                    className="absolute inset-0 size-full rounded-lg object-cover shadow-sm"
                    src={previewUrl(logoUrl)}
                    alt="card cover"
                  />
                  <Button
                    variant={'ghost'}
                    size={'icon'}
                    className="absolute left-0 top-0 size-full font-normal opacity-0 group-hover:opacity-100 hover:bg-black/50"
                    onClick={() => logoInput.current?.click()}
                  >
                    <Pencil className="size-6 text-white" />
                  </Button>
                  <Button
                    variant={'ghost'}
                    size={'icon-xs'}
                    className="absolute -right-1 -top-1 size-6 bg-accent font-normal opacity-0 group-hover:opacity-100"
                    onClick={onLogoReset}
                  >
                    <Undo2 className="size-4" />
                  </Button>
                </>
              ) : (
                <Button
                  variant={'outline'}
                  size={'icon'}
                  className="size-full rounded-lg font-normal"
                  onClick={() => logoInput.current?.click()}
                >
                  <Plus className="size-8" />
                </Button>
              )}
              <input
                type="file"
                className="hidden"
                ref={logoInput}
                accept="image/*"
                onChange={(e) => onFileSelected(e, 'logo')}
              />
            </div>

            {isNameEditing ? (
              <div className="mb-6 mt-16 w-full px-12">
                <Input
                  className="h-auto px-2 py-1 text-center text-3xl"
                  value={name}
                  // eslint-disable-next-line jsx-a11y/no-autofocus
                  autoFocus
                  onChange={onNameChange}
                  onBlur={onNameInputBlur}
                />
              </div>
            ) : (
              <div
                className="mx-12 mb-6 mt-16 rounded-md px-2 py-1 text-center text-3xl hover:bg-surface sm:px-4"
                style={{ overflowWrap: 'break-word' }}
                tabIndex={0}
                role={'button'}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    onNameClick();
                  }
                }}
                onClick={onNameClick}
              >
                {name ?? t('untitled')}
              </div>
            )}

            <div className="mb-4 w-full px-12">
              <Textarea
                className="min-h-[80px] w-full resize-none"
                value={description}
                placeholder={t('table:form.descriptionPlaceholder')}
                onChange={onDescriptionChange}
                onBlur={onDescriptionBlur}
              />
            </div>

            <div className="w-full px-4">
              {isHydrated && (
                <DroppableContainer id={FORM_EDITOR_DROPPABLE_ID} items={fields}>
                  <SortableContext items={fields} strategy={verticalListSortingStrategy}>
                    {!fields.length && (
                      <div className="flex h-20 w-full items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground/80">
                        {t('table:form.dragToFormTip')}
                      </div>
                    )}
                    <div ref={setNodeRef}>
                      {fields.map((field, index) => {
                        const { id } = field;
                        return (
                          <SortableItem
                            key={id}
                            id={id}
                            index={index}
                            field={field}
                            className="w-full overflow-hidden rounded-md hover:bg-accent"
                            draggingClassName="bg-slate-100 dark:bg-slate-800 border border-black border-dashed opacity-50"
                            onClick={() =>
                              openSetting({ operator: FieldOperator.Edit, fieldId: id })
                            }
                          >
                            <FormFieldEditor field={field} />
                          </SortableItem>
                        );
                      })}
                    </div>
                  </SortableContext>
                </DroppableContainer>
              )}
            </div>

            <div className="mb-12 mt-8 flex w-full items-center justify-center sm:mb-0 sm:px-12">
              <Button className="mr-2 w-full text-base sm:w-56" size={'lg'}>
                {submitLabel ?? t('common:actions.submit')}
              </Button>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant={'ghost'} size={'icon'} className="font-normal">
                    <Pencil className="size-4 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start" side="right">
                  <Input
                    maxLength={12}
                    value={submitLabel}
                    onChange={onSubmitTextChange}
                    onBlur={onSubmitTextInputBlur}
                  />
                </PopoverContent>
              </Popover>
            </div>
          </>
        )}

        {/* 作品提交模式开关(路线A):开启后该分享表单走「制片模板工单」逻辑 */}
        {/* <div className="mb-8 w-full px-12">
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="pr-3">
              <div className="text-sm font-medium">作品提交模式</div>
              <div className="text-xs text-muted-foreground">
                开启后分享此表单走「制片模板工单」逻辑(级联定位镜头号 / 按工序填报 /
                提交自动行更新或新增 / 自动填人员·纳期),而非普通新增表单。
              </div>
            </div>
            <Switch checked={workOrderMode} onCheckedChange={onWorkOrderModeChange}/>
          </div>
        </div> */}
      </div>
    </div>
  );
};
