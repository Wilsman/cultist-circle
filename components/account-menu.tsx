"use client";

import { useEffect } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  CircleUserRound,
  Globe,
  HelpCircle,
  Inbox,
  LogIn,
  LogOut,
  Settings,
} from "lucide-react";
import { toast } from "sonner";
import { openSettings } from "@/components/settings-command";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ENABLE_LANGUAGE_FEATURE } from "@/config/feature-flags";
import { useLanguage } from "@/contexts/language-context";
import {
  confirmRememberedAccount,
  loginUrl,
  logOut,
  refreshAccount,
  useAccount,
  type Account,
} from "@/hooks/use-account";

const PANEL =
  "rounded-lg border-white/10 bg-[#0d1620]/95 p-1.5 text-slate-200 backdrop-blur-xl focus-visible:ring-0 focus-visible:ring-offset-0";
const ITEM =
  "cursor-pointer gap-2.5 rounded-md px-2 py-2 text-slate-300 focus:bg-white/10 focus:text-slate-100 focus-visible:ring-0 focus-visible:ring-offset-0";
const ICON = "h-4 w-4 shrink-0 text-slate-500";

function UserAvatar({ user, className }: { user: Account; className: string }) {
  const name = user.displayName ?? user.username;
  return (
    <Avatar className={className}>
      {user.avatarUrl && (
        <AvatarImage
          src={user.avatarUrl}
          alt=""
          referrerPolicy="no-referrer"
          className="object-cover [image-rendering:auto]"
        />
      )}
      <AvatarFallback
        aria-hidden
        className="bg-[#5865F2] font-semibold uppercase text-white"
      >
        {Array.from(name)[0]}
      </AvatarFallback>
    </Avatar>
  );
}

/**
 * The round menu at the end of the site nav: the Discord account when someone
 * is logged in, and the settings every page shares.
 */
export function AccountMenu() {
  const { t, language, setLanguage, supported } = useLanguage();
  const { user, ready } = useAccount();

  // The login adds its result to the address when it sends people back.
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("login");
    if (result === null) {
      void confirmRememberedAccount();
      return;
    }
    if (result === "cancelled")
      toast.error(t("You cancelled the Discord login."));
    else if (result === "failed")
      toast.error(t("Discord login didn’t work. Please try again."));
    void refreshAccount();
    url.searchParams.delete("login");
    window.history.replaceState(window.history.state, "", url);
  }, [t]);

  const name = user && (user.displayName ?? user.username);
  return (
    // Not modal, so opening it doesn't hide the scrollbar and shift the page.
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        aria-label={
          name ? t("Your account: {name}", { name }) : t("Account and language")
        }
        className="group ml-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-400 outline-none transition-colors hover:text-slate-100 data-[state=open]:text-slate-100"
      >
        {user ? (
          <UserAvatar
            user={user}
            className="h-8 w-8 text-sm ring-1 ring-white/15 transition-shadow group-hover:ring-2 group-hover:ring-white/30 group-data-[state=open]:ring-2 group-data-[state=open]:ring-white/30"
          />
        ) : (
          // Blank until storage can be read, so it never flashes before a picture.
          ready && (
            <CircleUserRound className="h-[22px] w-[22px]" strokeWidth={1.6} />
          )
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className={`w-60 ${PANEL}`}
      >
        {user ? (
          <>
            <DropdownMenuLabel className="flex items-center gap-3 px-2 py-2 font-normal">
              <UserAvatar user={user} className="h-10 w-10" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-slate-100">
                  {name}
                </span>
                <span className="block truncate text-xs text-slate-400">
                  @{user.username}
                </span>
              </span>
            </DropdownMenuLabel>
            {user.trusted && (
              <p className="flex items-center gap-2 px-2 pb-2 text-xs text-slate-300">
                <BadgeCheck aria-hidden className="h-4 w-4 text-amber-300" />
                {t("Trusted tester")}
              </p>
            )}
          </>
        ) : (
          <DropdownMenuItem asChild className={ITEM}>
            <a
              href={loginUrl(window.location.pathname + window.location.search)}
            >
              <LogIn aria-hidden className={ICON} />
              {t("Log in with Discord")}
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator className="-mx-1.5 my-1.5 bg-white/[0.08]" />
        {user?.isOwner && (
          <DropdownMenuItem asChild className={ITEM}>
            <Link href="/feedback">
              <Inbox aria-hidden className={ICON} />
              Feedback
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={openSettings} className={ITEM}>
          <Settings aria-hidden className={ICON} />
          {t("Settings")}
        </DropdownMenuItem>
        {ENABLE_LANGUAGE_FEATURE && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger
              className={`${ITEM} data-[state=open]:bg-white/10`}
            >
              <Globe aria-hidden className={ICON} />
              <span className="flex-1">{t("Language")}</span>
              <span className="text-xs text-slate-500">
                {supported.find(({ code }) => code === language)?.label}
              </span>
            </DropdownMenuSubTrigger>
            <DropdownMenuPortal>
              <DropdownMenuSubContent
                collisionPadding={8}
                className={`max-h-[--radix-dropdown-menu-content-available-height] overflow-y-auto ${PANEL}`}
              >
                <DropdownMenuRadioGroup
                  value={language}
                  onValueChange={setLanguage}
                >
                  {supported.map(({ code, label }) => (
                    <DropdownMenuRadioItem
                      key={code}
                      value={code}
                      lang={code}
                      className={`${ITEM} py-1.5 pl-8 pr-4`}
                    >
                      {label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuPortal>
          </DropdownMenuSub>
        )}
        <DropdownMenuItem asChild className={ITEM}>
          <Link href="/faq">
            <HelpCircle aria-hidden className={ICON} />
            {t("Help & FAQ")}
          </Link>
        </DropdownMenuItem>
        {user && (
          <>
            <DropdownMenuSeparator className="-mx-1.5 my-1.5 bg-white/[0.08]" />
            <DropdownMenuItem
              onSelect={async () => {
                if (!(await logOut()))
                  toast.error(t("Could not log you out. Please try again."));
              }}
              className={ITEM}
            >
              <LogOut aria-hidden className={ICON} />
              {t("Log out")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
