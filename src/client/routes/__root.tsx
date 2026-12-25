import {
  createRootRouteWithContext,
  ClientOnly,
  HeadContent,
  Scripts,
  Outlet,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { AppShellFallback } from "../components/AppShellFallback";
import { RouteError } from "../components/LoadStates";
import { bootstrapTheme } from "../lib/theme-bootstrap";

import "../index.css";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  shellComponent: Document,
  component: RootLayout,
  errorComponent: RouteError,
  pendingComponent: AppShellFallback,
  pendingMs: 0,
});

function RootLayout() {
  // Apply theme + accent at the outermost level so the login page (which is
  // rendered outside the /_app shell) respects the user's saved preference
  // and falls back to the OS color scheme for first-time visitors. The
  // authed shell's useTheme/applyAccent take over once mounted.
  useEffect(() => {
    bootstrapTheme();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => bootstrapTheme();
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return (
    <ClientOnly fallback={<AppShellFallback />}>
      <Outlet />
    </ClientOnly>
  );
}

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
        <title>Inkling</title>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg" />

        <meta name="theme-color" content="#FAF8F5" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#161514" media="(prefers-color-scheme: dark)" />
        <meta name="application-name" content="Inkling" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="Inkling" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link
          rel="icon"
          type="image/svg+xml"
          href="/favicon-dark.svg"
          media="(prefers-color-scheme: dark)"
        />
        <link rel="apple-touch-icon" href="/app-icon-light.svg" />
        <link
          rel="preload"
          href="/fraunces-inkling.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
      (() => {
        try {
          const raw = localStorage.getItem("inkling-settings");
          const settings = raw ? JSON.parse(raw) : {};
          const theme = settings.theme ?? "system";
          const dark =
            theme === "dark" ||
            (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
          document.documentElement.classList.toggle("dark", dark);
        } catch {}
      })();
    `,
          }}
        />
        <HeadContent />
      </head>
      <body>
        <div id="root">{children}</div>
        <Scripts />
      </body>
    </html>
  );
}
