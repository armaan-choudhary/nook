"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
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

  const [authBridge] = useState(() => {
    let currentUserId: string | null = null;
    let currentToken: string | null = null;
    let currentSignOut = () => {};
    return {
      getUserId: () => currentUserId,
      getToken: () => currentToken,
      signOut: () => currentSignOut(),
      sync: (nextUserId: string | null, nextToken: string | null, nextSignOut: () => void) => {
        currentUserId = nextUserId;
        currentToken = nextToken;
        currentSignOut = nextSignOut;
      },
    };
  });
  useLayoutEffect(() => {
    authBridge.sync(userId, token, signOut);
  }, [authBridge, userId, token, signOut]);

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
      return createFixtureApiClient(authBridge.getUserId);
    }
    return new HttpNookApiClient(
      config.apiOrigin,
      authBridge.getToken,
      authBridge.signOut
    );
  }, [config, authBridge]);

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
    let cancelled = false;
    (async () => {
      try {
        const data = await client.getBootstrap();
        if (!cancelled) {
          setBootstrap(data);
          setBootstrapError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setBootstrapError(
            err instanceof ApiError
              ? messages.errors[err.code]
              : messages.errors.TEMPORARILY_UNAVAILABLE
          );
        }
      } finally {
        if (!cancelled) {
          setBootstrapLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, messages]);

  useLiveChanges(
    client,
    token,
    !!bootstrap?.capabilities?.liveSync,
    {
      local: !!config && (config.apiOrigin.startsWith("http://") || (!config.supabaseUrl && !config.fixtureMode)),
      supabaseUrl: config?.supabaseUrl ?? "",
      supabaseAnonKey: config?.supabaseAnonKey ?? "",
    }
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
