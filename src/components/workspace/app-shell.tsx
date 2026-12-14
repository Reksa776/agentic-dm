"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchJson } from "@/lib/api-client";
import {
  isPipelinePolling,
  normalizeCampaignSummary,
  type CampaignSummary,
} from "@/lib/types";
import { Icon, type IconName } from "./icons";
import { UserMenu } from "./user-menu";
import { useWorkspace } from "./workspace-provider";

type NavItem = {
  href: string;
  label: string;
  icon: IconName;
};

const NAV_SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Workspace",
    items: [
      { href: "/office", label: "Virtual Office", icon: "office" },
      { href: "/studio", label: "Studio Lab", icon: "studio" },
      { href: "/brand-dna", label: "Brand DNA Vault", icon: "dna" },
    ],
  },
  {
    title: "Intelligence",
    items: [
      { href: "/winning-vault", label: "Winning Vault", icon: "trophy" },
      {
        href: "/editorial-calendar",
        label: "Editorial Calendar",
        icon: "calendar",
      },
    ],
  },
  {
    title: "System",
    items: [{ href: "/integrations", label: "Integrations", icon: "plug" }],
  },
];

type SystemStatus = {
  phase: "checking" | "online" | "offline";
  activeJobs: number;
  checkedAt: Date | null;
};

function useSystemStatus(clientId: string | null): SystemStatus {
  const [status, setStatus] = useState<SystemStatus>({
    phase: "checking",
    activeJobs: 0,
    checkedAt: null,
  });

  useEffect(() => {
    if (!clientId) return;

    let cancelled = false;

    const check = async () => {
      try {
        const data = await fetchJson<{ campaigns: unknown[] }>(
          `/api/campaigns?clientId=${encodeURIComponent(clientId)}`,
        );
        if (cancelled) return;

        const campaigns = data.campaigns
          .map(normalizeCampaignSummary)
          .filter((campaign): campaign is CampaignSummary => !!campaign);
        const activeJobs = campaigns.filter((campaign) =>
          isPipelinePolling(campaign.status),
        ).length;

        setStatus({ phase: "online", activeJobs, checkedAt: new Date() });
      } catch {
        if (cancelled) return;
        setStatus({ phase: "offline", activeJobs: 0, checkedAt: new Date() });
      }
    };

    const boot = window.setTimeout(() => {
      setStatus((current) => ({ ...current, phase: "checking" }));
      void check();
    }, 0);
    const timer = window.setInterval(() => void check(), 10_000);

    return () => {
      cancelled = true;
      window.clearTimeout(boot);
      window.clearInterval(timer);
    };
  }, [clientId]);

  return status;
}

function ClientSwitcher({ compact = false }: { compact?: boolean }) {
  const {
    clients,
    activeClient,
    loading,
    error,
    setActiveClient,
    refreshClients,
  } = useWorkspace();

  if (error && clients.length === 0) {
    return (
      <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] p-3 text-xs text-rose-200">
        <p className="font-medium">Gagal memuat klien</p>
        <p className="mt-1 text-rose-200/70">{error}</p>
        <button
          type="button"
          onClick={() => void refreshClients()}
          className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-rose-300/25 px-2 py-1 font-medium text-rose-100 transition hover:bg-rose-300/10"
        >
          <Icon name="refresh" className="h-3 w-3" /> Coba lagi
        </button>
      </div>
    );
  }

  return (
    <div className={compact ? "" : "rounded-xl border border-white/[0.07] bg-white/[0.025] p-2.5"}>
      {!compact && (
        <p className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
          Client aktif
        </p>
      )}
      <div className="flex items-center gap-2">
        <span
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold text-white shadow-inner ring-1 ring-white/15"
          style={{ backgroundColor: activeClient?.primaryColor ?? "#222" }}
          aria-hidden="true"
        >
          {activeClient?.name.slice(0, 1) ?? "·"}
        </span>
        <div className="min-w-0 flex-1">
          <select
            aria-label="Pilih client aktif"
            value={activeClient?.id ?? ""}
            onChange={(event) => setActiveClient(event.target.value)}
            disabled={loading || clients.length === 0}
            className="w-full cursor-pointer appearance-none truncate rounded-md border border-transparent bg-transparent py-0.5 pr-5 text-sm font-medium text-zinc-100 outline-none transition hover:border-white/10 disabled:cursor-wait disabled:text-zinc-500"
          >
            {loading && <option value="">Memuat klien…</option>}
            {!loading && clients.length === 0 && (
              <option value="">Belum ada klien</option>
            )}
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
          <p className="truncate text-[11px] text-zinc-500">
            {activeClient?.industry ?? "Menunggu data"}
          </p>
        </div>
        <svg
          viewBox="0 0 24 24"
          className="pointer-events-none -ml-5 h-3.5 w-3.5 text-zinc-500"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </div>
    </div>
  );
}

