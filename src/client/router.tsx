import { StrictMode } from "react";

import { createRouter } from "@tanstack/react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { routeTree } from "./routeTree.gen";
import { UIProvider } from "./context/UIContext";
import { bootstrapTheme } from "./lib/theme-bootstrap";
import { registerPWA } from "./lib/pwa";

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });

  return createRouter({
    routeTree,
    context: { queryClient },
    Wrap: ({ children }) => (
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <UIProvider>{children}</UIProvider>
        </QueryClientProvider>
      </StrictMode>
    ),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}

if (typeof window !== "undefined") {
  bootstrapTheme();
  void registerPWA();
}
