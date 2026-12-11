/**
 * Cloud Ideate store — dreams / vision board / reflection questions / values.
 * Mirror journal: GET optional (null for guests), PUT requires JWT.
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
} from "@aws-sdk/lib-dynamodb";
// import { optionalUserJson, parseBearer, requireUserJson } from "./_shared/consciously-auth-http";
import { optionalUserJson, parseBearer } from "./_shared/consciously-auth-http";
import { requireWritableUserJson } from "./_shared/guest-readonly";
import { scheduleIndexIdeateBundle } from "./_shared/algolia-index-ideate";
import { withGuestSourceMirror } from "./_shared/guest-source-mirror-hook";
import { withGuestDateShift } from "./_shared/guest-date-shift";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const SK_STORE = "STORE";
/** DynamoDB item limit is 400 KB; leave margin. */
const MAX_STORE_BYTES = 350 * 1024;

function json(
  statusCode: number,
  payload: Record<string, unknown>,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
    },
    body: JSON.stringify(payload),
  };
}

function options(): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,PUT,OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type,Authorization,X-Medimade-Authorization,X-Guest-First-Launch",
      "Access-Control-Max-Age": "86400",
    },
    body: "",
  };
}

type IdeateCloudBundle = {
  version: 1;
  updatedAt: string;
  ideate: unknown;
  visionBoard: unknown;
  reflectionQuestions: unknown;
  values: unknown;
  regrets?: unknown;
  quotes?: unknown;
  manifesto?: unknown;
  story?: unknown;
  homePins?: unknown;
  manifestPins?: unknown;
};

function stripPinStore(raw: unknown, max: number): unknown {
  if (!raw || typeof raw !== "object") return { v: 1, pins: [] };
  const o = raw as Record<string, unknown>;
  const list = Array.isArray(o.pins)
    ? o.pins.filter((p) => p && typeof p === "object").slice(0, max)
    : [];
  return { v: 1, pins: list };
}

function isBundle(x: unknown): x is IdeateCloudBundle {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return o.version === 1 && typeof o.updatedAt === "string";
}

function stripDemoDreams(ideate: unknown): unknown {
  if (!ideate || typeof ideate !== "object") return ideate;
  const o = ideate as Record<string, unknown>;
  const dreams = Array.isArray(o.dreams) ? o.dreams : [];
  const kept = dreams.filter((d) => {
    if (!d || typeof d !== "object") return false;
    const r = d as Record<string, unknown>;
    if (r.demo === true) return false;
    if (typeof r.id === "string" && r.id.startsWith("demo-ideate-")) return false;
    return true;
  });
  const keepIds = new Set(
    kept
      .map((d) =>
        d && typeof d === "object" && typeof (d as { id?: unknown }).id === "string"
          ? (d as { id: string }).id
          : null,
      )
      .filter((id): id is string => Boolean(id)),
  );
  const subtasks = Array.isArray(o.subtasks)
    ? o.subtasks.filter(
        (s) =>
          s &&
          typeof s === "object" &&
          keepIds.has(String((s as { projectId?: unknown }).projectId ?? "")),
      )
    : [];
  const subIds = new Set(
    subtasks
      .map((s) =>
        s && typeof s === "object" && typeof (s as { id?: unknown }).id === "string"
          ? (s as { id: string }).id
          : null,
      )
      .filter((id): id is string => Boolean(id)),
  );
  const todos = Array.isArray(o.todos)
    ? o.todos.filter(
        (t) =>
          t &&
          typeof t === "object" &&
          subIds.has(String((t as { subtaskId?: unknown }).subtaskId ?? "")),
      )
    : [];
  const resistanceEntries = Array.isArray(o.resistanceEntries)
    ? o.resistanceEntries.filter(
        (r) =>
          r &&
          typeof r === "object" &&
          keepIds.has(String((r as { projectId?: unknown }).projectId ?? "")),
      )
    : [];
  return {
    ...o,
    v: 2,
    dreams: kept.slice(0, 200),
    subtasks: subtasks.slice(0, 500),
    todos: todos.slice(0, 2000),
    resistanceEntries: resistanceEntries.slice(0, 1000),
  };
}

