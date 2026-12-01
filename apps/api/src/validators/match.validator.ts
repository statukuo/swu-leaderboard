import { z } from 'zod';
import { isValidBaseId, isValidLeaderId, MATCH_RESULTS } from '@swu/shared';

const leader = z.string().refine(isValidLeaderId, { message: 'Choose a leader from the list' });
const base = z.string().refine(isValidBaseId, { message: 'Choose a base from the list' });

export const reportMatchSchema = z
  .object({
    leaderId: leader,
    baseId: base,
    opponentId: z.string().min(1, 'Choose an opponent'),
    opponentLeaderId: leader,
    opponentBaseId: base,
    result: z.enum(MATCH_RESULTS, { message: 'Result must be win, loss or draw' }),
  })
  .strict();

export const listMatchesQuerySchema = z.object({
  /** Season id or "current". */
  season: z.string().min(1).default('current'),
  /** Only matches of the logged-in player. */
  mine: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const resolveDisputeSchema = z.object({
  decision: z.enum(['accept', 'discard'], { message: 'Decision must be accept or discard' }),
});

/**
 * Card ids are only checked against the catalog when they change (see updateMatch): old matches may store a card
 * that is no longer in the catalog, and editing just the result must still work.
 */
const storedCardId = z.string().min(1);

export const adminUpdateMatchSchema = z
  .object({
    outcome: z.enum(['player1', 'player2', 'draw'], { message: 'Outcome must be player1, player2 or draw' }).optional(),
    player1LeaderId: storedCardId.optional(),
    player1BaseId: storedCardId.optional(),
    player2LeaderId: storedCardId.optional(),
    player2BaseId: storedCardId.optional(),
  })
  .strict()
  .refine((input) => Object.values(input).some((v) => v !== undefined), 'Nothing to update');
