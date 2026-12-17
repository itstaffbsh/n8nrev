import { z } from 'zod'
import { ROLES } from '@/lib/auth/permissions'

/** User form validation, shared by browser and server. */

const name = z.string().trim().min(2, 'Enter a name').max(80).regex(/^[\p{L}\p{M} .'-]+$/u, 'Use letters, spaces, . \' -')
const areaAccess = z.array(z.string().trim().min(1).max(80)).max(50).nullable()

export const createUserSchema = z.object({
  name,
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(200),
  role: z.enum(ROLES),
  areaAccess,
})
export type CreateUserInput = z.infer<typeof createUserSchema>

export const updateUserSchema = z
  .object({
    name: name.optional(),
    role: z.enum(ROLES).optional(),
    areaAccess: areaAccess.optional(),
    status: z.enum(['active', 'deactivated']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update')
export type UpdateUserInput = z.infer<typeof updateUserSchema>

export interface UserSummary {
  id: string
  email: string
  name: string
  role: (typeof ROLES)[number]
  status: 'active' | 'deactivated'
  areaAccess: string[] | null
  hasPassword: boolean
  lastLoginAt: string | null
  createdAt: string
  lockedUntil: string | null
}
