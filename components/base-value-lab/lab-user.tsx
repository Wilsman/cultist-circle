"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { loginUrl, type Account } from "@/hooks/use-account";

/** Comes back to the same test. */
const testLogin = (repeatId: string | null) =>
  loginUrl(
    repeatId
      ? `/base-value-lab/test?repeat=${encodeURIComponent(repeatId)}`
      : "/base-value-lab/test",
  );

/** Takes the place of the timer buttons until someone logs in. */
export function DiscordLogin({ repeatId }: { repeatId: string | null }) {
  return (
    <div className="space-y-3 rounded-lg border border-gray-700 bg-gray-800/50 p-4">
      <p className="font-medium">Log in to send your timer</p>
      <p className="text-sm text-gray-300">
        This lets us match your test to your screenshots in our Discord. We only
        see your Discord name, picture and ID, never your email or messages.
      </p>
      <Button asChild className="bg-[#5865F2] text-white hover:bg-[#4752C4]">
        <a href={testLogin(repeatId)}>Log in with Discord</a>
      </Button>
    </div>
  );
}

export function SignedInAs({
  user,
  onLogOut,
}: {
  user: Account;
  onLogOut: () => void;
}) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-gray-300">
      <span>
        Logged in as{" "}
        <strong className="text-gray-100">
          {user.displayName ?? user.username}
        </strong>
        {user.displayName && user.displayName !== user.username
          ? ` (${user.username})`
          : ""}
        .{" "}
        {user.trusted
          ? "Your tests count straight away."
          : "We check your test before it counts."}
      </span>
      <Link href="/base-value-lab/my-tests" className="text-sky-300 underline">
        My tests
      </Link>
      <button
        type="button"
        onClick={onLogOut}
        className="text-sky-300 underline"
      >
        Log out
      </button>
    </p>
  );
}
