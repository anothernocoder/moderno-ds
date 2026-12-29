/**
 * The forgot-password screen, checked where it is actually shown to a reader:
 * the built docs page, at the three widths of the responsive policy
 * (375 / 768 / 1280).
 *
 * This is the seam that replaces a screenshot baseline for this screen. The
 * pixel baselines were dropped from this repo (see `playwright.config.ts`)
 * because almost every PR invalidated them; what those PNGs were actually
 * guarding — "does the layout step fire at the right width, and is the text
 * still legible in both schemes?" — is a computed-style fact, and asking the
 * browser for it directly is both cheaper and more precise than diffing images.
 *
 * Six claims, per width and per scheme:
 *
 * 1. **Container, not viewport.** Both of the screen's steps are read off the
 *    width of the frame it was mounted in, never the window: the masthead lines
 *    up at `--container-sm` and the footer at `--container-md`. The demo's
 *    Phone, Tablet and Desktop tabs mount the same file in a phone-, a tablet- and a desktop-width frame, so at every viewport the phone answers
 *    differently from the other two — which is the whole of ADR-0005. Each tab
 *    mounts one copy, and every state is reached by selecting its tab.
 * 2. **A screen owns the viewport as a height.** Its root fills the window it is
 *    given, top to bottom. On this page each frame *is* that window — the demo
 *    overrides `min-h-dvh` to the frame's height so a browser window's worth of
 *    screen does not bury the page — so what is asserted here is that the
 *    screen fills whatever it was told the window is. That the shipped file says
 *    `min-h-dvh` is held by `tooling/cli/test/install/forgot-password.test.ts`,
 *    against the bytes the CLI writes.
 * 3. **The card asks for an address and nothing else.** Whatever the width, the
 *    only named control the form submits is `email` — no password, no
 *    remember-me, no consent box, in either of the screen's two states.
 * 4. **The sent state confirms in place.** The Sent tab's copy is the one with
 *    `sent`: its address field has become a hidden input carrying the same
 *    `name`, so the resend is a plain form submission, and the confirmation
 *    sentence says "if … has an account" — never whether it does. Every other
 *    copy is still asking.
 * 5. **The outline reads as one page.** The screen's first heading is level 1 —
 *    the card's title, carrying `titleLevel`, because the card *is* what the
 *    page is called — and no heading after it skips a rank. And the card's
 *    header is a live region in every copy, so the confirmation that rewrites it
 *    in place is announced rather than only seen.
 * 6. **AA contrast** on every text the screen paints itself — the wordmark, the
 *    support line and its link, the copyright, the legal links — in light and
 *    in dark.
 */
import { expect, test, type Page } from "@playwright/test";

/** The contract's two container steps the screen reads, in px at the default root size. */
const CONTAINER_SM = 384;
const CONTAINER_MD = 576;

/** The responsive policy's three widths (ADR-0005). */
const WIDTHS = [375, 768, 1280];

const PAGE = "/en/forgot-password/";

/**
 * Every copy of the screen the page mounts (islands/ForgotPasswordScreenDemo.svelte), in
 * order: the main preview's three width tabs — one frame below the screen's
 * steps and two past them — then the states, each in its own Examples preview at
 * the tablet width. Each is one mounted copy, found by its `data-demo-state`.
 */
const TABS = ["phone", "tablet", "desktop", "sent", "error", "field-error"] as const;
type Tab = (typeof TABS)[number];

/** The tabs of the main preview; every other entry is a state's own preview. */
const WIDTH_TABS: readonly Tab[] = ["phone", "tablet", "desktop"];

/** The tab whose copy was handed `sent`: the confirmation. */
const SENT_COPY = TABS.indexOf("sent");

interface ScreenMetrics {
  /** Width of the screen's own `@container` root — what its steps read. */
  containerWidth: number;
  /** Height of the root's inner grid. Short of the frame, the footer floats. */
  gridHeight: number;
  /** Content height of that frame, i.e. what the screen treats as its window. */
  frameHeight: number;
  /** `display` of the masthead: stacked below `@sm`, one row at or above it. */
  mastheadDisplay: string;
  /** `display` of the footer: stacked below `@md`, one row at or above it. */
  footerDisplay: string;
  /** The `name` of every control the card submits, in document order. */
  fieldNames: string[];
  /** `type` of the control named `email`: the field, or the resend's hidden copy. */
  emailInputType: string;
  /** The card's description line — the sentence that must stay conditional. */
  cardDescription: string;
  /** Every heading's *effective* rank, in document order (`aria-level` wins). */
  headingLevels: number[];
  /** `role` on the card's header — the live region the confirmation replaces. */
  cardHeaderRole: string;
}

