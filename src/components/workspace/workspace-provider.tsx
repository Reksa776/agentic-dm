"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ApiClientError, errorMessage, fetchJson } from "@/lib/api-client";
import { normalizeClientSummary, type ClientSummary } from "@/lib/types";

type WorkspaceContextValue = {
  clients: ClientSummary[];
  activeClient: ClientSummary | null;
  loading: boolean;
  error: string | null;
  setActiveClient: (clientId: string) => void;
  refreshClients: () => Promise<ClientSummary[]>;
  hrefWithClient: (path: string, extra?: Record<string, string>) => string;
};

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const queryClientId = searchParams.get("clientId");

  const refreshClients = useCallback(async () => {
    try {
      const data = await fetchJson<{ clients: unknown[] }>("/api/clients");
      const normalized = data.clients
        .map(normalizeClientSummary)
        .filter((client): client is ClientSummary => client !== null);
      setClients(normalized);
      setError(null);
      return normalized;
    } catch (loadError) {
      if (loadError instanceof ApiClientError && loadError.status === 401) {
        // Session expired: send the user back to login instead of an empty shell.
        router.replace("/login");
        return [];
      }
      setError(errorMessage(loadError));
      return [];
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await refreshClients();
    };
    void run();
    return () => {
      active = false;
    };
  }, [refreshClients]);

  const activeClient =
    clients.find((client) => client.id === queryClientId) ??
    clients[0] ??
    null;

  // Keep the tenant in the URL so refresh, deep links, and navigation through
  // the sidebar always agree on the active client.
  useEffect(() => {
    if (loading || !activeClient || queryClientId === activeClient.id) return;

    const params = new URLSearchParams(searchParams.toString());
    params.set("clientId", activeClient.id);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }, [
    activeClient,
    loading,
    pathname,
    queryClientId,
    router,
    searchParams,
  ]);

  const setActiveClient = useCallback(
    (clientId: string) => {
      if (clientId === activeClient?.id) return;
      const params = new URLSearchParams(searchParams.toString());
      params.set("clientId", clientId);
      // A campaign belongs to exactly one tenant; drop the old selection.
      params.delete("campaignId");
      router.push(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [activeClient?.id, pathname, router, searchParams],
  );

  const hrefWithClient = useCallback(
    (path: string, extra?: Record<string, string>) => {
      const params = new URLSearchParams();
      if (activeClient) params.set("clientId", activeClient.id);
      for (const [key, value] of Object.entries(extra ?? {})) {
        params.set(key, value);
      }
      const query = params.toString();
      return query ? `${path}?${query}` : path;
    },
    [activeClient],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      clients,
      activeClient,
      loading,
      error,
      setActiveClient,
      refreshClients,
      hrefWithClient,
    }),
    [
      activeClient,
      clients,
      error,
      hrefWithClient,
      loading,
      refreshClients,
      setActiveClient,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspace harus dipakai di dalam WorkspaceProvider");
  }
  return context;
}
