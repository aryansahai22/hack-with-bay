import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { listConnectedAccounts } from "@/lib/store";
import { ConnectPanel } from "@/components/ConnectPanel";

export default async function ConnectPage() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const accounts = await listConnectedAccounts(user.id);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">One-click knowledge connectors</p>
          <h1>Connect your context sources</h1>
          <p className="subtle">
            Aven uses Composio to broker OAuth and stores only connection metadata in Butterbase.
          </p>
        </div>
      </header>
      <ConnectPanel accounts={accounts} />
    </div>
  );
}
