"use client";

import { SITE_URL } from "@/lib/siteUrl";
import { useState } from "react";
import Image from "next/image";
import { Share2, X, Copy, Check } from "lucide-react";

/** Post-match "Share" button — opens the auto-generated recap card in a
 *  Fenrix-branded modal with a copy-link action (audit Fix 21). Rendered
 *  only when the match is finished and a recap card has been generated. */
export function RecapShareButton({ recapUrl }: { recapUrl: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    await navigator.clipboard.writeText(recapUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fx-tap inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold uppercase tracking-wider text-fenrix-volt bg-fenrix-volt/10 hover:bg-fenrix-volt/20 transition-colors"
      >
        <Share2 className="h-3.5 w-3.5" /> Share
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="relative w-full max-w-sm bg-fenrix-charcoal border border-white/10 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="absolute top-2 right-2 z-10 grid place-items-center h-8 w-8 rounded-full bg-black/60 text-white"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="relative aspect-square w-full bg-black">
              <Image src={recapUrl.startsWith(SITE_URL + "/recap/") ? recapUrl.slice(SITE_URL.length) : recapUrl} alt="Match recap card" fill sizes="384px" className="object-contain" />
            </div>
            <div className="p-4">
              <button
                type="button"
                onClick={handleCopy}
                className="btn-primary w-full gap-2 justify-center"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Link Copied" : "Copy Link"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
