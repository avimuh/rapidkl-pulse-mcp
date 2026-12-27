// Client for the Rapid KL Pulse v4 app endpoints (undocumented, guest access).
import { z } from "zod";

const BASE = "https://pulse-api.myrapid.com.my";

export interface Point { lat: number; lon: number }
export interface Stop {
  stop_id: string;
  stop_name: string;
  stop_lat: string;
  stop_lon: string;
  category?: string;
  trip_list?: { route_id: string; route_long_name: string }[];
}
export interface Fare { adult: string | null; cash: string; cashless: string; consession: string }
export interface Leg {
  type: string; // "transit" or "pedestrain" (API typo)
  distance: number | string;
  duration: number;
  estimated_departure_time: string;
  estimated_end_arrival_time: string;
  route_details?: { route_short_name: string; route_long_name: string; headsign?: string };
  steps?: { stop_id: string; stop_name: string }[];
}
export interface Itinerary {
  legs: Leg[];
  total_duration: number;
  total_distance: number;
  estimated_departure_time: string;
  estimated_arrival_time: string;
  alt_fare_price?: Fare | null;
}
export interface Bus {
  busNo: string;
  latitude: number;
  longitude: number;
  speed: number;
  dtGps: string;
  dtReceived?: string;
  busstopId?: string | null;
}
export interface Announcement {
  id: number;
  title: string;
  date_published: string;
  tags: { slug: string }[];
  content: string;
}

interface Place {
  poi_id: string;
  poiname: string;
  category: string;
  geometry?: { coordinates?: number[] };
}
interface Route { route_id: string; route_short_name: string; route_long_name: string }
interface Direction { id: string; headsign: string; stops: Stop[] }
export interface IncomingBus { busNo: string; waitingTime: number; eta: string; betweenStopCount: number }

