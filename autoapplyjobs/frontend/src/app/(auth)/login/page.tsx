"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { BrandLogo } from "@/components/layout/brand-logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/providers/auth-provider";

const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Email or WhatsApp number is required"),
  password: z.string().min(1, "Password is required"),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="grid min-h-screen place-items-center bg-background" />}>
      <LoginContent />
    </Suspense>
  );
}

function LoginContent() {
  const { signIn, configured } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") || "/dashboard";
  const form = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: "", password: "" },
  });

  async function onSubmit(values: LoginForm) {
    try {
      await signIn(values.identifier, values.password);
      router.replace(next);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not sign in.");
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandLogo />
        </div>
        <Card className="p-6">
          <h1 className="text-2xl font-semibold text-foreground">Sign in</h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            Use your CampusPe student account to access Auto Apply.
          </p>
          {!configured && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-warning">
              Supabase public environment variables are not configured yet.
            </div>
          )}
          <form onSubmit={form.handleSubmit(onSubmit)} className="mt-6 space-y-4">
            <div>
              <Label htmlFor="identifier">Email or WhatsApp Number</Label>
              <Input
                id="identifier"
                type="text"
                autoComplete="username"
                inputMode="text"
                {...form.register("identifier")}
              />
              {form.formState.errors.identifier && (
                <p className="mt-1 text-sm text-danger">
                  {form.formState.errors.identifier.message}
                </p>
              )}
            </div>
            <div>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="password">Password</Label>
                <Link href="/forgot-password" className="text-sm font-medium text-primary">
                  Forgot password?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                {...form.register("password")}
              />
              {form.formState.errors.password && (
                <p className="mt-1 text-sm text-danger">
                  {form.formState.errors.password.message}
                </p>
              )}
            </div>
            <Button className="w-full" type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Signing in" : "Sign in"}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
          <p className="mt-5 text-center text-sm text-muted">
            New to CampusPe?{" "}
            <Link href="/signup" className="font-medium text-primary">
              Create account
            </Link>
          </p>
        </Card>
      </div>
    </main>
  );
}
