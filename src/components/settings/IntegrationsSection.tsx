"use client";

import ConduitHealthIntegrationSection from "@/components/settings/ConduitHealthIntegrationSection";
import GoogleCalendarIntegrationSection from "@/components/settings/GoogleCalendarIntegrationSection";
import Card from "@/components/ui/Card";

const PLANNED = [
  { name: "Strava", detail: "Runs and rides" },
  { name: "Canvas LMS", detail: "Assignments and course dates" },
];

export default function IntegrationsSection({
  connectResult,
}: {
  /** How connecting Google Calendar ended, right after coming back from Google. */
  connectResult: "connected" | "error" | null;
}) {
  return (
    <div className="space-y-3">
      <div className="grid items-start gap-3 lg:grid-cols-2">
        <Card id="google-calendar" title="Google Calendar">
          <GoogleCalendarIntegrationSection connectResult={connectResult} />
        </Card>
        <Card id="conduit" title="Apple Health via Conduit">
          <ConduitHealthIntegrationSection />
        </Card>
      </div>
      <Card id="planned" title="Not available yet">
        <ul className="divide-y divide-white/10 text-sm">
          {PLANNED.map(({ name, detail }) => (
            <li key={name} className="py-2.5">
              <p className="text-neutral-100">{name}</p>
              <p className="text-neutral-400">{detail}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
