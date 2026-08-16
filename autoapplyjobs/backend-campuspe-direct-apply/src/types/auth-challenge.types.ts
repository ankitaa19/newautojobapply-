export type AuthChallengePurpose = 'signup_whatsapp_verification' | 'password_reset';

export interface AuthChallengeRecord {
  id: string;
  student_id: string | null;
  auth_user_id: string | null;
  whatsapp_number: string;
  purpose: AuthChallengePurpose;
  otp_hash: string;
  expires_at: string;
  attempt_count: number;
  max_attempts: number;
  resend_available_at: string;
  verified_at: string | null;
  used_at: string | null;
  superseded_at: string | null;
  reset_token_hash: string | null;
  reset_token_expires_at: string | null;
  reset_token_used_at: string | null;
  request_ip_hash: string | null;
  user_agent_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateAuthChallengeInput {
  id: string;
  student_id: string | null;
  auth_user_id: string | null;
  whatsapp_number: string;
  purpose: AuthChallengePurpose;
  otp_hash: string;
  expires_at: string;
  max_attempts: number;
  resend_available_at: string;
  request_ip_hash: string | null;
  user_agent_hash: string | null;
}
