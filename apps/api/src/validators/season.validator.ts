import { z } from 'zod';
import { RATING_MAX, RATING_MIN } from '@swu/shared';

const seasonName = z
  .string()
  .trim()
  .min(1, 'Season name is required')
  .max(60, 'Season name must be at most 60 characters');

const rating = z
  .number()
  .int('Rating must be a whole number')
  .min(RATING_MIN, `Rating must be at least ${RATING_MIN}`)
  .max(RATING_MAX, `Rating must be at most ${RATING_MAX}`);
export const startSeasonSchema = z
  .object({ name: seasonName.optional(), startingRating: rating.optional(), leaderFamiliarity: z.boolean().optional() })
  .strict();

export const updateSeasonSchema = z
  .object({ name: seasonName.optional(), leaderFamiliarity: z.boolean().optional() })
  .strict()
  .refine((input) => input.name !== undefined || input.leaderFamiliarity !== undefined, 'Nothing to update');
