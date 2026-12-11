import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { S3Client, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { listVoiceSpeakers } from "./_shared/voice-admin";
import { meditationPlaybackS3Key } from "./_shared/playback-keys";
import { siblingAacKey } from "./_shared/audio-aac";
import { optionalUserJson } from "./_shared/consciously-auth-http";
import { withGuestDateShift } from "./_shared/guest-date-shift";
import { mixListenerPk } from "./_shared/meditation-listener-mix";
import {
  GLOBAL_MEDITATION_USER_ID,
  LEGACY_MEDITATION_PARTITION_PK,
  meditationGlobalUserPk,
  meditationUserPk,
} from "./_shared/meditation-user-pk";
import { listProgramOwnedAudioKeys } from "./_shared/programs";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const s3 = new S3Client({});

/** Prefer AAC sibling for stem playback URLs (`.wav`/`.mp3` → `.m4a`). */
function stemPlaybackUrl(cfDomain: string, key: string | null): string | null {
  if (!key) return null;
  const playKey = siblingAacKey(key) ?? key;
  return `https://${cfDomain}/${playKey}`;
}

type ScriptChunkOut = {
  index: number;
  text: string;
  startMs: number;
  endMs: number;
  pauseAfterMs?: number;
};

function normalizeScriptChunks(raw: unknown): ScriptChunkOut[] | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: ScriptChunkOut[] = [];
  for (let i = 0; i < raw.length; i++) {
    const row = raw[i];
    if (!row || typeof row !== "object") return null;
    const o = row as Record<string, unknown>;
    const text = typeof o.text === "string" ? o.text.trim() : "";
    const startMs =
      typeof o.startMs === "number" && Number.isFinite(o.startMs)
        ? Math.max(0, Math.round(o.startMs))
        : NaN;
    const endMs =
      typeof o.endMs === "number" && Number.isFinite(o.endMs)
        ? Math.max(0, Math.round(o.endMs))
        : NaN;
    if (!text || !Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      return null;
    }
    const pauseAfterMs =
      typeof o.pauseAfterMs === "number" &&
      Number.isFinite(o.pauseAfterMs) &&
      o.pauseAfterMs > 0
        ? Math.round(o.pauseAfterMs)
        : undefined;
    out.push({
      index: typeof o.index === "number" ? o.index : i,
      text,
      startMs,
      endMs: Math.max(endMs, startMs),
      ...(pauseAfterMs != null ? { pauseAfterMs } : {}),
    });
  }
  return out;
}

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

type DdbMeditation = Record<string, unknown> & {
  pk?: string;
  sk?: string;
  s3Key?: string;
  id?: string;
};

