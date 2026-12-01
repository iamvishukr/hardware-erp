import { redirect } from "next/navigation";
import { loginAction } from "@/app/actions/auth";
import { StateForm } from "@/components/StateForm";
import { Field } from "@/components/ui";
import { getUser } from "@/lib/auth";
import { getSettings, userCount } from "@/lib/data";

export const metadata = { title: "Login" };

export default async function LoginPage() {
  if ((await userCount()) === 0) redirect("/setup");
  if (await getUser()) redirect("/");
  const settings = await getSettings();
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-5 text-center">
          <div className="text-sm font-semibold text-brand-700">Hardware ERP</div>
          <h1 className="mt-1 text-xl font-semibold">{settings?.shop_name ?? "Login"}</h1>
        </div>
        <StateForm action={loginAction} submitLabel="Login" className="card space-y-4 p-6" submitClassName="btn btn-primary w-full">
          <Field label="Username">
            <input name="username" className="input lowercase" required autoFocus autoComplete="username" />
          </Field>
          <Field label="Password">
            <input name="password" type="password" className="input" required autoComplete="current-password" />
          </Field>
        </StateForm>
      </div>
    </main>
  );
}
