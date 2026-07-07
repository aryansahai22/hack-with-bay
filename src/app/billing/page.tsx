import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { getSubscription } from "@/lib/store";
import { BillingPanel } from "@/components/BillingPanel";

export default async function BillingPage() {
  const user = await currentUser();
  if (!user) redirect("/login");

  const subscription = await getSubscription(user.id);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <p className="eyebrow">Hackathon requirement</p>
          <h1>Billing activation</h1>
          <p className="subtle">
            A minimal payment activation path so the backend includes auth, database, and payment state.
          </p>
        </div>
      </header>
      <BillingPanel subscription={subscription} />
    </div>
  );
}