function isUsableSelfRef(r: unknown): boolean {
  if (!r || typeof r !== "object") return false;
  const o = r as { mediaId?: unknown; url?: unknown; key?: unknown };
  if (typeof o.mediaId === "string" && o.mediaId.startsWith("demo-")) return false;
  return Boolean(
    (typeof o.url === "string" && o.url.trim()) ||
      (typeof o.key === "string" && o.key.trim()) ||
      (typeof o.mediaId === "string" && o.mediaId.trim()),
  );
}

function stripDemoVision(vision: unknown): unknown {
  if (!vision || typeof vision !== "object") {
    return {
      v: 2,
      items: [],
      selfReference: null,
      selfReferences: [],
      extraReferences: [],
    };
  }
  const o = vision as Record<string, unknown>;
  const items = Array.isArray(o.items)
    ? o.items.filter((i) => {
        if (!i || typeof i !== "object") return false;
        const id = (i as { id?: unknown }).id;
        return typeof id === "string" && !id.startsWith("demo-vb-") && !id.startsWith("demo-");
      })
    : [];
  // Photos of you: keep up to three (consciously-vision-board-likeness).
  // Was: only selfReference — selfReferences[] was dropped on every PUT.
  const listed = Array.isArray(o.selfReferences)
    ? o.selfReferences.filter(isUsableSelfRef).slice(0, 3)
    : [];
  let selfReference = listed[0] ?? o.selfReference ?? null;
  if (selfReference && !isUsableSelfRef(selfReference)) selfReference = null;
  const selfReferences = listed.length
    ? listed
    : selfReference
      ? [selfReference]
      : [];
  const extraReferences = Array.isArray(o.extraReferences)
    ? o.extraReferences
        .filter((r) => {
          if (!r || typeof r !== "object") return false;
          const id = (r as { id?: unknown }).id;
          return typeof id === "string" && !id.startsWith("demo-");
        })
        .slice(0, 3)
    : [];
  return {
    v: 2,
    items: items.slice(0, 48),
    selfReference: selfReferences[0] ?? null,
    selfReferences,
    extraReferences,
    ...(o.imageStyle === "illustrated" || o.imageStyle === "realistic"
      ? { imageStyle: o.imageStyle }
      : {}),
    ...(o.boardGrouped === true ? { boardGrouped: true } : {}),
    ...(o.defaultHeroSeeded === true ? { defaultHeroSeeded: true } : {}),
    ...(typeof o.howYouLook === "string" && o.howYouLook.trim()
      ? { howYouLook: o.howYouLook.trim().slice(0, 300) }
      : {}),
  };
}

function stripDemoQuestions(qs: unknown): unknown {
  if (!qs || typeof qs !== "object") return { v: 1, questions: [] };
  const o = qs as Record<string, unknown>;
  const questions = Array.isArray(o.questions)
    ? o.questions.filter((q) => {
        if (!q || typeof q !== "object") return false;
        const id = (q as { id?: unknown }).id;
        return typeof id === "string" && !id.startsWith("demo-rq-");
      })
    : [];
  return { v: 1, questions: questions.slice(0, 50) };
}

/** Soft add cap (consciously-manifest-foundations). Grandfathered lists may be larger. */
const VALUE_ADD_CAP = 10;
const VALUE_STORAGE_CEILING = 40;

function countStoredValues(values: unknown): number {
  if (!values || typeof values !== "object") return 0;
  const o = values as Record<string, unknown>;
  if (!Array.isArray(o.values)) return 0;
  return o.values.filter((v) => {
    if (!v || typeof v !== "object") return false;
    const r = v as { id?: unknown; text?: unknown };
    return (
      typeof r.id === "string" &&
      typeof r.text === "string" &&
      !r.id.startsWith("demo-val-") &&
      r.text.trim().length > 0
    );
  }).length;
}

