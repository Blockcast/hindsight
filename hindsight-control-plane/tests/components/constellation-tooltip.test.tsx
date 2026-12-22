// @vitest-environment jsdom
/**
 * The graph hover tooltip is built from retained (user / LLM supplied) content.
 * Markup in any of it must show up as text, never become elements. It is also
 * styled by string-building, so bad CSS is dropped without an error.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { Constellation } from "@/components/constellation";

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

const frames: FrameRequestCallback[] = [];

beforeEach(() => {
  // jsdom has no canvas: every drawing call is a no-op, text measures as 1px per char.
  const ctx = new Proxy(
    {},
    {
      get: (_target, prop) =>
        prop === "measureText"
          ? (text: string) => ({ width: text.length })
          : () => ({ addColorStop: () => {} }),
      set: () => true,
    }
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
});

afterEach(() => {
  cleanup();
  frames.length = 0;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const evil = (field: string) => `<img src=x onerror="alert('${field}')">`;

function hoverFirstNode(container: HTMLElement) {
  const canvas = container.querySelector("canvas")!;
  // jsdom lays everything out at 0x0, so the node sits under the pointer at (0, 0).
  const hover = () =>
    canvas.dispatchEvent(new MouseEvent("mousemove", { clientX: 0, clientY: 0, bubbles: true }));

  act(() => {
    hover();
    frames.shift()!(0); // one frame runs the hit test
    hover();
  });
}

describe("Constellation tooltip", () => {
  it("renders markup in node data as text", () => {
    const shown = ["fact_type", "text", "context", "entity", "tag", "id"].map(evil);
    const [factType, text, context, entity, tag, id] = shown;
    const { container } = render(
      <Constellation
        data={{
          nodes: [
            {
              id,
              metadata: {
                fact_type: factType,
                text,
                context,
                entities: entity,
                entity_names: [entity],
                tags: [tag],
                occurred_start: "<img src=x>",
                occurred_end: "<img src=y>",
                mentioned_at: "<img src=z>",
                proof_count: 2,
                document_id: "<img src=d>",
              },
            },
          ],
          links: [],
        }}
      />
    );
    hoverFirstNode(container);

    for (const value of shown) expect(container.textContent).toContain(value);
    for (const value of ["<img src=x>", "<img src=y>", "<img src=z>", "<img src=d>"]) {
      expect(container.textContent).toContain(value);
    }
    expect(container.querySelector("img")).toBeNull();
  });

  it.each([
    ["heat (rgb)", {}],
    ["cluster (hex)", { clusterKeyFn: () => "a", clusterColorFn: () => "#ff8800" }],
  ])("tints the type badge and tag chips in %s mode", (_mode, props) => {
    const { container } = render(
      <Constellation
        data={{ nodes: [{ id: "n", metadata: { fact_type: "world", tags: ["t"] } }], links: [] }}
        {...props}
      />
    );
    hoverFirstNode(container);

    const spans = [...container.querySelectorAll("span")];
    for (const label of ["world", "#t"]) {
      const chip = spans.find((span) => span.textContent === label)!;
      // jsdom blanks `background` when `border-radius` follows it, so parse the value alone.
      const probe = document.createElement("span");
      probe.style.background = /background:([^;]+)/.exec(chip.getAttribute("style")!)![1];
      expect(probe.style.background).not.toBe("");
    }
  });
});
