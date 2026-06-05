import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus } from '@teable/icons';
import { createTemplate } from '@teable/openapi';
import { ReactQueryKeys } from '@teable/sdk';
import { Button } from '@teable/ui-lib';
import { useTranslation } from 'next-i18next';
import { TemplateTable } from './components';

export const TemplatePage = () => {
  const { t } = useTranslation('common');
  const queryClient = useQueryClient();

  const { mutateAsync: createTemplateFn, isPending } = useMutation({
    mutationFn: () => createTemplate({}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ReactQueryKeys.templateList() });
    },
  });

  return (
    <div className="flex size-full flex-col overflow-auto px-8 py-6">
      <div className="flex items-center justify-between p-2">
        <div className="text-2xl font-semibold">{t('settings.templateAdmin.title')}</div>
        <Button
          size="sm"
          className="gap-2"
          disabled={isPending}
          onClick={() => void createTemplateFn()}
        >
          <Plus className="size-4" />
          {t('settings.templateAdmin.baseSelectPanel.createTemplate')}
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto">
        <TemplateTable />
      </div>
    </div>
  );
};
