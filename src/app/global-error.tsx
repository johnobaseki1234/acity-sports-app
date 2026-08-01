"use client";

import { useEffect } from "react";

/**
 * Last-resort boundary for errors thrown in the root layout itself. Unlike
 * `error.tsx`, this replaces the entire document, so it must ship its own
 * <html>/<body> and cannot rely on globals.css being applied — hence the
 * inline Charter colours.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Root layout error:", error);
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0D0E10",
          color: "#fafafa",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ textAlign: "center", padding: "2rem", maxWidth: 420 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: "9999px",
              margin: "0 auto 1.25rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: "rgba(229,9,20,0.12)",
              color: "#E50914",
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            !
          </div>
          <h2 style={{ fontSize: 24, fontWeight: 800, margin: "0 0 0.5rem" }}>
            Something went wrong
          </h2>
          <p style={{ color: "#a1a1aa", fontSize: 14, margin: "0 0 1.5rem" }}>
            Fenrix hit an unexpected problem. Reloading usually fixes it.
          </p>
          <button
            onClick={() => reset()}
            style={{
              background: "#CCFF00",
              color: "#000",
              border: "none",
              padding: "0 1.25rem",
              height: 48,
              borderRadius: 16,
              fontWeight: 600,
              fontSize: 15,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