type OutItem = {
  id: string | null;
  sk: string | null;
  s3Key: string;
  audioUrl: string;
  title: string;
  meditationType: string | null;
  meditationStyle: string | null;
  createdAt: string | null;
  durationSeconds: number | null;
  scriptText: string | null;
  scriptTruncated: boolean;
  /** Timed body chunks for follow-along (absolute stem ms). */
  scriptChunks?: Array<{
    index: number;
    text: string;
    startMs: number;
    endMs: number;
    pauseAfterMs?: number;
  }> | null;
  scriptUtf8Bytes: number | null;
  fishTtsModel?: string | null;
  /** TTS engine used at generate time. */
  ttsProvider?: "fish" | "orpheus" | "speechify" | null;
  rating: number | null;
  favourite: boolean;
  archived: boolean;
  isPublic: boolean;
  /** Unlisted share link token (owner-only; omitted for community listeners). */
  shareToken: string | null;
  /** Listen public slug when shared (owner-only). */
  listenSlug: string | null;
  /** Listen share sheet snapshot (owner-only). */
  listenShare: Record<string, unknown> | null;
  description: string | null;
  speakerModelId: string | null;
  speakerName: string | null;
  /** CDN portrait for the speaker (library meta row). */
  speakerPortraitUrl: string | null;
  catalogued: boolean;
  mp3Bytes: number | null;
  isDraft: boolean;
  /** Ideate life-area this meditation was created for (when linked). */
  lifeAreaId: string | null;
  /** Create-job id when this library row was produced by Generate. */
  jobId: string | null;
  liveMix: boolean;
  dryAudioKey: string | null;
  wetAudioKey: string | null;
  dryAudioUrl: string | null;
  wetAudioUrl: string | null;
  /** Dev: Speechify warm/calm locked stems (neutral = dry/wet above). */
  speechifyEmotionStems: Record<
    string,
    {
      dryAudioKey: string;
      wetAudioKey: string | null;
      dryAudioUrl: string;
      wetAudioUrl: string | null;
    }
  > | null;
  coverImageKey: string | null;
  coverImageUrl: string | null;
  voiceFxDial: number | null;
  createdVoiceFxDial: number | null;
  leadInSeconds: number | null;
  fadeOut: boolean | null;
  backgroundNatureKey: string | null;
  backgroundMusicKey: string | null;
  backgroundDrumsKey: string | null;
  backgroundNoiseKey: string | null;
  backgroundNatureGain: number | null;
  backgroundMusicGain: number | null;
  backgroundDrumsGain: number | null;
  backgroundNoiseGain: number | null;
  createdBackgroundNatureKey: string | null;
  createdBackgroundMusicKey: string | null;
  createdBackgroundDrumsKey: string | null;
  createdBackgroundNoiseKey: string | null;
  createdBackgroundNatureGain: number | null;
  createdBackgroundMusicGain: number | null;
  createdBackgroundDrumsGain: number | null;
  createdBackgroundNoiseGain: number | null;
  publisherBackgroundNatureKey: string | null;
  publisherBackgroundMusicKey: string | null;
  publisherBackgroundDrumsKey: string | null;
  publisherBackgroundNoiseKey: string | null;
  publisherBackgroundNatureGain: number | null;
  publisherBackgroundMusicGain: number | null;
  publisherBackgroundDrumsGain: number | null;
  publisherBackgroundNoiseGain: number | null;
  /** ms from job create (Generate click) until library row write. */
  generationElapsedMs: number | null;
  jobCreatedAt: string | null;
  /** Claude script/metadata usage, for the dev cost flyover. */
  claudeModel: string | null;
  claudeHaiku45WorkerInputTokens: number | null;
  claudeHaiku45WorkerOutputTokens: number | null;
  claudeHaiku45ChatEstInputTokens: number | null;
  claudeHaiku45ChatEstOutputTokens: number | null;
  creationProvenance: unknown | null;
  /** Localhost create-audio Dev · toggles active at generate time. */
  devToggles: string[] | null;
  generationTimings: {
    phases: {
      workerWaitMs?: number;
      workerMs?: number;
      scriptMs?: number;
      metadataMs?: number;
      ttsTotalMs?: number;
      ttsPipelineMs?: number;
      fxLoadMs?: number;
      ttsFxLoopMs?: number;
      concatMs?: number;
      olaMs?: number;
      aacEncodeMs?: number;
      loudnormMs?: number;
      fxMs?: number;
      fxSkipped?: boolean;
      fxFailed?: boolean;
      fxFailedMs?: number;
      fxMp3ToWavMs?: number;
      fxWavToMp3Ms?: number;
      fxFfmpegMs?: number;
      fxS3PutMs?: number;
      fxInvokeMs?: number;
      fxS3GetMs?: number;
      fxBoardMs?: number;
      fxColdStart?: boolean;
      fxStemEncodeMs?: number;
      uploadMs?: number;
      coverMs?: number;
      coverWaitMs?: number;
      libraryWriteMs?: number;
      accountedMs?: number;
      gapMs?: number;
    };
    sections: Array<{
      i: number;
      ttsMs: number;
      fxMs?: number;
      fxFfmpegMs?: number;
      fxInvokeMs?: number;
      fxBoardMs?: number;
      fxColdStart?: boolean;
      utf8Bytes?: number;
      pauseSec?: number;
    }>;
  } | null;
};

