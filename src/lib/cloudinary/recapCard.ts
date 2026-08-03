const CLOUD_NAME = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!;

/** Publicly reachable brand mark Cloudinary fetches as the recap card's
 *  base layer (delivery type "fetch" — no pre-upload needed). */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://fenrix-sports.vercel.app";
const BACKGROUND_URL = `${SITE_URL}/fenrix-shattered-emblem.png`;

/**
 * Cloudinary text overlays reserve `,` `/` and a handful of other characters
 * as parameter separators, so raw text needs escaping before it's safe to
 * drop into a transformation string — encoding alone isn't enough since `,`
 * and `/` survive encodeURIComponent's default safe set unless force-escaped.
 */
function encodeOverlayText(text: string): string {
  return encodeURIComponent(text).replace(/,/g, "%2C").replace(/\//g, "%2F");
}

function textLayer(text: string, opts: { size: number; color: string; y: number; bold?: boolean }): string {
  const font = `Arial_${opts.size}${opts.bold ? "_bold" : ""}`;
  return `l_text:${font}:${encodeOverlayText(text)},co_rgb:${opts.color},g_center,y_${opts.y}/fl_layer_apply`;
}

export type RecapCardInput = {
  homeTeamName: string;
  awayTeamName: string;
  homeScore: number;
  awayScore: number;
  sportName: string;
  topScorerLine?: string | null;
};

/** Builds a Fenrix-branded 1080x1080 recap card as a pure Cloudinary URL
 *  transform — no canvas, no server-side rendering. Cloudinary fetches the
 *  brand emblem, pads it onto a charcoal canvas, then layers the result
 *  text on top. */
export function buildRecapCardUrl(input: RecapCardInput): string {
  const scoreLine = `${input.homeTeamName} ${input.homeScore} - ${input.awayScore} ${input.awayTeamName}`;
  const subLine = `${input.sportName} · Full-Time`;

  const layers = [
    "w_1080,h_1080,c_pad,b_rgb:0D0E10",
    textLayer(scoreLine, { size: 60, color: "FFFFFF", y: -80, bold: true }),
    textLayer(subLine, { size: 34, color: "CCFF00", y: -10, bold: true }),
    ...(input.topScorerLine ? [textLayer(input.topScorerLine, { size: 26, color: "FFFFFF", y: 380 })] : []),
    "q_auto,f_auto",
  ];

  return `https://res.cloudinary.com/${CLOUD_NAME}/image/fetch/${layers.join("/")}/${BACKGROUND_URL}`;
}
