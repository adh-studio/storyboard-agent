import type { Category } from "../core/brief";

/**
 * Hand-written copy used by the deterministic planner. Short lines on
 * purpose: on-screen text in a teaser has to be read in two seconds.
 * `{name}` and `{noun}` are replaced at planning time.
 */

export interface CopySet {
  name: string;
  hue: number;
  hooks: string[];
  features: { headline: string; subline: string }[];
  stat: { value: number; prefix?: string; suffix?: string; headline: string };
  list: { headline: string; items: [string, string, string] };
  cta: { headline: string; subline: string };
  /** Rows shown in the phone mockup. */
  rows: [string, string, string];
}

export const COPY: Record<Category, CopySet> = {
  coffee: {
    name: "Brewly",
    hue: 24,
    hooks: ["Your morning, sorted.", "Coffee, minus the queue.", "Good mornings start here."],
    features: [
      { headline: "Order ahead. Skip the line.", subline: "Your usual is ready when you walk in." },
      { headline: "Your usual, one tap away.", subline: "Saved orders, custom milk, extra shot." },
      { headline: "Every tenth cup is on us.", subline: "Stamps fill up on their own." },
    ],
    stat: { value: 90, suffix: "s", headline: "from tap to cup" },
    list: { headline: "Made for regulars", items: ["Order ahead", "Earn free cups", "Find a café nearby"] },
    cta: { headline: "Get {name}", subline: "Free on iOS and Android" },
    rows: ["Oat flat white", "Cinnamon bun", "Cold brew, large"],
  },
  fitness: {
    name: "Pulse",
    hue: 4,
    hooks: ["Stop guessing. Start training.", "Train like you mean it.", "Your next PR starts today."],
    features: [
      { headline: "Plans that adapt to you.", subline: "Every session adjusts to how you recover." },
      { headline: "Real coaching, in your pocket.", subline: "Form tips and pacing, live." },
      { headline: "See every gain.", subline: "Strength, pace and streaks in one view." },
    ],
    stat: { value: 3, suffix: "x", headline: "more consistent training" },
    list: { headline: "Every session counts", items: ["Adaptive plans", "Live pacing", "Weekly insights"] },
    cta: { headline: "Start with {name}", subline: "First month free" },
    rows: ["Tempo run, 6 km", "Upper body, 40 min", "Mobility, 15 min"],
  },
  finance: {
    name: "Ledger",
    hue: 160,
    hooks: ["Money, made calm.", "Know where it all goes.", "Clarity for every euro."],
    features: [
      { headline: "Every account, one view.", subline: "Balances and bills, synced in real time." },
      { headline: "Budgets that set themselves.", subline: "Smart limits based on how you spend." },
      { headline: "Save without thinking.", subline: "Round-ups move spare change to savings." },
    ],
    stat: { value: 312, prefix: "€", headline: "saved in the first month" },
    list: { headline: "Built for peace of mind", items: ["Bank-grade security", "Smart budgets", "Instant alerts"] },
    cta: { headline: "Try {name} free", subline: "Set up in under two minutes" },
    rows: ["Groceries  -42.10", "Salary  +2,450.00", "Savings  +120.00"],
  },
  travel: {
    name: "Wander",
    hue: 200,
    hooks: ["Go further, plan less.", "The world, one tap away.", "Trips that plan themselves."],
    features: [
      { headline: "Your whole trip, one place.", subline: "Flights, stays and plans, always offline." },
      { headline: "Hidden gems, nearby.", subline: "Picks from locals, not ads." },
      { headline: "Changes? Handled.", subline: "Delays and gate moves, sent the second they happen." },
    ],
    stat: { value: 140, suffix: "+", headline: "countries covered" },
    list: { headline: "Pack light", items: ["Offline maps", "Live flight alerts", "Local picks"] },
    cta: { headline: "Plan with {name}", subline: "Your next trip starts here" },
    rows: ["Lisbon, 3 nights", "Flight TP 1043", "Sunset tram tour"],
  },
  food: {
    name: "Forkful",
    hue: 12,
    hooks: ["Dinner, figured out.", "Fresh, fast, yours.", "Cook something great tonight."],
    features: [
      { headline: "Recipes in 20 minutes.", subline: "Real food, real fast, zero stress." },
      { headline: "Shop it in one tap.", subline: "Ingredients land in your basket." },
      { headline: "Taste the season.", subline: "New menus every single week." },
    ],
    stat: { value: 20, suffix: " min", headline: "average cooking time" },
    list: { headline: "Tonight's menu", items: ["Pick a recipe", "Get the box", "Cook and enjoy"] },
    cta: { headline: "Order {name}", subline: "First box half price" },
    rows: ["Lemon orzo", "Crispy tofu bowl", "Berry crumble"],
  },
  music: {
    name: "Loopwave",
    hue: 285,
    hooks: ["Feel every beat.", "Your sound. Amplified.", "Turn it all the way up."],
    features: [
      { headline: "Mixes that know your mood.", subline: "Fresh picks every morning." },
      { headline: "Lossless, everywhere.", subline: "Studio quality on any device." },
      { headline: "Live, from the front row.", subline: "Exclusive sets every week." },
    ],
    stat: { value: 80, suffix: "M", headline: "tracks, zero ads" },
    list: { headline: "Made for listeners", items: ["Daily mixes", "Lossless audio", "Live sessions"] },
    cta: { headline: "Listen on {name}", subline: "Free for 30 days" },
    rows: ["Night Drive Mix", "Deep Focus", "Live: Sunset Set"],
  },
  productivity: {
    name: "Flowdesk",
    hue: 232,
    hooks: ["Work, without the noise.", "Ship more. Meet less.", "Your team, in flow."],
    features: [
      { headline: "Every project, one board.", subline: "Tasks, docs and updates side by side." },
      { headline: "Automate the busywork.", subline: "Rules that run while you focus." },
      { headline: "Know what's next.", subline: "A daily plan built from your priorities." },
    ],
    stat: { value: 6, suffix: "h", headline: "saved per person, every week" },
    list: { headline: "Built for focus", items: ["Shared boards", "Smart automations", "Daily plans"] },
    cta: { headline: "Try {name} today", subline: "Free for teams up to 10" },
    rows: ["Launch checklist", "Design review, 2pm", "Q3 roadmap"],
  },
  learning: {
    name: "Wordwise",
    hue: 48,
    hooks: ["Learn it for real.", "Ten minutes a day.", "Speak with confidence."],
    features: [
      { headline: "Lessons that fit your day.", subline: "Short sessions that actually stick." },
      { headline: "Practice out loud.", subline: "Instant feedback on every sentence." },
      { headline: "Track your streak.", subline: "Small wins, every single day." },
    ],
    stat: { value: 10, suffix: " min", headline: "a day is all it takes" },
    list: { headline: "How it works", items: ["Pick a goal", "Practice daily", "Speak sooner"] },
    cta: { headline: "Start with {name}", subline: "Your first week is free" },
    rows: ["Lesson 12: Travel", "Speaking drill", "Review, 5 words"],
  },
  fashion: {
    name: "Threadline",
    hue: 345,
    hooks: ["Wear the moment.", "Made to be noticed.", "Style, edited."],
    features: [
      { headline: "Pieces that last.", subline: "Responsibly made, built for years." },
      { headline: "Your fit, every time.", subline: "Sizing matched to how you like it." },
      { headline: "New drops, first.", subline: "Members shop the edit early." },
    ],
    stat: { value: 30, suffix: " days", headline: "free returns" },
    list: { headline: "The new edit", items: ["Limited drops", "Perfect fit", "Free returns"] },
    cta: { headline: "Shop {name}", subline: "New collection out now" },
    rows: ["Linen overshirt", "Wide-leg trousers", "Canvas tote"],
  },
  wellness: {
    name: "Stillwater",
    hue: 170,
    hooks: ["Breathe. Then begin.", "A calmer mind, daily.", "Make room to rest."],
    features: [
      { headline: "Calm in five minutes.", subline: "Guided sessions for busy days." },
      { headline: "Sleep that restores.", subline: "Soundscapes and wind-down routines." },
      { headline: "Notice how you feel.", subline: "Gentle check-ins that build insight." },
    ],
    stat: { value: 87, suffix: "%", headline: "sleep better within two weeks" },
    list: { headline: "Your daily reset", items: ["Breathe", "Unwind", "Sleep deeply"] },
    cta: { headline: "Find calm with {name}", subline: "Try it free for 14 days" },
    rows: ["Morning breath, 5 min", "Body scan", "Rain on leaves"],
  },
  generic: {
    name: "Nova",
    hue: 250,
    hooks: ["Meet something better.", "Built for what's next.", "The simpler way."],
    features: [
      { headline: "Everything in one place.", subline: "Less switching, more doing." },
      { headline: "Fast by default.", subline: "Designed to get out of your way." },
      { headline: "Made with care.", subline: "Every detail considered." },
    ],
    stat: { value: 10, suffix: "k+", headline: "happy customers" },
    list: { headline: "Why people switch", items: ["Simple setup", "Fast everywhere", "Real support"] },
    cta: { headline: "Discover {name}", subline: "Available today" },
    rows: ["Getting started", "Your dashboard", "Settings"],
  },
};
