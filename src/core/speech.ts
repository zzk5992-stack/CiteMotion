import { z } from './validation.ts';
import { text } from './story.ts';
export const speechApiSchema = z.strictObject({
  base: z.string().min(1).max(360),
  model: z
    .string()
    .min(1)
    .max(150)
    .regex(/^[\w./:@+-]+$/),
  voice: z
    .string()
    .min(1)
    .max(110)
    .regex(/^[\w.+-]+$/),
  key: z
    .string()
    .max(1024)
    .regex(/^[!-~]*$/)
    .optional(),
});
export const speechRequest = z.strictObject({
  config: speechApiSchema,
  lines: z.array(text(320)).min(1).max(8),
});
export type SpeechApi = z.infer<typeof speechApiSchema>;
export type SpeechRequest = z.infer<typeof speechRequest>;
