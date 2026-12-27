# Tool reference

<details>
<summary>Table of Contents</summary>

- [Results and errors](#results-and-errors)
- [Buses](#buses): [`track_bus`](#track_bus), [`bus_arrival_est`](#bus_arrival_est)
- [Rail and journeys](#rail-and-journeys): [`get_fare`](#get_fare), [`get_journey_planner`](#get_journey_planner)
- [Stations and places](#stations-and-places): [`get_stations`](#get_stations), [`get_all_stations`](#get_all_stations)
- [Announcements](#announcements): [`get_announcement`](#get_announcement)

</details>

## Results and errors

Every tool returns one text block. All tools are marked `readOnlyHint: true`. Times are Malaysia time (UTC+8), and coordinates are printed as `latitude, longitude`.

When a call fails, the result has `isError: true` and the text says what went wrong. An empty answer, such as no live buses or no search results, is a normal result and not an error.

These errors can come from any tool that takes input or calls Pulse:

| Message | Meaning |
| --- | --- |
| `Input validation error: …` | A parameter is missing or out of range. The message names it. |
| `Pulse API returned HTTP <status> for <path>` | Pulse rejected the request or is down. |

Requests to Pulse time out after 20 seconds.

## Buses

Both bus tools take the same parameters:

| Parameter | Type | Description |
| --- | --- | --- |
| `location` | string | Where you are. See below. |
| `route` | string | Public route number, such as `T789` or `151`. Case does not matter. |

`location` accepts any of these, tried in this order:

1. Coordinates as `"latitude,longitude"`, such as `3.1102,101.6660`.
2. A bus stop on the route, by ID (`1000226`) or by all or part of its name (`the vertical`).
3. A place name, such as `Universiti Malaya`. The match closest to the route is used.

If several stops on the route match a name, the first is used and the others are listed under `Also matching`. Pass a stop ID to choose one.

Errors for both tools:

| Message | What to do |
| --- | --- |
| `Unknown Rapid KL bus route "78". Similar: 780, 782, …` | Use one of the suggested route numbers. |
| `Could not locate "…". Pass "lat,lon" or one of this route's bus stops: …` | Pick a stop from the list in the message. |
| `Coordinates must be "latitude,longitude".` | Swap the two numbers. |
| `Pulse has no stop list for route … right now.` | Try again later. |

### `track_bus`

Shows where the buses on a route are now, sorted by straight-line distance from `location`. Each call is one snapshot, so call it again for newer positions.

```json
{ "name": "track_bus", "arguments": { "location": "the vertical", "route": "T789" } }
```

```text
Route T789: Stesen LRT Universiti ~ Universiti Malaya via Pantai Hillpark
Location: KL1399 THE VERTICAL (3.110191, 101.666002)
1 live bus, nearest first (straight-line distance):
- WB8354K, direction 0, 627 m away, near KL1440 LRT UNIVERSITI (TIMUR), at 3.114398, 101.662248, 0 km/h, GPS 2026-12-27 23:11:10, received 2026-12-27 23:13:04, to KL1399 THE VERTICAL: 15 min (23:28), 8 stops away
```

Each line gives the plate number, direction, distance from you, nearest stop on the route, coordinates, speed, GPS time of the last fix, and the time Pulse received it. The direction is the destination name when Pulse has one, otherwise `direction 0` or `direction 1`. The nearest stop is the one Pulse reports for the bus when it has one, otherwise the route stop closest in a straight line. When Pulse has an arrival estimate for that bus at the stop nearest to your location, the line ends with it; if Pulse reports the bus at your stop and gives no estimate, it ends with `at <stop>`. With no buses running, the result is `No live buses on route T789 right now.`

### `bus_arrival_est`

Estimates when buses reach the stop nearest to `location`, once for each direction the route has.

```json
{ "name": "bus_arrival_est", "arguments": { "location": "pasar seni", "route": "151" } }
```

```text
Route 151: Bandar Baru Selayang ~ Hab Pasar Seni
Location: KL1821 PASAR SENI (PLATFORM A1 - A2) (3.142834, 101.695600)
Towards HAB PASAR SENI, stop KL1821 PASAR SENI (PLATFORM A1 - A2) (1004342), 0 m away
- WB4416E: 49 min (23:51), 42 stops away
No more departures scheduled today
Towards BANDAR BARU SELAYANG, stop KL1821 PASAR SENI (PLATFORM A1 - A2) (1004342), 0 m away
- No bus approaching right now
No more departures scheduled today
```

Buses are listed soonest first, with the wait, the expected time and the number of stops left. `Next departures from the first stop` shows up to four scheduled departures. Those are times at the start of the route, not at your stop. A bus sitting at the stop is listed first as `- <busNo>: at stop`; Pulse leaves it out of its incoming list.

## Rail and journeys

### `get_fare`

Looks up the rail fare between two stations.

| Parameter | Type | Description |
| --- | --- | --- |
| `frm` | string | Origin station ID, such as `KJ19`. Case does not matter. |
| `to` | string | Destination station ID, such as `KJ10`. |

Use [`get_stations`](#get_stations) or [`get_all_stations`](#get_all_stations) to find station IDs.

```json
{ "name": "get_fare", "arguments": { "frm": "KJ19", "to": "KJ10" } }
```

```text
UNIVERSITI (KJ19) → KLCC (KJ10)
Adult: RM 3.10
Cash: RM 3.10
Cashless: RM 2.70
Concession: RM 1.50
Standard: RM 3.10
```

Pulse has no separate standard fare, so `Standard` repeats the adult fare. Bus stops and KTM stations have no fare lookup.

| Message | What to do |
| --- | --- |
| `Unknown station ID "…"` | Find the ID with `get_stations`. |
| `frm and to are the same station.` | Use two different stations. |
| `Pulse has no through fare from … to …` | The stations may only be linked on foot, like KL Sentral (`KJ15`) and the KL Sentral monorail station (`MR1`). |

### `get_journey_planner`

Plans a journey between two points and returns the options in order.

| Parameter | Type | Description |
| --- | --- | --- |
| `from_long` | number | Origin longitude, −180 to 180 |
| `from_lat` | number | Origin latitude, −90 to 90 |
| `to_long` | number | Destination longitude, −180 to 180 |
| `to_lat` | number | Destination latitude, −90 to 90 |
| `mode` | string | `rail`, `bus`, or `mix` for both |
| `journey_type` | string | `fastest` sorts by total time. `least_transfer` sorts by number of changes, then total time. |
| `departure_datetime` | string | Malaysia time as `YYYY-MM-DD HH:MM:SS`. `YYYY-MM-DD` alone means midnight at the start of that day. |

Use [`get_stations`](#get_stations) to turn a name into coordinates. It prints latitude first.

```json
{
  "name": "get_journey_planner",
  "arguments": {
    "from_long": 101.6622,
    "from_lat": 3.1144,
    "to_long": 101.6956,
    "to_lat": 3.1428,
    "mode": "mix",
    "journey_type": "fastest",
    "departure_datetime": "2026-12-28 09:00:00"
  }
}
```

```text
Option 1: 21 min, 5.7 km, 0 transfers
  Depart 2026-12-28 09:03:00, arrive 2026-12-28 09:24:23
  Fare: adult RM 2.20, cash RM 2.20, cashless RM 2.00, concession RM 1.10
  1. Walk 70 m (2 min)
  2. KJL Kelana Jaya Line, From Putra Heights to Gombak: UNIVERSITI (KJ19) → PASAR SENI (KJ14), 5 stops, 09:05–09:18
  3. Walk 252 m (6 min)
```

Options with impossible timings, such as a bus that leaves before the previous one arrives, are removed. If nothing is left, the result is `No <mode> journeys found for that departure time.`

A date in any other format, or one that does not exist, returns the error `departure_datetime must be YYYY-MM-DD or YYYY-MM-DD HH:MM:SS`.

## Stations and places

### `get_stations`

Searches rail stations, bus stops and places by name.

| Parameter | Type | Description |
| --- | --- | --- |
| `input` | string | All or part of a name, such as `kl sentral` |

```json
{ "name": "get_stations", "arguments": { "input": "kl sentral" } }
```

```text
KL SENTRAL - REDONE
  ID: KJ15
  Category: KJ
  Coordinates: 3.134420, 101.686250

KL SENTRAL
  ID: MR1
  Category: MR
  Coordinates: 3.132852, 101.687817

KL1079 KL SENTRAL
  ID: 1001512
  Category: BUS
  Coordinates: 3.132961, 101.687618

KL2145 HOTEL SCOTT KL SENTRAL
  ID: 1002495
  Category: BUS
  Coordinates: 3.136322, 101.690915
```

`Category` is a rail line code, `BUS` for a bus stop, or `Place` for anything else. Places have no ID. The search works on names only, so searching for `KJ15` will not find the station by its ID.

### `get_all_stations`

Lists every rail station by line, with IDs and coordinates. It takes no parameters.

```json
{ "name": "get_all_stations", "arguments": {} }
```

```text
Sunway Line (BRT)
  BRT1 SUNWAY-SETIA JAYA (3.082800, 101.612300)
  BRT2 MENTARI (3.076100, 101.610100)
  …
```

The full list has 10 lines and close to 200 entries. An interchange appears once per line, each time with a different ID.

## Announcements

### `get_announcement`

Returns Rapid KL service announcements, newest first. Most are in Malay followed by English.

| Parameter | Type | Default | Description |
| --- | --- | --- | --- |
| `transport_modes` | string[] | `[]` | Modes or lines to include. Empty means all. |
| `number_to_display` | integer | `5` | Announcements per page, 1 to 20 |
| `page` | integer | `1` | Page number, starting at 1 |

`transport_modes` accepts `bus`, `rail`, `ampang-line`, `kajang-line`, `kelana-jaya-line`, `monorail-line`, `putrajaya-line` and `shah-alam-line`. Sri Petaling Line announcements are under `ampang-line`. BRT has no category of its own.

```json
{
  "name": "get_announcement",
  "arguments": { "transport_modes": ["kelana-jaya-line"], "number_to_display": 1 }
}
```

Shortened output:

```text
Announcements 1–1 of 100 (page 1)

[2026-12-24 17:00:00] Kemas Kini: Laluan Kelana Jaya (Stesen Kerinchi, Abdullah Hukum, Bangsar dan KL Sentral)
Tags: kelana-jaya-line, rail, rapidkl
Sila ambil maklum bahawa stesen-stesen tersebut dijangka akan mengalami peningkatan jumlah penumpang …
```

Only the newest 100 posts per mode can be reached. Past the last page, the result is `No announcements on page <n>.`
