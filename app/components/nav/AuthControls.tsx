import { signOut } from "@/app/actions/auth";
import { createClient } from "@/app/lib/auth/server";
import { SignInLink, authControlClass } from "@/app/components/nav/SignInLink";

// Server component: reads the session from cookies, so it must render inside <Suspense>
// (cacheComponents) — RootLayout passes it to the client TopNav as a slot.
export async function AuthControls() {
  let email: string | null = null;
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (claims) email = typeof claims.email === "string" ? claims.email : "Account";
  } catch {
    // Treat an unreadable session as signed out rather than breaking every page's nav.
  }

  if (!email) return <SignInLink />;

  return (
    <div className="flex items-center gap-2">
      <span
        className="hidden max-w-[12rem] truncate text-body-sm text-text-muted lg:inline"
        data-testid="auth-user-label"
      >
        {email}
      </span>
      <form action={signOut}>
        <button type="submit" className={authControlClass}>
          Sign out
        </button>
      </form>
    </div>
  );
}
