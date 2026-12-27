#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import * as pulse from "./pulse.js";

const server = new McpServer({ name: "rapidkl-pulse-mcp", version: "0.1.0" });
const annotations = { readOnlyHint: true };
const reply = async (text: Promise<string>) => ({ content: [{ type: "text" as const, text: await text }] });

const text = (description: string) => z.string().trim().min(1).describe(description);
const longitude = (description: string) => z.number().min(-180).max(180).describe(description);
const latitude = (description: string) => z.number().min(-90).max(90).describe(description);

server.registerTool(
  "get_fare",
  {
    description: "Rapid KL rail fare between two stations, by station ID. Bus stops and KTM stations have no fare lookup.",
    inputSchema: {
      frm: text("Origin rail station ID, e.g. KJ19"),
      to: text("Destination rail station ID, e.g. KJ10"),
    },
    annotations,
  },
  ({ frm, to }) => reply(pulse.getFare(frm, to)),
);

server.registerTool(
  "get_stations",
  {
    description: "Search Klang Valley stations, stops and places by name. Returns IDs and coordinates.",
    inputSchema: { input: text("Station, stop or place name, e.g. kl sentral") },
    annotations,
  },
  ({ input }) => reply(pulse.getStations(input)),
);

server.registerTool(
  "get_journey_planner",
  {
    description: "Plan a public transport journey between two coordinates in the Klang Valley.",
    inputSchema: {
      from_long: longitude("Origin longitude"),
      from_lat: latitude("Origin latitude"),
      to_long: longitude("Destination longitude"),
      to_lat: latitude("Destination latitude"),
      mode: z.enum(["mix", "bus", "rail"]).describe("Transport to use: mix, bus only or rail only"),
      journey_type: z.enum(["fastest", "least_transfer"]).describe("How to order the options"),
      departure_datetime: z
        .string()
        .describe("Malaysia time, YYYY-MM-DD HH:MM:SS; YYYY-MM-DD means the start of that day"),
    },
    annotations,
  },
  (args) => reply(pulse.getJourneyPlanner(args)),
);

server.registerTool(
  "get_all_stations",
  { description: "List every rail station by line, with IDs and coordinates.", annotations },
  () => reply(pulse.getAllStations()),
);

const busInput = {
  location: text('Where you are: "lat,lon", a place name, or a bus stop name or ID on the route'),
  route: text("Public bus route number, e.g. T789"),
};

server.registerTool(
  "track_bus",
  {
    description: "Live positions of the buses on a Rapid KL route, nearest to the location first, with ETA to the nearest stop. One snapshot per call.",
    inputSchema: busInput,
    annotations,
  },
  ({ location, route }) => reply(pulse.trackBus(location, route)),
);

server.registerTool(
  "bus_arrival_est",
  {
    description: "Estimated arrival of Rapid KL buses at the route's stop nearest to the location, per direction, including buses at the stop.",
    inputSchema: busInput,
    annotations,
  },
  ({ location, route }) => reply(pulse.busArrivalEst(location, route)),
);

server.registerTool(
  "get_announcement",
  {
    description: "Rapid KL service announcements, newest first.",
    inputSchema: {
      transport_modes: z
        .array(z.enum(pulse.TRANSPORT_MODES))
        .default([])
        .describe("Modes or lines to include; empty means all. Sri Petaling posts are under ampang-line."),
      number_to_display: z.number().int().min(1).max(20).default(5).describe("Announcements per page"),
      page: z.number().int().min(1).default(1).describe("Page number, starting at 1"),
    },
    annotations,
  },
  ({ transport_modes, number_to_display, page }) =>
    reply(pulse.getAnnouncement(transport_modes, number_to_display, page)),
);

await server.connect(new StdioServerTransport());