function optTrimKey(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function parseSpeechifyEmotionStems(
  raw: unknown,
  cfDomain: string,
): OutItem["speechifyEmotionStems"] {
  if (!raw || typeof raw !== "object") return null;
  const out: NonNullable<OutItem["speechifyEmotionStems"]> = {};
  for (const tag of ["warm", "calm"] as const) {
    const pair = (raw as Record<string, unknown>)[tag];
    if (!pair || typeof pair !== "object") continue;
    const dryKey = optTrimKey((pair as Record<string, unknown>).dryAudioKey);
    if (!dryKey) continue;
    const wetKey = optTrimKey((pair as Record<string, unknown>).wetAudioKey);
    out[tag] = {
      dryAudioKey: dryKey,
      wetAudioKey: wetKey,
      dryAudioUrl: stemPlaybackUrl(cfDomain, dryKey)!,
      wetAudioUrl: stemPlaybackUrl(cfDomain, wetKey),
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}

function optGain(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  return Math.min(100, Math.max(0, v));
}

function optMs(v: unknown): number | undefined {
  if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return undefined;
  return Math.round(v);
}

function parseDevToggles(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const labels = raw
    .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    .map((x) => x.trim())
    .slice(0, 16);
  // Distinguish missing (null) from explicitly empty ([]).
  return labels;
}

function parseGenerationTimings(raw: unknown): OutItem["generationTimings"] {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const phasesRaw = o.phases;
  const sectionsRaw = o.sections;
  const phases: NonNullable<OutItem["generationTimings"]>["phases"] = {};
  if (phasesRaw && typeof phasesRaw === "object") {
    const p = phasesRaw as Record<string, unknown>;
    const msKeys = [
      "workerWaitMs",
      "workerMs",
      "scriptMs",
      "metadataMs",
      "ttsTotalMs",
      "ttsPipelineMs",
      "fxLoadMs",
      "ttsFxLoopMs",
      "concatMs",
      "olaMs",
      "aacEncodeMs",
      "loudnormMs",
      "fxMs",
      "fxFailedMs",
      "fxMp3ToWavMs",
      "fxWavToMp3Ms",
      "fxFfmpegMs",
      "fxS3PutMs",
      "fxInvokeMs",
      "fxS3GetMs",
      "fxBoardMs",
      "fxStemEncodeMs",
      "uploadMs",
      "coverMs",
      "coverWaitMs",
      "libraryWriteMs",
      "accountedMs",
      "gapMs",
    ] as const;
    for (const key of msKeys) {
      const v = optMs(p[key]);
      if (v != null) phases[key] = v;
    }
    if (typeof p.fxColdStart === "boolean") phases.fxColdStart = p.fxColdStart;
    if (typeof p.fxSkipped === "boolean") phases.fxSkipped = p.fxSkipped;
    if (typeof p.fxFailed === "boolean") phases.fxFailed = p.fxFailed;
  }
  const sections: NonNullable<OutItem["generationTimings"]>["sections"] = [];
  if (Array.isArray(sectionsRaw)) {
    for (const row of sectionsRaw) {
      if (!row || typeof row !== "object") continue;
      const s = row as Record<string, unknown>;
      const ttsMs = optMs(s.ttsMs);
      if (ttsMs == null) continue;
      const i =
        typeof s.i === "number" && Number.isFinite(s.i) ? Math.round(s.i) : sections.length;
      const entry: (typeof sections)[number] = { i, ttsMs };
      const fxMs = optMs(s.fxMs);
      if (fxMs != null) entry.fxMs = fxMs;
      const fxFfmpegMs = optMs(s.fxFfmpegMs);
      if (fxFfmpegMs != null) entry.fxFfmpegMs = fxFfmpegMs;
      const fxInvokeMs = optMs(s.fxInvokeMs);
      if (fxInvokeMs != null) entry.fxInvokeMs = fxInvokeMs;
      const fxBoardMs = optMs(s.fxBoardMs);
      if (fxBoardMs != null) entry.fxBoardMs = fxBoardMs;
      if (typeof s.fxColdStart === "boolean") entry.fxColdStart = s.fxColdStart;
      if (typeof s.utf8Bytes === "number" && Number.isFinite(s.utf8Bytes) && s.utf8Bytes > 0) {
        entry.utf8Bytes = Math.round(s.utf8Bytes);
      }
      if (typeof s.pauseSec === "number" && Number.isFinite(s.pauseSec) && s.pauseSec > 0) {
        entry.pauseSec = s.pauseSec;
      }
      sections.push(entry);
    }
  }
  if (sections.length === 0 && Object.keys(phases).length === 0) return null;
  return { phases, sections };
}

async function queryAllMeditationItems(
  tableName: string,
  pk: string,
): Promise<DdbMeditation[]> {
  const items: DdbMeditation[] = [];
  let lek: Record<string, unknown> | undefined;
  do {
    const out = await ddb.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "pk = :pk",
        ExpressionAttributeValues: { ":pk": pk },
        ScanIndexForward: false,
        ExclusiveStartKey: lek,
      }),
    );
    items.push(...((out.Items ?? []) as DdbMeditation[]));
    lek = out.LastEvaluatedKey;
  } while (lek);
  return items;
}

async function scanPublicMeditationItems(
  tableName: string,
): Promise<DdbMeditation[]> {
  const items: DdbMeditation[] = [];
  let lek: Record<string, unknown> | undefined;
  do {
    const out = await ddb.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression:
          "#p = :t AND (attribute_not_exists(archived) OR archived = :f) AND (attribute_not_exists(isDraft) OR isDraft = :f)",
        ExpressionAttributeNames: { "#p": "isPublic" },
        ExpressionAttributeValues: { ":t": true, ":f": false },
        ExclusiveStartKey: lek,
      }),
    );
    items.push(...((out.Items ?? []) as DdbMeditation[]));
    lek = out.LastEvaluatedKey;
  } while (lek);
  return items;
}

