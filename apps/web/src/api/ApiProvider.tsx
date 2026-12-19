"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLiveChanges } from "@/sync/useLiveChanges";
import { useAuth } from "@/auth/AuthContext";
import { ApiError, HttpNookApiClient, type NookApiClient } from "@/api/client";
import { ConfigError, loadRuntimeConfig, type RuntimeConfig } from "@/config/env";
import type { BootstrapResponse } from "@/contracts/api";
import { createFixtureApiClient } from "@/fixtures/fixtureApiClient";
import { getMessages } from "@/i18n/messages";

export interface ApiContextValue {
  client: NookApiClient;
  bootstrap: BootstrapResponse | null;
  bootstrapLoading: boolean;
  bootstrapError: string | null;
  config: RuntimeConfig;
  configError: ConfigError | null;
  refreshBootstrap: () => Promise<void>;
}

const ApiContext = createContext<ApiContextValue | null>(null);

export function ApiProvider({ children }: { children: ReactNode }) {
  const { userId, token, signOut } = useAuth();
  const messages = getMessages();

  const userIdRef = useRef<string | null>(userId);
  const tokenRef = useRef<string | null>(token);
  const signOutRef = useRef(signOut);
  useLayoutEffect(() => {
    userIdRef.current = userId;
    tokenRef.current = token;
    signOutRef.current = signOut;
  });

  const { config, configError } = useMemo<{
    config: RuntimeConfig | null;
    configError: ConfigError | null;
  }>(() => {
    try {
      return { config: loadRuntimeConfig(), configError: null };
    } catch (err) {
      return {
        config: null,
        configError: err instanceof ConfigError ? err : new ConfigError(String(err)),
      };
    }
  }, []);

  const client = useMemo<NookApiClient | null>(() => {
    if (!config) {
      return null;
    }
    if (process.env.NODE_ENV !== "production" && config.fixtureMode) {
      return createFixtureApiClient(() => userIdRef.current);
    }
    return new HttpNookApiClient(
      config.apiOrigin,
      () => tokenRef.current,
      () => signOutRef.current()
    );
  }, [config]);

  const [bootstrap, setBootstrap] = useState<BootstrapResponse | null>(null);
  const [bootstrapLoading, setBootstrapLoading] = useState<boolean>(Boolean(client));
  const [bootstrapError, setBootstrapError] = useState<string | null>(null);

  const refreshBootstrap = useCallback(async () => {
    if (!client) return;
    setBootstrapLoading(true);
    setBootstrapError(null);
    try {
      const data = await client.getBootstrap();
      setBootstrap(data);
    } catch (err) {
      if (err instanceof ApiError) {
        setBootstrapError(messages.errors[err.code]);
      } else {
        setBootstrapError(messages.errors.TEMPORARILY_UNAVAILABLE);
      }
    } finally {
      setBootstrapLoading(false);
    }
  }, [client, messages]);

  useEffect(() => {
    if (!client) return;
    void refreshBootstrap();
  }, [client, refreshBootstrap]);

  useLiveChanges(
    client,
    token,
    !!bootstrap?.capabilities?.liveSync,
    !!config?.apiOrigin.startsWith("http://"),
    config?.appSyncUrl ?? ""
  );

  if (configError || !config || !client) {
    return (
      <main className="nook-page-shell">
        <section
          className="nook-card nook-alert nook-alert-error"
          role="alert"
          aria-live="assertive"
        >
          <h1 style={{ fontFamily: "var(--font-display)", marginTop: 0 }}>
            {messages.app.configErrorTitle}
          </h1>
          <p style={{ marginBottom: 0 }}>
            {configError?.message ?? messages.errors.TEMPORARILY_UNAVAILABLE}
          </p>
        </section>
      </main>
    );
  }

  return (
    <ApiContext.Provider
      value={{
        client,
        bootstrap,
        bootstrapLoading,
        bootstrapError,
        config,
        configError: null,
        refreshBootstrap,
      }}
    >
      {children}
    </ApiContext.Provider>
  );
}

export function useApi(): ApiContextValue {
  const ctx = useContext(ApiContext);
  if (!ctx) {
    throw new Error("useApi must be used within an ApiProvider.");
  }
  return ctx;
}
