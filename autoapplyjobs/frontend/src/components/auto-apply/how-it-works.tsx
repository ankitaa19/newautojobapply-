import { CheckCheck, FileWarning, Filter, Search } from "lucide-react";

import { Card } from "@/components/ui/card";

const steps = [
  { title: "We find matching jobs", icon: Search },
  { title: "We check your eligibility", icon: Filter },
  { title: "We apply where supported", icon: CheckCheck },
  { title: "We flag anything that needs you", icon: FileWarning },
];

export function HowItWorks() {
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold text-foreground">How Auto Apply works</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, index) => {
          const Icon = step.icon;
          return (
            <div key={step.title} className="rounded-2xl bg-surface-secondary p-4">
              <div className="flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-white text-primary">
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-xs font-semibold text-muted">Step {index + 1}</span>
              </div>
              <p className="mt-3 text-sm font-medium text-foreground">{step.title}</p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