async function queryListenerMixOverrides(
  tableName: string,
  pk: string,
): Promise<Map<string, DdbMeditation>> {
  const byS3 = new Map<string, DdbMeditation>();
  let lek: Record<string, unknown> | undefined;
  do {
    const out = await ddb.send(
      new QueryCommand({
        TableName: tableName,
        KeyConditionExpression: "pk = :pk AND begins_with(sk, :pfx)",
        ExpressionAttributeValues: { ":pk": pk, ":pfx": "MIX#" },
        ExclusiveStartKey: lek,
      }),
    );
    for (const row of (out.Items ?? []) as DdbMeditation[]) {
      const s3Key =
        typeof row.s3Key === "string" && row.s3Key.trim()
          ? row.s3Key.trim()
          : typeof row.sk === "string" && row.sk.startsWith("MIX#")
            ? row.sk.slice(4)
            : "";
      if (s3Key) byS3.set(s3Key, row);
    }
    lek = out.LastEvaluatedKey;
  } while (lek);
  return byS3;
}

function applyListenerMixOverlay(
  items: OutItem[],
  overrides: Map<string, DdbMeditation>,
): OutItem[] {
  if (overrides.size === 0) return items;
  return items.map((item) => {
    const o = overrides.get(item.s3Key);
    if (!o) return item;
    return {
      ...item,
      liveMix: o.liveMix === true || item.liveMix,
      voiceFxDial:
        typeof o.voiceFxDial === "number" && Number.isFinite(o.voiceFxDial)
          ? o.voiceFxDial
          : item.voiceFxDial,
      backgroundNatureKey:
        optTrimKey(o.backgroundNatureKey) ?? item.backgroundNatureKey,
      backgroundMusicKey:
        optTrimKey(o.backgroundMusicKey) ?? item.backgroundMusicKey,
      backgroundDrumsKey:
        optTrimKey(o.backgroundDrumsKey) ?? item.backgroundDrumsKey,
      backgroundNoiseKey:
        optTrimKey(o.backgroundNoiseKey) ?? item.backgroundNoiseKey,
      backgroundNatureGain:
        optGain(o.backgroundNatureGain) ?? item.backgroundNatureGain,
      backgroundMusicGain:
        optGain(o.backgroundMusicGain) ?? item.backgroundMusicGain,
      backgroundDrumsGain:
        optGain(o.backgroundDrumsGain) ?? item.backgroundDrumsGain,
      backgroundNoiseGain:
        optGain(o.backgroundNoiseGain) ?? item.backgroundNoiseGain,
    };
  });
}

async function listMeditationMp3Keys(
  bucket: string,
  prefix: string,
): Promise<
  Array<{ key: string; lastModified: string | null; size: number | null }>
> {
  const out: Array<{ key: string; lastModified: string | null; size: number | null }> = [];
  let token: string | undefined;
  do {
    const res = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        ContinuationToken: token,
      }),
    );
    for (const o of res.Contents ?? []) {
      if (!o.Key || !isLibraryCatalogMp3Key(o.Key)) continue;
      out.push({
        key: o.Key,
        lastModified: o.LastModified?.toISOString() ?? null,
        size: typeof o.Size === "number" ? o.Size : null,
      });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}

/** Main library mp3 only — skip dry/wet voice stems (`…-dry.mp3` / `…-wet.mp3`). */
function isLibraryCatalogMp3Key(key: string): boolean {
  if (!key.endsWith(".mp3")) return false;
  const base = key.slice(key.lastIndexOf("/") + 1);
  return !base.endsWith("-dry.mp3") && !base.endsWith("-wet.mp3");
}

/** `meditations/<file>.mp3` (no extra path segment) — pre–per-user S3 layout. */
async function listLegacyRootMeditationMp3Keys(
  bucket: string,
): Promise<
  Array<{ key: string; lastModified: string | null; size: number | null }>
> {
  const out: Array<{ key: string; lastModified: string | null; size: number | null }> = [];
  const legacyMp3 = /^meditations\/[^/]+\.mp3$/i;
  let token: string | undefined;
  do {
    const res = await s3.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: "meditations/",
        ContinuationToken: token,
      }),
    );
    for (const o of res.Contents ?? []) {
      if (!o.Key || !legacyMp3.test(o.Key)) continue;
      out.push({
        key: o.Key,
        lastModified: o.LastModified?.toISOString() ?? null,
        size: typeof o.Size === "number" ? o.Size : null,
      });
    }
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
  return out;
}

function userIdFromMeditationPk(pk: unknown): string {
  if (typeof pk !== "string") return GLOBAL_MEDITATION_USER_ID;
  if (pk === LEGACY_MEDITATION_PARTITION_PK) return GLOBAL_MEDITATION_USER_ID;
  if (pk.startsWith("USER#")) return pk.slice("USER#".length) || GLOBAL_MEDITATION_USER_ID;
  return GLOBAL_MEDITATION_USER_ID;
}

