import fs from "node:fs";
import path from "node:path";
import { getOptionalEnv, requireEnv, ROOT_DIR } from "./lib/env.js";

interface N8nNode {
  name: string;
  type: string;
  credentials?: Record<string, { id?: string; name?: string }>;
  [key: string]: unknown;
}

interface N8nWorkflowPayload {
  name: string;
  nodes: N8nNode[];
  connections: Record<string, unknown>;
  settings?: Record<string, unknown>;
}

interface N8nWorkflowResponse {
  id: string;
  name: string;
  active: boolean;
  nodes: N8nNode[];
  connections: Record<string, unknown>;
}

function sanitizePlaceholderCredentials(nodes: N8nNode[]): N8nNode[] {
  return nodes.map((node) => {
    if (!node.credentials) return node;
    const cleanedCreds: Record<string, { id?: string; name?: string }> = {};
    for (const [key, val] of Object.entries(node.credentials)) {
      if (val?.id && !val.id.endsWith("_CREDENTIAL_ID")) {
        cleanedCreds[key] = val;
      }
    }
    const next = { ...node };
    if (Object.keys(cleanedCreds).length > 0) {
      next.credentials = cleanedCreds;
    } else {
      delete next.credentials;
    }
    return next;
  });
}

async function n8nFetch<T>(
  baseUrl: string,
  apiKey: string,
  endpoint: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(`${baseUrl.replace(/\/$/, "")}${endpoint}`, {
    ...init,
    headers: {
      "X-N8N-API-KEY": apiKey,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`n8n API ${res.status} (${endpoint}): ${text.slice(0, 400)}`);
  }
  return JSON.parse(text) as T;
}

async function main() {
  const baseUrl = getOptionalEnv("N8N_API_URL", "http://localhost:5678")!;
  const apiKey = requireEnv("N8N_API_KEY");

  const workflowsDir = path.join(ROOT_DIR, "n8n-workflows");
  const files = fs
    .readdirSync(workflowsDir)
    .filter((f) => f.endsWith(".json"))
    .sort();

  const existingList = await n8nFetch<{ data: Array<{ id: string; name: string }> }>(
    baseUrl,
    apiKey,
    "/api/v1/workflows?limit=100"
  );
  const existingByName = new Map(existingList.data.map((w) => [w.name, w.id]));

  for (const file of files) {
    const raw = JSON.parse(
      fs.readFileSync(path.join(workflowsDir, file), "utf-8")
    ) as N8nWorkflowPayload;

    const payload: N8nWorkflowPayload = {
      name: raw.name,
      nodes: sanitizePlaceholderCredentials(raw.nodes),
      connections: raw.connections,
      settings: raw.settings ?? { executionOrder: "v1" },
    };

    const existingId = existingByName.get(payload.name);
    let saved: N8nWorkflowResponse;

    if (existingId) {
      saved = await n8nFetch<N8nWorkflowResponse>(
        baseUrl,
        apiKey,
        `/api/v1/workflows/${existingId}`,
        {
          method: "PUT",
          body: JSON.stringify(payload),
        }
      );
      console.log(`[n8n-deploy] Güncellendi: ${file} -> ID=${saved.id}`);
    } else {
      saved = await n8nFetch<N8nWorkflowResponse>(
        baseUrl,
        apiKey,
        "/api/v1/workflows",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );
      console.log(`[n8n-deploy] Yüklendi: ${file} -> ID=${saved.id}`);
    }

    // Verify by reading back from n8n
    const verified = await n8nFetch<N8nWorkflowResponse>(
      baseUrl,
      apiKey,
      `/api/v1/workflows/${saved.id}`
    );
    const connCount = Object.keys(verified.connections ?? {}).length;
    console.log(
      `[n8n-verify] OK | ${verified.name} | ${verified.nodes.length} node, ${connCount} bağlantı | ${baseUrl}/workflow/${verified.id}`
    );
  }
}

main().catch((err) => {
  console.error("[n8n-deploy] Hata:", err);
  process.exit(1);
});
