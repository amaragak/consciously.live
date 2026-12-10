/**
 * Vision board image providers: GPT Image 2.5 primary, Nano Banana Pro fallback
 * (consciously-vision-board-gpt-image).
 */

import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import { recordGoogleImageUsage, recordOpenAiImageUsage } from "./ai-usage";
import { ILLUSTRATION_STYLE_PREPROMPT } from "./illustration-style";

const secrets = new SecretsManagerClient({});
let cachedOpenAiKey: string | undefined;
let cachedGoogleKey: string | undefined;

export const VISION_GPT_IMAGE_MODEL = "gpt-image-2.5-flare";
export const VISION_GEMINI_FALLBACK_MODEL = "gemini-3-pro-image";

const OPENAI_IMAGES_URL = "https://api.openai.com/v1/images/generations";
const OPENAI_EDITS_URL = "https://api.openai.com/v1/images/edits";

/** Shared feel rules — prepended for every vision board picture. */
export const VISION_BOARD_FEEL_RULES = `This is a picture for a vision board: the person is living the moment they want, not posing for a portrait.
- They never look at the camera. Catch them mid-moment, absorbed in what they are doing or taking in the view.
- Expression is relaxed, content or quietly joyful. Never blank, stern or brooding.
- The scene tells the story. Frame wide enough that the place and the action have room: the main person takes up roughly a third of the frame, never a close-up head and shoulders.
- Prefer three-quarter views and slightly-from-behind angles with the face still clearly visible.
- Warm, hopeful light (golden hour or soft daylight unless the description says otherwise), a sense of space and calm, slightly soft and luminous rather than gritty. Avoid harsh shadows and heavy texture on faces.
- Every person shown has a clearly drawn face with eyes, nose and mouth. No faceless or blank-faced figures. Anyone who isn't the user is an invented person who doesn't resemble the user.
- Clothing and accessories: dress them for the scene and the moment described (e.g. smart for a stage or a mansion, gym kit in a gym). Do NOT copy clothing, earbuds, headphones, bags, glasses or other accessories from the reference photos unless the description mentions them. Use the reference photos only for who they are, not what they wear.
- Gaze: their eyes are on what they are doing, the people they are with, or the view — never on the viewer or camera, including in close or front-facing compositions.
- One single picture. No collage, no panels, no borders, no text or lettering.

LIKENESS RULES

The person must be recognisable as the person in the reference photo. Keep the face structure faithful to the reference: same face shape, jawline width, chin, cheekbones, nose, eye spacing, eyebrow shape, hairline and hair type. Do not reshape, sharpen, lengthen or slim any facial feature or proportion. Smooth, flattering skin is fine. Flatter only through skin, lighting, pose and expression, never by changing facial features or proportions. Smooth skin applies to texture only: keep any visible birthmarks, scars or other distinguishing marks in their real position, size and shape, rendered naturally, not removed, hidden or exaggerated. Keep the person's real build and age. If other people appear, give them faces too.`;

/* Was (consciously-vision-board-likeness-styling; replaced by LIKENESS RULES above):
- Likeness: keep the user's real facial features, face shape, jaw, nose, brows, eyes and proportions exactly as in their reference photos. Make it the best version of them through flattering light, a relaxed confident expression, good posture and styling — never by idealising, slimming, smoothing or reshaping the face. They should look like themselves on a great day, not a more conventionally attractive stranger.
*/

export type VisionRefImage = { b64: string; mime: string };

export type VisionImageGenOk = {
  ok: true;
  b64: string;
  mime: string;
  model: string;
  attempts: number;
};

export type VisionImageGenFail = {
  ok: false;
  error: string;
  status: number;
  model?: string;
  attempts: number;
};

