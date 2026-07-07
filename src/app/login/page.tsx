import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "@/components/LoginForm";

export default async function LoginPage() {
  const user = await currentUser();
  if (user) redirect("/connect");

  return (
    <div className="page login-wrap">
      <LoginForm />
    </div>
  );
}
