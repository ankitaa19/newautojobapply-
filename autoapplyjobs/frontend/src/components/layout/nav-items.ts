import {
  BriefcaseBusiness,
  Gauge,
  HelpCircle,
  ListChecks,
  Search,
  Settings,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";

export const primaryNavItems = [
  { href: "/dashboard", label: "Dashboard", icon: Gauge },
  { href: "/auto-apply", label: "Auto Apply", icon: ListChecks },
  { href: "/jobs", label: "Jobs", icon: Search },
  { href: "/applications", label: "Applications", icon: BriefcaseBusiness },
  { href: "/preferences", label: "Job Preferences", icon: SlidersHorizontal },
  { href: "/profile", label: "Profile", icon: UserRound },
];

export const secondaryNavItems = [
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/settings#help", label: "Help", icon: HelpCircle },
];
