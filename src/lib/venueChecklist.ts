/**
 * The venue checklist on the unlisted page /venue-requirements-k7q2m9: what a
 * venue needs to offer to host the ALPS Conference, as items a venue ticks and
 * sends to conference@alps.foundation. The page and the API route both read
 * this list, so the email always names the same items the page shows.
 *
 * Source: the venue requests ALPS sent for the 2027 edition (Nov 2026) and the
 * Maison de la Paix feasibility answer of 27 Nov 2026 (2026 timings). The
 * Thursday-afternoon workshops (four rooms for 20–25 people) were added on
 * 14 Dec 2026.
 */

export const VENUE_CHECKLIST_PATH = "/venue-requirements-k7q2m9";

/**
 * Every past edition, newest first, each linking to its own website. Same list
 * as the "Past editions" menu in Navbar.tsx and alps.foundation's
 * src/data/conference-editions.ts; keep the three in step.
 */
export type PastConference = { year: number; title: string; dates: string; venue: string; url: string };

export const PAST_CONFERENCES: PastConference[] = [
  { year: 2026, title: "ALPS Conference VI", dates: "9–10 October 2026", venue: "Kultur & Kongresshaus, Aarau", url: "https://alpsconference.com/" },
  { year: 2025, title: "ALPS Conference V", dates: "24–25 October 2025", venue: "Campus Biotech, Geneva", url: "https://sites.google.com/view/alps-conference-2025" },
  { year: 2024, title: "ALPS Conference IV", dates: "11–12 October 2024", venue: "Kultur & Kongresshaus, Aarau", url: "https://sites.google.com/view/alps-conference-2024" },
  { year: 2023, title: "ALPS Conference III", dates: "27–29 October 2023", venue: "Bâtiment des Forces Motrices, Geneva", url: "https://sites.google.com/view/alps-conference-2023" },
  { year: 2022, title: "ALPS Conference II", dates: "28–30 October 2022", venue: "Bernexpo, Bern", url: "https://sites.google.com/view/alpsconference2022/home" },
  { year: 2021, title: "ALPS Conference I", dates: "29–31 October 2021", venue: "Lausanne", url: "https://sites.google.com/view/pala-psychedelics-congress/home" },
];

export type ChecklistItem = { id: string; label: string; detail?: string; deciding?: boolean };
export type ChecklistGroup = { id: string; title: string; items: ChecklistItem[] };

