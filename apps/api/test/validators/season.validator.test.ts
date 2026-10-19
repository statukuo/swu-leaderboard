import { describe, expect, it } from 'vitest';
import { startSeasonSchema, updateSeasonSchema } from '../../src/validators/season.validator.js';
import { firstError } from '../support/validation.js';

describe('season validators', () => {
  it('bounds the starting rating', () => {
    expect(firstError(startSeasonSchema.safeParse({ startingRating: -1 }))).toBe('Rating must be at least 0');
    expect(firstError(startSeasonSchema.safeParse({ startingRating: 5001 }))).toBe('Rating must be at most 5000');
    expect(firstError(startSeasonSchema.safeParse({ startingRating: 1200.5 }))).toBe('Rating must be a whole number');
    expect(startSeasonSchema.parse({})).toEqual({});
  });

  it('trims and bounds season names', () => {
    expect(updateSeasonSchema.parse({ name: '  Winter  ' })).toEqual({ name: 'Winter' });
    expect(firstError(updateSeasonSchema.safeParse({ name: '   ' }))).toBe('Season name is required');
    expect(firstError(updateSeasonSchema.safeParse({ name: 'x'.repeat(61) }))).toBe(
      'Season name must be at most 60 characters',
    );
  });
});
