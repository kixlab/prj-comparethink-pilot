import { createHash } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import {
  defaultTask,
  tasks,
  taskCatalog,
  taskContext,
  unavailableTasks,
} from "../tasks/registry";
import type { Task } from "../tasks/types";
import { localizeTask } from "../tasks/localization";
import { readSse } from "../src/pilot/stream";
import { ACCESS_ERROR, accessGuard } from "./access";
import type { Configuration } from "../src/pilot/types";

function connectionSettings(env: Record<string, string | undefined>) {
  const url = new URL(
    env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1",
  );
  const path = url.pathname.replace(/\/+$/, "");
  const bedrock =
    /^bedrock-mantle\.[a-z0-9-]+\.api\.aws$/.test(url.hostname) ||
    /^bedrock-runtime\.[a-z0-9-]+\.amazonaws\.com$/.test(url.hostname);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.port && url.port !== "443") ||
    !(bedrock
      ? ["/v1", "/openai/v1"].includes(path)
      : url.hostname === "api.openai.com" && path === "/v1")
  )
    throw new Error(
      "OPENAI_BASE_URL must be an official OpenAI or regional Amazon Bedrock HTTPS API base URL",
    );
  if (bedrock && !env.OPENAI_MODEL?.trim())
    throw new Error(
      "Set OPENAI_MODEL to the Bedrock model or inference profile ID for this endpoint",
    );
  const project = env.OPENAI_PROJECT?.trim();
  if (project && /[\r\n]/.test(project))
    throw new Error("Invalid OPENAI_PROJECT");
  return {
    provider: bedrock ? "bedrock-responses" : "openai-responses",
    api_base_url: `${url.origin}${path}`,
    ...(project ? { project } : {}),
  };
}
function apiKeyError(
  env: Record<string, string | undefined>,
  provider: string,
) {
  const key = env.OPENAI_API_KEY?.trim();
  if (!key) return "Server OPENAI_API_KEY is not configured";
  if (provider === "bedrock-responses" && key.startsWith("sk-"))
    return "Bedrock is configured, but OPENAI_API_KEY still looks like an OpenAI-hosted key. Set it to your Bedrock API key and restart the server.";
  if (provider === "openai-responses" && key.startsWith("ABSK"))
    return "OPENAI_API_KEY looks like a Bedrock API key. Set OPENAI_BASE_URL to your regional Bedrock endpoint and restart the server.";
  return null;
}

export const REVIEW_TOOL = "get_attraction_reviews";
/** Most attractions one lookup returns, and most lookup rounds per chat reply. */
export const MAX_REVIEW_IDS = 10;
export const MAX_TOOL_ROUNDS = 4;
const hasReviews = (task: Task) =>
  task.kind === "travelplanner" && Boolean(task.attraction_reviews);