function stripValues(values: unknown, existingValues?: unknown): unknown {
  if (!values || typeof values !== "object") return { v: 1, values: [] };
  const o = values as Record<string, unknown>;
  const list = Array.isArray(o.values)
    ? o.values.filter((v) => {
        if (!v || typeof v !== "object") return false;
        const r = v as { id?: unknown; text?: unknown };
        if (typeof r.id !== "string" || typeof r.text !== "string") return false;
        if (r.id.startsWith("demo-val-")) return false;
        return r.text.trim().length > 0;
      })
    : [];
  const prev = countStoredValues(existingValues);
  const maxAllowed = Math.min(
    VALUE_STORAGE_CEILING,
    Math.max(VALUE_ADD_CAP, prev),
  );
  return { v: 1, values: list.slice(0, maxAllowed) };
}

function stripRegrets(regrets: unknown): unknown {
  if (!regrets || typeof regrets !== "object") return { v: 1, regrets: [] };
  const o = regrets as Record<string, unknown>;
  const list = Array.isArray(o.regrets)
    ? o.regrets.filter((r) => {
        if (!r || typeof r !== "object") return false;
        const row = r as { id?: unknown; statement?: unknown };
        if (typeof row.id !== "string" || typeof row.statement !== "string") {
          return false;
        }
        if (row.id.startsWith("demo-regret-")) return false;
        return row.statement.trim().length > 0;
      })
    : [];
  return { v: 1, regrets: list.slice(0, 40) };
}

function stripQuotes(quotes: unknown): unknown {
  if (!quotes || typeof quotes !== "object") return { v: 1, quotes: [] };
  const o = quotes as Record<string, unknown>;
  const list = Array.isArray(o.quotes)
    ? o.quotes.filter((q) => {
        if (!q || typeof q !== "object") return false;
        const row = q as { id?: unknown; text?: unknown };
        if (typeof row.id !== "string" || typeof row.text !== "string") {
          return false;
        }
        if (row.id.startsWith("demo-quote-")) return false;
        return row.text.trim().length > 0;
      })
    : [];
  return { v: 1, quotes: list.slice(0, 40) };
}

function stripManifesto(manifesto: unknown): unknown {
  if (!manifesto || typeof manifesto !== "object") {
    return { v: 1, text: "", updatedAt: new Date().toISOString() };
  }
  const o = manifesto as Record<string, unknown>;
  const text = typeof o.text === "string" ? o.text.trim().slice(0, 400) : "";
  return {
    v: 1,
    text,
    updatedAt:
      typeof o.updatedAt === "string" && o.updatedAt.trim()
        ? o.updatedAt.trim()
        : new Date().toISOString(),
  };
}