/** Every copy of the screen under `tab`'s stage — one, when the demo is right. */
async function screenMetrics(page: Page, tab: Tab): Promise<ScreenMetrics[]> {
  return page.evaluate((state) => {
    const panel = document.querySelector(`[data-demo-state="${state}"]`);
    if (!panel) throw new Error(`no ${state} stage on the page`);
    return [...panel.querySelectorAll("div.moderno-screen-forgot-password")].map((root) => {
      const masthead = root.querySelector("header");
      const footer = root.querySelector("footer");
      if (!masthead || !footer) {
        throw new Error("the forgot-password screen did not render its own markup");
      }
      const email = root.querySelector<HTMLInputElement>('form [name="email"]');
      const description = root.querySelector(
        '.moderno-block-login [data-scope="card"][data-part="description"]',
      );
      return {
        // Layout size, not the painted box: the docs scale the device to fit the
        // column, and that transform never changes what the container reads.
        containerWidth: (root as HTMLElement).offsetWidth,
        gridHeight: (root.firstElementChild as HTMLElement).offsetHeight,
        frameHeight: (root.parentElement as HTMLElement).clientHeight,
        mastheadDisplay: getComputedStyle(masthead).display,
        footerDisplay: getComputedStyle(footer).display,
        fieldNames: [...root.querySelectorAll<HTMLInputElement>("form [name]")].map(
          (el) => el.name,
        ),
        emailInputType: email?.type ?? "",
        cardDescription: description?.textContent?.trim() ?? "",
        headingLevels: [...root.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) =>
          Number(h.getAttribute("aria-level") ?? h.tagName.slice(1)),
        ),
        cardHeaderRole:
          root
            .querySelector('.moderno-block-login [data-scope="card"][data-part="header"]')
            ?.getAttribute("role") ?? "",
      };
    });
  }, tab);
}

/**
 * Scrolls the preview into view and waits for it to hydrate.
 *
 * The demo mounts `client:visible`, and its tabs are only live once it has: at
 * 375px the preview panel starts below the fold, and a click on a tab that has
 * not hydrated yet selects nothing.
 */
async function hydrated(page: Page): Promise<void> {
  await page.locator(".preview-panel--demo").first().scrollIntoViewIfNeeded();
  await page
    .locator(".preview-panel--demo astro-island:not([ssr])")
    .first()
    .waitFor({ state: "attached" });
}

/** Brings up one entry of `TABS` — a width tab or a state's preview — and waits for its copy to mount. */
async function showTab(page: Page, tab: Tab): Promise<void> {
  if (WIDTH_TABS.includes(tab)) {
    await page.locator(`[data-demo-tab="${tab}"]`).click();
  } else {
    // A state is its own Examples preview: bring it on screen so its
    // `client:visible` island hydrates, the way a reader scrolling would.
    await page.locator(`[data-demo-state="${tab}"]`).scrollIntoViewIfNeeded();
    await page
      .locator(`astro-island:not([ssr]):has([data-demo-state="${tab}"])`)
      .waitFor({ state: "attached" });
  }
  await page
    .locator(`[data-demo-state="${tab}"] div.moderno-screen-forgot-password`)
    .waitFor({ state: "attached" });
}

/**
 * Contrast ratios read off the rendered page.
 *
 * Colours are resolved through a canvas rather than parsed: the contract's
 * values are OKLCH, `getComputedStyle` hands them back in whatever space they
 * were authored in, and the browser is the only thing that converts them
 * exactly the way it painted them.
 */
async function contrastRatios(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no 2d context");

    function toRgba(color: string): [number, number, number, number] {
      ctx!.clearRect(0, 0, 1, 1);
      ctx!.fillStyle = color;
      ctx!.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx!.getImageData(0, 0, 1, 1).data;
      return [r!, g!, b!, a! / 255];
    }

    function luminance(color: string): number {
      const channel = (v: number) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      const [r, g, b] = toRgba(color);
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    }

    function ratio(fg: string, bg: string): number {
      const a = luminance(fg);
      const b = luminance(bg);
      const [hi, lo] = a > b ? [a, b] : [b, a];
      return (hi + 0.05) / (lo + 0.05);
    }

    /** The nearest ancestor that actually paints a background. */
    function surfaceOf(el: Element): string {
      let node: Element | null = el;
      while (node) {
        const [, , , alpha] = toRgba(getComputedStyle(node).backgroundColor);
        if (alpha > 0) return getComputedStyle(node).backgroundColor;
        node = node.parentElement;
      }
      return getComputedStyle(document.body).backgroundColor;
    }

    const panel = document.querySelector(".preview-panel--demo [data-demo-state]");
    if (!panel) throw new Error("no demo tab panel on the page");
    const root = panel.querySelector("div.moderno-screen-forgot-password");
    if (!root) throw new Error("the forgot-password screen did not render");

    const pick = <T extends Element>(selector: string): T => {
      const el = root.querySelector<T>(selector);
      if (!el) throw new Error(`missing ${selector}`);
      return el;
    };

    const against = (el: Element) => ratio(getComputedStyle(el).color, surfaceOf(el));

    return {
      wordmark: against(pick("header a")),
      supportLine: against(pick("header p")),
      supportLink: against(pick("header p a")),
      copyright: against(pick("footer p")),
      legalLink: against(pick("footer nav a")),
    };
  });
}

