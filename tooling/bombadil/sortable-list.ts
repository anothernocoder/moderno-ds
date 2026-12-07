import { always, next, now } from "@antithesishq/bombadil";
import { actions, extract, weighted, type ActionTemplate } from "@antithesishq/bombadil/browser";

export * from "@antithesishq/bombadil/browser/defaults";

const ROOT_SELECTOR = '[data-scope="sortable-list"][data-part="root"]';
const ITEM_SELECTOR = '[data-part="item"]';
const EXTERNAL_BUTTON_SELECTOR = '[data-part="item"] button:not([data-scope="sortable-list"])';

type ListSnapshot = {
  values: string[];
  disabledValues: string[];
  disabled: boolean;
  allowsRemoval: boolean;
};

const listSnapshots = extract((state): ListSnapshot[] =>
  [...state.document.querySelectorAll(ROOT_SELECTOR)].map((root) => {
    const items = [...root.querySelectorAll(ITEM_SELECTOR)];
    return {
      values: items.map((item) => item.getAttribute("data-value") ?? ""),
      disabledValues: items
        .filter((item) => item.hasAttribute("data-disabled"))
        .map((item) => item.getAttribute("data-value") ?? ""),
      disabled: root.hasAttribute("data-disabled"),
      allowsRemoval: root.querySelector(EXTERNAL_BUTTON_SELECTOR) !== null,
    };
  }),
);

const lastAction = extract((state) => state.lastAction);

function multisetKey(values: readonly string[]): string {
  return [...values].sort().join("\u0000");
}

