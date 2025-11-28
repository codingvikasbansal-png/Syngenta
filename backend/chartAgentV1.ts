// ChartAgent.ts
import "dotenv/config";
import { DataSource } from "typeorm";
import { SqlDatabase } from "@langchain/classic/sql_db";
import { initChatModel, createAgent } from "langchain";
import { tool } from "langchain";
import express from "express";
import type { Request, Response } from "express";
import cors from "cors";

// -----------------------------------------------------------------------------
// DATABASE SETUP
// -----------------------------------------------------------------------------

const pgDataSource = new DataSource({
  type: "postgres",
  host: "localhost",
  port: 5432,
  username: "Syngenta",
  password: "",
  database: "syngenta",
  schema: "de-test-mt",
});

let dbInstance: SqlDatabase;

async function getDb() {
  if (!dbInstance) {
    await pgDataSource.initialize();
    dbInstance = await SqlDatabase.fromDataSourceParams({
      appDataSource: pgDataSource,
    });
  }
  return dbInstance;
}

async function getSchema() {
  const database = await getDb();
  return await database.getTableInfo();
}

// -----------------------------------------------------------------------------
// SQL TOOL
// -----------------------------------------------------------------------------

const runQueryTool = tool(
  async ({ sql }) => {
    const db = await getDb();
    return await db.run(sql);
  },
  {
    name: "run_sql_query",
    description: "Executes SQL query on PostgreSQL.",
    schema: {
      type: "object",
      properties: { sql: { type: "string" } },
      required: ["sql"],
    },
  }
);

// -----------------------------------------------------------------------------
// CHART TOOLS
// -----------------------------------------------------------------------------

export const pieChartTool = tool(
  ({ labels, values, type = "pie" }) => ({
    chartType: type,
    labels,
    series: values,
  }),
  {
    name: "generate_pie_or_donut_chart",
    description: "Creates Pie or Donut chart.",
    schema: {
      type: "object",
      properties: {
        labels: { type: "array", items: { type: "string" } },
        values: { type: "array", items: { type: "number" } },
        type: { type: "string", enum: ["pie", "donut"] },
      },
      required: ["labels", "values"],
    },
  }
);

export const barChartTool = tool(
  ({ labels, values, horizontal = false }) => ({
    chartType: horizontal ? "bar" : "column",
    series: [{ data: values }],
    xaxis: { categories: labels },
  }),
  {
    name: "generate_bar_or_column_chart",
    description: "Creates Bar/Column chart.",
    schema: {
      type: "object",
      properties: {
        labels: { type: "array", items: { type: "string" } },
        values: { type: "array", items: { type: "number" } },
        horizontal: { type: "boolean" },
      },
      required: ["labels", "values"],
    },
  }
);

export const lineAreaChartTool = tool(
  ({ labels, values, area = false }) => ({
    chartType: area ? "area" : "line",
    series: [{ data: values }],
    xaxis: { categories: labels },
  }),
  {
    name: "generate_line_or_area_chart",
    description: "Creates Line/Area chart.",
    schema: {
      type: "object",
      properties: {
        labels: { type: "array", items: { type: "string" } },
        values: { type: "array", items: { type: "number" } },
        area: { type: "boolean" },
      },
      required: ["labels", "values"],
    },
  }
);

export const scatterChartTool = tool(
  ({ points }) => ({
    chartType: "scatter",
    series: [{ data: points }],
  }),
  {
    name: "generate_scatter_chart",
    description: "Creates Scatter chart.",
    schema: {
      type: "object",
      properties: {
        points: {
          type: "array",
          items: {
            type: "array",
            items: { type: "number" },
            minItems: 2,
            maxItems: 2,
          },
        },
      },
      required: ["points"],
    },
  }
);

export const heatmapChartTool = tool(
  ({ series }) => ({
    chartType: "heatmap",
    series,
  }),
  {
    name: "generate_heatmap_chart",
    description: "Creates Heatmap chart.",
    schema: {
      type: "object",
      properties: {
        series: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              data: { type: "array", items: { type: "number" } },
            },
          },
        },
      },
      required: ["series"],
    },
  }
);

export const treemapChartTool = tool(
  ({ items }) => ({
    chartType: "treemap",
    series: [{ data: items }],
  }),
  {
    name: "generate_treemap_chart",
    description: "Creates Treemap chart.",
    schema: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              x: { type: "string" },
              y: { type: "number" },
            },
          },
        },
      },
      required: ["items"],
    },
  }
);

