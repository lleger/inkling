import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultSidebarWidth,
  desktopSidebarQuery,
  maxSidebarWidth,
  minSidebarWidth,
  UIProvider,
  useUI,
} from "./UIContext";

function mockMatchMedia(initialMatches: boolean) {
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const setClientWidth = (isDesktop: boolean) => {
    Object.defineProperty(document.documentElement, "clientWidth", {
      configurable: true,
      value: isDesktop ? 1200 : 900,
    });
  };

  setClientWidth(initialMatches);

  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    get matches() {
      return matches;
    },
    media: query,
    onchange: null,
    addEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: (event: MediaQueryListEvent) => void) =>
      listeners.delete(fn),
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as any;

  return {
    setMatches(nextMatches: boolean, notify = true) {
      matches = nextMatches;
      setClientWidth(nextMatches);
      if (!notify) return;
      const event = { matches: nextMatches } as MediaQueryListEvent;
      for (const listener of listeners) listener(event);
    },
  };
}

function SidebarState() {
  const ui = useUI();
  return (
    <button onClick={() => ui.setSidebarOpen(!ui.sidebarOpen)} data-testid="sidebar-state">
      {ui.sidebarOpen ? "open" : "closed"}
    </button>
  );
}

function SidebarWidthState() {
  const ui = useUI();
  return (
    <>
      <div data-testid="sidebar-width">{ui.sidebarWidth}</div>
      <button type="button" onClick={() => ui.setSidebarWidth(320)}>
        Set width
      </button>
      <button type="button" onClick={() => ui.setSidebarWidth(100)}>
        Set narrow width
      </button>
      <button type="button" onClick={() => ui.setSidebarWidth(500)}>
        Set wide width
      </button>
    </>
  );
}

beforeEach(() => {
  mockMatchMedia(false);
  localStorage.clear();
});

afterEach(cleanup);

describe("UIProvider", () => {
  it("starts open at desktop sizes", () => {
    mockMatchMedia(true);

    render(
      <UIProvider>
        <SidebarState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-state").textContent).toBe("open");
  });

  it("starts closed at non-desktop sizes", () => {
    mockMatchMedia(false);

    render(
      <UIProvider>
        <SidebarState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-state").textContent).toBe("closed");
  });

  it("closes the sidebar when entering non-desktop sizes", () => {
    const media = mockMatchMedia(true);

    render(
      <UIProvider>
        <SidebarState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-state").textContent).toBe("open");

    act(() => media.setMatches(false));

    expect(screen.getByTestId("sidebar-state").textContent).toBe("closed");
  });

  it("opens the sidebar when returning to desktop sizes", () => {
    const media = mockMatchMedia(false);

    render(
      <UIProvider>
        <SidebarState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-state").textContent).toBe("closed");

    act(() => media.setMatches(true));

    expect(screen.getByTestId("sidebar-state").textContent).toBe("open");
  });

  it.each([true, false])(
    "keeps the user's drawer choice when only height changes (desktop %s)",
    (desktop) => {
      mockMatchMedia(desktop);
      render(
        <UIProvider>
          <SidebarState />
        </UIProvider>,
      );
      const state = screen.getByTestId("sidebar-state");
      fireEvent.click(state);
      act(() => {
        window.dispatchEvent(new Event("resize"));
      });
      expect(state.textContent).toBe(desktop ? "closed" : "open");
    },
  );

  it("keeps the desktop default on resize within desktop sizes", () => {
    const media = mockMatchMedia(true);

    render(
      <UIProvider>
        <SidebarState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-state").textContent).toBe("open");

    act(() => {
      media.setMatches(true, false);
      window.dispatchEvent(new Event("resize"));
    });

    expect(screen.getByTestId("sidebar-state").textContent).toBe("open");
  });

  it("keeps the non-desktop default on resize within non-desktop sizes", () => {
    const media = mockMatchMedia(false);

    render(
      <UIProvider>
        <SidebarState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-state").textContent).toBe("closed");

    act(() => media.setMatches(true));
    expect(screen.getByTestId("sidebar-state").textContent).toBe("open");

    act(() => {
      media.setMatches(false, false);
      window.dispatchEvent(new Event("resize"));
    });

    expect(screen.getByTestId("sidebar-state").textContent).toBe("closed");
  });

  it("syncs the sidebar on resize when media query change events are not dispatched", () => {
    const media = mockMatchMedia(true);

    render(
      <UIProvider>
        <SidebarState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-state").textContent).toBe("open");

    act(() => {
      media.setMatches(false, false);
      window.dispatchEvent(new Event("resize"));
    });

    expect(screen.getByTestId("sidebar-state").textContent).toBe("closed");
  });

  it("uses Tailwind lg as the desktop sidebar breakpoint", () => {
    expect(desktopSidebarQuery).toBe("(min-width: 1024px)");
  });

  it("starts with the default sidebar width", () => {
    render(
      <UIProvider>
        <SidebarWidthState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-width").textContent).toBe(String(defaultSidebarWidth));
  });

  it("hydrates the sidebar width from localStorage", () => {
    localStorage.setItem("inkling:sidebar-width", "320");

    render(
      <UIProvider>
        <SidebarWidthState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-width").textContent).toBe("320");
  });

  it("persists sidebar width changes", () => {
    render(
      <UIProvider>
        <SidebarWidthState />
      </UIProvider>,
    );

    fireEvent.click(screen.getByText("Set width"));

    expect(screen.getByTestId("sidebar-width").textContent).toBe("320");
    expect(localStorage.getItem("inkling:sidebar-width")).toBe("320");
  });

  it("clamps stored and updated sidebar widths", () => {
    localStorage.setItem("inkling:sidebar-width", "1000");

    render(
      <UIProvider>
        <SidebarWidthState />
      </UIProvider>,
    );

    expect(screen.getByTestId("sidebar-width").textContent).toBe(String(maxSidebarWidth));

    fireEvent.click(screen.getByText("Set narrow width"));
    expect(screen.getByTestId("sidebar-width").textContent).toBe(String(minSidebarWidth));

    fireEvent.click(screen.getByText("Set wide width"));
    expect(screen.getByTestId("sidebar-width").textContent).toBe(String(maxSidebarWidth));
  });
});