function buildLibraryItems(params: {
  ddbItems: DdbMeditation[];
  s3Objects: Array<{ key: string; lastModified: string | null; size: number | null }>;
  cfDomain: string;
  draftUserFallback?: string;
  speakerNames: Map<string, string>;
  speakerPortraits: Map<string, string>;
  /** Program-shelf audio keys — omit from My Creations / uncatalogued merge. */
  excludeS3Keys?: Set<string>;
}): OutItem[] {
  const {
    ddbItems,
    s3Objects,
    cfDomain,
    draftUserFallback,
    speakerNames,
    speakerPortraits,
    excludeS3Keys,
  } = params;
  const merged = new Map<string, OutItem>();
  const excluded = excludeS3Keys ?? new Set<string>();
  const claimedOnly = new Set<string>();

  for (const row of ddbItems) {
    const isDraft = row.isDraft === true;
    let s3Key = typeof row.s3Key === "string" ? row.s3Key : "";
    const id = typeof row.id === "string" ? row.id : null;
    const rowUserId = userIdFromMeditationPk(row.pk);
    const draftUser = draftUserFallback ?? rowUserId;
    if (isDraft) {
      if (!id) continue;
      if (!s3Key) s3Key = `drafts/${draftUser}/${id}`;
    } else if (!s3Key) {
      continue;
    }
    const catalogS3Key = isDraft ? s3Key : meditationPlaybackS3Key(s3Key);
    if (excluded.has(s3Key) || excluded.has(catalogS3Key)) {
      // Claim the key so an S3 orphan doesn't reappear as "Uncatalogued audio".
      claimedOnly.add(catalogS3Key);
      claimedOnly.add(s3Key);
      continue;
    }
    const sk = typeof row.sk === "string" ? row.sk : null;
    const title =
      typeof row.title === "string" && row.title.trim()
        ? row.title.trim()
        : isDraft
          ? "Draft"
          : "Meditation";
    const meditationType =
      typeof row.meditationType === "string" ? row.meditationType : null;
    const meditationStyle =
      typeof row.meditationStyle === "string" ? row.meditationStyle : null;
    const referenceId =
      typeof row.referenceId === "string" ? row.referenceId : null;
    const createdAt =
      typeof row.createdAt === "string" ? row.createdAt : null;
    const durationSeconds =
      typeof row.durationSeconds === "number" && Number.isFinite(row.durationSeconds)
        ? row.durationSeconds
        : null;
    const scriptText =
      typeof row.scriptText === "string" ? row.scriptText : null;
    const scriptTruncated = row.scriptTruncated === true;
    const scriptChunks = normalizeScriptChunks(row.scriptChunks);
    const scriptUtf8Bytes =
      typeof row.scriptUtf8Bytes === "number" &&
      Number.isFinite(row.scriptUtf8Bytes) &&
      row.scriptUtf8Bytes > 0
        ? row.scriptUtf8Bytes
        : null;
    const fishTtsModel =
      typeof row.fishTtsModel === "string" && row.fishTtsModel.trim()
        ? row.fishTtsModel.trim()
        : null;
    const ttsProviderRaw =
      typeof row.ttsProvider === "string" ? row.ttsProvider.trim() : "";
    const ttsProvider =
      ttsProviderRaw === "fish" ||
      ttsProviderRaw === "orpheus" ||
      ttsProviderRaw === "speechify"
        ? ttsProviderRaw
        : null;
    const claudeModel =
      typeof row.claudeModel === "string" && row.claudeModel.trim()
        ? row.claudeModel.trim()
        : null;
    const optTokens = (v: unknown): number | null =>
      typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
    const rating =
      typeof row.rating === "number" &&
      Number.isFinite(row.rating) &&
      row.rating >= 1 &&
      row.rating <= 5
        ? row.rating
        : null;
    const favourite = row.favourite === true;
    const archived = row.archived === true;
    const isPublic = row.isPublic === true;
    const shareToken =
      typeof row.shareToken === "string" && row.shareToken.trim()
        ? row.shareToken.trim()
        : null;
    const listenSlug =
      typeof row.listenSlug === "string" && row.listenSlug.trim()
        ? row.listenSlug.trim()
        : null;
    const listenShare =
      row.listenShare && typeof row.listenShare === "object"
        ? (row.listenShare as Record<string, unknown>)
        : null;
    const description =
      typeof row.description === "string" && row.description.trim().length > 0
        ? row.description.trim()
        : null;
    const mp3Bytes =
      typeof row.mp3Bytes === "number" && Number.isFinite(row.mp3Bytes)
        ? row.mp3Bytes
        : null;

    merged.set(catalogS3Key, {
      id,
      sk,
      s3Key: catalogS3Key,
      audioUrl: isDraft
        ? ""
        : `https://${cfDomain}/${catalogS3Key}`,
      title,
      meditationType,
      meditationStyle,
      createdAt,
      durationSeconds,
      scriptText,
      scriptTruncated,
      ...(scriptChunks ? { scriptChunks } : {}),
      scriptUtf8Bytes,
      fishTtsModel,
      ttsProvider,
      rating,
      favourite,
      archived,
      isPublic,
      shareToken,
      listenSlug,
      listenShare,
      description,
      speakerModelId: referenceId,
      speakerName: referenceId ? speakerNames.get(referenceId) ?? null : null,
      speakerPortraitUrl: referenceId
        ? speakerPortraits.get(referenceId) ?? null
        : null,
      catalogued: !isDraft,
      mp3Bytes,
      isDraft,
      lifeAreaId:
        typeof row.lifeAreaId === "string" && row.lifeAreaId.trim()
          ? row.lifeAreaId.trim()
          : null,
      jobId:
        typeof row.jobId === "string" && row.jobId.trim()
          ? row.jobId.trim()
          : null,
      liveMix: row.liveMix === true,
      dryAudioKey: optTrimKey(row.dryAudioKey),
      wetAudioKey: optTrimKey(row.wetAudioKey),
      dryAudioUrl: stemPlaybackUrl(cfDomain, optTrimKey(row.dryAudioKey)),
      wetAudioUrl: stemPlaybackUrl(cfDomain, optTrimKey(row.wetAudioKey)),
      speechifyEmotionStems: parseSpeechifyEmotionStems(
        row.speechifyEmotionStems,
        cfDomain,
      ),
      coverImageKey: optTrimKey(row.coverImageKey),
      coverImageUrl: optTrimKey(row.coverImageKey)
        ? `https://${cfDomain}/${optTrimKey(row.coverImageKey)}`
        : null,
      voiceFxDial: optGain(row.voiceFxDial),
      createdVoiceFxDial:
        optGain(row.createdVoiceFxDial) ?? optGain(row.voiceFxDial),
      leadInSeconds:
        row.leadInSeconds === 0 ||
        row.leadInSeconds === 1 ||
        row.leadInSeconds === 20
          ? row.leadInSeconds
          : null,
      fadeOut: typeof row.fadeOut === "boolean" ? row.fadeOut : null,
      backgroundNatureKey: optTrimKey(row.backgroundNatureKey),
      backgroundMusicKey: optTrimKey(row.backgroundMusicKey),
      backgroundDrumsKey: optTrimKey(row.backgroundDrumsKey),
      backgroundNoiseKey: optTrimKey(row.backgroundNoiseKey),
      backgroundNatureGain: optGain(row.backgroundNatureGain),
      backgroundMusicGain: optGain(row.backgroundMusicGain),
      backgroundDrumsGain: optGain(row.backgroundDrumsGain),
      backgroundNoiseGain: optGain(row.backgroundNoiseGain),
      createdBackgroundNatureKey:
        optTrimKey(row.createdBackgroundNatureKey) ??
        optTrimKey(row.backgroundNatureKey),
      createdBackgroundMusicKey:
        optTrimKey(row.createdBackgroundMusicKey) ??
        optTrimKey(row.backgroundMusicKey),
      createdBackgroundDrumsKey:
        optTrimKey(row.createdBackgroundDrumsKey) ??
        optTrimKey(row.backgroundDrumsKey),
      createdBackgroundNoiseKey:
        optTrimKey(row.createdBackgroundNoiseKey) ??
        optTrimKey(row.backgroundNoiseKey),
      createdBackgroundNatureGain:
        optGain(row.createdBackgroundNatureGain) ??
        optGain(row.backgroundNatureGain),
      createdBackgroundMusicGain:
        optGain(row.createdBackgroundMusicGain) ??
        optGain(row.backgroundMusicGain),
      createdBackgroundDrumsGain:
        optGain(row.createdBackgroundDrumsGain) ??
        optGain(row.backgroundDrumsGain),
      createdBackgroundNoiseGain:
        optGain(row.createdBackgroundNoiseGain) ??
        optGain(row.backgroundNoiseGain),
      publisherBackgroundNatureKey: optTrimKey(row.backgroundNatureKey),
      publisherBackgroundMusicKey: optTrimKey(row.backgroundMusicKey),
      publisherBackgroundDrumsKey: optTrimKey(row.backgroundDrumsKey),
      publisherBackgroundNoiseKey: optTrimKey(row.backgroundNoiseKey),
      publisherBackgroundNatureGain: optGain(row.backgroundNatureGain),
      publisherBackgroundMusicGain: optGain(row.backgroundMusicGain),
      publisherBackgroundDrumsGain: optGain(row.backgroundDrumsGain),
      publisherBackgroundNoiseGain: optGain(row.backgroundNoiseGain),
      generationElapsedMs:
        typeof row.generationElapsedMs === "number" &&
        Number.isFinite(row.generationElapsedMs) &&
        row.generationElapsedMs >= 0
          ? Math.round(row.generationElapsedMs)
          : null,
      jobCreatedAt:
        typeof row.jobCreatedAt === "string" && row.jobCreatedAt.trim()
          ? row.jobCreatedAt.trim()
          : null,
      claudeModel,
      claudeHaiku45WorkerInputTokens: optTokens(row.claudeHaiku45WorkerInputTokens),
      claudeHaiku45WorkerOutputTokens: optTokens(row.claudeHaiku45WorkerOutputTokens),
      claudeHaiku45ChatEstInputTokens: optTokens(row.claudeHaiku45ChatEstInputTokens),
      claudeHaiku45ChatEstOutputTokens: optTokens(row.claudeHaiku45ChatEstOutputTokens),
      creationProvenance:
        row.creationProvenance && typeof row.creationProvenance === "object"
          ? row.creationProvenance
          : null,
      // null = field absent (older rows); [] = none clicked at generate time.
      devToggles: Object.prototype.hasOwnProperty.call(row, "devToggles")
        ? (parseDevToggles(row.devToggles) ?? [])
        : null,
      generationTimings: parseGenerationTimings(row.generationTimings),
    });
  }

  for (const k of excluded) claimedOnly.add(k);

  for (const obj of s3Objects) {
    if (merged.has(obj.key) || claimedOnly.has(obj.key) || excluded.has(obj.key)) {
      continue;
    }
    const playKey = meditationPlaybackS3Key(obj.key);
    merged.set(obj.key, {
      id: null,
      sk: null,
      s3Key: playKey,
      audioUrl: `https://${cfDomain}/${playKey}`,
      title: "Uncatalogued audio",
      meditationType: null,
      meditationStyle: null,
      createdAt: obj.lastModified,
      durationSeconds: null,
      scriptText: null,
      scriptTruncated: false,
      scriptUtf8Bytes: null,
      fishTtsModel: null,
      ttsProvider: null,
      rating: null,
      favourite: false,
      archived: false,
      isPublic: false,
      shareToken: null,
      listenSlug: null,
      listenShare: null,
      description: null,
      speakerModelId: null,
      speakerName: null,
      speakerPortraitUrl: null,
      catalogued: false,
      mp3Bytes: obj.size,
      isDraft: false,
      lifeAreaId: null,
      jobId: null,
      liveMix: false,
      dryAudioKey: null,
      wetAudioKey: null,
      dryAudioUrl: null,
      wetAudioUrl: null,
      speechifyEmotionStems: null,
      coverImageKey: null,
      coverImageUrl: null,
      voiceFxDial: null,
      createdVoiceFxDial: null,
      leadInSeconds: null,
      fadeOut: null,
      backgroundNatureKey: null,
      backgroundMusicKey: null,
      backgroundDrumsKey: null,
      backgroundNoiseKey: null,
      backgroundNatureGain: null,
      backgroundMusicGain: null,
      backgroundDrumsGain: null,
      backgroundNoiseGain: null,
      createdBackgroundNatureKey: null,
      createdBackgroundMusicKey: null,
      createdBackgroundDrumsKey: null,
      createdBackgroundNoiseKey: null,
      createdBackgroundNatureGain: null,
      createdBackgroundMusicGain: null,
      createdBackgroundDrumsGain: null,
      createdBackgroundNoiseGain: null,
      publisherBackgroundNatureKey: null,
      publisherBackgroundMusicKey: null,
      publisherBackgroundDrumsKey: null,
      publisherBackgroundNoiseKey: null,
      publisherBackgroundNatureGain: null,
      publisherBackgroundMusicGain: null,
      publisherBackgroundDrumsGain: null,
      publisherBackgroundNoiseGain: null,
      generationElapsedMs: null,
      jobCreatedAt: null,
      claudeModel: null,
      claudeHaiku45WorkerInputTokens: null,
      claudeHaiku45WorkerOutputTokens: null,
      claudeHaiku45ChatEstInputTokens: null,
      claudeHaiku45ChatEstOutputTokens: null,
      creationProvenance: null,
      devToggles: null,
      generationTimings: null,
    });
  }

  return [...merged.values()].sort((a, b) => {
    const ta = a.createdAt ?? "";
    const tb = b.createdAt ?? "";
    return tb.localeCompare(ta);
  });
}

