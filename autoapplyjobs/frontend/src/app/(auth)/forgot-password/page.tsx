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
import {
  requestPasswordReset,
  resetPassword,
  verifyPasswordReset,
} from "@/lib/api/auth";

const numberSchema = z.object({
  whatsapp_number: z.string().trim().min(6, "WhatsApp number is required"),
});

const passwordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirm_password: z.string().min(8, "Confirm your new password"),
  })
  .refine((value) => value.password === value.confirm_password, {
    path: ["confirm_password"],
    message: "Passwords must match.",
  });

type NumberForm = z.infer<typeof numberSchema>;
type PasswordForm = z.infer<typeof passwordSchema>;

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<"number" | "otp" | "password" | "success">("number");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const numberForm = useForm<NumberForm>({
    resolver: zodResolver(numberSchema),
    defaultValues: { whatsapp_number: "" },
  });
  const passwordForm = useForm<PasswordForm>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: "", confirm_password: "" },
  });

  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  async function onRequest(values: NumberForm) {
    try {
      await requestPasswordReset({ whatsapp_number: values.whatsapp_number });
      setWhatsappNumber(values.whatsapp_number);
      setStep("otp");
      setResendIn(30);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not send OTP.");
    }
  }

  async function onResend() {
    if (!whatsappNumber || resendIn > 0) return;
    try {
      await requestPasswordReset({ whatsapp_number: whatsappNumber });
      setOtp("");
      setResendIn(30);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not resend OTP.");
    }
  }

  async function onVerify() {
    if (otp.length !== 4) return;
    setVerifying(true);
    try {
      const response = await verifyPasswordReset({ whatsapp_number: whatsappNumber, otp });
      setResetToken(response.reset_token);
      setStep("password");
      setOtp("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not verify OTP.");
    } finally {
      setVerifying(false);
    }
  }

  async function onReset(values: PasswordForm) {
    if (!resetToken) return;
    try {
      await resetPassword({
        reset_token: resetToken,
        password: values.password,
        confirm_password: values.confirm_password,
      });
      setResetToken(null);
      setStep("success");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update password.");
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <BrandLogo />
        </div>
        <Card className="p-6">
          {step === "number" && (
            <>
              <h1 className="text-2xl font-semibold text-foreground">Reset your password</h1>
              <p className="mt-2 text-sm leading-6 text-muted">
                Enter your registered WhatsApp number.
              </p>
              <form onSubmit={numberForm.handleSubmit(onRequest)} className="mt-6 space-y-4">
                <div>
                  <Label htmlFor="whatsapp_number">WhatsApp Number</Label>
                  <div className="mt-1 grid grid-cols-[72px_1fr] gap-2">
                    <Input value="+91" disabled aria-label="Country code" />
                    <Input
                      id="whatsapp_number"
                      inputMode="tel"
                      autoComplete="tel"
                      placeholder="76780 85840"
                      {...numberForm.register("whatsapp_number")}
                    />
                  </div>
                  {numberForm.formState.errors.whatsapp_number && (
                    <p className="mt-1 text-sm text-danger">
                      {numberForm.formState.errors.whatsapp_number.message}
                    </p>
                  )}
                </div>
                <Button className="w-full" type="submit" disabled={numberForm.formState.isSubmitting}>
                  {numberForm.formState.isSubmitting ? "Sending OTP" : "Send OTP"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </>
          )}

          {step === "otp" && (
            <div>
              <h1 className="text-2xl font-semibold text-foreground">Enter verification code</h1>
              <p className="mt-2 text-sm leading-6 text-muted">
                We sent a 4-digit code to your registered WhatsApp number.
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
                disabled={resendIn > 0}
                onClick={onResend}
              >
                {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
              </Button>
            </div>
          )}

          {step === "password" && (
            <>
              <h1 className="text-2xl font-semibold text-foreground">Create a new password</h1>
              <form onSubmit={passwordForm.handleSubmit(onReset)} className="mt-6 space-y-4">
                <div>
                  <Label htmlFor="password">New Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    {...passwordForm.register("password")}
                  />
                  {passwordForm.formState.errors.password && (
                    <p className="mt-1 text-sm text-danger">
                      {passwordForm.formState.errors.password.message}
                    </p>
                  )}
                </div>
                <div>
                  <Label htmlFor="confirm_password">Confirm New Password</Label>
                  <Input
                    id="confirm_password"
                    type="password"
                    autoComplete="new-password"
                    {...passwordForm.register("confirm_password")}
                  />
                  {passwordForm.formState.errors.confirm_password && (
                    <p className="mt-1 text-sm text-danger">
                      {passwordForm.formState.errors.confirm_password.message}
                    </p>
                  )}
                </div>
                <Button className="w-full" type="submit" disabled={passwordForm.formState.isSubmitting}>
                  {passwordForm.formState.isSubmitting ? "Updating password" : "Update Password"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </>
          )}

          {step === "success" && (
            <div className="text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-success" />
              <h1 className="mt-4 text-2xl font-semibold text-foreground">Password updated</h1>
              <p className="mt-2 text-sm leading-6 text-muted">
                You can now sign in using your email or WhatsApp number.
              </p>
              <Button asChild className="mt-6 w-full">
                <Link href="/login">Sign In</Link>
              </Button>
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}
