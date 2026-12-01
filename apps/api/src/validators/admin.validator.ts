import { z } from 'zod';
import { ROLES, USER_STATUSES } from '@swu/shared';
import { displayName } from './common.validator.js';

/** Email is fixed once the account exists. */
export const adminUpdateUserSchema = z
  .object({
    displayName: displayName.optional(),
    role: z.enum(ROLES).optional(),
    status: z.enum(USER_STATUSES).optional(),
  })
  .strict();

export const userListQuerySchema = z.object({ status: z.enum([...USER_STATUSES, 'deactivated']).optional() });

export const alertListQuerySchema = z.object({
  status: z.enum(['open', 'dismissed', 'all']).default('open'),
});

export const metaLeadersSchema = z
  .object({ leaderIds: z.array(z.string().trim().min(1).max(200)).max(200, 'At most 200 META leaders') })
  .strict();
