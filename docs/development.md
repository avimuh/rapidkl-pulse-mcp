# Development

<details>
<summary>Table of Contents</summary>

- [Project layout](#project-layout)
- [Commands](#commands)
- [Trying tools without a client](#trying-tools-without-a-client)
- [Adding a tool](#adding-a-tool)
- [Releasing](#releasing)
- [Pulse API](#pulse-api)

</details>

## Project layout

| Path | Contents |
| --- | --- |
| `src/index.ts` | The MCP server: tool names, descriptions, input schemas and the stdio transport |
| `src/pulse.ts` | The Pulse client: requests, lookups, and the text each tool returns |
| `test/pulse.test.ts` | Offline tests for the pure functions in `src/pulse.ts` |
| `dist/` | Build output, not committed |

The server uses `McpServer` and `StdioServerTransport` from the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk), and Zod for input schemas. It has no cache, configuration or stored state, so every tool call fetches fresh data.

## Commands

```bash
npm install      # install dependencies
npm run build    # compile src/ to dist/
npm test         # run the offline tests
npm start        # start the built server on stdio
```

To use your own build in a client, set the command to `node` and the argument to the absolute path of `dist/index.js`. After a change, rebuild and restart the client's server.

## Trying tools without a client

Use the [MCP Inspector](https://github.com/modelcontextprotocol/inspector), which needs a recent Node.js release. Build first, then open the web interface:

```bash
npx @modelcontextprotocol/inspector node dist/index.js
```

Or call one tool from the command line:

```bash
npx @modelcontextprotocol/inspector --cli node dist/index.js --method tools/call --tool-name get_fare --tool-arg frm=KJ19 --tool-arg to=KJ10
```

## Adding a tool

1. In `src/pulse.ts`, export an async function that calls `api()` and returns a string.
2. In `src/index.ts`, register it. For example, a tool backed by a function named `getExample`:

   ```typescript
   server.registerTool(
     "get_example",
     {
       description: "What the tool does, in one sentence.",
       inputSchema: { input: text("What to pass, with an example") },
       annotations,
     },
     ({ input }) => reply(pulse.getExample(input)),
   );
   ```

3. Add a test for any logic that does not need the network.
4. Document the tool in [tools.md](tools.md) and in the table in the [README](../README.md#tools).

Two rules keep tools consistent:

- To report a failure, throw an `Error` with a message that says how to fix the call. The SDK turns it into a result with `isError: true`.
- Never write to stdout. It carries the MCP messages, so a stray `console.log` breaks the connection. Use `console.error` when debugging.

## Releasing

The package is published to npm as `rapidkl-pulse-mcp`, and listed in the [MCP Registry](https://modelcontextprotocol.io/registry/quickstart) as `io.github.avimuh/rapidkl-pulse-mcp`.

1. Set the same new version in `package.json`, both `version` fields of `server.json`, and `src/index.ts`. Run `npm install` to update the lockfile.
2. Run `npm publish`. It builds and tests first.
3. Run `mcp-publisher login github`, then `mcp-publisher publish`.

The registry checks that `mcpName` in the published `package.json` matches `name` in `server.json`, so publish to npm first.

## Pulse API

All requests go to `https://pulse-api.myrapid.com.my` as a guest, with the header `X-User-Role: guest` and no token. Do not add tokens or other credentials taken from the app.

| Used by | Request |
| --- | --- |
| `get_all_stations`, `get_fare` | `GET /cr/rail/stations/only/v31` |
| `get_stations`, bus tools (place names) | `GET /cr/api/geocode/v32` |
| `get_fare`, `get_journey_planner` (`rail`, `bus`) | `GET /cr/api/journey-planner/v31` |
| `get_journey_planner` (`mix`) | `GET /cr/api/journey-planner3/v31` |
| Bus tools (route lookup) | `GET /cr/nearme/v3/gtfs/routes` |
| Bus tools (stops on the route) | `POST /rt/arrivaltime/v2/stops/agency` |
| `track_bus` | `POST /rt/arrivaltime/v3/realtime/bus` |
| `bus_arrival_est` | `POST /rt/eta/v4/getStopBuses` |
| `get_announcement` | `GET /ptw/info/myrapid/wordpressPost/v2` |

These endpoints are undocumented. The behaviour below was observed in December 2026 and explains code that may otherwise look odd:

- **Route IDs differ from route numbers.** `T789` is `T7890` internally, so the bus tools look the route up first.
- **A wrong ID is not an error.** The `POST` endpoints answer HTTP 200 with an empty body, which `api()` returns as `null`.
- **Live buses need both directions.** A route with stops in one direction can still report buses in the other. The same bus can appear in both, so `track_bus` keeps its newest position.
- **A bus at the stop is not in `incomingBus`.** `bus_arrival_est` also reads `realtime/bus` for buses whose `busstopId` is the queried stop and lists them as `at stop`.
- **There is no fare endpoint.** `get_fare` plans a rail trip for noon tomorrow and reads the fare from it. It matches stations by name because an interchange has a different ID on each line.
- **The planners differ.** `journey-planner3` ignores the rail and bus switches, so `mix` uses it and the other modes use `journey-planner`.
- **Dates fail silently.** The planner accepts badly formatted dates and plans for a different time, so `departure()` checks them first.
- **Unknown announcement tags return every post.** `transport_modes` only allows tags that Pulse recognises.

The live bus data also includes a driver ID. The tools leave it out on purpose. Please keep it that way.
