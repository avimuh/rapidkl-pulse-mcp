# FAQ

<details>
<summary>Table of Contents</summary>

- [General](#general)
- [Setup](#setup)
- [Buses](#buses)
- [Fares and journeys](#fares-and-journeys)

</details>

## General

### Is this an official Rapid KL project?

No. It is an independent project that uses the same service as the MyRapid Pulse app. Check the app or the station before you rely on it for something important.

### Do I need an account or an API key?

No. The server reads public data as a guest.

### What data does it send?

The locations, station names and route numbers you ask about go to `pulse-api.myrapid.com.my`, because that is where the answers come from. The server contacts no other host and stores nothing. Your MCP client and AI provider have their own privacy terms.

### Does it cover Rapid Penang or other operators?

No bus routes or announcements outside Rapid KL are included. Rail covers LRT, MRT, monorail, BRT and ERL. The journey planner can also use KTM, but there is no KTM fare lookup.

## Setup

### Why can't my client start the server?

Check these in order:

1. `node --version` prints 18 or later.
2. If your client cannot find `npx`, use its full path as the command.
3. If you run from source, `dist/index.js` exists and the path in your client's configuration is absolute.

Then run `npx -y rapidkl-pulse-mcp` in a terminal. If it starts and waits without printing anything, it is working. Press `Ctrl+C` to stop it.

### How do I update it?

`npx` can reuse a cached copy. To get the latest release, use `rapidkl-pulse-mcp@latest` in your client's configuration and restart the client.

If you run from source, run `git pull`, `npm install` and `npm run build`, then restart the client.

### Why do I get `Pulse API returned HTTP …` or a timeout?

Pulse is down, unreachable from your network, or has changed. Try again later. If it keeps failing while the Pulse app works, please [open an issue](https://github.com/avimuh/rapidkl-pulse-mcp/issues) with the full message.

## Buses

### Why does it say there are no live buses?

The route has no bus reporting its position right now. This is normal outside service hours. Route T789, for example, runs from about 06:00 to 23:30.

### Does `track_bus` update by itself?

No. Each call is one snapshot. Ask again for newer positions.

### Why did it pick the wrong stop?

Part of a name can match several stops. Pass the stop ID shown under `Also matching`, or your coordinates as `latitude,longitude`.

### Why does a bus say `direction 0` instead of a destination?

Pulse has no destination name for that direction. This happens on loop routes such as T789.

## Fares and journeys

### Which fare do I pay?

`Cashless` is the fare for paying by card, and `Cash` is the fare for a token. `Concession` is for eligible passengers. `Standard` repeats the adult fare. The amounts come from Pulse, so confirm them there if they matter.

### Why does a journey take seven hours?

A date without a time means midnight, so the total includes waiting for the first train. Pass a time too, such as `2026-12-28 09:00:00`.

### Can I plan a journey for a past date?

The server does not reject past dates, and Pulse may still return a timetable for them. Check the date in the result.
