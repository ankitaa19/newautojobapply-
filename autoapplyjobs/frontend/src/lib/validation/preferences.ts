import { z } from "zod";

export const employmentTypes = [
  "full_time",
  "part_time",
  "internship",
  "contract",
  "temporary",
  "freelance",
] as const;

export const remotePreferences = ["any", "remote", "hybrid", "onsite"] as const;

export const preferencesSchema = z.object({
  enabled: z.boolean(),
  match_threshold: z.number().int().min(0).max(100),
  max_applications: z.number().int().min(1).max(50),
  preferred_locations: z.array(z.string().trim().min(1).max(120)).max(25),
  employment_types: z.array(z.enum(employmentTypes)).max(employmentTypes.length),
  remote_preference: z.enum(remotePreferences),
  minimum_salary: z.number().nonnegative().max(100_000_000).nullable(),
});

export type PreferencesFormValues = z.infer<typeof preferencesSchema>;

export const employmentTypeLabels: Record<(typeof employmentTypes)[number], string> = {
  full_time: "Full time",
  part_time: "Part time",
  internship: "Internship",
  contract: "Contract",
  temporary: "Temporary",
  freelance: "Freelance",
};

export const remotePreferenceLabels: Record<(typeof remotePreferences)[number], string> = {
  any: "Any",
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "Onsite",
};