function stripStory(story: unknown): unknown {
  if (!story || typeof story !== "object") {
    return {
      v: 1,
      draft: "",
      includeLifeAreas: true,
      includeValues: true,
      promptsDone: [],
      versions: [],
      activeVersionId: null,
      settleInFirst: false,
      fadeOutAtEnd: true,
      reminderEnabled: false,
      reminderTime: "22:30",
      reminderLastFiredDate: null,
      listenCount: 0,
      updatedAt: new Date().toISOString(),
    };
  }
  const o = story as Record<string, unknown>;
  const activeVersionId =
    typeof o.activeVersionId === "string" ? o.activeVersionId : null;
  /** By-topic narration sections: only the active / recorded / newest versions. */
  const versionRows = Array.isArray(o.versions)
    ? o.versions.filter((v) => v && typeof v === "object").slice(0, 40)
    : [];
  const keepSectionsFor = new Set<unknown>(
    versionRows
      .map((v) => v as Record<string, unknown>)
      .filter(
        (row, i) =>
          row.id === activeVersionId ||
          typeof row.audioId === "string" ||
          i >= versionRows.length - 3,
      )
      .slice(-6)
      .map((row) => row.id),
  );
  const stripSections = (raw: unknown) =>
    (Array.isArray(raw) ? raw : [])
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
      .slice(0, 40)
      .map((s) => ({
        promptId: typeof s.promptId === "string" ? s.promptId.slice(0, 80) : null,
        heading: typeof s.heading === "string" ? s.heading.slice(0, 120) : "",
        text: typeof s.text === "string" ? s.text.slice(0, 8000) : "",
        ...(typeof s.sourceHash === "string"
          ? { sourceHash: s.sourceHash.slice(0, 80) }
          : {}),
        ...(s.editedByUser === true ? { editedByUser: true } : {}),
        ...(typeof s.lifeAreaId === "string"
          ? { lifeAreaId: s.lifeAreaId.slice(0, 80) }
          : {}),
        ...(typeof s.startMs === "number" && Number.isFinite(s.startMs) && s.startMs >= 0
          ? { startMs: Math.round(s.startMs) }
          : {}),
        ...(Array.isArray(s.noteIds)
          ? {
              noteIds: s.noteIds
                .filter((id): id is string => typeof id === "string")
                .map((id) => id.slice(0, 80))
                .slice(0, 80),
            }
          : {}),
      }))
      .filter((s) => s.text.trim());
  const topicNotes = (Array.isArray(o.topicNotes) ? o.topicNotes : [])
    .filter((n): n is Record<string, unknown> => Boolean(n && typeof n === "object"))
    .slice(0, 200)
    .map((n) => ({
      id: typeof n.id === "string" ? n.id.slice(0, 80) : "",
      topicId: typeof n.topicId === "string" ? n.topicId.slice(0, 20) : "",
      text: typeof n.text === "string" ? n.text.slice(0, 4000) : "",
      source:
        n.source === "chat" || n.source === "voice" ? n.source : "typed",
      createdAt:
        typeof n.createdAt === "string" ? n.createdAt : new Date().toISOString(),
      updatedAt:
        typeof n.updatedAt === "string"
          ? n.updatedAt
          : typeof n.createdAt === "string"
            ? n.createdAt
            : new Date().toISOString(),
      ...(typeof n.processedHash === "string"
        ? { processedHash: n.processedHash.slice(0, 80) }
        : {}),
      ...(typeof n.fromMessageId === "string"
        ? { fromMessageId: n.fromMessageId.slice(0, 120) }
        : {}),
      ...(n.lineRewrites && typeof n.lineRewrites === "object"
        ? {
            lineRewrites: Object.fromEntries(
              Object.entries(n.lineRewrites as Record<string, unknown>)
                .filter(
                  (e): e is [string, string] =>
                    typeof e[1] === "string" && Boolean(e[0].trim() && e[1].trim()),
                )
                .slice(0, 60)
                .map(([k, v]) => [k.slice(0, 1000), v.slice(0, 1000)]),
            ),
          }
        : {}),
    }))
    .filter((n) => n.id && n.topicId && n.text.trim());
  const versions = versionRows.length
    ? versionRows
        .map((v) => {
          const row = v as Record<string, unknown>;
          const sections = keepSectionsFor.has(row.id)
            ? stripSections(row.sections)
            : [];
          const thirdPersonText =
            typeof row.thirdPersonText === "string"
              ? row.thirdPersonText.slice(0, 80_000)
              : "";
          return {
            id: typeof row.id === "string" ? row.id.slice(0, 80) : "",
            number: typeof row.number === "number" ? row.number : 1,
            thirdPersonText,
            wordCount:
              typeof row.wordCount === "number" ? row.wordCount : 0,
            createdAt:
              typeof row.createdAt === "string"
                ? row.createdAt
                : new Date().toISOString(),
            ...(typeof row.audioId === "string"
              ? { audioId: row.audioId.slice(0, 240) }
              : {}),
            ...(typeof row.pendingJobId === "string"
              ? { pendingJobId: row.pendingJobId.slice(0, 120) }
              : {}),
            ...(typeof row.narratedTextHash === "string"
              ? { narratedTextHash: row.narratedTextHash.slice(0, 80) }
              : {}),
            ...(typeof row.narratedAt === "string"
              ? { narratedAt: row.narratedAt }
              : {}),
            ...(typeof row.preparedAt === "string"
              ? { preparedAt: row.preparedAt }
              : {}),
            ...(sections.length ? { sections } : {}),
            ...(typeof row.inputHash === "string"
              ? { inputHash: row.inputHash.slice(0, 80) }
              : {}),
            ...(typeof row.narrationDurationSec === "number" &&
            Number.isFinite(row.narrationDurationSec) &&
            row.narrationDurationSec > 0
              ? { narrationDurationSec: row.narrationDurationSec }
              : {}),
            ...(row.narrationVoice === "first" || row.narrationVoice === "third"
              ? { narrationVoice: row.narrationVoice }
              : {}),
          };
        })
        .filter((v) => v.id && v.thirdPersonText)
    : [];
  const promptsDone = Array.isArray(o.promptsDone)
    ? o.promptsDone
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.slice(0, 120))
        .slice(0, 200)
    : [];
  return {
    v: 1,
    draft: typeof o.draft === "string" ? o.draft.slice(0, 120_000) : "",
    includeLifeAreas: o.includeLifeAreas !== false,
    includeValues: o.includeValues !== false,
    promptsDone,
    versions,
    activeVersionId:
      typeof o.activeVersionId === "string"
        ? o.activeVersionId.slice(0, 80)
        : null,
    settleInFirst: o.settleInFirst === true,
    fadeOutAtEnd: o.fadeOutAtEnd !== false,
    reminderEnabled: o.reminderEnabled === true,
    reminderTime:
      typeof o.reminderTime === "string" && /^\d{1,2}:\d{2}$/.test(o.reminderTime)
        ? o.reminderTime
        : "22:30",
    reminderLastFiredDate:
      typeof o.reminderLastFiredDate === "string"
        ? o.reminderLastFiredDate.slice(0, 32)
        : null,
    listenCount:
      typeof o.listenCount === "number" && o.listenCount >= 0
        ? Math.min(100_000, Math.floor(o.listenCount))
        : 0,
    topicNotes,
    topicNotesMigrated: o.topicNotesMigrated === true,
    narrationVoice: o.narrationVoice === "first" ? "first" : "third",
    updatedAt:
      typeof o.updatedAt === "string" && o.updatedAt.trim()
        ? o.updatedAt.trim()
        : new Date().toISOString(),
  };
}

