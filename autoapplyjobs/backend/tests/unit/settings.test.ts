import { describe, expect, it } from 'vitest';

import { startAutoApplySchema } from '../../src/schemas/auto-apply.schema';
import { updateAutoApplySettingsSchema } from '../../src/schemas/settings.schema';
import { AutoApplySettingsService } from '../../src/services/auto-apply-settings.service';
import { mergeSettings } from '../../src/services/auto-apply.service';
import { InMemorySettingsRepository, makeSettings, makeStudent } from '../helpers/fakes';

describe('Auto Apply settings validation', () => {
  it('rejects an out-of-range match_threshold', () => {
    expect(startAutoApplySchema.safeParse({ match_threshold: 101 }).success).toBe(false);
    expect(startAutoApplySchema.safeParse({ match_threshold: -1 }).success).toBe(false);
    expect(startAutoApplySchema.safeParse({ match_threshold: 0 }).success).toBe(true);
  });

  it('rejects an out-of-range max_applications', () => {
    expect(startAutoApplySchema.safeParse({ max_applications: 0 }).success).toBe(false);
    expect(startAutoApplySchema.safeParse({ max_applications: 51 }).success).toBe(false);
  });

  it('rejects unknown remote_preference and employment_type values', () => {
    expect(startAutoApplySchema.safeParse({ remote_preference: 'moon' }).success).toBe(false);
    expect(startAutoApplySchema.safeParse({ employment_types: ['gig'] }).success).toBe(false);
  });

  it('rejects a student_id supplied by the frontend', () => {
    expect(startAutoApplySchema.safeParse({ student_id: 'student-2' }).success).toBe(false);
    expect(
      updateAutoApplySettingsSchema.safeParse({ ...makeSettings(), student_id: 'student-2' })
        .success,
    ).toBe(false);
  });
});

describe('AutoApplySettingsService', () => {
  it('falls back to defaults driven by the student flag', async () => {
    const service = new AutoApplySettingsService(new InMemorySettingsRepository());
    const settings = await service.getForStudent(makeStudent({ auto_apply_enabled: true }));
    expect(settings).toMatchObject({ enabled: true, match_threshold: 75, max_applications: 20 });
  });

  it('keeps Auto Apply off when the student flag is off', async () => {
    const repository = new InMemorySettingsRepository(
      new Map([['student-1', makeSettings({ enabled: true })]]),
    );
    const service = new AutoApplySettingsService(repository);
    const settings = await service.getForStudent(makeStudent({ auto_apply_enabled: false }));
    expect(settings.enabled).toBe(false);
  });
});

describe('mergeSettings', () => {
  it('prefers per-run overrides over stored settings', () => {
    const merged = mergeSettings(makeSettings(), {
      match_threshold: 90,
      preferred_locations: ['Pune'],
    });
    expect(merged).toMatchObject({
      match_threshold: 90,
      preferred_locations: ['Pune'],
      max_applications: 20,
    });
    expect(merged).not.toHaveProperty('enabled');
  });
});
