import { z } from '../../../zod';

export const formViewOptionSchema = z
  .object({
    coverUrl: z.string().optional().meta({ description: 'The cover url of the form' }),
    logoUrl: z.string().optional().meta({ description: 'The logo url of the form' }),
    submitLabel: z.string().optional().meta({ description: 'The submit button text of the form' }),
    workOrderMode: z.boolean().optional().meta({
      description:
        '工单模式:开启后分享表单走「制片模板工单」逻辑(级联定位镜头号/工序条件字段/提交时行更新或新增/自动填人员·纳期),而非普通新增表单。',
    }),
  })
  .strict();

export type IFormViewOptions = z.infer<typeof formViewOptionSchema>;