function bundleHasUserContent(bundle: IdeateCloudBundle): boolean {
  const ideate = bundle.ideate as { dreams?: unknown[] } | null | undefined;
  const vision = bundle.visionBoard as
    | {
        items?: unknown[];
        selfReference?: { url?: string; key?: string } | null;
      }
    | null
    | undefined;
  const qs = bundle.reflectionQuestions as
    | { questions?: unknown[] }
    | null
    | undefined;
  const values = bundle.values as { values?: unknown[] } | null | undefined;
  const regrets = bundle.regrets as { regrets?: unknown[] } | null | undefined;
  const quotes = bundle.quotes as { quotes?: unknown[] } | null | undefined;
  const manifesto = bundle.manifesto as { text?: string } | null | undefined;
  const story = bundle.story as
    | { draft?: string; versions?: unknown[]; topicNotes?: unknown[] }
    | null
    | undefined;
  if ((ideate?.dreams?.length ?? 0) > 0) return true;
  if ((vision?.items?.length ?? 0) > 0) return true;
  if (vision?.selfReference?.url || vision?.selfReference?.key) return true;
  if ((qs?.questions?.length ?? 0) > 0) return true;
  if ((values?.values?.length ?? 0) > 0) return true;
  if ((regrets?.regrets?.length ?? 0) > 0) return true;
  if ((quotes?.quotes?.length ?? 0) > 0) return true;
  if ((manifesto?.text?.trim().length ?? 0) > 0) return true;
  if ((story?.draft?.trim().length ?? 0) > 0) return true;
  if ((story?.versions?.length ?? 0) > 0) return true;
  if ((story?.topicNotes?.length ?? 0) > 0) return true;
  return false;
}

