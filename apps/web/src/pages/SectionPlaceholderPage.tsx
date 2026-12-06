import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@oryven/ui";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";

export interface SectionPlaceholderPageProps {
  title: string;
  subtitle: string;
  milestone: string;
  icon: LucideIcon;
  plannedCapabilities: readonly string[];
}

export function SectionPlaceholderPage({
  title,
  subtitle,
  milestone,
  icon: Icon,
  plannedCapabilities,
}: SectionPlaceholderPageProps) {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Badge variant="violet">{milestone}</Badge>
        <h1 className="text-3xl font-semibold tracking-tight text-white">{title}</h1>
        <p className="max-w-2xl text-sm text-zinc-400">{subtitle}</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-violet-500/30 bg-violet-500/15 text-violet-300">
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <CardTitle>Scheduled for {milestone}</CardTitle>
              <CardDescription>
                This area is part of the Oryven UI shell and is intentionally not mocked with fake
                data.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <ul className="grid gap-2.5 sm:grid-cols-2">
            {plannedCapabilities.map((item) => (
              <li
                key={item}
                className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-sm text-zinc-300"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
                {item}
              </li>
            ))}
          </ul>

          <div className="pt-1">
            <Link to="/">
              <Button variant="secondary" size="sm">
                Return to Overview
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