export const radarChartTool = tool(
  ({ labels, values }) => ({
    chartType: "radar",
    series: [{ data: values }],
    labels,
  }),
  {
    name: "generate_radar_chart",
    description: "Creates Radar chart.",
    schema: {
      type: "object",
      properties: {
        labels: { type: "array", items: { type: "string" } },
        values: { type: "array", items: { type: "number" } },
      },
      required: ["labels", "values"],
    },
  }
);

export const candlestickChartTool = tool(
  ({ candles }) => ({
    chartType: "candlestick",
    series: [{ data: candles }],
  }),
  {
    name: "generate_candlestick_chart",
    description: "Creates Candlestick chart.",
    schema: {
      type: "object",
      properties: {
        candles: {
          type: "array",
          items: {
            type: "array",
            items: { type: "number" },
            minItems: 5,
            maxItems: 5,
          },
        },
      },
      required: ["candles"],
    },
  }
);

// -----------------------------------------------------------------------------
// PIE CHART AGENT
// -----------------------------------------------------------------------------

async function createPieChartAgent() {
  const model = await initChatModel("gpt-4o",{verbose: true});
  const schema = await getSchema();

  const systemPrompt = `
You are a pie-chart generation AI.
Use ONLY SQL via run_sql_query.
After SQL, always call one chart tool.
Return ONLY final chart JSON.
Schema:
${schema}
`;

  return await createAgent({
    model,
    systemPrompt,
    tools: [
      runQueryTool,
      pieChartTool,
      barChartTool,
      lineAreaChartTool,
      scatterChartTool,
      heatmapChartTool,
      treemapChartTool,
      radarChartTool,
      candlestickChartTool,
    ],
  });
}

// -----------------------------------------------------------------------------
// GENERATE RAW MESSAGES
// -----------------------------------------------------------------------------

export async function generatePieChart(userQuery: string) {
  const agent = await createPieChartAgent();
  const response = await agent.invoke({
    messages: [{ role: "user", content: userQuery }],
  });
  return response.messages;
}

// -----------------------------------------------------------------------------
// TOOL CALL DETECTION (last 3 messages only)
// -----------------------------------------------------------------------------

function findRecentToolCallMessage(messages: any[]) {
  const lastThree = messages.slice(-3);

  const toolMsg = lastThree.find(
    (m: any) =>
      m?.additional_kwargs?.tool_calls &&
      Array.isArray(m.additional_kwargs.tool_calls) &&
      m.additional_kwargs.tool_calls.length > 0
  );

  return toolMsg ?? null;
}

// Normalize tool call
function normalizeToolCallForAssistantUI(toolCallRaw: any) {
  let args =
    toolCallRaw.function?.arguments ??
    toolCallRaw.arguments ??
    toolCallRaw.args ??
    "{}";

  if (typeof args !== "string") {
    try {
      args = JSON.stringify(args);
    } catch {
      args = "{}";
    }
  }

  return {
    id: toolCallRaw.id,
    type: "function",
    function: {
      name:
        toolCallRaw.function?.name ??
        toolCallRaw.name ??
        "unknown_tool",
      // arguments: JSON.parse(args),
      arguments: args,
    },
  };
}

// -----------------------------------------------------------------------------
// EXPRESS API
// -----------------------------------------------------------------------------

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

app.post("/chart-data", async (req: Request, res: Response) => {
  try {
    const { query } = req.body;

    if (!query) {
      return res.status(400).json({ error: "Missing 'query' in request body" });
    }

    const messages = await generatePieChart(query);

    // Check last 3 messages for tool calls
    const toolCallMessage = findRecentToolCallMessage(messages);

    if (toolCallMessage) {
      const rawToolCall = toolCallMessage.additional_kwargs.tool_calls[0];
      const toolCall = normalizeToolCallForAssistantUI(rawToolCall);

      return res.json({
        role: "assistant",
        content: toolCallMessage.content || "",
        toolCalls: [toolCall],
      });
    }

    // ❗ No tool calls → return ONLY current (last) message
    const last = messages.at(-1);

let finalContent = "";

if (Array.isArray(last?.content)) {
  finalContent = last.content[0]?.text as string|| "";
} else if (typeof last?.content === "string") {
  finalContent = last.content;
} else {
  finalContent = String(last?.content ?? "");
}

return res.json({
  role: "assistant",
  content: finalContent
});
  } catch (error: any) {
    console.error("Error /chart-data:", error);
    return res.status(500).json({
      error: error.message || "Unexpected server error",
    });
  }
});

// -----------------------------------------------------------------------------
// START SERVER
// -----------------------------------------------------------------------------

app.listen(PORT, () => {
  console.log(`🚀 Chart Agent API running at http://localhost:${PORT}`);
});
