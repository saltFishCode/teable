// 制片模板「指派人员时预览卡数」的工序识别与聚合(issue #112)。
// 每道工序 = (人员 User 字段, 计数字段, 状态字段) 三元组,命名规律:
//   人员:  「X人员」(User)
//   计数:  「X卡数」(原画类) 或 「X张数」(动画/上色类)
//   状态:  「X制作状态」(主工序) 或 「X状态」(动检/色检)
// 找不到计数字段的人员字段(如「制片人员」「一原检查人员」)不参与统计。

export interface IStageFieldMeta {
  personFieldId: string;
  personFieldName: string;
  // 工序前缀,如「一原」「动画」
  prefix: string;
  countFieldId: string;
  // 计数单位:卡数 | 张数(用于展示,不同单位不混加)
  countUnit: '卡' | '张';
  statusFieldId?: string;
}

interface IFieldLite {
  id: string;
  name: string;
  type: string;
}

const PERSON_SUFFIX = '人员';
// 「检查人员」是复核角色、无计数;排除以免把「一原检查人员」误当工序。
const EXCLUDED_PERSON_NAMES = new Set(['制片人员']);

// 从表字段识别所有可统计的工序三元组。纯函数,便于单测。
export const resolveStageFields = (fields: ReadonlyArray<IFieldLite>): IStageFieldMeta[] => {
  const byName = new Map(fields.map((field) => [field.name, field]));
  const stages: IStageFieldMeta[] = [];

  for (const field of fields) {
    if (field.type !== 'user') continue;
    if (!field.name.endsWith(PERSON_SUFFIX)) continue;
    if (EXCLUDED_PERSON_NAMES.has(field.name)) continue;

    const prefix = field.name.slice(0, -PERSON_SUFFIX.length);
    // 「一原检查人员」→ prefix「一原检查」,派生不出「一原检查卡数」→ 自然被下面跳过。
    const cardField = byName.get(`${prefix}卡数`);
    const sheetField = byName.get(`${prefix}张数`);
    const countField = cardField ?? sheetField;
    if (!countField) continue;

    const statusField = byName.get(`${prefix}制作状态`) ?? byName.get(`${prefix}状态`);
    stages.push({
      personFieldId: field.id,
      personFieldName: field.name,
      prefix,
      countFieldId: countField.id,
      countUnit: cardField ? '卡' : '张',
      statusFieldId: statusField?.id,
    });
  }

  return stages;
};

export const SUBMITTED_STATUS_VALUE = '已提交';

export interface IUserStageStat {
  // 该工序累计计数(已分配)
  assigned: number;
  // 其中状态为「已提交」的部分
  submitted: number;
}

// userId → (工序 personFieldId → 统计)
export type IWorkloadByUser = Map<string, Map<string, IUserStageStat>>;

interface IRecordLite {
  fields: Record<string, unknown>;
}

const toNumber = (value: unknown): number => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};

// User 单元格取 user id 列表(单值/多值都兼容)。
const userIdsOf = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map((v) => (v as { id?: string })?.id).filter((id): id is string => Boolean(id));
  }
  const id = (value as { id?: string })?.id;
  return id ? [id] : [];
};

const statusText = (value: unknown): string => {
  if (value == null) return '';
  if (typeof value === 'object') {
    return String(
      (value as { title?: string; name?: string }).title ?? (value as { name?: string }).name ?? ''
    );
  }
  return String(value);
};

// 把「某工序某条记录」累加到相关用户(拆出以控制外层圈复杂度)。
const accumulateStageRecord = (
  byUser: IWorkloadByUser,
  fields: Record<string, unknown>,
  stage: IStageFieldMeta
): void => {
  const userIds = userIdsOf(fields[stage.personFieldId]);
  if (userIds.length === 0) return;

  const count = toNumber(fields[stage.countFieldId]);
  const submitted =
    stage.statusFieldId != null &&
    statusText(fields[stage.statusFieldId]) === SUBMITTED_STATUS_VALUE;

  for (const userId of userIds) {
    let stageMap = byUser.get(userId);
    if (!stageMap) {
      stageMap = new Map();
      byUser.set(userId, stageMap);
    }
    const stat = stageMap.get(stage.personFieldId) ?? { assigned: 0, submitted: 0 };
    stat.assigned += count;
    if (submitted) stat.submitted += count;
    stageMap.set(stage.personFieldId, stat);
  }
};

// 按 用户 × 工序 聚合全量记录(fieldKeyType=id):遍历每条记录的每个工序人员,
// 把该工序计数累加到对应用户;状态为已提交的另计入 submitted。
export const aggregateWorkload = (
  records: ReadonlyArray<IRecordLite>,
  stages: ReadonlyArray<IStageFieldMeta>
): IWorkloadByUser => {
  const byUser: IWorkloadByUser = new Map();
  for (const record of records) {
    for (const stage of stages) {
      accumulateStageRecord(byUser, record.fields, stage);
    }
  }
  return byUser;
};
