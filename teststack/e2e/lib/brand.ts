import { createHash } from "node:crypto";

import { type Locator, type Page, expect } from "@playwright/test";

/**
 * Helpers for the brand guard (specs/brand.spec.ts): the spec's "The guard" in
 * docs/superpowers/specs/2026-12-07-dablo-rebrand-design.md. The values come
 * from its "The look" section and from the brand layer (brand/rules/look.mjs).
 */

/**
 * SHA-256 of the committed favicon, web/packages/client/assets/web/icon.ico.
 * This harness only sees teststack/e2e/, so the bytes are compared by hash.
 * After brand/mark/build-icons.sh changes the icon:
 *   shasum -a 256 web/packages/client/assets/web/icon.ico
 */
export const ICON_SHA256 = "179906c62179f01c61c8ac44502fc6c4d7ada9c9571b02a704ba7a48181d0f45";

/** The screenshots' scene: the approved pictures were taken dark, at 1280x800. */
export async function darkScene(page: Page): Promise<void> {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1280, height: 800 });
}

/** Hex SHA-256 of a byte buffer. */
export function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Every place the page shows "Stoat" or "Revolt" (any case, also inflected, as
 * in a translation's "Stoatista") or links to a Stoat-run site:
 * text of visible elements, the title / aria-label / alt / placeholder of
 * visible elements, and every a[href] (visible or not). Open shadow roots (mdui)
 * are searched too. Returns one line per finding; empty means clean.
 */
export async function stoatLeaks(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const word = /stoat|revolt/i;
    // Stoat-run sites: any host naming stoat or revolt (stoat.chat, stoat.gg,
    // stoatinternal.com, revolt.chat, revolt.wtf, revoltusercontent.com, ...), Stoat's
    // Bluesky, and Stoat's accounts on shared hosts.
    const hostWord = /stoat|revolt/;
    const hosts = ["bsky.app"];
    const accounts = ["github.com/stoatchat", "github.com/revoltchat", "ko-fi.com/stoatchat"];
    const attributes = ["title", "aria-label", "alt", "placeholder"];
    const skip = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TITLE"]);
    const found: string[] = [];

    const describe = (el: Element): string => {
      const id = el.id ? `#${el.id}` : "";
      const cls = typeof el.className === "string" && el.className ? `.${el.className.split(/\s+/)[0]}` : "";
      return `<${el.tagName.toLowerCase()}${id}${cls}>`;
    };
    const visible = (el: Element): boolean =>
      el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const stoatRun = (href: string): boolean => {
      let url: URL;
      try {
        url = new URL(href, location.href);
      } catch {
        return false;
      }
      const host = url.hostname.toLowerCase().replace(/^www\./, "");
      if (hostWord.test(host)) return true;
      if (hosts.some((h) => host === h || host.endsWith(`.${h}`))) return true;
      const path = `${host}${url.pathname.toLowerCase()}`;
      return accounts.some((a) => path === a || path.startsWith(`${a}/`));
    };

    const search = (root: Document | ShadowRoot): void => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        const text = node.nodeValue ?? "";
        if (parent && !skip.has(parent.tagName) && word.test(text) && visible(parent)) {
          found.push(`text ${describe(parent)}: ${text.trim().slice(0, 120)}`);
        }
      }
      for (const el of Array.from(root.querySelectorAll("*"))) {
        for (const name of attributes) {
          const value = el.getAttribute(name);
          if (value && word.test(value) && visible(el)) found.push(`${name} ${describe(el)}: ${value}`);
        }
        const href = el.tagName.toLowerCase() === "a" ? el.getAttribute("href") : null;
        if (href && stoatRun(href)) found.push(`link ${describe(el)}: ${href}`);
        if (el.shadowRoot) search(el.shadowRoot);
      }
    };
    search(document);
    return found;
  });
}

/** Assert the page shows no "Stoat" or "Revolt" and no link to a Stoat-run site. */
export async function expectNoStoat(page: Page, where: string): Promise<void> {
  expect(await stoatLeaks(page), `Stoat on ${where}`).toEqual([]);
}

/** Computed corner radii, clockwise from the top left. */
export async function radii(target: Locator): Promise<string[]> {
  return target.evaluate((el) => {
    const s = getComputedStyle(el);
    return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
  });
}

/**
 * Wait for an element's corners to settle on `expected` (buttons animate their
 * radius, `transition: all`).
 */
export async function expectRadii(target: Locator, expected: string[], what: string): Promise<void> {
  await expect.poll(() => radii(target), { message: `corners of ${what}` }).toEqual(expected);
}

/** First family of a computed font-family list, without quotes. */
export function firstFamily(fontFamily: string): string {
  return fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
}

/** First family of the interface font (body, styles.css: var(--fonts-primary)). */
export async function bodyFont(page: Page): Promise<string> {
  return firstFamily(await page.evaluate(() => getComputedStyle(document.body).fontFamily));
}

/**
 * Font family and variation settings of the first visible icon (Symbol, a span
 * with a material-symbols-* class) whose ligature is `glyph`.
 */
