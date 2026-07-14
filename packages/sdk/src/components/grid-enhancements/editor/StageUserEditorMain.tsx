import { useQuery } from '@tanstack/react-query';
import type { IUserCellValue } from '@teable/core';
import { Check } from '@teable/icons';
import { getUserCollaborators } from '@teable/openapi';
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Skeleton,
  cn,
} from '@teable/ui-lib';
import { debounce } from 'lodash';
import type { ForwardRefRenderFunction } from 'react';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ReactQueryKeys } from '../../../config';
import { useTranslation } from '../../../context/app/i18n';
import { useBaseId } from '../../../hooks';
import type { IEditorRef } from '../../editor/type';
import type { IStageFieldMeta, IWorkloadByUser } from './stage-workload';
import { StageWorkloadTags } from './StageWorkloadTags';

// 制片专用选人器(issue #112):与共享 UserEditorMain/EditorBase 独立(不改共享组件),
// 复用候选人数据获取,自渲染列表并在每个候选人名下追加各工序卡数(形态 B)。
// 仅当被编辑字段是「工序人员」字段时由 GridUserEditor 使用;其余走原生选人器。

export interface IStageUserEditorMainProps {
  value?: IUserCellValue | IUserCellValue[];
  isMultiple?: boolean;
  initialSearch?: string;
  style?: React.CSSProperties;
  className?: string;
  onChange?: (value?: IUserCellValue | IUserCellValue[]) => void;
  // 卡数统计(由 GridUserEditor 用 useStageWorkload 算好传入)
  stages: IStageFieldMeta[];
  workloadByUser: IWorkloadByUser;
  currentPersonFieldId: string;
}

const StageUserEditorMainBase: ForwardRefRenderFunction<
  IEditorRef<IUserCellValue | IUserCellValue[] | undefined>,
  IStageUserEditorMainProps
> = (props, ref) => {
  const {
    value: cellValue,
    isMultiple,
    initialSearch,
    style,
    className,
    onChange,
    stages,
    workloadByUser,
    currentPersonFieldId,
  } = props;
  const { t } = useTranslation();
  const baseId = useBaseId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState(initialSearch ?? '');
  const [isComposing, setIsComposing] = useState(false);
  const [highlightedUserId, setHighlightedUserId] = useState('');

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
  }));

  const { data, isLoading } = useQuery({
    queryKey: ReactQueryKeys.baseCollaboratorListUser(baseId as string, { search }),
    queryFn: ({ queryKey }) =>
      getUserCollaborators(queryKey[1], queryKey[2]).then((res) => res.data),
  });
  const collaborators = data?.users;

  const onSelect = (value: IUserCellValue) => {
    if (isMultiple) {
      const innerValue = (cellValue || []) as IUserCellValue[];
      const newValue = innerValue.some((v) => v.id === value.id)
        ? innerValue.filter((v) => v.id !== value.id)
        : [...innerValue, value];
      onChange?.(newValue);
      return;
    }
    onChange?.(value.id === (cellValue as IUserCellValue)?.id ? undefined : value);
  };

  const isActive = (id: string) => {
    const ids = isMultiple
      ? (cellValue as IUserCellValue[])?.map((user) => user?.id)
      : [(cellValue as IUserCellValue)?.id];
    return Boolean(ids?.includes(id));
  };

  const applySearchDebounced = useMemo(() => debounce(setSearch, 200), []);

  useEffect(() => {
    if (isMultiple || !collaborators?.length) {
      return;
    }
    if (!collaborators.some((c) => c.id === highlightedUserId)) {
      setHighlightedUserId(collaborators[0].id);
    }
  }, [collaborators, highlightedUserId, isMultiple]);

  return (
    <Command
      className={className}
      style={style}
      shouldFilter={false}
      value={highlightedUserId}
      onValueChange={setHighlightedUserId}
    >
      <CommandInput
        ref={inputRef}
        placeholder={t('editor.user.searchPlaceholder')}
        onCompositionStart={() => setIsComposing(true)}
        onCompositionEnd={() => setIsComposing(false)}
        onValueChange={(value) => {
          if (!isComposing) applySearchDebounced(value);
        }}
      />
      <CommandList>
        <CommandEmpty>{t('common.search.empty')}</CommandEmpty>
        <CommandGroup aria-valuetext="name">
          {isLoading ? (
            <CommandItem className="flex items-center space-x-4">
              <Skeleton className="size-7 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </CommandItem>
          ) : (
            collaborators?.map((user) => (
              <CommandItem
                key={user.id}
                value={user.id}
                onSelect={() =>
                  onSelect({
                    id: user.id,
                    title: user.name,
                    avatarUrl: user.avatar,
                    email: user.email,
                  })
                }
                className="flex justify-between"
              >
                {/* 候选人行自渲染(avatar+name+email+各工序卡数),不复用共享 UserOption */}
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <Avatar className="box-content size-7 shrink-0 border">
                    <AvatarImage src={user.avatar || undefined} alt={user.name} />
                    <AvatarFallback className="text-sm">{user.name.slice(0, 1)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1 truncate">
                    <p className="truncate text-sm font-medium leading-none" title={user.name}>
                      {user.name}
                    </p>
                    {user.email && (
                      <p className="truncate text-sm text-muted-foreground" title={user.email}>
                        {user.email}
                      </p>
                    )}
                    <StageWorkloadTags
                      stages={stages}
                      stats={workloadByUser.get(user.id)}
                      currentPersonFieldId={currentPersonFieldId}
                    />
                  </div>
                </div>
                <Check
                  className={cn('ml-2 size-4', isActive(user.id) ? 'opacity-100' : 'opacity-0')}
                />
              </CommandItem>
            ))
          )}
        </CommandGroup>
      </CommandList>
    </Command>
  );
};

export const StageUserEditorMain = forwardRef(StageUserEditorMainBase);