// Was: export async function handler(  (wrapped for guest-source mirror)
async function handlerImpl(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return options();

  const table = process.env.IDEATE_TABLE_NAME?.trim();
  if (!table) return json(500, { error: "IDEATE_TABLE_NAME is not set" });

  if (method === "GET") {
    const token = parseBearer(event, null);
    const auth = await optionalUserJson(event, null);
    if (!auth?.sub) {
      // Distinguish "no/invalid session" from "authenticated empty account".
      // Invalid Bearer still returns authenticated:false so clients don't wipe local data.
      return json(200, {
        store: null,
        authenticated: false,
        ...(token ? { error: "Invalid or expired session" } : {}),
      });
    }
    const ownerId = auth.sub.trim();
    try {
      const out = await ddb.send(
        new GetCommand({
          TableName: table,
          Key: { pk: ownerId, sk: SK_STORE },
        }),
      );
      const row = out.Item as { store?: unknown } | undefined;
      if (!row?.store || !isBundle(row.store)) {
        return json(200, { store: null, authenticated: true });
      }
      return json(200, { store: row.store, authenticated: true });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "DynamoDB read failed";
      return json(500, { error: msg });
    }
  }

  if (method === "PUT") {
    // const auth = await requireUserJson(event);
    const auth = await requireWritableUserJson(event);
    if ("statusCode" in auth) return auth;
    const owner = auth as { sub: string; email?: string };
    const ownerId = owner.sub.trim();
    const ownerEmail = owner.email;

    let bodyRaw = event.body ?? "";
    if (event.isBase64Encoded && bodyRaw) {
      bodyRaw = Buffer.from(bodyRaw, "base64").toString("utf-8");
    }
    if (Buffer.byteLength(bodyRaw, "utf8") > MAX_STORE_BYTES) {
      return json(413, {
        error: `Ideate store exceeds max size (${MAX_STORE_BYTES} bytes)`,
      });
    }

    let body: { store?: unknown };
    try {
      body = JSON.parse(bodyRaw || "{}") as { store?: unknown };
    } catch {
      return json(400, { error: "Invalid JSON body" });
    }

    const incoming = body.store;
    if (!incoming || typeof incoming !== "object") {
      return json(400, { error: "`store` object is required" });
    }
    const o = incoming as Record<string, unknown>;

    let existingStore: IdeateCloudBundle | null = null;
    let existingValues: unknown = { v: 1, values: [] };
    let existingRegrets: unknown = { v: 1, regrets: [] };
    let existingQuotes: unknown = { v: 1, quotes: [] };
    let existingManifesto: unknown = {
      v: 1,
      text: "",
      updatedAt: new Date().toISOString(),
    };
    let existingStory: unknown = null;
    let existingHomePins: unknown = { v: 1, pins: [] };
    let existingManifestPins: unknown = { v: 1, pins: [] };
    /** Demo guests keep seed metadata on the same STORE row — must survive PUT. */
    let existingGuestDeviceSeed: unknown = undefined;
    try {
      const existingOut = await ddb.send(
        new GetCommand({
          TableName: table,
          Key: { pk: ownerId, sk: SK_STORE },
        }),
      );
      const existingRow = existingOut.Item as
        | { store?: unknown; guestDeviceSeed?: unknown }
        | undefined;
      if (existingRow && "guestDeviceSeed" in existingRow) {
        existingGuestDeviceSeed = existingRow.guestDeviceSeed;
      }
      if (
        existingRow?.store &&
        typeof existingRow.store === "object"
      ) {
        if (isBundle(existingRow.store)) {
          existingStore = existingRow.store;
        }
        const es = existingRow.store as {
          values?: unknown;
          regrets?: unknown;
          quotes?: unknown;
          manifesto?: unknown;
          story?: unknown;
          homePins?: unknown;
          manifestPins?: unknown;
        };
        if ("values" in es) existingValues = es.values;
        if ("regrets" in es) existingRegrets = es.regrets;
        if ("quotes" in es) existingQuotes = es.quotes;
        if ("manifesto" in es) existingManifesto = es.manifesto;
        if ("story" in es) existingStory = es.story;
        if ("homePins" in es) existingHomePins = es.homePins;
        if ("manifestPins" in es) existingManifestPins = es.manifestPins;
      }
    } catch {
      /* fall through */
    }

    const bundle: IdeateCloudBundle = {
      version: 1,
      updatedAt:
        typeof o.updatedAt === "string" && o.updatedAt.trim()
          ? o.updatedAt.trim()
          : new Date().toISOString(),
      ideate: stripDemoDreams(o.ideate),
      visionBoard: stripDemoVision(o.visionBoard),
      reflectionQuestions: stripDemoQuestions(o.reflectionQuestions),
      // Older clients omit fields — keep whatever is already stored.
      values:
        "values" in o
          ? stripValues(o.values, existingValues)
          : stripValues(existingValues, existingValues),
      regrets:
        "regrets" in o ? stripRegrets(o.regrets) : stripRegrets(existingRegrets),
      quotes:
        "quotes" in o ? stripQuotes(o.quotes) : stripQuotes(existingQuotes),
      manifesto:
        "manifesto" in o
          ? stripManifesto(o.manifesto)
          : stripManifesto(existingManifesto),
      story: "story" in o ? stripStory(o.story) : stripStory(existingStory),
      homePins:
        "homePins" in o
          ? stripPinStore(o.homePins, 3)
          : stripPinStore(existingHomePins, 3),
      manifestPins:
        "manifestPins" in o
          ? stripPinStore(o.manifestPins, 2)
          : stripPinStore(existingManifestPins, 2),
    };

    // Never let an empty PUT overwrite a non-empty account.
    if (
      existingStore &&
      bundleHasUserContent(existingStore) &&
      !bundleHasUserContent(bundle)
    ) {
      return json(409, {
        error: "Refusing to overwrite Ideate store with empty payload",
        store: existingStore,
      });
    }

    const encoded = JSON.stringify(bundle);
    if (Buffer.byteLength(encoded, "utf8") > MAX_STORE_BYTES) {
      return json(413, {
        error: `Ideate store exceeds max size (${MAX_STORE_BYTES} bytes)`,
      });
    }

    try {
      await ddb.send(
        new PutCommand({
          TableName: table,
          Item: {
            pk: ownerId,
            sk: SK_STORE,
            store: bundle,
            updatedAt: bundle.updatedAt,
            // Was: omitted — every Ideate flush dropped guestDeviceSeed, so the
            // next app open treated the guest as unseeded and fixture-reseeding
            // wiped photos-of-you / vision board (empty fixture VB).
            ...(existingGuestDeviceSeed !== undefined
              ? { guestDeviceSeed: existingGuestDeviceSeed }
              : {}),
          },
        }),
      );
      scheduleIndexIdeateBundle(ownerEmail, bundle);
      return json(200, { ok: true, store: bundle });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "DynamoDB write failed";
      return json(500, { error: msg });
    }
  }

  return json(405, { error: "Method not allowed" });
}

/** guest-source@ writes are mirrored to guest@ (async, never blocks). */
// Was: export const handler = withGuestSourceMirror(handlerImpl, {
//   surface: "ideate",
// });
export const handler = withGuestDateShift(
  withGuestSourceMirror(handlerImpl, {
    surface: "ideate",
  }),
  { surface: "ideate-store" },
);
