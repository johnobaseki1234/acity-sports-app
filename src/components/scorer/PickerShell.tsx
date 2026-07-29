"use client";

/**
 * The one modal shell every scorer decision uses.
 *
 * The console previously drew each decision differently — the assist picker was
 * a centred card, the football shot funnel was a bottom sheet, and the
 * basketball make/miss step was an inline panel that pushed the HUD down the
 * page. A scorer tracking a fast break had to re-find the controls each time.
 * This is the assist picker's design, extracted so every step looks and sits
 * in the same place.
 */

type Props = {
  title: string;
  /** Right-aligned keyboard hint in the header (desktop only). */
  hint?: string;
  /** Rendered between the header and the options — e.g. a typed jersey echo. */
  banner?: React.ReactNode;
  children: React.ReactNode;
  onCancel: () => void;
  cancelLabel?: string;
};

export function PickerShell({ title, hint, banner, children, onCancel, cancelLabel = "Cancel" }: Props) {
  return (
    <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4">
      <div className="bg-gray-900 rounded-3xl w-full max-w-md p-6 border border-gray-800">
        <div className="flex items-center justify-between gap-3 mb-6">
          <h2 className="text-xl font-bold text-white">{title}</h2>
          {hint && <span className="text-xs text-gray-500 hidden sm:block shrink-0">{hint}</span>}
        </div>
        {banner}
        <div className="space-y-2 max-h-[400px] overflow-y-auto">{children}</div>
        <button
          onClick={onCancel}
          className="w-full mt-5 bg-fenrix-crimson hover:bg-fenrix-crimson/90 text-white font-bold rounded-xl py-3"
        >
          {cancelLabel}
        </button>
      </div>
    </div>
  );
}

/** A full-width option row inside a PickerShell. */
export function PickerOption({
  onClick,
  children,
  tone = "neutral",
}: {
  onClick: () => void;
  children: React.ReactNode;
  tone?: "neutral" | "make" | "miss";
}) {
  const skin =
    tone === "make"
      ? "bg-fenrix-volt/15 text-fenrix-volt border border-fenrix-volt/40 hover:bg-fenrix-volt/25"
      : tone === "miss"
        ? "bg-fenrix-crimson/15 text-fenrix-crimson border border-fenrix-crimson/40 hover:bg-fenrix-crimson/25"
        : "bg-gray-800 text-white hover:bg-gray-700";

  return (
    <button onClick={onClick} className={`w-full p-4 rounded-xl text-left font-semibold ${skin}`}>
      {children}
    </button>
  );
}