function StatusCard() {
  const { activeClient } = useWorkspace();
  const status = useSystemStatus(activeClient?.id ?? null);

  const dotClass =
    status.phase === "online"
      ? "bg-lime-300 shadow-[0_0_0_3px_rgba(217,242,125,0.12)]"
      : status.phase === "offline"
        ? "bg-rose-400 shadow-[0_0_0_3px_rgba(251,113,133,0.12)]"
        : "animate-pulse bg-zinc-500";
  const label =
    status.phase === "online"
      ? "API terhubung"
      : status.phase === "offline"
        ? "API terputus"
        : "Memeriksa API…";

  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#0b0e0c] p-3">
      <div className="flex items-center gap-2">
        <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
        <p className="text-[11px] font-medium text-zinc-300">{label}</p>
        {status.checkedAt && (
          <span className="ml-auto font-mono text-[10px] text-zinc-600">
            {status.checkedAt.toLocaleTimeString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
        )}
      </div>
      <div className="mt-2.5 flex items-end justify-between gap-2">
        <div>
          <p className="font-mono text-xl leading-none text-zinc-100">
            {status.phase === "checking" ? "–" : status.activeJobs}
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-zinc-500">
            Job aktif
          </p>
        </div>
        <span className="text-right text-[10px] leading-relaxed text-zinc-600">
          {activeClient?._count.campaigns ?? 0} campaign
          <br />
          di workspace ini
        </span>
      </div>
    </div>
  );
}

function NavLinks({ mobile = false }: { mobile?: boolean }) {
  const pathname = usePathname();
  const { hrefWithClient } = useWorkspace();

  if (mobile) {
    return (
      <nav className="flex gap-1.5 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {NAV_SECTIONS.flatMap((section) => section.items).map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={hrefWithClient(item.href)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                active
                  ? "border-lime-300/30 bg-lime-300/10 text-lime-100"
                  : "border-white/[0.07] text-zinc-400 hover:text-zinc-100"
              }`}
            >
              <Icon name={item.icon} className="h-3.5 w-3.5" />
              {item.label}
            </Link>
          );
        })}
      </nav>
    );
  }

  return (
    <nav className="flex flex-1 flex-col gap-5">
      {NAV_SECTIONS.map((section) => (
        <div key={section.title}>
          <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-600">
            {section.title}
          </p>
          <div className="space-y-0.5">
            {section.items.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={hrefWithClient(item.href)}
                  aria-current={active ? "page" : undefined}
                  className={`group flex items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px] transition ${
                    active
                      ? "border-white/[0.08] bg-white/[0.055] font-medium text-zinc-100"
                      : "border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-100"
                  }`}
                >
                  <Icon
                    name={item.icon}
                    className={`h-4 w-4 ${
                      active
                        ? "text-lime-300"
                        : "text-zinc-500 group-hover:text-zinc-300"
                    }`}
                  />
                  {item.label}
                  {active && (
                    <span className="ml-auto h-1 w-1 rounded-full bg-lime-300" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/office" className="flex items-center gap-2.5">
      <span className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-lime-300 text-[#0b0e0c]">
        <Icon name="spark" className="h-4.5 w-4.5" />
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border-2 border-[#0b0e0c] bg-emerald-400" />
      </span>
      <span className="leading-tight">
        <span className="block text-[13px] font-semibold tracking-tight text-zinc-100">
          AI Marketing Lab
        </span>
        <span className="block text-[9px] font-medium uppercase tracking-[0.2em] text-zinc-500">
          Autonomous Studio
        </span>
      </span>
    </Link>
  );
}

function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh w-[264px] shrink-0 flex-col gap-5 overflow-y-auto border-r border-white/[0.06] bg-[#0a0d0b] px-3 py-4 md:flex">
      <div className="px-1.5">
        <Brand />
      </div>
      <div className="px-0.5">
        <ClientSwitcher />
      </div>
      <NavLinks />
      <div className="space-y-2">
        <UserMenu />
        <StatusCard />
        <p className="px-1 text-[10px] leading-relaxed text-zinc-600">
          Semua data di-scope ke client aktif. Token integrasi tidak pernah
          dikirim ke browser.
        </p>
      </div>
    </aside>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { error, clients, refreshClients } = useWorkspace();

  return (
    <div className="flex min-h-dvh bg-[#080a09]">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#080a09]/90 px-4 py-3 backdrop-blur md:hidden">
          <div className="flex items-center justify-between gap-3">
            <Brand />
            <div className="w-40">
              <ClientSwitcher compact />
            </div>
          </div>
          <div className="mt-3">
            <NavLinks mobile />
          </div>
        </header>
        {error && clients.length > 0 && (
          <div className="flex items-center gap-3 border-b border-amber-400/15 bg-amber-400/[0.05] px-5 py-2 text-xs text-amber-200">
            <span>Sebagian data gagal dimuat: {error}</span>
            <button
              type="button"
              onClick={() => void refreshClients()}
              className="ml-auto font-medium underline decoration-amber-300/40 underline-offset-2"
            >
              Muat ulang
            </button>
          </div>
        )}
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