// Only the idea task may search the web; planning tasks must stay within their fixed data. The
// RealTravel trip adds one local tool that returns the task's own attraction reviews.
function modelTools(task: Task) {
  if (task.kind === "liveidea") return [{ type: "web_search" }];
  if (hasReviews(task))
    return [
      {
        type: "function",
        name: REVIEW_TOOL,
        description: `Returns the visitor reviews supplied with this task (star rating 1-5 and text, up to 10 per attraction) for attractions in the task's attraction list. Pass attraction IDs such as "A012"; at most ${MAX_REVIEW_IDS} per call.`,
        parameters: {
          type: "object",
          properties: {
            attraction_ids: {
              type: "array",
              items: { type: "string" },
              description: "Attraction IDs from the attraction list.",
            },
          },
          required: ["attraction_ids"],
          additionalProperties: false,
        },
        strict: true,
      },
    ];
  return undefined;
}
/** Runs the review lookup on the task's own data. Never reaches outside the task. */
export function lookUpReviews(task: Task, rawArguments: unknown) {
  if (task.kind !== "travelplanner" || !task.attraction_reviews)
    return { output: { error: "No reviews are available for this task." } };
  let ids: unknown;
  try {
    ids = JSON.parse(String(rawArguments)).attraction_ids;
  } catch {
    ids = undefined;
  }
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string"))
    return {
      output: { error: "attraction_ids must be an array of attraction IDs." },
    };
  const rows = Object.values(task.reference_information).flatMap((section) =>
    Array.isArray(section) ? section : [],
  );
  const requested = [...new Set(ids.map((id) => id.trim().toUpperCase()))];
  const used = requested.slice(0, MAX_REVIEW_IDS);
  const found = used.flatMap((id) => {
    const row = rows.find((r) => r.ID === id);
    const reviews = task.attraction_reviews?.[id];
    return row && reviews
      ? [{ attraction_id: id, name: String(row.Name), reviews }]
      : [];
  });
  const unknown = used.filter(
    (id) => !found.some((f) => f.attraction_id === id),
  );
  return {
    output: {
      results: found,
      ...(unknown.length ? { unknown_ids: unknown } : {}),
      ...(requested.length > used.length
        ? { not_returned_ids: requested.slice(MAX_REVIEW_IDS) }
        : {}),
    },
    summary: {
      attraction_ids: used,
      found: found.map((f) => ({
        attraction_id: f.attraction_id,
        name: f.name,
        reviews: f.reviews.length,
      })),
      unknown_ids: unknown,
      review_count: found.reduce((n, f) => n + f.reviews.length, 0),
    },
  };
}
// The planning preamble is unchanged from earlier versions so those tasks keep the same model instructions.
function systemPreamble(task: Task) {
  if (hasReviews(task))
    return `You are collaborating with a participant who is planning this trip for themselves, following their own interests. Respond to their chat in their language. Use only the provided task data, the conversation, and reviews returned by ${REVIEW_TOOL}. Attraction reviews are not included below; look them up by attraction ID when they matter. The participant chooses and submits their final itinerary. Do not claim that a response has been submitted. No reference solution is supplied.\n\n`;
  if (task.kind === "liveidea")
    return "You are collaborating with a participant on the research idea task provided below. Respond to their chat in their language. You may search the web when it helps; name the sources you rely on. The participant writes and submits their own final idea. Do not claim that a response has been submitted. No reference idea is supplied.\n\n";
  return "You are collaborating with a participant on the planning task provided below. Respond to their chat in their language. Use only the provided task and conversation. The participant chooses and submits their final answer. Do not claim that a response has been submitted. No reference solution is supplied.\n\n";
}
export function makeConfiguration(
  env: Record<string, string | undefined>,
  version: string,
  commit: string,
  task: Task = defaultTask,
): Configuration {
  const connection = connectionSettings(env);
  const maxTokens = Number(env.OPENAI_MAX_OUTPUT_TOKENS || 4096);
  if (!Number.isInteger(maxTokens) || maxTokens < 1)
    throw new Error("Invalid OPENAI_MAX_OUTPUT_TOKENS");
  const generation: Configuration["generation"] = {
    max_output_tokens: maxTokens,
  };
  if (env.OPENAI_TEMPERATURE) {
    const temperature = Number(env.OPENAI_TEMPERATURE);
    if (!Number.isFinite(temperature) || temperature < 0 || temperature > 2)
      throw new Error("Invalid OPENAI_TEMPERATURE");
    generation.temperature = temperature;
  }
  if (env.OPENAI_REASONING_EFFORT)
    generation.reasoning = { effort: env.OPENAI_REASONING_EFFORT };
  const fixed = {
    task,
    ...connection,
    model: env.OPENAI_MODEL?.trim() || "gpt-4.1-mini",
    generation,
    ...(modelTools(task) ? { tools: modelTools(task) } : {}),
    system_prompt: systemPreamble(task) + JSON.stringify(taskContext(task)),
    app_version: version,
    app_commit: commit,
  };
  return {
    ...fixed,
    config_id: createHash("sha256").update(JSON.stringify(fixed)).digest("hex"),
    api_ready: !apiKeyError(env, connection.provider),
  };
}
export function providerPayload(config: Configuration, messages: unknown) {
  if (!Array.isArray(messages) || !messages.length)
    throw new Error("Invalid messages");
  const chat = messages.map((m) => {
    if (
      !m ||
      typeof m !== "object" ||
      Object.keys(m).some((k) => !["role", "content"].includes(k)) ||
      !["user", "assistant"].includes(m.role) ||
      typeof m.content !== "string"
    )
      throw new Error("Only role/content chat messages are accepted");
    return { role: m.role, content: m.content };
  });
  if (chat.at(-1)?.role !== "user")
    throw new Error("The final message must be from the user");
  return {
    model: config.model,
    ...config.generation,
    store: false,
    stream: true,
    ...(config.tools ? { tools: config.tools } : {}),
    instructions: config.system_prompt,
    input: chat,
  };
}
async function readBody(req: IncomingMessage) {
  req.setEncoding("utf8");
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (Buffer.byteLength(body) > 2_000_000)
      throw new Error("Request too large");
  }
  return JSON.parse(body);
}
function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
}
// Dependency injection is used only by automated tests; no mock route or client-side API key exists.
export function pilotPlugin(
  env: Record<string, string | undefined>,
  version: string,
  commit: string,
  upstream: typeof fetch = fetch,
): Plugin {
  const configurations = tasks.flatMap((task) =>
    (unavailableTasks.has(task.task_id) ? [] : (["en", "ko"] as const)).map(
      (language) =>
        makeConfiguration(env, version, commit, localizeTask(task, language)),
    ),
  );
  const configurationById = new Map(
    configurations.map((config) => [config.config_id, config]),
  );
  const sessionBindings = new Map<string, string>();
  const hasAccess = accessGuard(env);
  function install(server: { middlewares: { use: (handler: any) => void } }) {
    server.middlewares.use(
      async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const path = req.url?.split("?")[0];
        if (!["/api/config", "/api/chat", "/api/tasks"].includes(path ?? ""))
          return next();
        // Avoid cross-origin use of this credentialed local API.
        if (
          req.headers.origin &&
          req.headers.origin !==
            (env.PILOT_PUBLIC_ORIGIN ||
              `${(req.socket as any).encrypted ? "https" : "http"}://${req.headers.host}`)
        )
          return json(res, 403, {
            error: "Cross-origin requests are disabled",
          });
        if (!hasAccess(req)) return json(res, 401, { error: ACCESS_ERROR });
        if (path === "/api/tasks")
          return req.method === "GET"
            ? json(res, 200, taskCatalog)
            : json(res, 405, { error: "GET only" });
        if (path === "/api/config") {
          if (req.method !== "GET")
            return json(res, 405, { error: "GET only" });
          const params = new URL(req.url ?? "/api/config", "http://localhost")
            .searchParams;
          const taskId = params.get("task_id") ?? defaultTask.task_id;
          if (unavailableTasks.has(taskId))
            return json(res, 503, { error: unavailableTasks.get(taskId) });
          const language = params.get("language") ?? "en";
          if (!["en", "ko"].includes(language))
            return json(res, 400, { error: "Unknown language" });
          const selected = configurations.find(
            (config) =>
              config.task.task_id === taskId &&
              config.task.language === language,
          );
          return selected
            ? json(res, 200, selected)
            : json(res, 404, { error: "Unknown task" });
        }
        if (req.method !== "POST")
          return json(res, 405, { error: "POST only" });
        const abort = new AbortController();
        const deadline = setTimeout(
          () => abort.abort(new Error("Upstream timeout (300 seconds)")),
          300_000,
        );
        res.on("close", () => abort.abort());
        let streaming = false;
        let phase = "validation";
        const send = (event: unknown) => {
          if (!res.destroyed) res.write(`data: ${JSON.stringify(event)}\n\n`);
        };
        try {
          const body = await readBody(req);
          if (
            Object.keys(body).some(
              (k) =>
                !["session_id", "request_id", "config_id", "messages"].includes(
                  k,
                ),
            )
          )
            return json(res, 400, {
              error:
                "Only session/request IDs, config ID and chat messages are accepted",
            });
          if (
            typeof body.session_id !== "string" ||
            typeof body.request_id !== "string"
          )
            return json(res, 400, { error: "Missing session/request ID" });
          const config = configurationById.get(body.config_id);
          if (!config)
            return json(res, 409, {
              error:
                "Session configuration changed. End and export this session; start a new session to use the new configuration.",
            });
          const boundConfig = sessionBindings.get(body.session_id);
          if (boundConfig && boundConfig !== config.config_id)
            return json(res, 409, {
              error:
                "This session is already bound to a different task or model configuration. Start a new session to change tasks.",
            });
          const payload = providerPayload(config, body.messages);
          const credentialError = apiKeyError(env, config.provider);
          if (credentialError)
            return json(res, 503, {
              error: credentialError,
            });
          sessionBindings.set(body.session_id, config.config_id);
          phase = "upstream";
          // Function-tool rounds: run the task's own review lookup and continue the same reply.
          // store is false, so each round resends the conversation plus earlier calls and outputs.
          let input: unknown[] = payload.input;
          const roundUsage: unknown[] = [];
          for (let round = 0; ; round++) {
            const lastRound = round >= MAX_TOOL_ROUNDS;
            const response = await upstream(
              `${config.api_base_url}/responses`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: `Bearer ${env.OPENAI_API_KEY?.trim()}`,
                  ...(config.project
                    ? { "OpenAI-Project": config.project }
                    : {}),
                },
                body: JSON.stringify({
                  ...payload,
                  input,
                  // After the last allowed lookup round the model must answer in text.
                  ...(lastRound && hasReviews(config.task)
                    ? { tool_choice: "none" }
                    : {}),
                }),
                signal: abort.signal,
                redirect: "error",
              },
            );
            if (!response.ok) {
              // Server console only: the provider's reason helps diagnose rejected tool rounds.
              const detail = (await response.text().catch(() => "")).slice(
                0,
                2000,
              );
              console.warn(
                `[pilot] Model API HTTP ${response.status} (round ${round + 1}): ${detail}`,
              );
              if (!streaming)
                return json(res, response.status, {
                  error: `Model API returned HTTP ${response.status}`,
                });
              send({
                type: "failed",
                error: `Model API returned HTTP ${response.status} after a review lookup`,
              });
              res.end();
              return;
            }
            if (!response.body) throw new Error("Empty upstream stream");
            if (!streaming) {
              res.writeHead(200, {
                "Content-Type": "text/event-stream; charset=utf-8",
                "Cache-Control": "no-cache, no-transform",
                "X-Accel-Buffering": "no",
              });
              res.flushHeaders();
              streaming = true;
            }
            let completed: { id?: string; usage?: unknown } | null = null;
            let failed = false;
            const calls: {
              call_id: string;
              name: string;
              arguments: string;
            }[] = [];
            for await (const event of readSse(response.body)) {
              if (event.type === "response.created")
                send({
                  type: "created",
                  response_id: event.response?.id,
                  model: event.response?.model,
                });
              if (
                event.type === "response.output_text.delta" ||
                event.type === "response.refusal.delta"
              )
                send({ type: "delta", text: event.delta ?? "" });
              // Relay what the model searched and opened so the session log records it.
              if (
                (event.type === "response.output_item.added" ||
                  event.type === "response.output_item.done") &&
                event.item?.type === "web_search_call"
              )
                send({
                  type: "web_search",
                  phase: event.type.endsWith("added") ? "started" : "done",
                  call_id: event.item.id ?? null,
                  status: event.item.status ?? null,
                  action: event.item.action ?? null,
                });
              if (event.item?.type === "function_call") {
                if (event.type === "response.output_item.added")
                  send({
                    type: "tool_call",
                    phase: "started",
                    call_id: event.item.call_id ?? null,
                    name: event.item.name ?? null,
                  });
                if (event.type === "response.output_item.done")
                  calls.push({
                    call_id: String(event.item.call_id),
                    name: String(event.item.name),
                    arguments: String(event.item.arguments ?? ""),
                  });
              }
              if (event.type === "response.completed") {
                completed = event.response ?? {};
                break;
              }
              if (
                ["response.failed", "response.incomplete", "error"].includes(
                  event.type,
                )
              ) {
                send({
                  type: "failed",
                  error: event.type,
                  details:
                    event.response?.incomplete_details ??
                    event.response?.error?.code ??
                    event.code ??
                    null,
                });
                failed = true;
                break;
              }
            }
            if (failed) break;
            if (!completed) {
              send({
                type: "failed",
                error: "Stream ended without a completion event",
              });
              break;
            }
            if (calls.length && !lastRound && hasReviews(config.task)) {
              roundUsage.push(completed.usage ?? null);
              const outputs = calls.map((call) => {
                const result =
                  call.name === REVIEW_TOOL
                    ? lookUpReviews(config.task, call.arguments)
                    : { output: { error: `Unknown tool ${call.name}` } };
                send({
                  type: "tool_call",
                  phase: "done",
                  call_id: call.call_id,
                  name: call.name,
                  arguments: call.arguments,
                  ...(result.summary ? { result: result.summary } : {}),
                  ...("error" in result.output
                    ? { error: result.output.error }
                    : {}),
                });
                return {
                  type: "function_call_output",
                  call_id: call.call_id,
                  output: JSON.stringify(result.output),
                };
              });
              input = [
                ...input,
                ...calls.map((call) => ({ type: "function_call", ...call })),
                ...outputs,
              ];
              continue;
            }
            send({
              type: "completed",
              response_id: completed.id,
              usage: completed.usage,
              ...(roundUsage.length
                ? { tool_round_usage: [...roundUsage, completed.usage ?? null] }
                : {}),
            });
            break;
          }
          res.end();
        } catch (e) {
          const error = abort.signal.aborted
            ? "AI request interrupted or timed out"
            : e instanceof Error
              ? e.message
              : String(e);
          if (streaming) {
            send({ type: "failed", error });
            res.end();
          } else if (!res.destroyed)
            json(res, phase === "validation" ? 400 : 502, { error });
        } finally {
          clearTimeout(deadline);
        }
      },
    );
  }
  return {
    name: "comparethink-pilot",
    configureServer: install,
    configurePreviewServer: install,
  };
}
