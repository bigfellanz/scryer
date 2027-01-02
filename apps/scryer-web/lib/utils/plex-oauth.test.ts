import assert from "node:assert/strict";
import test from "node:test";

import { authenticateWithPlexPin, isolatePlexPopup } from "./plex-oauth.ts";

test("isolates the Plex popup", () => {
  let closed = 0;
  const popup = {
    opener: {} as Window,
    close: () => {
      closed += 1;
    },
  } as unknown as Window;

  isolatePlexPopup(popup);

  assert.equal(popup.opener, null);
  assert.equal(closed, 0);
});

test("closes the Plex popup when opener isolation is rejected", () => {
  let closed = 0;
  const popup = {
    close: () => {
      closed += 1;
    },
  } as Window;
  Object.defineProperty(popup, "opener", {
    get: () => window,
    set: () => {
      throw new Error("opener is immutable");
    },
  });

  assert.throws(() => isolatePlexPopup(popup), /Unable to isolate/);
  assert.equal(closed, 1);
});

test("navigates the Plex popup before clearing its opener", async (t) => {
  const events: string[] = [];
  let opener: unknown = {};
  const popup = {
    get opener() {
      return opener;
    },
    set opener(value: unknown) {
      opener = value;
      events.push("isolate");
    },
    location: {
      set href(value: string) {
        events.push(`navigate ${new URL(value).host}`);
      },
    },
    focus: () => {},
    close: () => {
      events.push("close");
    },
  };
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
    if (originalWindow) {
      Object.defineProperty(globalThis, "window", originalWindow);
    } else {
      Reflect.deleteProperty(globalThis, "window");
    }
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      crypto: globalThis.crypto,
      localStorage: { getItem: () => "client", setItem: () => {} },
      location: { origin: "https://scryer.example", pathname: "/login" },
      navigator: { language: "en", platform: "iPhone", userAgent: "test" },
      open: () => popup,
      outerHeight: 800,
      outerWidth: 600,
      screen: { height: 800, width: 600 },
      screenX: 0,
      screenY: 0,
    },
  });
  globalThis.fetch = async (_input, init) =>
    Response.json(
      init?.method === "POST"
        ? { id: 1, code: "pin" }
        : { authToken: "plex-token" },
    );

  assert.equal(await authenticateWithPlexPin(), "plex-token");
  assert.deepEqual(events, ["navigate app.plex.tv", "isolate", "close"]);
});