async function sleepMs(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

function jittered(baseMs: number): number {
  return baseMs + Math.floor(Math.random() * 400);
}

async function getOpenAiApiKey(): Promise<string> {
  if (cachedOpenAiKey) return cachedOpenAiKey;
  const inline = process.env.OPENAI_API_KEY?.trim();
  if (inline) {
    cachedOpenAiKey = inline;
    return inline;
  }
  const arn = process.env.OPENAI_SECRET_ARN?.trim();
  if (!arn) throw new Error("OPENAI_SECRET_ARN or OPENAI_API_KEY is not set");
  const out = await secrets.send(new GetSecretValueCommand({ SecretId: arn }));
  const s = out.SecretString?.trim();
  if (!s) throw new Error("OpenAI API key secret is empty");
  cachedOpenAiKey = s;
  return s;
}

async function getGoogleAiApiKey(): Promise<string> {
  if (cachedGoogleKey) return cachedGoogleKey;
  const arn = process.env.GOOGLE_AI_SECRET_ARN?.trim();
  if (!arn) throw new Error("GOOGLE_AI_SECRET_ARN is not set");
  const out = await secrets.send(new GetSecretValueCommand({ SecretId: arn }));
  const s = out.SecretString?.trim();
  if (!s) throw new Error("Google AI API key secret is empty");
  cachedGoogleKey = s;
  return s;
}

function isPolicyError(status: number, body: string): boolean {
  if (status !== 400 && status !== 403) return false;
  return /policy|moderation|safety|blocked|refused|content_policy/i.test(body);
}

function isRetryable(status: number): boolean {
  return status === 429 || status >= 500 || status === 408;
}

type AttemptResult =
  | { kind: "ok"; b64: string; mime: string }
  | { kind: "policy"; status: number; body: string }
  | { kind: "retryable"; status: number; body: string }
  | { kind: "fatal"; status: number; body: string };

async function callOpenAiOnce(params: {
  apiKey: string;
  prompt: string;
  refs: VisionRefImage[];
}): Promise<AttemptResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    let res: Response;
    if (params.refs.length > 0) {
      const form = new FormData();
      form.append("model", VISION_GPT_IMAGE_MODEL);
      form.append("prompt", params.prompt);
      form.append("size", "1024x1024");
      form.append("quality", "high");
      form.append("output_format", "png");
      for (let i = 0; i < params.refs.length; i++) {
        const ref = params.refs[i]!;
        const bytes = Buffer.from(ref.b64, "base64");
        const ext = ref.mime.includes("png") ? "png" : "jpg";
        const blob = new Blob([bytes], { type: ref.mime || "image/jpeg" });
        form.append("image", blob, `ref${i}.${ext}`);
      }
      res = await fetch(OPENAI_EDITS_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${params.apiKey}` },
        body: form,
        signal: controller.signal,
      });
    } else {
      res = await fetch(OPENAI_IMAGES_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${params.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: VISION_GPT_IMAGE_MODEL,
          prompt: params.prompt,
          size: "1024x1024",
          quality: "high",
          output_format: "png",
          n: 1,
        }),
        signal: controller.signal,
      });
    }
    const raw = await res.text();
    if (!res.ok) {
      if (isPolicyError(res.status, raw)) {
        return { kind: "policy", status: res.status, body: raw.slice(0, 2000) };
      }
      if (isRetryable(res.status)) {
        return { kind: "retryable", status: res.status, body: raw.slice(0, 2000) };
      }
      return { kind: "fatal", status: res.status, body: raw.slice(0, 2000) };
    }
    let data: { data?: Array<{ b64_json?: string }> } | null = null;
    try {
      data = JSON.parse(raw) as { data?: Array<{ b64_json?: string }> };
    } catch {
      return { kind: "retryable", status: 502, body: "Invalid JSON from OpenAI" };
    }
    const b64 = data?.data?.[0]?.b64_json?.trim();
    if (!b64) {
      return { kind: "retryable", status: 502, body: "OpenAI response missing image" };
    }
    return { kind: "ok", b64, mime: "image/png" };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const aborted = /abort/i.test(msg);
    return {
      kind: "retryable",
      status: aborted ? 408 : 502,
      body: msg.slice(0, 800),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function callGeminiOnce(params: {
  apiKey: string;
  prompt: string;
  refs: VisionRefImage[];
  model: string;
}): Promise<AttemptResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120_000);
  try {
    type Part =
      | { text: string }
      | { inline_data: { mime_type: string; data: string } };
    const parts: Part[] = [{ text: params.prompt }];
    for (let i = 0; i < params.refs.length; i++) {
      const ref = params.refs[i]!;
      parts.push({
        text: `IMAGE ${i + 1} — reference photo:`,
      });
      parts.push({
        inline_data: {
          mime_type: ref.mime || "image/jpeg",
          data: ref.b64,
        },
      });
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
          imageConfig: { aspectRatio: "1:1", imageSize: "1K" },
        },
      }),
      signal: controller.signal,
    });
    const raw = await res.text();
    if (!res.ok) {
      if (isPolicyError(res.status, raw) || /blockReason|SAFETY/i.test(raw)) {
        return { kind: "policy", status: res.status, body: raw.slice(0, 2000) };
      }
      if (isRetryable(res.status)) {
        return { kind: "retryable", status: res.status, body: raw.slice(0, 2000) };
      }
      return { kind: "fatal", status: res.status, body: raw.slice(0, 2000) };
    }
    let outB64 = "";
    let outMime = "image/png";
    try {
      const data = JSON.parse(raw) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
              inline_data?: { mime_type?: string; data?: string };
            }>;
          };
        }>;
        promptFeedback?: { blockReason?: string };
      };
      if (data.promptFeedback?.blockReason) {
        return {
          kind: "policy",
          status: 400,
          body: raw.slice(0, 2000),
        };
      }
      for (const p of data.candidates?.[0]?.content?.parts ?? []) {
        const inline = p.inlineData ?? p.inline_data;
        if (!inline?.data) continue;
        outB64 = inline.data;
        const guess =
          "mimeType" in inline
            ? inline.mimeType
            : "mime_type" in inline
              ? inline.mime_type
              : "";
        outMime =
          guess?.includes("jpeg") || guess?.includes("jpg")
            ? "image/jpeg"
            : "image/png";
        break;
      }
    } catch {
      return { kind: "retryable", status: 502, body: "Invalid JSON from Gemini" };
    }
    if (!outB64) {
      return { kind: "retryable", status: 502, body: "Gemini response missing image" };
    }
    return { kind: "ok", b64: outB64, mime: outMime };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const aborted = /abort/i.test(msg);
    return {
      kind: "retryable",
      status: aborted ? 408 : 502,
      body: msg.slice(0, 800),
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * OpenAI gpt-image-2.5-flare (3 tries) → gemini-3-pro-image (3 tries).
 * Policy on OpenAI skips remaining OpenAI retries and goes to Gemini.
 * Other non-429 4xx fails without Gemini.
 */
export async function generateVisionBoardImage(params: {
  prompt: string;
  refs: VisionRefImage[];
  userId?: string | null;
}): Promise<VisionImageGenOk | VisionImageGenFail> {
  const delays = [2_000, 6_000] as const;
  let attempts = 0;

  // --- OpenAI primary ---
  let openAiKey: string | null = null;
  try {
    openAiKey = await getOpenAiApiKey();
  } catch (e) {
    console.warn(
      "[vision-image] OpenAI key missing — skipping to Gemini",
      e instanceof Error ? e.message : e,
    );
  }

  if (openAiKey) {
    let skipOpenAi = false;
    for (let i = 0; i < 1 + delays.length; i++) {
      if (skipOpenAi) break;
      if (i > 0) await sleepMs(jittered(delays[i - 1]!));
      attempts += 1;
      const result = await callOpenAiOnce({
        apiKey: openAiKey,
        prompt: params.prompt,
        refs: params.refs,
      });
      if (result.kind === "ok") {
        console.log(
          JSON.stringify({
            visionImage: true,
            model: VISION_GPT_IMAGE_MODEL,
            attempts,
            refs: params.refs.length,
          }),
        );
        void recordOpenAiImageUsage({
          feature: "vision-board",
          model: VISION_GPT_IMAGE_MODEL,
          userId: params.userId,
        });
        return {
          ok: true,
          b64: result.b64,
          mime: result.mime,
          model: VISION_GPT_IMAGE_MODEL,
          attempts,
        };
      }
      console.warn(
        `[vision-image] openai attempt ${attempts} ${result.kind} ${result.status}`,
        result.body.slice(0, 200),
      );
      if (result.kind === "policy") {
        // Step 3 — Gemini
        break;
      }
      if (result.kind === "fatal") {
        return {
          ok: false,
          error: result.body || "Image generation failed",
          status: result.status,
          model: VISION_GPT_IMAGE_MODEL,
          attempts,
        };
      }
      // retryable → continue; after last OpenAI try, fall through to Gemini
    }
  }

  // --- Gemini fallback ---
  let googleKey: string;
  try {
    googleKey = await getGoogleAiApiKey();
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Google AI key missing";
    return { ok: false, error: msg, status: 500, attempts };
  }

  let lastFail: VisionImageGenFail = {
    ok: false,
    error: "Image generation failed",
    status: 502,
    attempts,
  };

  for (let i = 0; i < 1 + delays.length; i++) {
    if (i > 0) await sleepMs(jittered(delays[i - 1]!));
    attempts += 1;
    const result = await callGeminiOnce({
      apiKey: googleKey,
      prompt: params.prompt,
      refs: params.refs,
      model: VISION_GEMINI_FALLBACK_MODEL,
    });
    if (result.kind === "ok") {
      console.log(
        JSON.stringify({
          visionImage: true,
          model: VISION_GEMINI_FALLBACK_MODEL,
          attempts,
          refs: params.refs.length,
          fallback: true,
        }),
      );
      void recordGoogleImageUsage({
        feature: "vision-board",
        model: VISION_GEMINI_FALLBACK_MODEL,
        userId: params.userId,
      });
      return {
        ok: true,
        b64: result.b64,
        mime: result.mime,
        model: VISION_GEMINI_FALLBACK_MODEL,
        attempts,
      };
    }
    console.warn(
      `[vision-image] gemini attempt ${attempts} ${result.kind} ${result.status}`,
      result.body.slice(0, 200),
    );
    lastFail = {
      ok: false,
      error: result.body || "Image generation failed",
      status: result.status,
      model: VISION_GEMINI_FALLBACK_MODEL,
      attempts,
    };
    if (result.kind === "fatal" || result.kind === "policy") {
      return lastFail;
    }
  }

  return lastFail;
}

/** How you look block — only when the user is in the picture with Photos of you. */
export function formatHowYouLookForPrompt(howYouLook: string): string {
  const text = howYouLook.trim().slice(0, 300).replace(/[.]+$/u, "");
  if (!text) return "";
  return [
    `How the user looks, which every picture of them must show accurately: ${text}.`,
    "Left and right always mean the pictured person's own left and right, as if they were describing their own body. They are not the left or right side of the image. When the person faces the viewer, their right arm appears on the left side of the image.",
    "These details belong only to the user: the person who matches the reference photos. Anyone else in the picture is an invented person and must NOT have any of them (no matching tattoos, glasses, build, limb difference, mobility aid or anything else listed) unless the description asks for it.",
    'These details are part of who they are. Show them naturally and plainly. Never hide, remove, "fix" or idealise them.',
  ].join(" ");
}

/** Build the full text prompt sent to image models (style + feel + scene). */
export function buildVisionBoardImagePrompt(
  sceneBlock: string,
  opts?: { howYouLook?: string },
): string {
  const lookBlock = formatHowYouLookForPrompt(opts?.howYouLook ?? "");
  return [
    ILLUSTRATION_STYLE_PREPROMPT,
    "",
    VISION_BOARD_FEEL_RULES,
    ...(lookBlock ? ["", lookBlock] : []),
    "",
    sceneBlock.trim(),
  ].join("\n");
}
