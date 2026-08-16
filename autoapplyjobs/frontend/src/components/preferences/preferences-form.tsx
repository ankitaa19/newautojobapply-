"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { ChipInput } from "./chip-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  employmentTypeLabels,
  employmentTypes,
  preferencesSchema,
  remotePreferenceLabels,
  remotePreferences,
  type PreferencesFormValues,
} from "@/lib/validation/preferences";
import { humanizeAPIError } from "@/lib/api/errors";
import type { AutoApplySettings } from "@/lib/api/types";

export function PreferencesForm({
  initial,
  onSubmit,
  saving,
}: {
  initial: AutoApplySettings;
  onSubmit: (values: AutoApplySettings) => Promise<void>;
  saving: boolean;
}) {
  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isDirty },
  } = useForm<PreferencesFormValues>({
    resolver: zodResolver(preferencesSchema),
    defaultValues: initial,
  });
  const enabled = useWatch({ control, name: "enabled" });

  async function submit(values: PreferencesFormValues) {
    try {
      await onSubmit(values);
      toast.success("Preferences saved");
    } catch (error) {
      toast.error(humanizeAPIError(error));
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Auto Apply control</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">
              {enabled ? "Auto Apply is active" : "Auto Apply is off"}
            </p>
            <p className="mt-1 text-sm text-muted">
              This controls whether the backend allows new Auto Apply runs.
            </p>
          </div>
          <Controller
            control={control}
            name="enabled"
            render={({ field }) => (
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            )}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What jobs do you want?</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-2">
          <div>
            <label className="text-sm font-medium text-foreground" htmlFor="match_threshold">
              Minimum match score
            </label>
            <Input
              id="match_threshold"
              type="number"
              min={0}
              max={100}
              {...register("match_threshold", { valueAsNumber: true })}
            />
            <FieldError message={errors.match_threshold?.message} />
          </div>
          <div>
            <label className="text-sm font-medium text-foreground" htmlFor="max_applications">
              Maximum applications per run
            </label>
            <Input
              id="max_applications"
              type="number"
              min={1}
              max={50}
              {...register("max_applications", { valueAsNumber: true })}
            />
            <FieldError message={errors.max_applications?.message} />
          </div>
          <Controller
            control={control}
            name="employment_types"
            render={({ field }) => (
              <div className="lg:col-span-2">
                <p className="mb-2 text-sm font-medium text-foreground">Employment types</p>
                <div className="flex flex-wrap gap-2">
                  {employmentTypes.map((type) => {
                    const selected = field.value.includes(type);
                    return (
                      <button
                        type="button"
                        key={type}
                        onClick={() =>
                          field.onChange(
                            selected
                              ? field.value.filter((item) => item !== type)
                              : [...field.value, type],
                          )
                        }
                        className={
                          selected
                            ? "rounded-xl border border-primary bg-primary-soft px-3 py-2 text-sm font-medium text-primary"
                            : "rounded-xl border border-border bg-white px-3 py-2 text-sm text-muted hover:bg-surface-secondary"
                        }
                      >
                        {employmentTypeLabels[type]}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Where do you want to work?</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5 lg:grid-cols-2">
          <Controller
            control={control}
            name="preferred_locations"
            render={({ field }) => (
              <ChipInput
                label="Preferred locations"
                values={field.value}
                placeholder="Add Bengaluru, Pune, Remote"
                onChange={field.onChange}
              />
            )}
          />
          <div>
            <label className="text-sm font-medium text-foreground" htmlFor="remote_preference">
              Remote preference
            </label>
            <select
              id="remote_preference"
              className="h-11 w-full rounded-xl border border-border bg-white px-3 text-sm text-foreground"
              {...register("remote_preference")}
            >
              {remotePreferences.map((value) => (
                <option key={value} value={value}>
                  {remotePreferenceLabels[value]}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Your eligibility</CardTitle>
        </CardHeader>
        <CardContent>
          <label className="text-sm font-medium text-foreground" htmlFor="minimum_salary">
            Minimum salary
          </label>
          <Controller
            control={control}
            name="minimum_salary"
            render={({ field }) => (
              <Input
                id="minimum_salary"
                type="number"
                min={0}
                value={field.value ?? ""}
                onChange={(event) =>
                  field.onChange(
                    event.target.value === "" ? null : Number(event.target.value),
                  )
                }
              />
            )}
          />
          <p className="mt-2 text-sm text-muted">Leave empty if you do not want a salary floor.</p>
          <FieldError message={errors.minimum_salary?.message} />
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" disabled={saving || !isDirty}>
          {saving ? "Saving" : "Save preferences"}
        </Button>
      </div>
    </form>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1 text-sm text-danger">{message}</p>;
}
