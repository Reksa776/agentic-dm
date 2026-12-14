"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { fetchJson } from "@/lib/api-client";
import { Icon } from "./icons";

type MeResponse = {
  user: { id: string; email: string; name: string };
  clients: Array<{ id: string; name: string; role: string }>;
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function UserMenu() {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;

    void fetchJson<MeResponse>("/api/auth/me")
      .then((data) => {
        if (active) setMe(data);
      })
      .catch(() => {
        // The proxy already redirects unauthenticated page loads.
      });

    return () => {
      active = false;
    };
  }, []);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await fetchJson("/api/auth/logout", { method: "POST" }).catch(() => null);
      router.replace("/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  if (!me) {
    return (
      <div className="h-[58px] animate-pulse rounded-xl border border-white/[0.05] bg-white/[0.02]" />
    );
  }

  return (
    <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-lime-300/15 text-[11px] font-semibold text-lime-200 ring-1 ring-lime-300/20">
          {initials(me.user.name) || "U"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-medium text-zinc-200">
            {me.user.name}
          </p>
          <p className="truncate text-[10px] text-zinc-500">{me.user.email}</p>
        </div>
        <button
          type="button"
          onClick={() => void logout()}
          disabled={loggingOut}
          title="Logout"
          aria-label="Logout"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/[0.07] text-zinc-500 transition hover:border-rose-400/30 hover:text-rose-300 disabled:opacity-50"
        >
          <Icon name="logout" className="h-3.5 w-3.5" />
        </button>
      </div>
      <p className="mt-2 text-[10px] text-zinc-600">
        {me.clients.length} klien ·{" "}
        {me.clients.length > 0
          ? me.clients.map((client) => client.name).join(", ")
          : "belum ada akses"}
      </p>
    </div>
  );
}
