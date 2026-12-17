import { z } from 'zod'

/** Validation for forecast changes, shared by browser and server. */

export const REASON_MIN = 10

export const reasonSchema = z
  .string()
  .trim()
  .min(REASON_MIN, `Explain the reason in at least ${REASON_MIN} characters`)
  .max(1000, 'Keep the reason under 1000 characters')

export const editValuesSchema = z
  .object({
    roomNights: z.number().int('Whole nights only').min(0),
    adr: z.number().positive('ADR must be above 0').max(1_000_000_000),
    reservations: z.number().int('Whole numbers only').min(0),
    reason: reasonSchema,
    /** The revision the user was looking at; rejects the change if someone else edited first. */
    expectedRevisionId: z.string().uuid(),
  })
  .refine((v) => v.reservations <= v.roomNights || v.roomNights === 0, {
    message: 'Reservations cannot exceed room nights',
    path: ['reservations'],
  })
export type EditValuesInput = z.infer<typeof editValuesSchema>

export const workflowActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('submit'), expectedRevisionId: z.string().uuid() }),
  z.object({ action: z.literal('approve'), expectedRevisionId: z.string().uuid() }),
  z.object({ action: z.literal('return'), expectedRevisionId: z.string().uuid(), note: reasonSchema }),
])
export type WorkflowActionInput = z.infer<typeof workflowActionSchema>

export const commentSchema = z.object({
  body: z.string().trim().min(1, 'Write a comment').max(2000, 'Keep comments under 2000 characters'),
})

export const generateSchema = z.object({
  targetMonth: z.string().regex(/^\d{4}-\d{2}-01$/, 'Use the first day of the month (YYYY-MM-01)'),
})