// Geometry and logic, which no colour changes: one pass is enough.
test.describe("forgot-password — either scheme", () => {
  for (const width of WIDTHS) {
    test(`lays itself out from its container at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 1200 });
      await page.goto(PAGE, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await hydrated(page);

      // One tab, one mounted copy: walk the tabs in order, so `screens[i]` is
      // the copy `TABS[i]` mounted.
      const screens: ScreenMetrics[] = [];
      for (const tab of TABS) {
        await showTab(page, tab);
        const mounted = await screenMetrics(page, tab);
        expect(mounted, `${width}px, ${tab}: mounted copies`).toHaveLength(1);
        screens.push(mounted[0]!);
      }

      // The three frame widths are fixed by the demo, so at every viewport its
      // width tabs hold a copy below `@sm` and a copy past `@md`.
      const widths = screens.map((s) => s.containerWidth);
      expect(
        widths.some((w) => w < CONTAINER_SM),
        `${width}px: a copy below @sm`,
      ).toBe(true);
      expect(
        widths.some((w) => w >= CONTAINER_MD),
        `${width}px: a copy at or above @md`,
      ).toBe(true);

      for (const [index, screen] of screens.entries()) {
        const where = `${width}px, ${TABS[index]} (${screen.containerWidth}px)`;
        expect(screen.mastheadDisplay, `${where}: masthead`).toBe(
          screen.containerWidth >= CONTAINER_SM ? "flex" : "grid",
        );
        expect(screen.footerDisplay, `${where}: footer`).toBe(
          screen.containerWidth >= CONTAINER_MD ? "flex" : "grid",
        );
        // Full-viewport is a height: the screen fills the window it is given.
        // On this page each frame stands in for that window (the demo says so
        // and overrides `min-h-dvh` to the frame's own height); what is being
        // held here is that the screen still fills it, top to bottom.
        expect(screen.gridHeight, `${where}: grid height`).toBeGreaterThanOrEqual(
          screen.frameHeight,
        );
        // Recovery asks for the address and nothing else: no password, no
        // remember-me, no consent box, in either of the two states.
        expect(screen.fieldNames, `${where}: fields`).toEqual(["email"]);
        // …and it never claims the address is known.
        expect(screen.cardDescription, `${where}: description`).not.toContain("We have sent");
        // A screen is the whole route, so it has a top-level heading and the
        // headings under it descend one rank at a time. The card's title is
        // that `h1` (it is what the page is *called*), which is why the block
        // takes `titleLevel` rather than the screen printing a second one.
        expect(screen.headingLevels[0], `${where}: first heading`).toBe(1);
        for (const [i, level] of screen.headingLevels.entries()) {
          if (i === 0) continue;
          expect(
            level,
            `${where}: heading ${i + 1} of ${screen.headingLevels.join("/")}`,
          ).toBeLessThanOrEqual(screen.headingLevels[i - 1]! + 1);
        }
        // The confirmation rewrites the card's header in place. Nothing moves,
        // so nothing but a live region can tell a screen reader it happened —
        // and the region has to be there before the change, in every copy.
        expect(screen.cardHeaderRole, `${where}: card header role`).toBe("status");
      }

      // The Sent tab's copy is the sent one: the same card, confirming. Its field
      // has become the hidden input that carries the address back into the
      // resend, and the sentence stays conditional.
      for (const [index, screen] of screens.entries()) {
        const where = `${width}px, ${TABS[index]}`;
        expect(screen.emailInputType, `${where}: email control`).toBe(
          index === SENT_COPY ? "hidden" : "email",
        );
      }
      expect(screens[SENT_COPY]!.cardDescription).toContain("has an account");
    });
  }

  // The shortest screen of all: its content leaves room to spare in the frame.
  test("ends its footer at the bottom of the frame", async ({ page }) => {
    await page.goto(PAGE, { waitUntil: "networkidle" });
    await hydrated(page);
    await showTab(page, "tablet");

    const { gap, padding, overflow } = await page
      .locator('[data-demo-state="tablet"] .screen-window')
      .evaluate((frame: HTMLElement) => {
        const footer = frame.querySelector("footer")!;
        const box = frame.getBoundingClientRect();
        // The docs scale the device down to fit; undo it to compare with the padding.
        const scale = box.height / frame.offsetHeight;
        return {
          gap: (box.bottom - footer.getBoundingClientRect().bottom) / scale,
          padding: parseFloat(getComputedStyle(footer.parentElement!).paddingBottom),
          overflow: frame.scrollHeight - frame.clientHeight,
        };
      });
    expect(Math.abs(gap - padding), "footer to the bottom padding").toBeLessThan(1);
    expect(overflow, "a short screen does not scroll").toBeLessThanOrEqual(1);
  });
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`forgot-password — ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test("clears AA contrast on every text it paints", async ({ page }) => {
      await page.goto(PAGE, { waitUntil: "networkidle" });
      const ratios = await contrastRatios(page);
      for (const [what, ratio] of Object.entries(ratios)) {
        expect(ratio, `${scheme}: ${what} contrast`).toBeGreaterThanOrEqual(4.5);
      }
    });
  });
}
