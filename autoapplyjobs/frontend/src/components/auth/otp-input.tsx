"use client";

import { useRef } from "react";

import { Input } from "@/components/ui/input";

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

const OTP_LENGTH = 4;

export function OtpInput({ value, onChange, disabled = false }: OtpInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, index) => value[index] ?? "");

  function updateAt(index: number, digit: string) {
    const next = [...digits];
    next[index] = digit;
    onChange(next.join("").slice(0, OTP_LENGTH));
    if (digit && index < OTP_LENGTH - 1) refs.current[index + 1]?.focus();
  }

  return (
    <div className="grid grid-cols-4 gap-3" aria-label="Verification code">
      {digits.map((digit, index) => (
        <Input
          key={index}
          ref={(node) => {
            refs.current[index] = node;
          }}
          value={digit}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={1}
          className="h-12 text-center text-lg font-semibold"
          onChange={(event) => {
            const next = event.target.value.replace(/\D/g, "").slice(-1);
            updateAt(index, next);
          }}
          onKeyDown={(event) => {
            if (event.key === "Backspace" && !digits[index] && index > 0) {
              refs.current[index - 1]?.focus();
            }
          }}
          onPaste={(event) => {
            event.preventDefault();
            const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH);
            if (!pasted) return;
            onChange(pasted);
            refs.current[Math.min(pasted.length, OTP_LENGTH) - 1]?.focus();
          }}
        />
      ))}
    </div>
  );
}
