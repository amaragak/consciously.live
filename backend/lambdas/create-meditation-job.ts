import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { LambdaClient, InvokeCommand } from "@aws-sdk/client-lambda";
import { randomUUID } from "crypto";
import { FIXED_SPEECH_PREVIEW_SPEED } from "./_shared/speaker-sample-speed";
import { optionalUserJson } from "./_shared/consciously-auth-http";
import { guestReadonlyForbidden, isSharedGuestUser } from "./_shared/guest-readonly";
import { GLOBAL_MEDITATION_USER_ID } from "./_shared/meditation-user-pk";
import {
  normalizeOrpheusVoiceId,
  normalizeTtsProvider,
  type TtsProvider,
} from "./_shared/orpheus-voices";
import {
  CLAUDE_SONNET_45_MODEL_ID,
  coerceClaudeModel,
} from "./_shared/anthropic-pricing";
import { coerceMeditationTargetMinutes } from "./_shared/meditation-target-minutes";
import { sanitizeMeditationCreationProvenance } from "./_shared/meditation-creation-provenance";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const lambdaClient = new LambdaClient({});

function json(
  statusCode: number,
  payload: Record<string, unknown>,
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  if (event.requestContext.http.method !== "POST") {
    return json(405, { error: "Method not allowed" });
  }

  let body: {
    transcript?: string;
    meditationStyle?: string;
    scriptText?: string;
    reference_id?: string;
    ttsProvider?: string;
    /** Fish Audio model: `s2.1-pro` / `s2.1-pro-free` or `s1` (quality A/B). */
    fishTtsModel?: string;
    speed?: number;
    voiceFxPreset?: string;
    voiceFxDial?: number;
    sessionToken?: string;
    /** True when the user used journal / “How I feel” flow (no real style label). */
    journalMode?: boolean;
    /** Guided meditation length target in minutes, for coach + script. */
    meditationTargetMinutes?: number;
    /** Dev-only Claude A/B; unsupported ids fall back to Haiku in the worker. */
    claudeModel?: string;
    /** `native` = Fish `[break]` / `[long-break]` …; `segmented` = ffmpeg silence (default). */
    fishPauseMode?: string;
    /**
     * Dev: silence_words_haiku Haiku each phase (no whole-script gate).
     * When omitted, worker uses admin silenceWordsHaiku.streamPhasesToTts.
     */
    streamPhasesToTts?: boolean;
    /** Experienced pacing — cued open sits (~1–2 min); same Length target. */
    longerBreaks?: boolean;
    /** Casual | Guided | Open sits. */
    deliveryStyle?: string;
    /** When true, do not index the result in the personal library (program shelf audio). */
    excludeFromLibrary?: boolean;
    /** Ideate life-area id when generated from that area / goal path. */
    lifeAreaId?: string;
    backgroundSoundKey?: string;
    backgroundNatureKey?: string;
    backgroundMusicKey?: string;
    backgroundDrumsKey?: string;
    backgroundNoiseKey?: string;
    backgroundNatureGain?: number;
    backgroundMusicGain?: number;
    backgroundDrumsGain?: number;
    backgroundNoiseGain?: number;
    /** Snapshot of create-path inputs for Library “How this was made”. */
    creationProvenance?: unknown;
    /** Dev: also render Speechify warm + calm emotion stems. */
    speechifyEmotionVariants?: boolean;
    /** Dev: skip wet Voice FX bounce entirely (dry stem only). */
    skipVoiceFx?: boolean;
    /** Dev: disable Speechify API loudness_normalization (raw volume A/B). */
    skipSpeechifyLoudnorm?: boolean;
    /** Dev override for Speechify SSML rate percent. */
    speechifyRate?: number;
    /** Bed-only seconds before voice (0 or 20). */
    leadInSeconds?: number;
    /** Fade beds after voice ends. */
    fadeOut?: boolean;
    /** Optional library + spoken title override (e.g. Story narrations). */
    title?: string;
  };
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  const auth = await optionalUserJson(
    event,
    typeof body.sessionToken === "string" ? body.sessionToken : null,
  );
  // Shared guest@ is read-only (guest-account-v4).
  if (isSharedGuestUser(auth)) return guestReadonlyForbidden(event);
  let userId = auth?.sub?.trim() || GLOBAL_MEDITATION_USER_ID;
  let userEmail =
    typeof auth?.email === "string" && auth.email.trim()
      ? auth.email.trim().toLowerCase()
      : "";

  // Admin-only: create under the Consciously house account (Listen examples).
  if (body.asHouse === true || body.as === "consciously") {
    if (auth?.role !== "admin") {
      return json(403, { error: "Admin only for Create as Consciously" });
    }
    const { ensureHouseAccount } = await import("./_shared/username-registry");
    const house = await ensureHouseAccount();
    userId = house.userId;
    userEmail = house.email;
    // Strip personal context so examples don't inherit the admin's journal/goals.
    delete body.lifeAreaId;
    if (body.creationProvenance && typeof body.creationProvenance === "object") {
      const p = { ...(body.creationProvenance as Record<string, unknown>) };
      delete p.journalGuidance;
      delete p.manifest;
      delete p.heal;
      body.creationProvenance = p;
    }
  }

  const tableName = process.env.MEDITATION_JOBS_TABLE_NAME;
  const workerFn = process.env.WORKER_FUNCTION_NAME;
  if (!tableName || !workerFn) {
    return json(500, { error: "Job table or worker function not configured" });
  }

  const ttsProvider: TtsProvider = normalizeTtsProvider(body.ttsProvider);

  let referenceId =
    typeof body.reference_id === "string" && body.reference_id.trim()
      ? body.reference_id.trim()
      : "";
  if (ttsProvider === "orpheus") {
    const voice = normalizeOrpheusVoiceId(referenceId);
    if (!voice) {
      return json(400, {
        error: "`reference_id` must be a valid Orpheus voice id (e.g. tara, leah)",
      });
    }
    referenceId = voice;
  } else if (!referenceId) {
    return json(400, {
      error:
        ttsProvider === "speechify"
          ? "`reference_id` (Speechify voice id) is required"
          : "`reference_id` (Fish voice model id) is required",
    });
  }

  const transcript = typeof body.transcript === "string" ? body.transcript : "";
  const meditationStyle =
    typeof body.meditationStyle === "string" ? body.meditationStyle : "";
  const scriptText =
    typeof body.scriptText === "string" ? body.scriptText.trim() : "";
  const speed =
    typeof body.speed === "number" && Number.isFinite(body.speed)
      ? body.speed
      : FIXED_SPEECH_PREVIEW_SPEED;
  const voiceFxPreset =
    typeof body.voiceFxPreset === "string" && body.voiceFxPreset.trim().length > 0
      ? body.voiceFxPreset.trim()
      : undefined;
  const backgroundSoundKey =
    typeof body.backgroundSoundKey === "string" &&
    body.backgroundSoundKey.trim().length > 0
      ? body.backgroundSoundKey.trim()
      : undefined;

  const optTrim = (v: unknown) =>
    typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;
  const optGain = (v: unknown) =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;

  const backgroundNatureKey = optTrim(body.backgroundNatureKey);
  const backgroundMusicKey = optTrim(body.backgroundMusicKey);
  const backgroundDrumsKey = optTrim(body.backgroundDrumsKey);
  const backgroundNoiseKey = optTrim(body.backgroundNoiseKey);
  const backgroundNatureGain = optGain(body.backgroundNatureGain);
  const backgroundMusicGain = optGain(body.backgroundMusicGain);
  const backgroundDrumsGain = optGain(body.backgroundDrumsGain);
  const backgroundNoiseGain = optGain(body.backgroundNoiseGain);

  const journalMode = body.journalMode === true;
  const excludeFromLibrary = body.excludeFromLibrary === true;
  const lifeAreaId =
    typeof body.lifeAreaId === "string" && body.lifeAreaId.trim()
      ? body.lifeAreaId.trim().slice(0, 128)
      : undefined;

  const meditationTargetMinutes = coerceMeditationTargetMinutes(
    body.meditationTargetMinutes,
  );

  const creationProvenance = sanitizeMeditationCreationProvenance(
    body.creationProvenance,
  );

  // Script + metadata default to Sonnet; create UI may still A/B Haiku in dev.
  const claudeModel = coerceClaudeModel(
    body.claudeModel ?? CLAUDE_SONNET_45_MODEL_ID,
  );

  const rawFishModel =
    typeof body.fishTtsModel === "string" ? body.fishTtsModel.trim() : "";
  const fishTtsModel =
    rawFishModel === "s1"
      ? "s1"
      : rawFishModel === "s2.1-pro" ||
          rawFishModel === "s2.1-pro-free" ||
          rawFishModel === ""
        ? "s2.1-pro-free"
        : "s2.1-pro-free";

  const jobId = randomUUID();
  const now = new Date().toISOString();

  await ddb.send(
    new PutCommand({
      TableName: tableName,
      Item: {
        jobId,
        userId,
        ...(userEmail ? { email: userEmail } : {}),
        status: "pending",
        createdAt: now,
        updatedAt: now,
        transcript,
        meditationStyle,
        scriptText,
        referenceId,
        ttsProvider,
        fishTtsModel,
        speed,
        ...(journalMode ? { journalMode: true } : {}),
        ...(excludeFromLibrary ? { excludeFromLibrary: true } : {}),
        ...(lifeAreaId ? { lifeAreaId } : {}),
        ...(creationProvenance ? { creationProvenance } : {}),
        meditationTargetMinutes,
        claudeModel,
        fishPauseMode:
          body.fishPauseMode === "native" ? "native" : "segmented",
        ...(typeof body.streamPhasesToTts === "boolean"
          ? { streamPhasesToTts: body.streamPhasesToTts === true }
          : {}),
        ...(body.longerBreaks === true || body.deliveryStyle === "open_sits"
          ? { longerBreaks: true }
          : {}),
        ...(body.deliveryStyle === "casual" ||
        body.deliveryStyle === "guided" ||
        body.deliveryStyle === "open_sits"
          ? { deliveryStyle: body.deliveryStyle }
          : {}),
        ...(body.speechifyEmotionVariants === true
          ? { speechifyEmotionVariants: true }
          : {}),
        ...(body.skipVoiceFx === true ? { skipVoiceFx: true } : {}),
        ...(body.skipSpeechifyLoudnorm === true
          ? { skipSpeechifyLoudnorm: true }
          : {}),
        ...(typeof body.speechifyRate === "number" &&
        Number.isFinite(body.speechifyRate)
          ? {
              speechifyRate: Math.max(
                -50,
                Math.min(50, Math.round(body.speechifyRate)),
              ),
            }
          : {}),
        ...(voiceFxPreset ? { voiceFxPreset } : {}),
        voiceFxDial:
          typeof body.voiceFxDial === "number" && Number.isFinite(body.voiceFxDial)
            ? Math.min(100, Math.max(0, Math.round(body.voiceFxDial)))
            : 100,
        ...(typeof body.leadInSeconds === "number" &&
        Number.isFinite(body.leadInSeconds) &&
        body.leadInSeconds >= 0
          ? { leadInSeconds: body.leadInSeconds }
          : {}),
        ...(typeof body.fadeOut === "boolean" ? { fadeOut: body.fadeOut } : {}),
        ...(typeof body.title === "string" && body.title.trim()
          ? { title: body.title.trim().slice(0, 120) }
          : {}),
        backgroundSoundKey,
        ...(backgroundNatureKey ? { backgroundNatureKey } : {}),
        ...(backgroundMusicKey ? { backgroundMusicKey } : {}),
        ...(backgroundDrumsKey ? { backgroundDrumsKey } : {}),
        ...(backgroundNoiseKey ? { backgroundNoiseKey } : {}),
        ...(backgroundNatureGain !== undefined
          ? { backgroundNatureGain }
          : {}),
        ...(backgroundMusicGain !== undefined
          ? { backgroundMusicGain }
          : {}),
        ...(backgroundDrumsGain !== undefined
          ? { backgroundDrumsGain }
          : {}),
        ...(backgroundNoiseGain !== undefined
          ? { backgroundNoiseGain }
          : {}),
      },
    }),
  );

  await lambdaClient.send(
    new InvokeCommand({
      FunctionName: workerFn,
      InvocationType: "Event",
      Payload: Buffer.from(JSON.stringify({ jobId }), "utf8"),
    }),
  );

  return json(202, { jobId });
}

