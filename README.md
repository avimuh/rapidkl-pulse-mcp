# RapidKL Pulse MCP Server [![MIT licensed](https://img.shields.io/github/license/avimuh/MyRapidPulse_MCP)](LICENSE)

A [Model Context Protocol](https://modelcontextprotocol.io) server that gives AI assistants live Rapid KL transit data: bus positions, arrival estimates, rail fares, journey plans and service announcements.

> [!NOTE]
> This is an unofficial project. It is not affiliated with or endorsed by Rapid KL or Prasarana. It uses undocumented endpoints of the MyRapid Pulse app, which can change or stop working without notice.

<details>
<summary>Table of Contents</summary>

- [Overview](#overview)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Tools](#tools)
- [Examples](#examples)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [License](#license)

</details>

## Overview

With this server connected, you can ask your assistant things like:

- "Where is the T789 bus right now, and when does it reach The Vertical?"
- "How much is the LRT from Universiti to KLCC?"
- "Get me from KL Sentral to Bukit Bintang, leaving at 9 tomorrow morning, with as few changes as possible."
- "Are there any delays on the Kelana Jaya Line?"

It covers Rapid KL buses and Klang Valley rail. It needs no account or API key, and every tool is read-only. It runs on your machine and talks to your MCP client over stdio.

## Installation

You need [Node.js](https://nodejs.org) 18 or later and an internet connection. The server is not published on npm, so build it from source:

```bash
git clone https://github.com/avimuh/MyRapidPulse_MCP.git
cd MyRapidPulse_MCP
npm install
npm run build
```

This creates `dist/index.js`, the file your MCP client starts.

## Quick Start

Connect the server to your client, then ask it a question such as "When is the next T789 bus at The Vertical?"

### Claude Code

Run this from the repository folder:

```bash
claude mcp add --scope user rapidkl -- node "$PWD/dist/index.js"
```

### Claude Desktop

Add this to `claude_desktop_config.json`, using the absolute path to your copy:

```json
{
  "mcpServers": {
    "rapidkl": {
      "command": "node",
      "args": ["/absolute/path/to/MyRapidPulse_MCP/dist/index.js"]
    }
  }
}
```

| System | Config file |
| --- | --- |
| macOS | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Windows | `%APPDATA%\Claude\claude_desktop_config.json` |
| Linux | `~/.config/Claude/claude_desktop_config.json` |

Quit Claude Desktop completely and open it again to load the server.

### VS Code

Run `MCP: Open User Configuration` from the Command Palette, or create `.vscode/mcp.json` in your workspace, and add:

```json
{
  "servers": {
    "rapidkl": {
      "command": "node",
      "args": ["/absolute/path/to/MyRapidPulse_MCP/dist/index.js"]
    }
  }
}
```

### Other clients

Any MCP client that supports stdio servers can run it. Set the command to `node` and the only argument to the absolute path of `dist/index.js`.

## Tools

| Tool | What it does | Parameters |
| --- | --- | --- |
| [`track_bus`](docs/tools.md#track_bus) | Live positions of the buses on a route, nearest first, with ETA to your nearest stop | `location`, `route` |
| [`bus_arrival_est`](docs/tools.md#bus_arrival_est) | Arrival estimates at the route's stop nearest to you, including buses at the stop | `location`, `route` |
| [`get_fare`](docs/tools.md#get_fare) | Rail fare between two stations | `frm`, `to` |
| [`get_journey_planner`](docs/tools.md#get_journey_planner) | Journey options between two coordinates | `from_long`, `from_lat`, `to_long`, `to_lat`, `mode`, `journey_type`, `departure_datetime` |
| [`get_stations`](docs/tools.md#get_stations) | Search for stations, bus stops and places by name | `input` |
| [`get_all_stations`](docs/tools.md#get_all_stations) | Every rail station, grouped by line | none |
| [`get_announcement`](docs/tools.md#get_announcement) | Service announcements, newest first | `transport_modes`, `number_to_display`, `page` (all optional) |

## Examples

Tools return plain text that both people and models can read.

`bus_arrival_est` with `{"location": "the vertical", "route": "T789"}`:

```text
Route T789: Stesen LRT Universiti ~ Universiti Malaya via Pantai Hillpark
Location: KL1399 THE VERTICAL (3.110191, 101.666002)
Direction 0, stop KL1399 THE VERTICAL (1000226), 0 m away
- WB8354K: 15 min (23:16), 8 stops away
- WA3697N: 15 min (23:17), 8 stops away
- WA9453M: 16 min (23:18), 7 stops away
Next departures from the first stop: 23:30
```

`get_fare` with `{"frm": "KJ19", "to": "KJ10"}`:

```text
UNIVERSITI (KJ19) → KLCC (KJ10)
Adult: RM 3.10
Cash: RM 3.10
Cashless: RM 2.70
Concession: RM 1.50
Standard: RM 3.10
```

See the [tool reference](docs/tools.md) for an example of every tool.

## Documentation

- [docs/tools.md](docs/tools.md): parameters, sample output and error messages for each tool.
- [docs/faq.md](docs/faq.md): setup problems, missing buses, fares and privacy.
- [docs/development.md](docs/development.md): project layout, testing, adding a tool, and how the Pulse API behaves.
- [Model Context Protocol documentation](https://modelcontextprotocol.io)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk)

## Contributing

Issues and pull requests are welcome at <https://github.com/avimuh/MyRapidPulse_MCP>. Run `npm run build` and `npm test` before you open a pull request. See [docs/development.md](docs/development.md) to get started.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
