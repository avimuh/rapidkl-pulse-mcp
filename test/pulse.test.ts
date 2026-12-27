import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Announcement,
  type Bus,
  busArrivalLines,
  busTargetLine,
  departure,
  htmlToText,
  isConsistent,
  type Itinerary,
  type Leg,
  mergeAnnouncements,
  pickFare,
} from "../src/pulse.js";

const transit = (from: string, to: string, depart: string, arrive: string): Leg => ({
  type: "transit",
  distance: 1000,
  duration: 600,
  estimated_departure_time: `2026-12-28 ${depart}`,
  estimated_end_arrival_time: `2026-12-28 ${arrive}`,
  steps: [{ stop_id: "a", stop_name: from }, { stop_id: "b", stop_name: to }],
});
const walk: Leg = {
  type: "pedestrain",
  distance: "70",
  duration: 60,
  estimated_departure_time: "2026-12-28 09:10:00",
  estimated_end_arrival_time: "2026-12-28 09:11:00",
};
const itinerary = (legs: Leg[], total_duration = 600, adult: string | null = "1.00"): Itinerary => ({
  legs,
  total_duration,
  total_distance: 1000,
  estimated_departure_time: "2026-12-28 09:00:00",
  estimated_arrival_time: "2026-12-28 09:30:00",
  alt_fare_price: { adult, cash: "1.00", cashless: "1.00", consession: "0.50" },
});

test("departure accepts both formats and rejects anything the planner would misread", () => {
  assert.equal(departure("2026-12-28"), "2026-12-28 00:00:00");
  assert.equal(departure("2026-12-28 09:00:00"), "2026-12-28 09:00:00");
  for (const bad of ["2026-02-30", "2026-12-28T09:00:00", "2026-12-28 25:00:00", "garbage"]) {
    assert.throws(() => departure(bad), /departure_datetime must be/, bad);
  }
});

test("isConsistent rejects a leg that departs before the previous one arrives", () => {
  const first = transit("A", "B", "09:00:00", "09:10:00");
  assert.equal(isConsistent(itinerary([first, transit("B", "C", "09:05:00", "09:20:00")])), false);
  assert.equal(isConsistent(itinerary([first, walk, transit("B", "C", "09:15:00", "09:20:00")])), true);
  assert.equal(isConsistent(itinerary([transit("A", "B", "09:10:00", "09:00:00")])), false);
});

test("pickFare matches by station name and takes the fastest match", () => {
  const routes = [
    itinerary([transit("USJ 7", "KLCC", "09:00:00", "09:30:00")], 900, "3.00"),
    itinerary([walk, transit("USJ 7", "KLCC", "09:00:00", "09:20:00")], 600, "2.00"),
    itinerary([transit("SUBANG", "KLCC", "09:00:00", "09:05:00")], 100, "9.00"),
  ];
  assert.equal(pickFare(routes, "USJ7", "KLCC")?.adult, "2.00");
  assert.equal(pickFare([itinerary([walk])], "USJ7", "KLCC"), undefined);
});

test("mergeAnnouncements keeps Rapid KL posts once each, newest first", () => {
  const post = (id: number, date_published: string, slug: string): Announcement => ({
    id,
    title: "",
    content: "",
    date_published,
    tags: [{ slug }],
  });
  const old = post(1, "2026-12-26 10:00:00", "rapidkl");
  const merged = mergeAnnouncements([
    [old, post(2, "2026-12-27 10:00:00", "rapidpg")],
    [old, post(3, "2026-12-27 09:00:00", "rapidkl")],
  ]);
  assert.deepEqual(merged.map((a) => a.id), [3, 1]);
});

const bus = (busNo: string, busstopId: string | null = "S1"): Bus => ({
  busNo,
  latitude: 3,
  longitude: 101,
  speed: 0,
  dtGps: "2026-12-27 23:11:10",
  busstopId,
});

test("busArrivalLines lists at-stop buses first, once each, then incoming soonest first", () => {
  const incoming = [
    { busNo: "B", waitingTime: 15, eta: "23:28", betweenStopCount: 8 },
    { busNo: "A", waitingTime: 2, eta: "23:16", betweenStopCount: 0 },
  ];
  assert.deepEqual(busArrivalLines(incoming, [bus("A"), bus("C")]), [
    "- C: at stop",
    "- A: 2 min (23:16), 0 stops away",
    "- B: 15 min (23:28), 8 stops away",
  ]);
});

test("busTargetLine prefers the ETA, then at-stop, then nothing", () => {
  const stop = { stop_id: "S1", stop_name: "STOP" };
  const incoming = [{ busNo: "A", waitingTime: 1, eta: "23:15", betweenStopCount: 1 }];
  assert.equal(busTargetLine(bus("A"), stop, incoming), ", to STOP: 1 min (23:15), 1 stop away");
  assert.equal(busTargetLine(bus("C"), stop, incoming), ", at STOP");
  assert.equal(busTargetLine(bus("C", null), stop, incoming), "");
});

test("htmlToText renders lists and decodes entities once", () => {
  assert.equal(
    htmlToText("\n<p>A &#8211; B</p>\n<ul><li>one</li><li>two</li></ul><p>&amp;lt;</p>"),
    "A – B\n- one\n- two\n&lt;",
  );
});