// Was: export async function handler(  (wrapped for guest date shift)
async function handlerImpl(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (event.requestContext.http.method !== "GET") {
    return json(405, { error: "Method not allowed" });
  }

  const user = await optionalUserJson(event);
  const community =
    event.queryStringParameters?.community === "1" ||
    event.queryStringParameters?.community === "true";

  const tableName = process.env.MEDITATION_ANALYTICS_TABLE_NAME;
  const bucket = process.env.MEDIA_BUCKET_NAME;
  const cfDomain = process.env.MEDIA_CLOUDFRONT_DOMAIN;
  if (!tableName || !bucket || !cfDomain) {
    return json(500, { error: "Library list is not configured" });
  }

  try {
    const speakerRows = await listVoiceSpeakers().catch(() => []);
    const speakerNames = new Map(speakerRows.map((s) => [s.modelId, s.name]));
    const speakerPortraits = new Map<string, string>();
    for (const s of speakerRows) {
      const key =
        typeof s.portraitImageKey === "string" ? s.portraitImageKey.trim() : "";
      if (!key) continue;
      const bust = s.updatedAt ? `?v=${encodeURIComponent(s.updatedAt)}` : "";
      speakerPortraits.set(s.modelId, `https://${cfDomain}/${key}${bust}`);
    }

    if (community) {
      const ddbItems = await scanPublicMeditationItems(tableName);
      const items = buildLibraryItems({
        ddbItems,
        s3Objects: [],
        cfDomain,
        speakerNames,
        speakerPortraits,
      }).map((item) => ({
        ...item,
        creationProvenance: null,
        listenShare: null,
        listenSlug: null,
        shareToken: null,
      }));
      const mixTable = process.env.MEDITATION_LISTENER_MIX_TABLE_NAME;
      const listenerPk = mixTable
        ? mixListenerPk({
            userSub: user?.sub,
            guestListenerId: event.queryStringParameters?.listenerId,
          })
        : null;
      if (mixTable && listenerPk) {
        const overrides = await queryListenerMixOverrides(mixTable, listenerPk);
        return json(200, {
          items: applyListenerMixOverlay(items, overrides),
        });
      }
      return json(200, { items });
    }

    const programAudioKeys = await listProgramOwnedAudioKeys().catch(
      () => new Set<string>(),
    );

    // Guest: shared pre-auth pool only (global + legacy). Signed-in: personal
    // partition only — never merge guest/global into My Creations.
    if (!user) {
      const globalPk = meditationGlobalUserPk();
      const legacyPk = LEGACY_MEDITATION_PARTITION_PK;
      const [globalRows, legacyRows, globalS3, legacyS3] = await Promise.all([
        queryAllMeditationItems(tableName, globalPk),
        queryAllMeditationItems(tableName, legacyPk),
        listMeditationMp3Keys(bucket, `meditations/${GLOBAL_MEDITATION_USER_ID}/`),
        listLegacyRootMeditationMp3Keys(bucket),
      ]);
      const s3ByKey = new Map<
        string,
        { key: string; lastModified: string | null; size: number | null }
      >();
      for (const o of [...globalS3, ...legacyS3]) {
        if (!isLibraryCatalogMp3Key(o.key)) continue;
        s3ByKey.set(o.key, o);
      }
      return json(200, {
        items: buildLibraryItems({
          ddbItems: [...globalRows, ...legacyRows],
          s3Objects: [...s3ByKey.values()],
          cfDomain,
          speakerNames,
          speakerPortraits,
          excludeS3Keys: programAudioKeys,
        }),
      });
    }

    let listUserId = user.sub;
    const asHouse =
      event.queryStringParameters?.as === "consciously" ||
      event.queryStringParameters?.asHouse === "1";
    if (asHouse) {
      if (user.role !== "admin") {
        return json(403, { error: "Admin only" });
      }
      const { ensureHouseAccount } = await import("./_shared/username-registry");
      const house = await ensureHouseAccount();
      listUserId = house.userId;
    }

    const userPk = meditationUserPk(listUserId);
    const userMp3Prefix = `meditations/${listUserId}/`;

    const [userRows, userS3] = await Promise.all([
      queryAllMeditationItems(tableName, userPk),
      listMeditationMp3Keys(bucket, userMp3Prefix),
    ]);

    return json(200, {
      items: buildLibraryItems({
        ddbItems: userRows,
        s3Objects: userS3.filter((o) => isLibraryCatalogMp3Key(o.key)),
        cfDomain,
        draftUserFallback: listUserId,
        speakerNames,
        speakerPortraits,
        excludeS3Keys: programAudioKeys,
      }),
      ...(asHouse ? { asHouse: true } : {}),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Library list failed";
    return json(500, { error: msg });
  }
}

export const handler = withGuestDateShift(handlerImpl, {
  surface: "library-list",
});
