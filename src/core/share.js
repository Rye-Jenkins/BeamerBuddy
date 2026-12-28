// Plans that come from somewhere else (a link or a file): what a link leaves out, and cleaning text that isn't ours. Pure.

const BAD_KEYS = ['__proto__', 'constructor', 'prototype'];
/* names in a plan are drawn into the page: swap the characters that could make markup for look-alikes, and drop
   anything that would run as a link */
const cleanText = (t) =>
  /^\s*(javascript|data|vbscript):/i.test(t)
    ? ''
    : t.replace(/</g, '‹').replace(/>/g, '›').replace(/"/g, '”').replace(/`/g, '’');

/** A copy of any JSON value with every piece of text (and every key) made safe to show. */
export function cleanValue(v) {
  if (typeof v === 'string') return cleanText(v);
  if (Array.isArray(v)) return v.map(cleanValue);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k]) => !BAD_KEYS.includes(k))
        .map(([k, x]) => [cleanText(k), cleanValue(x)]),
    );
  return v;
}

/** The plan in some text from outside, cleaned; null when it isn't one. */
export function readPlan(text) {
  let o;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (!o || !Array.isArray(o.projectors) || !Array.isArray(o.screens)) return null;
  const { options, ...rest } = o,
    plan = cleanValue(rest);
  /* option pictures are data: images, which cleaning would drop: keep only ones that are plainly images */
  if (Array.isArray(options))
    plan.options = options.map((x) => ({
      ...cleanValue(x),
      thumb: /^data:image\/jpeg;base64,[A-Za-z0-9+/=]*$/.test(x && x.thumb) ? x.thumb : '',
    }));
  return plan;
}

/** What goes into a link: the plan as a viewer needs it. Costs, notes, saved options, artwork and unused equipment stay out. */
export function sharedPlan(S) {
  const { options, proposal, wizard, sel, activeOpt, lib, ...o } = JSON.parse(JSON.stringify(S));
  for (const x of [...o.projectors, ...o.screens]) {
    delete x.cost;
    delete x.img;
  }
  const used = (list, k) => ((lib && lib[list]) || []).filter((e) => o.projectors.some((p) => p[k] === e.id));
  o.lib = { projectors: used('projectors', 'model'), lenses: used('lenses', 'lens') };
  return o;
}
