"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { OtpInput } from "@/components/auth/otp-input";
import { BrandLogo } from "@/components/layout/brand-logo";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resendSignupOtp, signup, verifySignup, type SignupInput } from "@/lib/api/auth";

const signupSchema = z.object({
  full_name: z.string().trim().min(1, "Full name is required"),
  whatsapp_number: z.string().trim().min(6, "WhatsApp number is required"),
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

type SignupForm = z.infer<typeof signupSchema>;

export default function SignupPage() {
  const [pendingSignup, setPendingSignup] = useState<SignupInput | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [maskedNumber, setMaskedNumber] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [resending, setResending] = useState(false);
  const [verified, setVerified] = useState(false);
  const form = useForm<SignupForm>({
    resolver: zodResolver(signupSchema),
    defaultValues: { full_name: "", whatsapp_number: "", email: "", password: "" },
  });

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  async function onSubmit(values: SignupForm) {
    try {
      const payload = {
        full_name: values.full_name,
        whatsapp_number: values.whatsapp_number,
        email: values.email,
        password: values.password,
      };
      const response = await signup(payload);
      setPendingSignup(payload);
      setChallengeId(response.challenge_id);
      setMaskedNumber(response.whatsapp_number_masked);
      setResendIn(30);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create account.");
    }
  }

  async function onVerify() {
    if (!challengeId || otp.length !== 4) return;
    setVerifying(true);
    try {
      await verifySignup({ challenge_id: challengeId, otp });
      setVerified(true);
      setOtp("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not verify code.");
    } finally {
      setVerifying(false);
    }
  }

  async function onResend() {
    if (!pendingSignup || resendIn > 0) return;
    setResending(true);
    try {
      const response = await resendSignupOtp(pendingSignup);
      setChallengeId(response.challenge_id);
      setMaskedNumber(response.whatsapp_number_masked);
      setOtp("");
      setResendIn(30);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not resend code.");
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandLogo />
        </div>
        <Card className="p-6">
          {verified ? (
            <div className="text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
              <h1 className="mt-4 text-2xl font-semibold text-foreground">Account verified</h1>
              <p className="mt-2 text-sm leading-6 text-muted">
                You can now sign in using your email or WhatsApp number.
              </p>
              <Button asChild className="mt-6 w-full">
                <Link href="/login">Sign In</Link>
              </Button>
            </div>
          ) : challengeId ? (
            <div>
              <h1 className="text-2xl font-semibold text-foreground">Verify your WhatsApp number</h1>
              <p className="mt-2 text-sm leading-6 text-muted">
                We sent a 4-digit verification code to your WhatsApp number ending in{" "}
                {maskedNumber ?? "****"}.
              </p>
              <div className="mt-6">
                <OtpInput value={otp} onChange={setOtp} disabled={verifying} />
              </div>
              <Button className="mt-5 w-full" disabled={otp.length !== 4 || verifying} onClick={onVerify}>
                {verifying ? "Verifying" : "Verify"}
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button
                className="mt-3 w-full"
                variant="secondary"
                disabled={resendIn > 0 || resending}
                onClick={onResend}
              >
                {resendIn > 0 ? `Resend code in ${resendIn}s` : resending ? "Resending" : "Resend code"}
              </Button>
            </div>
          ) : (
            <>
              <h1 className="text-2xl font-semibold text-foreground">Create account</h1>
              <p className="mt-2 text-sm leading-6 text-muted">
                Start using CampusPe Auto Apply with verified WhatsApp recovery.
              </p>
              <form onSubmit={form.handleSubmit(onSubmit)} className="mt-6 space-y-4">
                <div>
                  <Label htmlFor="full_name">Full Name</Label>
                  <Input id="full_name" autoComplete="name" {...form.register("full_name")} />
                  {form.formState.errors.full_name && (
                    <p className="mt-1 text-sm text-danger">
                      {form.formState.errors.full_name.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="whatsapp_number">WhatsApp Number</Label>
                  <div className="mt-1 grid grid-cols-[72px_1fr] gap-2">
                    <Input value="+91" disabled aria-label="Country code" />
                    <Input
                      id="whatsapp_number"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="76780 85840"
                      {...form.register("whatsapp_number")}
                    />
                  </div>
                  <p className="mt-2 text-sm leading-5 text-muted">
                    We&apos;ll use this number for verification, password recovery, and important application updates.
                  </p>
                  {form.formState.errors.whatsapp_number && (
                    <p className="mt-1 text-sm text-danger">
                      {form.formState.errors.whatsapp_number.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input id="email" type="email" autoComplete="email" {...form.register("email")} />
                  {form.formState.errors.email && (
                    <p className="mt-1 text-sm text-danger">{form.formState.errors.email.message}</p>
                  )}
                </div>
                <div>
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    {...form.register("password")}
                  />
                  {form.formState.errors.password && (
                    <p className="mt-1 text-sm text-danger">
                      {form.formState.errors.password.message}
                    </p>
                  )}
                </div>
                <Button className="w-full" type="submit" disabled={form.formState.isSubmitting}>
                  {form.formState.isSubmitting ? "Creating account" : "Create account"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
              <p className="mt-5 text-center text-sm text-muted">
                Already have an account?{" "}
                <Link href="/login" className="font-medium text-primary">
                  Sign In
                </Link>
              </p>
            </>
          )}
        </Card>
      </div>
    </main>
  );
}