export async function iconStyle(page: Page, glyph: string): Promise<{ family: string; variation: string }> {
  const handle = await page.waitForFunction((glyph) => {
    const icons = Array.from(document.querySelectorAll<HTMLElement>('[class*="material-symbols-"]'));
    const icon = icons.find((el) => el.textContent?.trim() === glyph && el.checkVisibility());
    if (!icon) return null;
    const s = getComputedStyle(icon);
    return { family: s.fontFamily, variation: s.fontVariationSettings };
  }, glyph);
  const style = (await handle.jsonValue()) as { family: string; variation: string };
  return { family: firstFamily(style.family), variation: style.variation };
}

/**
 * Computed top-left radius of the avatar shape (Avatar.tsx: svg > foreignObject
 * > div) nearest to the element showing `text`, e.g. a message's own avatar
 * when `text` is the first message of its group.
 */
export async function avatarRadiusNear(page: Page, text: string): Promise<string> {
  return page
    .getByText(text, { exact: true })
    .first()
    .evaluate((el) => {
      for (let n: Element | null = el; n; n = n.parentElement) {
        const shape = n.querySelector("svg foreignObject > div");
        if (shape) return getComputedStyle(shape).borderTopLeftRadius;
      }
      return "no avatar";
    });
}

/**
 * The presence dot (UserStatus.Graphic: svg circle at 27,27) of the member-list
 * entry showing `name`: its element and rendered size.
 */
export async function presenceDotNear(page: Page, name: string): Promise<{ tag: string; width: number; height: number }> {
  return page
    .getByText(name, { exact: true })
    .last()
    .evaluate((el) => {
      for (let n: Element | null = el; n; n = n.parentElement) {
        const dot = n.querySelector('svg circle[cx="27"][cy="27"]');
        if (dot) {
          const box = dot.getBoundingClientRect();
          return { tag: dot.tagName.toLowerCase(), width: box.width, height: box.height };
        }
      }
      return { tag: "none", width: 0, height: 0 };
    });
}

/** The stored value of `key` in the user's IndexedDB store (localforage, "@<userId>"). */
export async function stored(page: Page, userId: string, key: string): Promise<Record<string, unknown> | undefined> {
  return page.evaluate(
    ({ store, key }) =>
      new Promise<Record<string, unknown> | undefined>((resolve) => {
        const open = indexedDB.open("localforage");
        open.onerror = () => resolve(undefined);
        open.onsuccess = () => {
          const db = open.result;
          if (!db.objectStoreNames.contains(store)) {
            db.close();
            resolve(undefined);
            return;
          }
          const get = db.transaction(store).objectStore(store).get(key);
          get.onsuccess = () => {
            db.close();
            resolve(get.result as Record<string, unknown> | undefined);
          };
          get.onerror = () => {
            db.close();
            resolve(undefined);
          };
        };
      }),
    { store: `@${userId}`, key },
  );
}

/**
 * Replace the user's stored theme while the app is not running: load a blank
 * same-origin page (as lib/session.ts login() does, so the app does not hold
 * the database), write `theme` under key "theme" of store "@<userId>"
 * (components/state/index.tsx, stores/Theme.ts), and leave the blank page.
 * The store must exist, i.e. the user has been logged in on this context.
 */
export async function seedTheme(page: Page, userId: string, theme: Record<string, unknown>): Promise<void> {
  const blank = "**/__e2e__/blank";
  await page.route(blank, (route) =>
    route.fulfill({ contentType: "text/html", body: "<!doctype html><title>e2e</title>" }),
  );
  try {
    await page.goto("/__e2e__/blank");
    const written = await page.evaluate(
      ({ store, theme }) =>
        new Promise<string>((resolve) => {
          const open = indexedDB.open("localforage");
          open.onerror = () => resolve("open failed");
          open.onsuccess = () => {
            const db = open.result;
            if (!db.objectStoreNames.contains(store)) {
              db.close();
              resolve(`no store ${store}`);
              return;
            }
            const tx = db.transaction(store, "readwrite");
            tx.objectStore(store).put(theme, "theme");
            tx.oncomplete = () => {
              db.close();
              resolve("ok");
            };
            tx.onerror = () => {
              db.close();
              resolve("write failed");
            };
          };
        }),
      { store: `@${userId}`, theme },
    );
    expect(written, "seeding the stored theme").toBe("ok");
  } finally {
    await page.unroute(blank);
  }
}

/**
 * A stored theme as upstream wrote it before Dablo (stores/Theme.ts default()
 * upstream: Inter, round avatars, no dabloLookMoved marker).
 */
export const UPSTREAM_THEME = {
  preset: "you",
  mode: "system",
  m3Accent: "#5470ec",
  m3Contrast: 0,
  m3Variant: "tonal_spot",
  interfaceFont: "Inter",
  monospaceFont: "Fira Code",
  blur: true,
  messageSize: 14,
  messageGroupSpacing: 12,
  avatarRadius: 50,
};
