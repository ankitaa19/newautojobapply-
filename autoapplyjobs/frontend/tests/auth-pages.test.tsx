import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import ForgotPasswordPage from "@/app/(auth)/forgot-password/page";
import LoginPage from "@/app/(auth)/login/page";
import SignupPage from "@/app/(auth)/signup/page";
import {
  requestPasswordReset,
  resetPassword,
  signup,
  signin,
  verifyPasswordReset,
  verifySignup,
} from "@/lib/api/auth";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/dashboard",
}));

vi.mock("sonner", () => ({
  toast: { error: mocks.toastError },
}));

vi.mock("@/lib/api/auth", () => ({
  requestPasswordReset: vi.fn(),
  resetPassword: vi.fn(),
  resendSignupOtp: vi.fn(),
  signup: vi.fn(),
  signin: vi.fn(),
  verifyPasswordReset: vi.fn(),
  verifySignup: vi.fn(),
}));

vi.mock("@/providers/auth-provider", () => ({
  useAuth: () => ({
    configured: true,
    signIn: signin,
  }),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("LoginPage", () => {
  it("signs in with email and exposes forgot-password and signup navigation", async () => {
    const user = userEvent.setup();
    vi.mocked(signin).mockResolvedValue({
      success: true,
      session: {
        access_token: "access-token",
        refresh_token: "refresh-token",
        expires_in: 3600,
        token_type: "bearer",
        user: { id: "auth-user-1", email: "asha@example.com" },
      },
    });

    render(<LoginPage />);

    expect(screen.getByRole("link", { name: /forgot password/i })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
    expect(screen.getByRole("link", { name: /create account/i })).toHaveAttribute("href", "/signup");

    await user.type(screen.getByLabelText(/email or whatsapp number/i), "asha@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => expect(signin).toHaveBeenCalledWith("asha@example.com", "correct-password"));
    expect(mocks.replace).toHaveBeenCalledWith("/dashboard");
  });

  it("signs in with WhatsApp number and shows invalid credential errors", async () => {
    const user = userEvent.setup();
    vi.mocked(signin)
      .mockResolvedValueOnce({
        success: true,
        session: {
          access_token: "access-token",
          refresh_token: "refresh-token",
          expires_in: 3600,
          token_type: "bearer",
          user: { id: "auth-user-1", email: "asha@example.com" },
        },
      })
      .mockRejectedValueOnce(new Error("Invalid credentials."));

    const { unmount } = render(<LoginPage />);
    await user.type(screen.getByLabelText(/email or whatsapp number/i), "+91 99999 99999");
    await user.type(screen.getByLabelText(/^password$/i), "correct-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => expect(signin).toHaveBeenCalledWith("+91 99999 99999", "correct-password"));
    unmount();

    render(<LoginPage />);
    await user.type(screen.getByLabelText(/email or whatsapp number/i), "unknown@example.com");
    await user.type(screen.getByLabelText(/^password$/i), "wrong-password");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Invalid credentials."));
  });

  it("validates required login fields", async () => {
    const user = userEvent.setup();
    render(<LoginPage />);

    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(await screen.findByText("Email or WhatsApp number is required")).toBeInTheDocument();
    expect(screen.getByText("Password is required")).toBeInTheDocument();
  });
});

describe("SignupPage", () => {
  it("validates required fields and discloses WhatsApp usage", async () => {
    const user = userEvent.setup();
    render(<SignupPage />);

    expect(
      screen.getByText(
        "We'll use this number for verification, password recovery, and important application updates.",
      ),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(await screen.findByText("Full name is required")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp number is required")).toBeInTheDocument();
    expect(screen.getByText("Enter a valid email")).toBeInTheDocument();
    expect(screen.getByText("Password must be at least 8 characters")).toBeInTheDocument();
  });

  it("requests signup OTP, verifies it, and sends the user to Sign In", async () => {
    const user = userEvent.setup();
    vi.mocked(signup).mockResolvedValue({
      success: true,
      student_id: "student-1",
      challenge_id: "challenge-1",
      whatsapp_number_masked: "****5840",
      whatsapp_verified: false,
    });
    vi.mocked(verifySignup).mockResolvedValue({ success: true, whatsapp_verified: true });

    render(<SignupPage />);
    await fillSignupForm(user);
    await user.click(screen.getByRole("button", { name: /create account/i }));

    await waitFor(() =>
      expect(signup).toHaveBeenCalledWith({
        full_name: "Neha Sharma",
        whatsapp_number: "76780 85840",
        email: "neha@example.com",
        password: "correct-password",
      }),
    );
    expect(screen.getByText(/ending in \*\*\*\*5840/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /resend code in 30s/i })).toBeDisabled();

    await pasteOtp("0042");
    await user.click(screen.getByRole("button", { name: /^verify/i }));

    await waitFor(() =>
      expect(verifySignup).toHaveBeenCalledWith({ challenge_id: "challenge-1", otp: "0042" }),
    );
    expect(await screen.findByText("Account verified")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/login");
  });

  it("shows signup resend cooldown and reports API errors", async () => {
    const user = userEvent.setup();
    vi.mocked(signup).mockResolvedValue({
      success: true,
      student_id: "student-1",
      challenge_id: "challenge-1",
      whatsapp_number_masked: "****5840",
      whatsapp_verified: false,
    });

    render(<SignupPage />);
    await fillSignupForm(user);
    await user.click(screen.getByRole("button", { name: /create account/i }));
    expect(await screen.findByRole("button", { name: /resend code in 30s/i })).toBeDisabled();

    vi.mocked(signup).mockRejectedValueOnce(new Error("Could not create this account."));
    render(<SignupPage />);
    await fillSignupForm(user);
    await user.click(screen.getAllByRole("button", { name: /create account/i }).at(-1)!);

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Could not create this account."),
    );
  });
});

describe("ForgotPasswordPage", () => {
  it("requests OTP generically, verifies OTP, keeps reset token out of the DOM, and resets password", async () => {
    const user = userEvent.setup();
    vi.mocked(requestPasswordReset).mockResolvedValue({
      success: true,
      message: "If an account exists for this number, we've sent a verification code.",
    });
    vi.mocked(verifyPasswordReset).mockResolvedValue({
      success: true,
      reset_token: "reset-token-secret",
      expires_in: 600,
    });
    vi.mocked(resetPassword).mockResolvedValue({
      success: true,
      session_revocation: { revoked: true, reason: null },
    });

    render(<ForgotPasswordPage />);
    await user.type(screen.getByLabelText(/whatsapp number/i), "99999 99999");
    await user.click(screen.getByRole("button", { name: /send otp/i }));

    await waitFor(() =>
      expect(requestPasswordReset).toHaveBeenCalledWith({ whatsapp_number: "99999 99999" }),
    );
    expect(screen.getByText("Enter verification code")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /resend code in 30s/i })).toBeDisabled();

    await pasteOtp("1234");
    await user.click(screen.getByRole("button", { name: /^verify/i }));

    await waitFor(() =>
      expect(verifyPasswordReset).toHaveBeenCalledWith({
        whatsapp_number: "99999 99999",
        otp: "1234",
      }),
    );
    expect(screen.queryByText("reset-token-secret")).not.toBeInTheDocument();
    expect(screen.getByText("Create a new password")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^new password$/i), "new-password");
    await user.type(screen.getByLabelText(/^confirm new password$/i), "different-password");
    await user.click(screen.getByRole("button", { name: /update password/i }));
    expect(await screen.findByText("Passwords must match.")).toBeInTheDocument();

    await user.clear(screen.getByLabelText(/^confirm new password$/i));
    await user.type(screen.getByLabelText(/^confirm new password$/i), "new-password");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() =>
      expect(resetPassword).toHaveBeenCalledWith({
        reset_token: "reset-token-secret",
        password: "new-password",
        confirm_password: "new-password",
      }),
    );
    expect(await screen.findByText("Password updated")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /sign in/i })).toHaveAttribute("href", "/login");
  });

  it("shows forgot-password resend timer and reports OTP errors", async () => {
    const user = userEvent.setup();
    vi.mocked(requestPasswordReset).mockResolvedValue({
      success: true,
      message: "If an account exists for this number, we've sent a verification code.",
    });

    render(<ForgotPasswordPage />);
    await user.type(screen.getByLabelText(/whatsapp number/i), "99999 99999");
    await user.click(screen.getByRole("button", { name: /send otp/i }));
    expect(await screen.findByRole("button", { name: /resend code in 30s/i })).toBeDisabled();

    vi.mocked(verifyPasswordReset).mockRejectedValueOnce(new Error("Invalid or expired verification code."));
    await pasteOtp("9999");
    await user.click(screen.getByRole("button", { name: /^verify/i }));

    await waitFor(() =>
      expect(mocks.toastError).toHaveBeenCalledWith("Invalid or expired verification code."),
    );
  });
});

async function fillSignupForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(/full name/i), "Neha Sharma");
  await user.type(screen.getByLabelText(/whatsapp number/i), "76780 85840");
  await user.type(screen.getByLabelText(/email/i), "neha@example.com");
  await user.type(screen.getByLabelText(/password/i), "correct-password");
}

async function pasteOtp(otp: string) {
  const codeGroup = screen.getByLabelText("Verification code");
  const firstInput = within(codeGroup).getAllByRole("textbox")[0]!;
  await userEvent.click(firstInput);
  await userEvent.paste(otp);
}