export const CHECKLIST: ChecklistGroup[] = [
  {
    id: "rooms",
    title: "Rooms",
    items: [
      { id: "plenary", label: "Plenary hall for 350–500 people", detail: "Theatre style, with a stage" },
      { id: "parallel", label: "Parallel room for 75–150 people", detail: "Sessions alongside the plenary" },
      { id: "workshops", label: "Four workshop rooms for 20–25 people each", detail: "On the Thursday, 14:00–17:00, all four at the same time, with movable chairs and no tables" },
      { id: "foyer", label: "Foyer of about 450 m²", detail: "10–15 exhibitor tables (1.5 × 0.7 m), posters, breaks, meals and the Saturday apéro, with about 40 standing tables" },
      { id: "side", label: "Side-activities room of about 100 m²", detail: "About 35 people, for music and meditation" },
      { id: "backstage", label: "Speakers' backstage", detail: "About 15 people" },
      { id: "teamroom", label: "Team and volunteer room", detail: "About 25 people, with a quiet corner" },
      { id: "quietroom", label: "Quiet room for podcast interviews" },
    ],
  },
  {
    id: "technical",
    title: "Technical",
    items: [
      { id: "av", label: "Projection and sound in the plenary hall", detail: "With a presentation clicker" },
      { id: "lectern", label: "A lectern with a microphone" },
      { id: "mics", label: "7 wireless microphones", detail: "5 headsets and 2 handheld" },
      { id: "panel", label: "A sofa or armchairs on stage", detail: "For a panel each day" },
      { id: "video", label: "Set-up for our own videographer", detail: "A camera position in the hall, power, and an audio feed from your sound desk" },
      { id: "parallelav", label: "Projection and sound in the parallel room" },
      { id: "workshopkit", label: "A projector and screen in each workshop room", detail: "And a flipchart or whiteboard" },
      { id: "power", label: "Power at the exhibitor tables" },
      { id: "wifi", label: "Free wifi for visitors" },
      { id: "technician", label: "A technician during programme hours", detail: "On both conference days and for the Thursday technical check" },
    ],
  },
  {
    id: "catering",
    title: "Catering",
    items: [
      { id: "caterer", label: "An external caterer of our choice may work at the venue", detail: "Vegan, simple. A list of several referenced caterers is fine; a single exclusive caterer is not", deciding: true },
      { id: "kitchen", label: "A kitchen or office the caterer can use" },
      { id: "drinks", label: "Our caterer may serve the drinks", detail: "Rather than drinks going through a venue bar" },
      { id: "alcohol", label: "Alcohol may be served", detail: "At the standing dinner and the apéro" },
    ],
  },
  {
    id: "timing",
    title: "Timing and access",
    items: [
      { id: "thursday", label: "Access on the Thursday from about 13:00", detail: "For the workshops and our set-up for the conference" },
      { id: "hours", label: "Opening hours as in our timetable", detail: "From 07:00 on Friday until 22:15, from 08:00 on Saturday until midnight" },
      { id: "storage", label: "Material stored overnight", detail: "From Saturday evening until a pick-up on Sunday morning" },
      { id: "exclusive", label: "The rooms are ours alone", detail: "No other event in the same spaces, and no loud event next door during the talks" },
      { id: "station", label: "Walking distance from a train station" },
      { id: "parking", label: "About 15 parking spaces" },
    ],
  },
  {
    id: "services",
    title: "Services and terms",
    items: [
      { id: "reception", label: "A reception desk and a wardrobe" },
      { id: "decorate", label: "Permission to decorate", detail: "Plants, a bookshelf" },
      { id: "ticketed", label: "A ticketed public conference is allowed", detail: "All tickets are sold online in advance, none at the door" },
      { id: "nonprofit", label: "A rate for a non-profit foundation" },
      { id: "invoice", label: "Invoicing after the event" },
      { id: "hold", label: "A provisional hold of about ten days, without signing", detail: "While our council decides" },
    ],
  },
];

export const ALL_ITEMS: ChecklistItem[] = CHECKLIST.flatMap((g) => g.items);

export type ContactField = { id: string; label: string; type: "text" | "email" | "tel" | "url" | "textarea"; required?: boolean; max: number; autocomplete?: string; hint?: string };

export const CONTACT_FIELDS: ContactField[] = [
  { id: "venue", label: "Venue", type: "text", required: true, max: 160, autocomplete: "organization" },
  { id: "name", label: "Your name", type: "text", required: true, max: 120, autocomplete: "name" },
  { id: "email", label: "Email", type: "email", required: true, max: 200, autocomplete: "email" },
  { id: "phone", label: "Phone", type: "tel", max: 60, autocomplete: "tel" },
  { id: "link", label: "Link to floor plans or your offer", type: "url", max: 500, hint: "Optional" },
  { id: "dates", label: "Which Thursday–Saturday dates in October could you offer?", type: "text", max: 300 },
  { id: "notes", label: "Notes, alternatives and costs not covered", type: "textarea", max: 4000, hint: "For anything you could not tick, please say what you could offer instead" },
];

/** Crawlers, link previews and scripted clients. They get a plain 404 on the page and the API. */
export const BOT_UA =
  /bot|crawl|spider|slurp|scrap|preview|fetch|facebookexternalhit|embedly|quora|pinterest|whatsapp|telegram|discord|skype|vkshare|w3c_validator|python|curl|wget|httpclient|http-client|okhttp|go-http|java\/|libwww|axios|node-fetch|undici|headless|phantom|lighthouse|gpt|claude|anthropic|perplexity|cohere|ccbot|bytespider|amazonbot|applebot|yandex|baidu|duckduck|semrush|ahrefs|mj12|petal|archive/i;

export function isBot(userAgent: string | null): boolean {
  const ua = (userAgent ?? "").trim();
  return ua.length < 20 || BOT_UA.test(ua);
}

/** Response headers for the page and the API: never indexed, archived, cached or referred. */
export const HIDDEN_HEADERS: Record<string, string> = {
  "X-Robots-Tag": "noindex, nofollow, noarchive, nosnippet, noimageindex",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "private, no-store",
  "X-Frame-Options": "DENY",
};
