---

# Teaching Agent with HTML Output — Implementation Spec

## Concept

Build a teaching agent whose responses are **model-authored HTML rendered live in the browser**, instead of Markdown. The premise (from Anthropic's "unreasonable effectiveness of HTML" blog) is that HTML lets the model communicate far more richly than Markdown — tables, SVG diagrams, color-coded structure, and interactive widgets — which is especially valuable for teaching, where showing beats telling.

The model writes **free-flowing HTML** (not a restricted component vocabulary). It themes its output by using a **token-backed class vocabulary** we expose to it, so output matches our app's design system.

## The core architecture decision: time-based two-phase rendering

A single lesson is rendered in two phases, switching on stream completion. This is the key idea — it resolves the otherwise-conflicting requirements of smooth streaming, working interactivity, and safety.

**Phase 1 — while streaming (inline):** As tokens arrive, render the accumulating HTML inline via `dangerouslySetInnerHTML`. Streaming this way is smooth (React patches one stable DOM node; no flicker). Any `<script>` the model emits is inert during this phase because HTML inserted via `innerHTML` does not execute scripts — which is fine, since there's nothing to interact with yet. **Sanitize with DOMPurify on every tick** during this phase, because the content is live in our origin and a half-streamed `onerror` could otherwise fire before completion.

**Phase 2 — on completion (iframe):** When the stream finishes, swap the *same* lesson into a **sandboxed iframe** (`sandbox="allow-scripts"`, via `srcdoc`). Now scripts execute safely — buttons work, state changes — but contained: the sandbox blocks access to our origin's cookies, storage, and APIs. This is one reparse (a single settle, not per-token flicker).

Net user experience: text streams in live → brief settle → working interactive widget.

### Why this specific design (constraints that forced it)

- `innerHTML` **cannot execute scripts**, so inline rendering alone can never produce working interactivity — the buttons would be dead. This is a browser rule, not a config option.
- Forcing inline scripts to run (via `createElement('script')` / `eval`) **reintroduces XSS** — model scripts running in our origin can exfiltrate cookies/session and hit our authenticated APIs.
- An iframe is the only safe place to run arbitrary model-authored scripts, but it **can't stream** smoothly (`srcdoc` reparses the whole doc on every update → flicker + scroll reset).
- Therefore: stream inline (no live scripts needed yet) → switch to sandboxed iframe at the end (scripts run, safely). The two requirements are separated in **time**, not traded off.
- Interactive content has nothing meaningful to stream anyway — a half-written event handler does nothing — so losing streaming in Phase 2 costs nothing real.

## Theming

- Expose our **token-backed class vocabulary** (e.g. `bg-surface`, `bg-accent`, `text-fg`, `text-muted`, `border-default`, `rounded-card`, `p-card` — substitute the real ones) in the system prompt. The model uses these for all color/spacing/radius; it never picks hex values.
- Forbid the `style` attribute for color/background, and forbid raw hex — push all visual styling through the class vocabulary so theming stays centralized in our Tailwind/theme config.
- The class list is a **shared source of truth** between the system prompt and the Tailwind config. If it drifts, lessons render unstyled. Keep them in sync.
- **Theme continuity across the phase swap:** Phase 1 is themed by the app's CSS (the classes); Phase 2's iframe is themed by an injected `<style>` block. Drive both from the **same token values** so the lesson doesn't visually shift at the handoff.

## Security model

- **Phase 1:** DOMPurify sanitizes every render. Scripts are inert (innerHTML rule) AND stripped (DOMPurify) — covered twice.
- **Phase 2:** Sandboxed iframe with `sandbox="allow-scripts"`. Scripts run but are walled off from our origin.
- **Critical:** use `allow-scripts` **without** `allow-same-origin`. Combining them defeats the sandbox.
- At **no point** do model-authored scripts execute in our origin.

## Stack

- Next.js (App Router)
- Vercel AI SDK (`ai` + `@ai-sdk/anthropic`, `@ai-sdk/react`'s `useChat`) — **verify against current AI SDK docs before building; the API changes between versions.**
- Model: `claude-sonnet-4-6` (or current).
- `dompurify` (client-side). If we later server-render or persist sanitized HTML, switch to `isomorphic-dompurify`.

## Components to build

### 1. System prompt (`lib/teacher-prompt.ts`)
Instructs: respond with HTML only (no Markdown, no backticks/fences, no commentary outside HTML); teach by showing (tables for comparisons, inline SVG for diagrams/flows, color/layout to encode meaning, vanilla JS in `<script>` for interactivity); use ONLY the provided token-backed classes for all color/spacing/radius; never use hex or inline `style` for color; self-contained only (no external resources/network/imports); assume render width ~700px. Also note that we knowingly allow `<script>` because interactive lessons run in a sandboxed iframe.

### 2. Streaming API route (`app/api/chat/route.ts`)
Standard AI SDK `streamText` with the system prompt, returning a UI message stream response. (Verify exact function names against current SDK.)

### 3. `Lesson` component (per-message renderer)
Takes the raw accumulated text + an `isStreaming` flag.
- Strips ```` ```html ```` fences the model sometimes adds.
- **If streaming:** DOMPurify-sanitize → render inline via `dangerouslySetInnerHTML`. Memoize sanitization on the raw string.
- **If complete:** wrap the HTML in a full doc with an injected theme `<style>` (token values) → render in a sandboxed iframe (`sandbox="allow-scripts"`, `srcDoc`).
- Keep a **fixed container height** across both phases so the swap doesn't jump the layout.

Reference implementation of the two phases:

```tsx
function Lesson({ raw, isStreaming }: { raw: string; isStreaming: boolean }) {
  const html = raw.replace(/^```html\n?/, "").replace(/```$/, "");

  if (isStreaming) {
    const preview = DOMPurify.sanitize(html, { USE_PROFILES: { html: true, svg: true } });
    return <div className="lesson prose" dangerouslySetInnerHTML={{ __html: preview }} />;
  }

  const doc = `<!doctype html><html><head><style>
    :root { --color-accent:${tokens.accent}; --color-fg:${tokens.fg};
            --color-bg:${tokens.bg}; --radius:${tokens.radius}; --font-body:${tokens.fontBody}; }
    body { margin:0; padding:16px; font-family:var(--font-body); color:var(--color-fg); background:var(--color-bg); }
    button { background:var(--color-accent); color:#fff; border:0; border-radius:var(--radius); padding:8px 14px; cursor:pointer; }
  </style></head><body>${html}</body></html>`;

  return (
    <iframe
      sandbox="allow-scripts"
      srcDoc={doc}
      className="w-full rounded-card border border-default"
      style={{ height: 520 }}
      title="interactive lesson"
    />
  );
}
```

### 4. Chat parent (`app/page.tsx`)
Uses `useChat`. Maps messages; joins each message's text parts into a string. Renders user messages plainly. For assistant messages, renders `<Lesson>`, passing `isStreaming` true **only for the last assistant message while `status === 'streaming'`** — earlier assistant messages are already complete and render in iframe mode.

## Known rough edges (acceptable for v1; don't over-engineer)

- **Malformed mid-stream HTML:** browsers auto-close partial tags, so streaming `<table>` etc. renders acceptably. Optional later improvement: buffer the incomplete trailing element and render only up to the last complete top-level node. Ship without it first.
- **Visible phase swap:** one flash at the inline→iframe handoff. Mitigate with matched styling + fixed container height. Acceptable as a "lesson finished" beat.
- **Per-tick sanitization cost:** fine for normal lesson sizes; debounce (~50ms) only if profiling shows a problem on long lessons.
- **Model occasionally ignores the class vocabulary** (stray inline color): a prompt instruction only *encourages* on-theme output, unlike a fixed renderer which *guarantees* it. Consider a sanitize/lint pass that also drops stray inline color declarations if it becomes a problem.

## Explicitly accepted tradeoffs

- Free-flowing HTML gives expressiveness + flexibility but only *encourages* (doesn't guarantee) on-theme output — accepted in exchange for not being restricted to a fixed component set.
- Interactivity requires the completion→iframe swap; it cannot stream — accepted because interactive content has nothing useful to stream pre-completion.