function arrayEqual(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function isSubMultiset(subset: readonly string[], superset: readonly string[]): boolean {
  const counts = new Map<string, number>();
  for (const value of superset) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  for (const value of subset) {
    const remaining = counts.get(value) ?? 0;
    if (remaining === 0) return false;
    counts.set(value, remaining - 1);
  }
  return true;
}

/**
 * Other items may legitimately move past a disabled item in one drag/drop step.
 * If removing a single enabled item makes `prev` and `curr` match, that enabled
 * item moved; otherwise a disabled item itself moved (or multiple items scrambled).
 */
function explainedByEnabledMove(
  prev: readonly string[],
  curr: readonly string[],
  disabledValues: readonly string[],
): boolean {
  if (arrayEqual(prev, curr) || prev.length !== curr.length) return true;
  const disabled = new Set(disabledValues);
  for (const candidate of prev) {
    if (disabled.has(candidate)) continue;
    const prevWithout = prev.filter((value) => value !== candidate);
    const currWithout = curr.filter((value) => value !== candidate);
    if (arrayEqual(prevWithout, currWithout)) return true;
  }
  return false;
}

export const sortableOrderIsPermutation = now(() => {
  const initial = listSnapshots.current.map((list) => ({
    key: multisetKey(list.values),
    values: list.values,
    allowsRemoval: list.allowsRemoval,
  }));

  return always(() => {
    const current = listSnapshots.current;
    // Skip comparison when the number of lists changes (e.g. reload or navigation).
    if (current.length !== initial.length) return true;
    return current.every((list, index) => {
      const expected = initial[index];
      if (!expected) return false;
      return expected.allowsRemoval
        ? isSubMultiset(list.values, expected.values)
        : multisetKey(list.values) === expected.key;
    });
  });
});

const disabledState = extract((state) => {
  const doc = state.document;
  const draggingDisabledItem =
    doc.querySelector(
      '[data-scope="sortable-list"][data-part="item"][data-disabled][data-dragging]',
    ) !== null ||
    doc.querySelector(
      '[data-scope="sortable-list"][data-part="item"][data-disabled] [data-dragging]',
    ) !== null;

  const draggingDisabledRoot =
    doc.querySelector(
      '[data-scope="sortable-list"][data-part="root"][data-disabled][data-dragging]',
    ) !== null;

  const active = doc.activeElement;
  const disabledHandleFocused =
    active !== null &&
    active.matches('[data-scope="sortable-list"][data-part="item-handle"][data-disabled]');

  return {
    draggingDisabledItem,
    draggingDisabledRoot,
    disabledHandleFocused,
  };
});

export const disabledSortableItemsNeverMove = always(() => {
  if (disabledState.current.draggingDisabledItem || disabledState.current.draggingDisabledRoot) {
    return false;
  }
  const prev = listSnapshots.current;
  return next(() => {
    const action = lastAction.current;
    if (action === "Reload" || action === "Back" || action === "Forward") return true;
    const curr = listSnapshots.current;
    if (curr.length !== prev.length) return true;
    return curr.every((list, index) => {
      const before = prev[index];
      if (!before) return true;
      if (before.disabled || list.disabled) {
        return arrayEqual(before.values, list.values);
      }
      if (before.disabledValues.length === 0) return true;
      return explainedByEnabledMove(before.values, list.values, before.disabledValues);
    });
  });
});

export const disabledSortableHandlesNeverFocus = always(
  () => !disabledState.current.disabledHandleFocused,
);

const SORTABLE_KEY_CODES = [
  9, // Tab
  13, // Enter
  27, // Escape
  32, // Space
  35, // End
  36, // Home
  37, // ArrowLeft
  38, // ArrowUp
  39, // ArrowRight
  40, // ArrowDown
] as const;

export const keyboard = actions((): ActionTemplate[] =>
  SORTABLE_KEY_CODES.map((code) => ({ PressKey: { code } })),
);

type DragCandidate = {
  from: { x: number; y: number };
  to: { x: number; y: number };
};

const dragCandidates = extract((state): DragCandidate[] => {
  const { document: doc, window: win } = state;
  const width = win.innerWidth;
  const height = win.innerHeight;
  const inViewport = (x: number, y: number) => x >= 1 && x < width - 1 && y >= 1 && y < height - 1;

  const candidates: DragCandidate[] = [];
  for (const root of doc.querySelectorAll(ROOT_SELECTOR)) {
    const items = [...root.querySelectorAll(ITEM_SELECTOR)];
    if (items.length < 2) continue;

    const centers = items.map((item) => {
      const rect = item.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return {
        item,
        cx,
        cy,
        visible: rect.width > 0 && rect.height > 0 && inViewport(cx, cy),
      };
    });

    for (let i = 0; i < centers.length; i++) {
      const source = centers[i];
      if (!source) continue;
      const grip = source.item.querySelector('[data-part="item-handle"]') ?? source.item;
      const rect = grip.getBoundingClientRect();
      const fx = rect.left + rect.width / 2;
      const fy = rect.top + rect.height / 2;
      if (rect.width <= 0 || rect.height <= 0 || !inViewport(fx, fy)) continue;
      const topEl = doc.elementFromPoint(fx, fy);
      if (!topEl || !source.item.contains(topEl)) continue;

      for (let j = 0; j < centers.length; j++) {
        if (i === j) continue;
        const target = centers[j];
        if (!target || !target.visible) continue;
        candidates.push({
          from: { x: fx, y: fy },
          to: { x: target.cx, y: target.cy },
        });
      }
    }
  }
  return candidates;
});

type ScrollTarget = {
  origin: { x: number; y: number };
  deltaY: number;
};

const offscreenListScrolls = extract((state): ScrollTarget[] => {
  const { document: doc, window: win } = state;
  const targetY = win.innerHeight * 0.35;
  const origin = { x: Math.max(1, win.innerWidth - 24), y: win.innerHeight / 2 };
  const targets: ScrollTarget[] = [];

  for (const root of doc.querySelectorAll(ROOT_SELECTOR)) {
    const rect = root.getBoundingClientRect();
    if (rect.height <= 0) continue;
    if (rect.top >= 64 && rect.bottom <= win.innerHeight) continue;
    const deltaY = Math.round(rect.top - targetY);
    if (Math.abs(deltaY) >= 40) {
      targets.push({ origin, deltaY });
    }
  }
  return targets;
});

const dragAction = actions((): ActionTemplate[] =>
  dragCandidates.current.map(({ from, to }) => ({
    MouseDrag: {
      from,
      to,
      steps: [3, 8],
      delayMillis: [5, 15],
    },
  })),
);

const scrollToListAction = actions((): ActionTemplate[] =>
  offscreenListScrolls.current.map(({ origin, deltaY }) =>
    deltaY > 0
      ? { ScrollDown: { origin, distance: deltaY } }
      : { ScrollUp: { origin, distance: -deltaY } },
  ),
);

export const pointerDrag = weighted([
  [4, dragAction],
  [1, scrollToListAction],
]);
