"use client";

import DOMPurify from "dompurify";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

type LessonProps = {
  raw: string;
  isStreaming: boolean;
};

type FrameAssets = {
  css: string;
  htmlClassName: string;
  origin: string;
};

const stripHtmlFences = (raw: string) =>
  raw
    .replace(/^\s*```(?:html)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

const escapeAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const emptyFrameAssets: FrameAssets = {
  css: "",
  htmlClassName: "",
  origin: "",
};

let cachedFrameAssets = emptyFrameAssets;

const getAppCss = () =>
  Array.from(document.styleSheets)
    .map((sheet) => {
      try {
        return Array.from(sheet.cssRules)
          .map((rule) => rule.cssText)
          .join("\n");
      } catch {
        return "";
      }
    })
    .filter(Boolean)
    .join("\n");

const readFrameAssets = (): FrameAssets => {
  if (typeof document === "undefined") {
    return emptyFrameAssets;
  }

  return {
    css: getAppCss(),
    htmlClassName: document.documentElement.className,
    origin: window.location.origin,
  };
};

const subscribeToFrameAssets = (onStoreChange: () => void) => {
  queueMicrotask(() => {
    cachedFrameAssets = readFrameAssets();
    onStoreChange();
  });

  return () => {};
};

const getFrameAssets = () => cachedFrameAssets;

const buildLessonDocument = (
  html: string,
  frameId: string,
  { css, htmlClassName, origin }: FrameAssets
) => {
  const assetOrigin = origin ? ` ${origin}` : "";
  const resizeScript = `
<script>
(() => {
  const frameId = ${JSON.stringify(frameId)};
  const sendHeight = () => {
    const body = document.body;
    const root = document.documentElement;
    const height = Math.max(
      body.scrollHeight,
      body.offsetHeight,
      root.clientHeight,
      root.scrollHeight,
      root.offsetHeight
    );

    parent.postMessage({ type: "lesson-resize", frameId, height }, "*");
  };

  window.addEventListener("load", sendHeight);
  new ResizeObserver(sendHeight).observe(document.body);
  new MutationObserver(sendHeight).observe(document.body, {
    attributes: true,
    childList: true,
    characterData: true,
    subtree: true,
  });
  sendHeight();
  setTimeout(sendHeight, 50);
})();
</script>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:${assetOrigin}; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'" />
  <style>${css}</style>
</head>
<body class="${escapeAttribute(
    `${htmlClassName} lesson-content bg-background text-foreground`
  )}">${html}${resizeScript}</body>
</html>`;
};

export function Lesson({ raw, isStreaming }: LessonProps) {
  const frameId = useId();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [frameHeight, setFrameHeight] = useState<number>();
  const frameAssets = useSyncExternalStore(
    subscribeToFrameAssets,
    getFrameAssets,
    () => emptyFrameAssets
  );
  const html = useMemo(() => stripHtmlFences(raw), [raw]);
  const preview = useMemo(() => {
    if (!isStreaming || typeof window === "undefined") {
      return "";
    }

    return DOMPurify.sanitize(html, {
      FORBID_ATTR: ["style"],
      USE_PROFILES: { html: true, svg: true, svgFilters: true },
    });
  }, [html, isStreaming]);
  const srcDoc = useMemo(
    () => buildLessonDocument(html, frameId, frameAssets),
    [frameAssets, frameId, html]
  );

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) {
        return;
      }

      if (
        typeof event.data !== "object" ||
        event.data === null ||
        event.data.type !== "lesson-resize" ||
        event.data.frameId !== frameId ||
        typeof event.data.height !== "number"
      ) {
        return;
      }

      setFrameHeight(Math.max(1, Math.ceil(event.data.height)));
    };

    window.addEventListener("message", handleMessage);

    return () => window.removeEventListener("message", handleMessage);
  }, [frameId]);

  if (isStreaming) {
    return (
      <div
        aria-label="Streaming lesson preview"
        className="lesson-content w-full bg-background text-foreground"
        dangerouslySetInnerHTML={{ __html: preview }}
      />
    );
  }

  return (
    <iframe
      className="block w-full border-0 bg-background"
      ref={iframeRef}
      referrerPolicy="no-referrer"
      sandbox="allow-scripts"
      srcDoc={srcDoc}
      style={{ height: frameHeight ?? 360 }}
      title="Interactive lesson"
    />
  );
}
