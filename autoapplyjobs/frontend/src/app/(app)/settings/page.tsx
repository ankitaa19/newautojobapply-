"use client";

import { LogOut, ShieldCheck } from "lucide-react";
import { useRouter } from "next/navigation";

import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/providers/auth-provider";

export default function SettingsPage() {
  const { signOut, user } = useAuth();
  const router = useRouter();

  async function handleSignOut() {
    await signOut();
    router.replace("/login");
  }

  return (
    <PageContainer
      title="Settings"
      description="Manage account access and Auto Apply preferences supported by the current backend."
    >
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted">Signed in as</p>
            <p className="font-medium text-foreground">{user?.email ?? "Unknown account"}</p>
            <Button variant="danger" onClick={handleSignOut}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Privacy and backend capabilities</CardTitle>
          </CardHeader>
          <CardContent className="flex gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" />
            <p className="text-sm leading-6 text-muted">
              The frontend sends only the Supabase access token to the CampusPe
              backend. It never receives Supabase service-role keys, n8n URLs,
              or HMAC signing secrets.
            </p>
          </CardContent>
        </Card>
      </div>
      <Card id="help">
        <CardHeader>
          <CardTitle>Help</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm leading-6 text-muted">
            If Auto Apply is already running, use the Auto Apply page to view
            progress or stop the current run. Stopping a run does not disable
            your Auto Apply preference.
          </p>
        </CardContent>
      </Card>
    </PageContainer>
  );
}