async function api<T>(path: string, opts: { query?: Record<string, string>; body?: unknown } = {}): Promise<T | null> {
  const url = new URL(path, BASE);
  if (opts.query) url.search = new URLSearchParams(opts.query).toString();
  const headers: Record<string, string> = { Accept: "application/json", "X-User-Role": "guest" };
  if (opts.body) headers["Content-Type"] = "application/json";
  const res = await fetch(url, {
    method: opts.body ? "POST" : "GET",
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Pulse API returned HTTP ${res.status} for ${path}`);
  // Unknown IDs on POST endpoints answer 200 with an empty body.
  const text = await res.text();
  return text ? (JSON.parse(text) as T) : null;
}

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function metres(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

const distance = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const coords = (p: Point) => `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`;
const point = (s: Stop): Point => ({ lat: Number(s.stop_lat), lon: Number(s.stop_lon) });
/** Malaysia time (UTC+8, no DST) as `YYYY-MM-DD HH:MM:SS`. */
const myt = (ms = Date.now()) => new Date(ms + 8 * 3600_000).toISOString().slice(0, 19).replace("T", " ");

function placePoint(p: Place): Point | undefined {
  const [lon, lat] = p.geometry?.coordinates ?? [];
  return typeof lon === "number" && typeof lat === "number" ? { lat, lon } : undefined;
}

async function geocode(query: string): Promise<{ stops: Place[]; pois: Place[] }> {
  const res = await api<{ stops?: Place[]; pois?: Place[] }>("/cr/api/geocode/v32", {
    query: { query, scope: "WMcentral", agency: "rapidkl", source: "pulse" },
  });
  return { stops: res?.stops ?? [], pois: res?.pois ?? [] };
}

/** Rail stations keyed by line code. `stop.route_id` is unreliable, so use the key. */
async function railStations(): Promise<Record<string, Stop[]>> {
  const res = await api<{ data: Record<string, Stop[]> }>("/cr/rail/stations/only/v31");
  if (!res) throw new Error("Pulse returned no station data");
  return Object.fromEntries(Object.entries(res.data).map(([line, stops]) => [line, stops.filter((s) => s.stop_id)]));
}

// --- Stations, fares, journeys ---

export async function getAllStations(): Promise<string> {
  const blocks: string[] = [];
  for (const [line, stops] of Object.entries(await railStations())) {
    if (!stops.length) continue;
    const trip = stops.flatMap((s) => s.trip_list ?? []).find((t) => t.route_id === line);
    blocks.push(
      [
        `${trip?.route_long_name ?? line} (${line})`,
        ...stops.map((s) => `  ${s.stop_id} ${s.stop_name} (${coords(point(s))})`),
      ].join("\n"),
    );
  }
  return blocks.join("\n\n");
}

export async function getStations(input: string): Promise<string> {
  const { stops, pois } = await geocode(input);
  const entries: string[] = [];
  for (const [places, isStop] of [[stops, true], [pois, false]] as const) {
    for (const place of places) {
      const p = placePoint(place);
      if (!p) continue;
      entries.push(
        [
          place.poiname,
          `  ID: ${isStop ? place.poi_id : "none (place, not a station)"}`,
          `  Category: ${isStop ? place.category : "Place"}`,
          `  Coordinates: ${coords(p)}`,
        ].join("\n"),
      );
    }
  }
  return entries.join("\n\n") || `No stations or places found for "${input}".`;
}

const isTransit = (leg: Leg) => leg.type !== "pedestrain";

/** Fare of the fastest itinerary that rides from `from` to `to`. Names, not IDs: interchanges have one ID per line. */
export function pickFare(routes: Itinerary[], from: string, to: string): Fare | undefined {
  return routes
    .filter((route) => {
      const transit = route.legs.filter(isTransit);
      const start = transit[0]?.steps?.[0]?.stop_name;
      const end = transit.at(-1)?.steps?.at(-1)?.stop_name;
      return start !== undefined && end !== undefined && norm(start) === norm(from) && norm(end) === norm(to);
    })
    .sort((a, b) => a.total_duration - b.total_duration)[0]?.alt_fare_price ?? undefined;
}

function journeys(path: string, from: Point, to: Point, toggles: Record<"rail" | "bus" | "ktm" | "erl", boolean>, departureTime: string) {
  return api<{ routes?: Itinerary[] }>(path, {
    query: {
      agency: "rapidkl",
      flat: String(from.lat),
      flng: String(from.lon),
      tlat: String(to.lat),
      tlng: String(to.lon),
      rail: String(toggles.rail),
      bus: String(toggles.bus),
      ktm: String(toggles.ktm),
      erl: String(toggles.erl),
      departure_datetime: departureTime,
    },
  });
}

export async function getFare(frm: string, to: string): Promise<string> {
  const all = Object.values(await railStations()).flat();
  const [a, b] = [frm, to].map((id) => {
    const stop = all.find((s) => s.stop_id.toLowerCase() === id.toLowerCase());
    if (!stop) {
      throw new Error(
        `Unknown station ID "${id}". Use get_stations or get_all_stations to find rail station IDs such as KJ19. Bus stops and KTM stations have no fare lookup.`,
      );
    }
    return stop;
  });
  if (norm(a.stop_name) === norm(b.stop_name)) throw new Error("frm and to are the same station.");

  // v4 has no fare endpoint; the rail planner carries fares. Plan for noon tomorrow so trains are running.
  const res = await journeys(
    "/cr/api/journey-planner/v31",
    point(a),
    point(b),
    { rail: true, bus: false, ktm: false, erl: a.category === "ERL" || b.category === "ERL" },
    `${myt(Date.now() + 86_400_000).slice(0, 10)} 12:00:00`,
  );
  const fare = pickFare(res?.routes ?? [], a.stop_name, b.stop_name);
  if (!fare) {
    throw new Error(`Pulse has no through fare from ${a.stop_name} to ${b.stop_name} (they may only be linked on foot).`);
  }
  return [
    `${a.stop_name} (${a.stop_id}) → ${b.stop_name} (${b.stop_id})`,
    `Adult: RM ${fare.adult}`,
    `Cash: RM ${fare.cash}`,
    `Cashless: RM ${fare.cashless}`,
    `Concession: RM ${fare.consession}`,
    `Standard: RM ${fare.adult}`,
  ].join("\n");
}

/** The planner silently plans for "now" (or the wrong month) on any other format, so validate strictly. */
export function departure(s: string): string {
  const full = s.length === 10 ? `${s} 00:00:00` : s;
  if (
    !/^\d{4}-\d{2}-\d{2}( \d{2}:\d{2}:\d{2})?$/.test(s) ||
    !z.iso.datetime({ local: true }).safeParse(full.replace(" ", "T")).success
  ) {
    throw new Error("departure_datetime must be YYYY-MM-DD or YYYY-MM-DD HH:MM:SS");
  }
  return full;
}

/** False when a transit leg departs before the previous one arrives, or ends before it starts (bad bus data). */
export function isConsistent(r: Itinerary): boolean {
  let arrived = "";
  return r.legs.filter(isTransit).every((leg) => {
    const ok = leg.estimated_departure_time >= arrived && leg.estimated_end_arrival_time >= leg.estimated_departure_time;
    arrived = leg.estimated_end_arrival_time;
    return ok;
  });
}

function formatLeg(leg: Leg): string {
  if (!isTransit(leg)) return `Walk ${distance(Number(leg.distance))} (${Math.round(leg.duration / 60)} min)`;
  const r = leg.route_details;
  const steps = leg.steps ?? [];
  const [first, last] = [steps[0], steps.at(-1)];
  return (
    `${r?.route_short_name} ${r?.route_long_name}${r?.headsign ? `, ${r.headsign}` : ""}: ` +
    `${first?.stop_name} (${first?.stop_id}) → ${last?.stop_name} (${last?.stop_id}), ${plural(steps.length - 1, "stop")}, ` +
    `${leg.estimated_departure_time.slice(11, 16)}–${leg.estimated_end_arrival_time.slice(11, 16)}`
  );
}

function formatItinerary(r: Itinerary, i: number): string {
  const transfers = Math.max(0, r.legs.filter(isTransit).length - 1);
  const fare = r.alt_fare_price;
  return [
    `Option ${i + 1}: ${Math.round(r.total_duration / 60)} min, ${distance(r.total_distance)}, ${plural(transfers, "transfer")}`,
    `  Depart ${r.estimated_departure_time}, arrive ${r.legs.at(-1)?.estimated_end_arrival_time || r.estimated_arrival_time}`,
    ...(fare?.adult
      ? [`  Fare: adult RM ${fare.adult}, cash RM ${fare.cash}, cashless RM ${fare.cashless}, concession RM ${fare.consession}`]
      : []),
    ...r.legs.map((leg, n) => `  ${n + 1}. ${formatLeg(leg)}`),
  ].join("\n");
}

export async function getJourneyPlanner(args: {
  from_long: number;
  from_lat: number;
  to_long: number;
  to_lat: number;
  mode: "mix" | "bus" | "rail";
  journey_type: "fastest" | "least_transfer";
  departure_datetime: string;
}): Promise<string> {
  const { mode } = args;
  const rail = mode !== "bus";
  // Only planner3 mixes modes, and it ignores the toggles; the older planner honours them.
  const res = await journeys(
    mode === "mix" ? "/cr/api/journey-planner3/v31" : "/cr/api/journey-planner/v31",
    { lat: args.from_lat, lon: args.from_long },
    { lat: args.to_lat, lon: args.to_long },
    { rail, ktm: rail, erl: rail, bus: mode !== "rail" },
    departure(args.departure_datetime),
  );
  const transitLegs = (r: Itinerary) => r.legs.filter(isTransit).length;
  const routes = (res?.routes ?? [])
    .filter(isConsistent)
    .sort(
      (a, b) =>
        (args.journey_type === "least_transfer" ? transitLegs(a) - transitLegs(b) : 0) ||
        a.total_duration - b.total_duration,
    );
  return routes.map(formatItinerary).join("\n\n") || `No ${mode} journeys found for that departure time.`;
}

// --- Buses ---

const etaText = (b: IncomingBus) => `${b.waitingTime} min (${b.eta}), ${plural(b.betweenStopCount, "stop")} away`;

/** Pulse leaves a bus sitting at the stop out of `incomingBus`, so those come in separately and are listed first. */
export function busArrivalLines(incoming: IncomingBus[], atStop: Bus[]): string[] {
  const listed = new Set(incoming.map((b) => b.busNo));
  return [
    ...atStop.filter((b) => !listed.has(b.busNo)).map((b) => `- ${b.busNo}: at stop`),
    ...[...incoming].sort((a, b) => a.waitingTime - b.waitingTime).map((b) => `- ${b.busNo}: ${etaText(b)}`),
  ];
}

/** Suffix saying when `bus` reaches `stop`, or empty when Pulse says nothing about it. */
export function busTargetLine(bus: Bus, stop: { stop_id: string; stop_name: string }, incoming: IncomingBus[]): string {
  const eta = incoming.find((b) => b.busNo === bus.busNo);
  if (eta) return `, to ${stop.stop_name}: ${etaText(eta)}`;
  return bus.busstopId === stop.stop_id ? `, at ${stop.stop_name}` : "";
}

async function findBusRoute(route: string): Promise<Route> {
  const res = await api<{ data: { BUS: Route[] } }>("/cr/nearme/v3/gtfs/routes", { query: { agency: "rapidkl" } });
  const buses = res?.data.BUS ?? [];
  const q = norm(route);
  const found = q && buses.find((r) => norm(r.route_short_name) === q || norm(r.route_id) === q);
  if (found) return found;
  const similar = q ? buses.filter((r) => norm(r.route_short_name).includes(q)).slice(0, 10) : [];
  const hint = similar.length ? ` Similar: ${similar.map((r) => r.route_short_name).join(", ")}` : "";
  throw new Error(`Unknown Rapid KL bus route "${route}".${hint}`);
}

async function routeDirections(route: Route): Promise<Direction[]> {
  type Bucket = Record<string, { stops: Stop[]; trip: { trip_headsign?: string } }>;
  const res = await api<{ data?: Bucket[] }>("/rt/arrivaltime/v2/stops/agency", {
    body: { agency: "rapidkl", transitType: 3, routeId: route.route_id },
  });
  const directions = (res?.data ?? [])
    .flatMap((bucket) => Object.entries(bucket))
    .filter(([, d]) => d.stops.length)
    .map(([id, d]) => ({ id, headsign: d.trip.trip_headsign || `direction ${id}`, stops: d.stops }));
  if (!directions.length) throw new Error(`Pulse has no stop list for route ${route.route_short_name} right now.`);
  return directions;
}

const nearest = (stops: Stop[], p: Point) =>
  stops.reduce((best, s) => (metres(point(s), p) < metres(point(best), p) ? s : best));

async function locate(location: string, directions: Direction[]) {
  const atPoint = (label: string, p: Point) => ({
    label,
    point: p,
    stops: directions.map((direction) => {
      const stop = nearest(direction.stops, p);
      return { direction, stop, metres: metres(point(stop), p) };
    }),
    alsoMatching: [] as string[],
  });

  const latLon = /^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/.exec(location);
  if (latLon) {
    const p = { lat: Number(latLon[1]), lon: Number(latLon[2]) };
    if (Math.abs(p.lat) > 90) throw new Error('Coordinates must be "latitude,longitude".');
    return atPoint(location.trim(), p);
  }

  const q = norm(location);
  if (q) {
    const matches = directions.map((d) =>
      d.stops.filter((s) => s.stop_id === location || norm(s.stop_name).includes(q)),
    );
    const first = matches.flat()[0];
    if (first) {
      const chosen = directions.map((direction, i) => {
        const stop = matches[i][0] ?? nearest(direction.stops, point(first));
        return { direction, stop, metres: metres(point(stop), point(first)) };
      });
      const chosenIds = new Set(chosen.map((c) => c.stop.stop_id));
      const others = new Map(
        matches.flat().filter((s) => !chosenIds.has(s.stop_id)).map((s) => [s.stop_id, `${s.stop_name} (${s.stop_id})`]),
      );
      return { label: first.stop_name, point: point(first), stops: chosen, alsoMatching: [...others.values()] };
    }
  }

  // Search results span the whole country, so take the candidate closest to this route, not the first one.
  const { stops, pois } = await geocode(location);
  const routeStops = directions.flatMap((d) => d.stops);
  let best: { label: string; point: Point; metres: number } | undefined;
  for (const place of [...stops, ...pois]) {
    const p = placePoint(place);
    if (!p) continue;
    const m = metres(point(nearest(routeStops, p)), p);
    if (!best || m < best.metres) best = { label: place.poiname, point: p, metres: m };
  }
  if (best) return atPoint(best.label, best.point);

  const listed = new Map(routeStops.map((s) => [s.stop_id, `${s.stop_id} ${s.stop_name}`]));
  throw new Error(
    `Could not locate "${location}". Pass "lat,lon" or one of this route's bus stops: ${[...listed.values()].join("; ")}`,
  );
}

async function busContext(location: string, routeName: string) {
  const route = await findBusRoute(routeName);
  const directions = await routeDirections(route);
  const at = await locate(location, directions);
  const header = [
    `Route ${route.route_short_name}: ${route.route_long_name}`,
    `Location: ${at.label} (${coords(at.point)})`,
  ];
  const footer = at.alsoMatching.length ? [`Also matching: ${at.alsoMatching.join(", ")}. Pass a stop ID to choose.`] : [];
  return { route, directions, at, header, footer };
}

export async function trackBus(location: string, routeName: string): Promise<string> {
  const { route, directions, at, header, footer } = await busContext(location, routeName);
  // Both directions, always: a route with one stop bucket can still report live buses in either.
  const lists = await Promise.all(
    ["0", "1"].map(async (directionId) => {
      const res = await api<{ busAvl?: Bus[] }>("/rt/arrivaltime/v3/realtime/bus", {
        body: { agency: "rapidkl", directionId, routeId: route.route_id, showLoading: false },
      });
      return (res?.busAvl ?? []).map((bus) => ({ bus, directionId }));
    }),
  );
  // A bus can be reported in both directions, one of them stale: keep its newest fix.
  const latest = new Map(
    lists
      .flat()
      .sort((a, b) => a.bus.dtGps.localeCompare(b.bus.dtGps))
      .map((e) => [e.bus.busNo, e]),
  );
  if (!latest.size) return `No live buses on route ${route.route_short_name} right now.`;

  // ETA to the user's nearest stop, for each direction that has live buses and a stop list.
  const targets = new Map(
    await Promise.all(
      [...new Set([...latest.values()].map((e) => e.directionId))].flatMap((directionId) => {
        const target = at.stops.find((s) => s.direction.id === directionId);
        if (!target) return [];
        return [
          api<{ data?: { incomingBus?: IncomingBus[] } }>("/rt/eta/v4/getStopBuses", {
            body: { agency: "rapidkl", directionId, routeId: route.route_id, stopId: target.stop.stop_id, showLoading: false },
          }).then((res) => [directionId, { stop: target.stop, incoming: res?.data?.incomingBus ?? [] }] as const),
        ];
      }),
    ),
  );

  const routeStops = directions.flatMap((d) => d.stops);
  const buses = [...latest.values()]
    .map(({ bus, directionId }) => {
      const p = { lat: bus.latitude, lon: bus.longitude };
      return { bus, directionId, p, away: metres(at.point, p) };
    })
    .sort((a, b) => a.away - b.away)
    .map(({ bus, directionId, p, away }) => {
      const label = directions.find((d) => d.id === directionId)?.headsign ?? `direction ${directionId}`;
      const stopName = routeStops.find((s) => s.stop_id === bus.busstopId)?.stop_name ?? nearest(routeStops, p).stop_name;
      const target = targets.get(directionId);
      const received = bus.dtReceived ? `, received ${bus.dtReceived}` : "";
      const targetLine = target ? busTargetLine(bus, target.stop, target.incoming) : "";
      return `- ${bus.busNo}, ${label}, ${distance(away)} away, near ${stopName}, at ${coords(p)}, ${bus.speed} km/h, GPS ${bus.dtGps}${received}${targetLine}`;
    });
  return [
    ...header,
    `${buses.length} live ${buses.length === 1 ? "bus" : "buses"}, nearest first (straight-line distance):`,
    ...buses,
    ...footer,
  ].join("\n");
}

export async function busArrivalEst(location: string, routeName: string): Promise<string> {
  const { route, at, header, footer } = await busContext(location, routeName);
  const timeKey = (t: string) => (t.startsWith("00") ? `24${t.slice(2)}` : t);
  const now = timeKey(myt().slice(11));
  const blocks = await Promise.all(
    at.stops.map(async ({ direction, stop, metres: away }) => {
      const [res, live] = await Promise.all([
        api<{ data?: { incomingBus?: IncomingBus[]; busDepartureTimeSchedule?: string[] } }>("/rt/eta/v4/getStopBuses", {
          body: { agency: "rapidkl", directionId: direction.id, routeId: route.route_id, stopId: stop.stop_id, showLoading: false },
        }),
        api<{ busAvl?: Bus[] }>("/rt/arrivaltime/v3/realtime/bus", {
          body: { agency: "rapidkl", directionId: direction.id, routeId: route.route_id, showLoading: false },
        }),
      ]);
      const towards = direction.headsign.startsWith("direction ") ? `Direction ${direction.id}` : `Towards ${direction.headsign}`;
      const title = `${towards}, stop ${stop.stop_name} (${stop.stop_id}), ${distance(away)} away`;
      if (!res?.data) return `${title}\n- No live data for this stop`;
      const atStop = (live?.busAvl ?? []).filter((b) => b.busstopId === stop.stop_id);
      const lines = busArrivalLines(res.data.incomingBus ?? [], atStop);
      const next = (res.data.busDepartureTimeSchedule ?? [])
        .filter((t) => timeKey(t) >= now)
        .slice(0, 4)
        .map((t) => t.slice(0, 5));
      return [
        title,
        ...(lines.length ? lines : ["- No bus approaching right now"]),
        next.length ? `Next departures from the first stop: ${next.join(", ")}` : "No more departures scheduled today",
      ].join("\n");
    }),
  );
  return [...header, ...blocks, ...footer].join("\n");
}

// --- Announcements ---

/** Exactly the tags the API recognises; an unknown tag returns unfiltered posts. */
export const TRANSPORT_MODES = [
  "bus",
  "rail",
  "ampang-line",
  "kajang-line",
  "kelana-jaya-line",
  "monorail-line",
  "putrajaya-line",
  "shah-alam-line",
] as const;

/** Rapid KL posts only, de-duplicated, newest first. */
export function mergeAnnouncements(lists: Announcement[][]): Announcement[] {
  const byId = new Map(
    lists
      .flat()
      .filter((a) => a.tags.some((t) => t.slug === "rapidkl"))
      .map((a) => [a.id, a]),
  );
  return [...byId.values()].sort((a, b) => b.date_published.localeCompare(a.date_published));
}

export function htmlToText(html: string): string {
  return html
    .replace(/\s*\n\s*/g, " ")
    .replace(/<(br|hr)\b[^>]*>|<\/(p|li|h\d)>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

export async function getAnnouncement(
  modes: readonly (typeof TRANSPORT_MODES)[number][],
  numberToDisplay: number,
  page: number,
): Promise<string> {
  // shortcut: only the newest 100 posts per mode are searchable, page upstream if older ones are needed
  const lists = await Promise.all(
    (modes.length ? modes : ["rapidkl"]).map(
      async (tags) =>
        (await api<Announcement[]>("/ptw/info/myrapid/wordpressPost/v2", {
          query: { categories: "notifications", maxposts: "100", tags, page: "1" },
        })) ?? [],
    ),
  );
  const all = mergeAnnouncements(lists);
  const start = (page - 1) * numberToDisplay;
  const posts = all.slice(start, start + numberToDisplay);
  if (!posts.length) return `No announcements on page ${page}.`;
  return [
    `Announcements ${start + 1}–${start + posts.length} of ${all.length} (page ${page})`,
    ...posts.map((a) =>
      [
        `[${a.date_published}] ${htmlToText(a.title)}`,
        `Tags: ${a.tags.map((t) => t.slug).join(", ")}`,
        htmlToText(a.content),
      ].join("\n"),
    ),
  ].join("\n\n");
}
