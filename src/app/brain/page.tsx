import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import {
  countContextItemsBySource,
  daytonaVerificationStats,
  latestBrainEvents,
  latestIngestionRun,
  listConnectedAccounts,
} from "@/lib/store";
import { getCogneeHealth } from "@/lib/providers/cognee";
import { getDaytonaHealth } from "@/lib/providers/daytona";
import { BrainPanel } from "@/components/BrainPanel";

export default async function BrainPage() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const [connectedAccounts, latestRun, counts, brainEvents, cognee, daytonaVerification] = await Promise.all([
    listConnectedAccounts(user.id),
    latestIngestionRun(user.id),
    countContextItemsBySource(user.id),
    latestBrainEvents(user.id, 8),
    getCogneeHealth(),
    daytonaVerificationStats(user.id),
  ]);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Personal context layer</p>
          <h1>Build and query your company brain</h1>
          <p className="subtle">
            The demo shows Butterbase persistence, RocketRide orchestration, Cognee memory, and Neo4j
            graph reasoning through one workflow.
          </p>
        </div>
      </header>
      <BrainPanel
        initialStatus={{
          connectedAccounts,
          latestRun,
          counts,
          brainEvents,
          cognee,
          daytona: getDaytonaHealth(),
          daytonaVerification,
        }}
      />
    </div>
  );
}
