import { HowItWorks } from "@/components/auto-apply/how-it-works";
import { StartAutoApplyPanel } from "@/components/auto-apply/start-auto-apply-panel";
import { PageContainer } from "@/components/layout/page-container";
import { SettingsReadinessBridge } from "@/components/profile/settings-readiness-bridge";

export default function AutoApplyPage() {
  return (
    <PageContainer
      title="Auto Apply"
      description="Set your preferences once. CampusPe handles eligible applications while keeping you in control."
    >
      <div className="grid gap-5 xl:grid-cols-[1.4fr_0.8fr]">
        <StartAutoApplyPanel />
        <SettingsReadinessBridge />
      </div>
      <HowItWorks />
    </PageContainer>
  );
}
