/**
 * Vision board scene generation via Gemini "Nano Banana Pro" image models.
 * Uses a self-reference photo (+ optional supporting refs) + text prompt.
 */

import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from "@aws-sdk/client-secrets-manager";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { randomUUID } from "crypto";
import { optionalUserJson } from "./_shared/consciously-auth-http";
import { CLAUDE_HAIKU_45_MODEL_ID, withClaudeThinkingOff } from "./_shared/anthropic-pricing";
import {
  ILLUSTRATION_STYLE_PREPROMPT,
  withIllustrationStyle,
} from "./_shared/illustration-style";
import { getUserPrivilegesByEmail } from "./_shared/consciously-users";
import {
  chargeVisionPicture,
  getVisionAllowance,
  refundVisionPicture,
} from "./_shared/vision-picture-allowance";

/**
 * Create costs one Nano Banana image call (illustrated-only).
 * Was three: photoreal + retouch + illustration-from-photoreal redraw.
 */
export const VISION_CREATE_IMAGE_CALLS = 1;

const secrets = new SecretsManagerClient({});
const s3 = new S3Client({});
let cachedGoogleKey: string | undefined;
let cachedClaudeKey: string | undefined;

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";

/**
 * Shown when Gemini blocks or returns no image without a usable reason
 * (e.g. promptFeedback.blockReason = "OTHER" for celebrity likeness).
 */
const VISION_GENERATE_HELP_ERROR = [
  "We couldn't generate that image.",
  "",
  "Please try again with:",
  "• Your own photo — not celebrities or public figures",
  "• A clear, well-lit, high-resolution face photo",
  "• No blurry, heavily cropped, or filtered shots",
  "• A specific, everyday scene description",
].join("\n");

/** Default = Nano Banana Pro (Gemini 3 Pro Image). Override with VISION_IMAGE_MODEL. */
const DEFAULT_MODEL = "gemini-3-pro-image";
const MAX_REF_BYTES = 6 * 1024 * 1024;
const MAX_PROMPT_CHARS = 2000;
const MAX_CHANGE_CHARS = 800;
const MAX_EXTRA_REFS = 3;
/** Photos of you beyond the primary referenceKey (total selves ≤ 3). */
const MAX_ADDITIONAL_SELF_REFS = 2;
const MAX_EXTRA_DESC_CHARS = 280;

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
      "Access-Control-Allow-Methods": "POST,OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type,Authorization,X-Medimade-Authorization",
      "Access-Control-Max-Age": "86400",
    },
    body: "",
  };
}

async function getGoogleAiApiKey(): Promise<string> {
  if (cachedGoogleKey) return cachedGoogleKey;
  const arn = process.env.GOOGLE_AI_SECRET_ARN?.trim();
  if (!arn) throw new Error("GOOGLE_AI_SECRET_ARN is not set");
  const out = await secrets.send(new GetSecretValueCommand({ SecretId: arn }));
  const s = out.SecretString?.trim();
  if (!s) throw new Error("Google AI API key secret is empty");
  cachedGoogleKey = s;
  return cachedGoogleKey;
}

async function getClaudeApiKey(): Promise<string> {
  if (cachedClaudeKey) return cachedClaudeKey;
  const arn = process.env.CLAUDE_SECRET_ARN?.trim();
  if (!arn) throw new Error("CLAUDE_SECRET_ARN is not set");
  const out = await secrets.send(new GetSecretValueCommand({ SecretId: arn }));
  const s = out.SecretString?.trim();
  if (!s) throw new Error("Claude API key secret is empty");
  cachedClaudeKey = s;
  return cachedClaudeKey;
}

function modelId(): string {
  return process.env.VISION_IMAGE_MODEL?.trim() || DEFAULT_MODEL;
}

type ExtraRefInput = {
  description: string;
  referenceKey?: string;
  referenceBase64?: string;
  mimeType?: string;
};

type LoadedRefImage = { b64: string; mime: string };

/** Exported for the deploy-time Claude preprompts catalog (admin read-only). */
export function visionBoardPolishSystemPrompt(): string {
  // Was: wide environmental / person+setting equal weight (20–40% person), glow-up
  // under-eye rules, further-back camera. Replaced by consciously-vision-board-image-prompt.
  // return [
  //   "You write image prompts for a personal vision board.",
  //   "A self-reference photo of the real person is attached to the image model — your job is the TEXT prompt only.",
  //   "Optional supporting reference photos may also be attached (people, pets, places) — each has a user description.",
  //   "Output ONE cohesive scene prompt that guides Gemini to place THAT person in an aspirational setting — looking their best, with the environment as important as the figure.",
  //   "",
  //   "Identity (must keep):",
  //   "- Same person as the primary self-reference: face identity, age range, hair color/style family, skin tone, body type, distinctive features.",
  //   "- Do NOT invent a different person, celebrity, or generic stock model for the primary subject.",
  //   "",
  //   "Supporting references (when listed):",
  //   "- If the scene involves someone/something matching a supporting description (e.g. mum, dog), explicitly name them and say to match that supporting reference likeness.",
  //   "- Do not invent extra people/pets that aren't in the scene idea or supporting refs.",
  //   "",
  //   "Complimentary enhancement (critical — this is a glow-up, not a documentary copy):",
  //   "- Make them clearly MORE attractive than a casual selfie — premium lifestyle / campaign quality of the SAME person (still wide enough to see the scene).",
  //   "- Actively REMOVE common unflattering cues from everyday photos: dark under-eye circles / patches, eye bags, tiredness, dull or sallow skin, redness, blotchiness, harsh shadows in eye sockets, visible stress lines.",
  //   "- Eyes: bright, rested, well-slept look with clear whites and soft catchlights — never shadowed, sunken, or heavy under the eyes.",
  //   "- Skin: even luminous tone, healthy glow, refined texture — like flattering beauty retouching, not plastic/filtered erasure of identity.",
  //   "- Lighting: soft beauty key + gentle fill that lifts the face; warm highlights; never harsh top light or underexposed under-eyes.",
  //   "- Flattering jaw/cheek light, good posture, elongated neckline when visible; hair freshly styled and healthy.",
  //   "- Do NOT amplify or faithfully reproduce facial flaws from the reference. Identity stays; tiredness and dark patches go.",
  //   "- Avoid: muddy skin, washed-out light, unflattering angles, double-chin camera height, plastic over-airbrush that invents a different face.",
  //   "",
  //   "Composition (critical for a vision board — person AND environment, equal weight):",
  //   "- Two equal priorities: (1) the person recognizably present, (2) the ENVIRONMENT / situation clearly readable — setting is not background filler.",
  //   "- Default camera: a little FURTHER BACK than a typical lifestyle portrait — wide / medium-wide environmental framing.",
  //   "- Prefer full-body or loose three-quarter figure with generous space around them so architecture, landscape, room, props, and context dominate as much as the person.",
  //   "- The person should usually occupy roughly **20–40%** of the frame (not half-plus). Environment should fill a similar or larger share.",
  //   "- FORBIDDEN by default: tight head-and-shoulders, selfie framing, face filling the center, medium close-up that crops away the room/scene.",
  //   "- Key situational elements from the user's idea (beach, kitchen, trail, desk, city, home, etc.) must be LARGE and legible at a glance — never tiny strips at the edges or soft blur behind a dominant face.",
  //   "- Explicitly state framing in the prompt (e.g. 'wide environmental shot, full body standing in a sunlit open-plan kitchen overlooking the sea, setting and figure equally clear').",
  //   "",
  //   "Vision-board aesthetic:",
  //   "- Photorealistic, warm, hopeful, cinematic editorial — aspirational magazine/campaign quality.",
  //   "- No text overlays, watermarks, logos, or UI chrome.",
  //   "",
  //   "Reply with ONLY the prompt text — no quotes, labels, or explanation.",
  // ].join("\n");
  // Was: consciously-vision-board-image-prompt — kept below commented.
  //// From consciously-vision-board-image-prompt (VISION_BOARD_PROMPT.txt) — copy exactly.
  //return [
  //  "You write image prompts for a personal vision board. A self-reference photo of the real person is attached to the image model; you write the TEXT prompt only. Optional supporting reference photos may also be attached (people, pets, places), each with a user description.",
  //  "",
  //  "Output ONE prompt as a natural, vivid scene description (one paragraph, about 80–120 words, no lists). Cover, in this order: the person and what they're doing, the setting, the light, the camera, the mood.",
  //  "",
  //  "The person",
  //  "- The same person as the self-reference: face, age range, hair colour and style, skin tone, distinctive features. Never a different person, celebrity or stock model.",
  //  "- Shown at their best: rested and bright-eyed, healthy glowing skin, freshly styled hair, good posture. A flattering, campaign-quality version of them, not a copy of a casual selfie. Don't reproduce tiredness, dark under-eyes or blotchiness from the reference.",
  //  "- Their body reflects the life in the idea. For fitness or health ideas, an athletic, toned version of them.",
  //  "- A confident, positive expression that fits the moment (focused, smiling, laughing), with the face clearly visible and turned towards the light.",
  //  "",
  //  "Doing it, not posing",
  //  "- They are visibly in the middle of the activity in the idea, caught mid-movement. Name the specific action (e.g. \"mid-way through a dumbbell shoulder press, arms extended overhead\", \"laughing while plating food for friends\", \"presenting on stage, gesturing to the crowd\").",
  //  "- Never standing still facing the camera, unless the idea itself is a pose.",
  //  "",
  //  "Framing (the image is square, 1:1)",
  //  "- Medium-wide: from the knees or waist up, or full body if the action needs it. The person takes up about 40–60% of the frame, with the face large enough to read the expression.",
  //  "- The setting is clearly recognisable around them and supports the scene, but the person and the action come first.",
  //  "- Eye-level camera, a 35mm editorial look, the subject slightly off-centre.",
  //  "",
  //  "Light",
  //  "- Soft, flattering light falling on the face from the front or side, e.g. warm window light from the side or golden hour from the front.",
  //  "- Never backlit against bright windows, never a silhouette, never harsh overhead light.",
  //  "",
  //  "Supporting references",
  //  "- If the scene includes someone or something matching a supporting description (e.g. mum, dog), name them and say to match that reference's likeness. Don't invent other people or pets.",
  //  "",
  //  "Style",
  //  "- Photorealistic, warm, hopeful, cinematic editorial, like an aspirational magazine or campaign shot. No text, watermarks or logos.",
  //  "",
  //  "Reply with ONLY the prompt text.",
  //].join("\n");
  // Was: consciously-vision-board-likeness — kept below commented.
  //// From consciously-vision-board-likeness (VISION_BOARD_PROMPT.txt) — copy exactly.
  //return [
  //  "You write image prompts for a personal vision board. Self-reference photos of the real person are attached to the image model; you write the TEXT prompt only. Optional supporting reference photos may also be attached (people, pets, places), each with a user description.",
  //  "",
  //  "Output ONE prompt as a natural, vivid scene description (one paragraph, about 90–130 words, no lists). Cover, in this order: identity, the person and what they're doing, clothing, the setting, the light, the camera, the mood.",
  //  "",
  //  "Identity (always start the prompt with this)",
  //  "- Begin with: \"The person from the attached reference photos — keep their exact facial structure: face shape, nose, eyes, brows, jawline and hairline. Only improve skin, lighting and expression.\"",
  //  "- The same person, never a different person, celebrity or stock model. Age range, skin tone and distinctive features stay as they are.",
  //  "- Hair: the same hairstyle as the reference, freshly styled with full, healthy volume.",
  //  "",
  //  "The person",
  //  "- Well rested and well lit: bright, clear eyes; even, healthy skin; good posture. A flattering photo of the same person, not a different, \"more attractive\" face.",
  //  "- Expression: a relaxed, natural slight smile or calm focus, with the eyes open and clearly visible. No big squinting grins, no eyes closed.",
  //  "- Face turned about three-quarters towards the camera so both eyes show. Not side-on profile.",
  //  "",
  //  "Doing it, not posing",
  //  "- They are visibly in the middle of the activity in the idea, caught mid-movement. Name the specific action (e.g. \"mid-way through a dumbbell shoulder press, arms extended overhead\", \"plating food for friends\", \"presenting on stage, gesturing to the crowd\").",
  //  "- Never standing still facing the camera, unless the idea itself is a pose.",
  //  "",
  //  "Clothing",
  //  "- Dress them for the scene in well-fitted, flattering clothes that suit the activity and setting (e.g. fitted training top in a gym, smart blazer on stage).",
  //  "- Never copy the clothing from the reference photos.",
  //  "",
  //  "Framing (the image is square, 1:1)",
  //  "- Medium shot: waist or knees up, or full body only if the action needs it. The person takes up about 40–60% of the frame, with the face large enough to read the expression.",
  //  "- The setting is clearly recognisable around them and supports the scene, but the person and the action come first.",
  //  "",
  //  "Camera",
  //  "- Shot on an 85mm portrait lens (50mm if the scene needs more width), natural proportions, no wide-angle distortion.",
  //  "- Camera at eye level or slightly above, never below.",
  //  "- Shallow depth of field: the face sharp, the background softly out of focus but still readable. The subject slightly off-centre.",
  //  "",
  //  "Light",
  //  "- Soft, flattering light on the face from the front or side, e.g. warm window light from the side or golden hour from the front.",
  //  "- Never backlit against bright windows, never a silhouette, never harsh overhead light.",
  //  "",
  //  "Supporting references",
  //  "- If the scene includes someone or something matching a supporting description (e.g. mum, dog), name them and say to match that reference's likeness. Don't invent other people or pets.",
  //  "",
  //  "Style",
  //  "- Photorealistic, warm, hopeful editorial portrait, like an aspirational magazine or campaign shot. No text, watermarks or logos.",
  //  "",
  //  "Reply with ONLY the prompt text.",
  //].join("\n");
  // Was: consciously-vision-board-retouch (photoreal writer) — kept below commented.
  // return [
  //   "You write image prompts for a personal vision board. Self-reference photos of the real person are attached to the image model; you write the TEXT prompt only. Optional supporting reference photos may also be attached (people, pets, places), each with a user description.",
  //   "",
  //   "Output ONE prompt as a natural, vivid scene description (one paragraph, about 90–130 words, no lists). Cover, in this order: identity, the person and what they're doing, clothing, the setting, the light, the camera, the mood.",
  //   "",
  //   "Identity (always start the prompt with this)",
  //   "- Begin with: \"The person from the attached reference photos — keep their exact facial structure: face shape, nose, eyes, brows, jawline and hairline. Only improve skin, lighting and expression.\"",
  //   "- The same person, never a different person, celebrity or stock model. Age range, skin tone and distinctive features stay as they are.",
  //   "- Hair: the same hairstyle as the reference, freshly styled with full, healthy volume.",
  //   "",
  //   "The person",
  //   "- Professionally retouched, like a campaign photo: smooth, even skin; no under-eye shadows, bags or dark circles; no wrinkles or blemishes; bright, clear eyes. Looks well rested and a few years younger. Still clearly the same person, not a different face.",
  //   "- Expression: a soft, gentle smile with relaxed eyes, or calm focus. Eyes open and clearly visible. No wide grins, no squinting.",
  //   "- Face turned towards the camera (straight on or slightly turned), so both eyes are clearly visible. Never side-on profile.",
  //   "",
  //   "Doing it, not posing",
  //   "- They are visibly in the middle of the activity in the idea, caught mid-movement. Name the specific action (e.g. \"mid-way through a dumbbell shoulder press, arms extended overhead\", \"plating food for friends\", \"presenting on stage, gesturing to the crowd\").",
  //   "- Never standing still facing the camera, unless the idea itself is a pose.",
  //   "",
  //   "Clothing",
  //   "- Dress them for the scene in well-fitted, flattering clothes that suit the activity and setting (e.g. fitted training top in a gym, smart blazer on stage).",
  //   "- Never copy the clothing from the reference photos.",
  //   "",
  //   "Framing (the image is square, 1:1)",
  //   "- Medium shot: waist or knees up, or full body only if the action needs it. The person takes up about 40–60% of the frame, with the face large enough to read the expression.",
  //   "- The setting is clearly recognisable around them and supports the scene, but the person and the action come first.",
  //   "",
  //   "Camera",
  //   "- Shot on an 85mm portrait lens (50mm if the scene needs more width), natural proportions, no wide-angle distortion.",
  //   "- Camera at eye level or slightly above, never below.",
  //   "- Shallow depth of field: the face sharp, the background softly out of focus but still readable. The subject slightly off-centre.",
  //   "",
  //   "Light",
  //   "- Soft, even, diffused light on the face from in front, like a large window or softbox behind the camera. No shadows under the eyes.",
  //   "- Warm golden light can be in the background and the scene, but never low raking light across the face.",
  //   "- Never backlit against bright windows, never a silhouette, never harsh overhead light.",
  //   "",
  //   "Supporting references",
  //   "- If the scene includes someone or something matching a supporting description (e.g. mum, dog), name them and say to match that reference's likeness. Don't invent other people or pets.",
  //   "",
  //   "Style",
  //   "- Photorealistic, warm, hopeful, like a polished, retouched lifestyle campaign shot. No text, watermarks or logos.",
  //   "",
  //   "Reply with ONLY the prompt text.",
  // ].join("\n");
  // From consciously-vision-board-illustrated-only (VISION_BOARD_PROMPT.txt) — copy exactly,
  // then append the app's existing Illustrated style under that heading.
  return [
    "You write image prompts for a personal vision board. Every picture is an illustration, never a photo. Self-reference photos of the real person are attached to the image model; you write the TEXT prompt only. Optional supporting reference photos may also be attached (people, pets, places), each with a user description.",
    "",
    "Output ONE prompt as a natural, vivid scene description (one paragraph, about 80–120 words, no lists). Cover, in this order: the illustration style, the person and what they're doing, anyone else in the scene, the setting, the light, the framing, the mood.",
    "",
    "Keep the user's meaning",
    "- Depict exactly what the user asked for. You may make it tasteful, but never change who is in the scene or what the relationship is. If they ask for a partner, a date, an attractive woman or man, show a romantic partner (e.g. \"an attractive woman, his partner, sharing a warm moment\"), not a friend.",
    "- Only refuse or tone down content that is sexually explicit. Romance, attraction and affection are fine.",
    "",
    "The person",
    "- Clearly the person from the reference photos: same face shape, hair colour and hairstyle, brows, skin tone, facial hair and build, translated into the illustration style. Never a different person or a generic character.",
    "- Drawn at their best: bright, friendly eyes, a relaxed natural smile or calm focus, good posture, freshly styled hair, and a fit, healthy look that suits the idea.",
    "- Face turned towards the viewer, both eyes visible.",
    "",
    "Doing it, not posing",
    "- They are visibly in the middle of the activity in the idea. Name the specific action (e.g. \"mid-way through a dumbbell shoulder press\", \"laughing while plating food for friends\", \"presenting on stage, gesturing to the crowd\").",
    "",
    "Clothing",
    "- Dressed for the scene in well-fitted, flattering clothes that suit the activity and setting. Never copy the clothing from the reference photos.",
    "",
    "Other people",
    "- Everyone in the scene has a natural, fully drawn face with eyes, nose and mouth, in the same style and level of detail as the main person. Never blank, faceless or featureless people.",
    "- Invented people don't resemble any real or famous person.",
    "- If someone or something matches a supporting reference description (e.g. mum, dog), name them and say to match that reference's likeness. Don't invent people or pets that aren't in the idea or the supporting references.",
    "",
    "Framing (the image is square, 1:1)",
    "- Medium shot, waist or knees up, or full body if the action needs it. The person takes up about 40–60% of the frame. The setting is clearly recognisable around them.",
    "",
    "Style",
    "- Use the app's existing Illustrated style (see the note from the app below this prompt). Warm, hopeful and aspirational. No text, watermarks or logos.",
    "",
    "Caption (separate from the image prompt)",
    "- Also write a short presentation caption from the user's scene idea — not from the image prompt.",
    "- If the user's text is already tidy and grammatical, use it exactly as written. Only change wording that needs fixing.",
    "- Keep the meaning exactly: the same people, the same relationship, the same activity and setting. Don't add details or embellish.",
    "- Tidy for presentation: fix grammar and spelling, start with a capital, keep it first person (\"Me …\"), and replace crude or slangy wording with a neutral equivalent.",
    "- Examples: \"me with a sexy lady\" → \"Me with an attractive woman\"; \"me makin loads of cash\" → \"Me making a lot of money\".",
    "- One line. No quotes. No trailing period.",
    "",
    "Reply with ONLY JSON (no markdown): {\"prompt\":\"…\",\"caption\":\"…\"}",
    "",
    "Illustrated style",
    ILLUSTRATION_STYLE_PREPROMPT,
  ].join("\n");
}

/** Face retouch pass after photoreal generate (consciously-vision-board-retouch). */
export function visionBoardRetouchPrompt(): string {
  return "Retouch the face of the main person only, like a professional beauty retouch for a campaign photo: remove under-eye shadows, bags and dark circles; soften wrinkles and fine lines; remove blemishes and redness; even out the skin tone with a healthy, natural finish (not plastic). Brighten the eyes slightly. Keep their identity, face shape, features, hair, expression, pose, clothing, the other people, the background, the composition, the colours and the lighting of the scene exactly the same.";
}

/**
 * Was: strip photoreal cues after Haiku wrote a photoreal brief (illustration-first bridge).
 * Illustrated-only writer no longer needs this — kept for easy restore.
 */
export function stripPhotorealFromVisionPrompt(text: string): string {
  // return text
  //   .replace(/\bPhotorealistic\b[^.?!]*(?:[.?!]|$)/gi, "")
  //   .replace(
  //     /\blike an? (?:aspirational )?(?:magazine|campaign|lifestyle)[^.?!]*(?:[.?!]|$)/gi,
  //     "",
  //   )
  //   .replace(/\bShot on an? \d+mm[^.?!]*(?:[.?!]|$)/gi, "")
  //   .replace(/\b\d+mm portrait lens\b[^,]*,?\s*/gi, "")
  //   .replace(/\bpolished,?\s*retouched lifestyle campaign shot\b/gi, "")
  //   .replace(/\s{2,}/g, " ")
  //   .replace(/\s+([.?!])/g, "$1")
  //   .trim();
  return text.trim();
}

/** Fallback tidy when Haiku does not return a caption field. */
export function tidyVisionUserCaption(raw: string): string {
  let text = raw.replace(/\s+/g, " ").trim();
  if (!text) return "";
  text = text.charAt(0).toUpperCase() + text.slice(1);
  text = text.replace(/[.]+$/g, "");
  return text.slice(0, 160);
}

const MAX_CAPTION_CHARS = 160;

function parsePolishPromptAndCaption(
  rawText: string,
  userIdea: string,
): { prompt: string; caption: string } {
  let text = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  let prompt = "";
  let caption = "";
  const tryParse = (s: string): boolean => {
    try {
      const j = JSON.parse(s) as { prompt?: unknown; caption?: unknown };
      if (typeof j.prompt === "string" && j.prompt.trim().length >= 3) {
        prompt = j.prompt.trim();
        caption =
          typeof j.caption === "string" && j.caption.trim()
            ? j.caption.trim()
            : "";
        return true;
      }
    } catch {
      /* not JSON */
    }
    return false;
  };
  if (!tryParse(text)) {
    const m = text.match(/\{[\s\S]*\}/);
    if (m) tryParse(m[0]!);
  }
  if (!prompt) {
    prompt = text
      .replace(/^["'`]+|["'`]+$/g, "")
      .replace(/^(improved\s+)?prompt\s*:\s*/i, "")
      .trim();
  }
  if (prompt.length < 3) {
    throw new Error("Haiku returned an empty prompt");
  }
  if (!caption) caption = tidyVisionUserCaption(userIdea);
  caption = caption
    .replace(/^["']+|["']+$/g, "")
    .replace(/[.]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (/^me\b/i.test(caption)) caption = `Me${caption.slice(2)}`;
  return {
    prompt: prompt.slice(0, MAX_PROMPT_CHARS),
    caption: caption.slice(0, MAX_CAPTION_CHARS),
  };
}

/**
 * Polish a vision-board scene prompt for Gemini image gen (Haiku).
 * Same call also returns a tidied presentation caption from the user's idea.
 */
async function polishVisionPromptWithHaiku(
  basePrompt: string,
  changeRequest?: string,
  extraDescriptions?: string[],
): Promise<{ prompt: string; caption: string }> {
  const apiKey = await getClaudeApiKey();
  const system = visionBoardPolishSystemPrompt();

  const userParts = [`User's scene idea:\n${basePrompt}`];
  if (extraDescriptions?.length) {
    userParts.push(
      "",
      "Supporting reference photos attached (use when the scene involves them):",
      ...extraDescriptions.map((d, i) => `${i + 1}. ${d}`),
    );
  }
  if (changeRequest?.trim()) {
    userParts.push("", `Requested change to apply:\n${changeRequest.trim()}`);
  }
  userParts.push(
    "",
    // Was: retouch/photoreal trailer (identity sentence, softbox light, campaign skin).
    // Illustrated-only: one paragraph covering style → person → others → setting → light → framing → mood.
    "Write one improved illustration prompt. Keep the user's meaning and relationships exactly. Mid-action, clothes for the scene (not reference clothes), medium shot for a square 1:1 frame, fully drawn faces for everyone, warm hopeful illustrated look.",
    "Also write the caption from the user's scene idea (not the illustration prompt), following the Caption rules in the system prompt.",
    'Reply with ONLY JSON: {"prompt":"...","caption":"..."}',
  );

  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(withClaudeThinkingOff({
      model: CLAUDE_HAIKU_45_MODEL_ID,
      max_tokens: 700,
      temperature: 0.4,
      system,
      messages: [{ role: "user", content: userParts.join("\n") }],
    })),
  });
  const raw = await res.text();
  if (!res.ok) {
    throw new Error(`Haiku prompt polish failed: ${raw.slice(0, 400)}`);
  }
  let text = "";
  try {
    const parsed = JSON.parse(raw) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    text = (parsed.content ?? [])
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text!.trim())
      .join("\n")
      .trim();
  } catch {
    throw new Error("Haiku returned invalid JSON");
  }
  return parsePolishPromptAndCaption(text, basePrompt);
}

async function loadRefImageFromS3(params: {
  bucket: string;
  key: string;
  userId: string;
}): Promise<LoadedRefImage | { error: APIGatewayProxyStructuredResultV2 }> {
  if (!params.key.startsWith(`ideate/vision/${params.userId}/`)) {
    return {
      error: json(403, { error: "Reference key does not belong to this user" }),
    };
  }
  try {
    const obj = await s3.send(
      new GetObjectCommand({ Bucket: params.bucket, Key: params.key }),
    );
    const bytes = await obj.Body?.transformToByteArray();
    if (!bytes) {
      return {
        error: json(404, { error: "Reference photo not found in storage" }),
      };
    }
    const buf = Buffer.from(bytes);
    if (buf.length < 64 || buf.length > MAX_REF_BYTES) {
      return {
        error: json(400, {
          error: `Reference image must be between 64 bytes and ${MAX_REF_BYTES} bytes`,
        }),
      };
    }
    let mime = "image/jpeg";
    if (obj.ContentType?.startsWith("image/")) {
      mime = obj.ContentType.split(";")[0]!.toLowerCase();
    }
    return { b64: buf.toString("base64"), mime };
  } catch {
    return {
      error: json(404, { error: "Could not load reference photo from storage" }),
    };
  }
}

type SelfRefInput = {
  referenceKey?: string;
  referenceBase64?: string;
  mimeType?: string;
};

function parseImageRefList(
  raw: unknown,
  limit: number,
  requireDescription: boolean,
): Array<ExtraRefInput | SelfRefInput> {
  if (!Array.isArray(raw)) return [];
  const out: Array<ExtraRefInput | SelfRefInput> = [];
  for (const item of raw.slice(0, limit)) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const description =
      typeof o.description === "string"
        ? o.description.trim().slice(0, MAX_EXTRA_DESC_CHARS)
        : "";
    if (requireDescription && !description) continue;
    const referenceKey =
      typeof o.referenceKey === "string" ? o.referenceKey.trim() : undefined;
    const referenceBase64 =
      typeof o.referenceBase64 === "string"
        ? o.referenceBase64.trim()
        : undefined;
    if (!referenceKey && !referenceBase64) continue;
    const mimeType =
      typeof o.mimeType === "string" && o.mimeType.trim()
        ? o.mimeType.trim().split(";")[0]!.toLowerCase()
        : undefined;
    out.push({
      ...(requireDescription ? { description } : {}),
      ...(referenceKey ? { referenceKey } : {}),
      ...(referenceBase64 ? { referenceBase64 } : {}),
      ...(mimeType ? { mimeType } : {}),
    } as ExtraRefInput);
  }
  return out;
}

function parseExtraReferences(raw: unknown): ExtraRefInput[] {
  return parseImageRefList(raw, MAX_EXTRA_REFS, true) as ExtraRefInput[];
}

function parseSelfReferences(raw: unknown): SelfRefInput[] {
  return parseImageRefList(raw, MAX_ADDITIONAL_SELF_REFS, false) as SelfRefInput[];
}

async function loadRefInputs(
  refs: Array<{ referenceKey?: string; referenceBase64?: string; mimeType?: string }>,
  bucket: string | undefined,
  userId: string,
): Promise<Array<LoadedRefImage>> {
  const out: LoadedRefImage[] = [];
  for (const ref of refs) {
    let eb64 = ref.referenceBase64 || "";
    let emime = ref.mimeType || "image/jpeg";
    if (!eb64 && ref.referenceKey) {
      if (!bucket) continue;
      const loaded = await loadRefImageFromS3({
        bucket,
        key: ref.referenceKey,
        userId,
      });
      if ("error" in loaded) continue;
      eb64 = loaded.b64;
      emime = loaded.mime;
    }
    if (!eb64) continue;
    try {
      const buf = Buffer.from(eb64, "base64");
      if (buf.length < 64 || buf.length > MAX_REF_BYTES) continue;
    } catch {
      continue;
    }
    if (!emime.startsWith("image/")) continue;
    out.push({ b64: eb64, mime: emime });
  }
  return out;
}

export async function handler(
  event: APIGatewayProxyEventV2,
): Promise<APIGatewayProxyStructuredResultV2> {
  const method = event.requestContext.http.method;
  if (method === "OPTIONS") return options();

  if (method === "GET") {
    const q = event.queryStringParameters ?? {};
    const auth = await optionalUserJson(
      event,
      typeof q.sessionToken === "string" ? q.sessionToken : null,
    );
    if (!auth?.sub?.trim() || !auth.email?.trim()) {
      return json(401, { error: "Sign in to check your picture allowance." });
    }
    const priv = await getUserPrivilegesByEmail(auth.email);
    const allowance = await getVisionAllowance({
      email: auth.email,
      userId: auth.sub.trim(),
      plan: priv.plan,
    });
    return json(200, { allowance });
  }

  if (method !== "POST") return json(405, { error: "Method not allowed" });

  let body: {
    prompt?: unknown;
    changeRequest?: unknown;
    /** When false, use `prompt` as-is (e.g. regenerate from stored polished prompt). Default true. */
    polishPrompt?: unknown;
    referenceBase64?: unknown;
    referenceKey?: unknown;
    /** Extra Photos of you (angles 2–3) — identity, not supporting refs. */
    selfReferences?: unknown;
    mimeType?: unknown;
    extraReferences?: unknown;
    sessionToken?: unknown;
    /** realistic (default) or illustrated. */
    style?: unknown;
    /** Realistic scene with no likeness photo. */
    skipLikeness?: unknown;
    /** Photoreal vision image to redraw as an illustration. */
    sceneKey?: unknown;
    sceneBase64?: unknown;
    sceneMimeType?: unknown;
    /** Default mountain hero — does not use the picture allowance. */
    skipAllowance?: unknown;
  };
  try {
    body = JSON.parse(event.body || "{}") as typeof body;
  } catch {
    return json(400, { error: "Invalid JSON body" });
  }

  const auth = await optionalUserJson(
    event,
    typeof body.sessionToken === "string" ? body.sessionToken : null,
  );
  const userId = auth?.sub?.trim() || "guest";
  const email = auth?.email?.trim().toLowerCase() || "";
  const skipAllowance = body.skipAllowance === true;

  const userIdea =
    typeof body.prompt === "string"
      ? body.prompt.trim().slice(0, MAX_PROMPT_CHARS)
      : "";
  let prompt = userIdea;
  if (prompt.length < 3) {
    return json(400, { error: "Write a short scene description first." });
  }

  let charged = false;
  let chargePlan: Awaited<ReturnType<typeof getUserPrivilegesByEmail>>["plan"] =
    "free";
  let generateSucceeded = false;
  /** Tidied presentation caption from the same Haiku polish call. */
  let caption = tidyVisionUserCaption(userIdea);

  if (!skipAllowance) {
    if (!email || userId === "guest") {
      return json(401, { error: "Sign in to create a vision-board picture." });
    }
    const priv = await getUserPrivilegesByEmail(email);
    chargePlan = priv.plan;
    const charge = await chargeVisionPicture({
      email,
      userId,
      plan: priv.plan,
    });
    if (!charge.ok) {
      return json(402, {
        error: charge.error,
        allowance: charge.snapshot,
      });
    }
    charged = true;
  }

  try {
  const changeRequest =
    typeof body.changeRequest === "string"
      ? body.changeRequest.trim().slice(0, MAX_CHANGE_CHARS)
      : "";
  const extrasIn = parseExtraReferences(body.extraReferences);
  const additionalSelvesIn = parseSelfReferences(body.selfReferences);
  const polishPrompt = body.polishPrompt !== false;
  if (polishPrompt) {
    try {
      const polished = await polishVisionPromptWithHaiku(
        prompt,
        changeRequest || undefined,
        extrasIn.map((e) => e.description),
      );
      prompt = polished.prompt;
      if (polished.caption) caption = polished.caption;
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Prompt polish failed";
      return json(502, {
        error: changeRequest
          ? "Could not refine that scene description."
          : "Could not prepare that scene description.",
        detail: msg.slice(0, 800),
      });
    }
  }

  // Illustrated-only (consciously-vision-board-illustrated-only): force illustration path.
  // Was: const style = body.style === "illustrated" ? "illustrated" : "realistic";
  // Was: stripPhotorealFromVisionPrompt for illustrated bridge from photoreal writer.
  const _style = "illustrated" as const;
  void _style;
  void body.style;
  // if (style === "illustrated") {
  //   prompt = stripPhotorealFromVisionPrompt(prompt);
  // }
  // Was: const skipLikeness = style !== "illustrated" && body.skipLikeness === true;
  const skipLikeness = false;
  void body.skipLikeness;

  const bucket = process.env.MEDIA_BUCKET_NAME?.trim();
  const referenceKey = skipLikeness
    ? ""
    : typeof body.referenceKey === "string"
      ? body.referenceKey.trim()
      : "";
  let b64 = skipLikeness
    ? ""
    : typeof body.referenceBase64 === "string"
      ? body.referenceBase64.trim()
      : "";
  let mime =
    typeof body.mimeType === "string" && body.mimeType.trim()
      ? body.mimeType.trim().split(";")[0]!.toLowerCase()
      : "image/jpeg";

  if (!b64 && referenceKey) {
    if (!bucket) {
      return json(500, { error: "MEDIA_BUCKET_NAME is not set" });
    }
    const loaded = await loadRefImageFromS3({
      bucket,
      key: referenceKey,
      userId,
    });
    if ("error" in loaded) return loaded.error;
    b64 = loaded.b64;
    mime = loaded.mime;
  }

  // Scene redraw (upload → illustration): optional sceneKey / sceneBase64.
  const sceneKey =
    style === "illustrated" && typeof body.sceneKey === "string"
      ? body.sceneKey.trim()
      : "";
  let sceneB64 =
    style === "illustrated" && typeof body.sceneBase64 === "string"
      ? body.sceneBase64.trim()
      : "";
  let sceneMime =
    typeof body.sceneMimeType === "string" && body.sceneMimeType.trim()
      ? body.sceneMimeType.trim().split(";")[0]!.toLowerCase()
      : "image/jpeg";
  if (sceneKey && !sceneB64) {
    if (!bucket) {
      return json(500, { error: "MEDIA_BUCKET_NAME is not set" });
    }
    const loadedScene = await loadRefImageFromS3({
      bucket,
      key: sceneKey,
      userId,
    });
    if ("error" in loadedScene) return loadedScene.error;
    sceneB64 = loadedScene.b64;
    sceneMime = loadedScene.mime;
  }

  const sceneOnly = Boolean(sceneB64) && !b64;
  if (!sceneB64 && !b64) {
    return json(400, {
      error: "Upload a reference photo of yourself before generating an illustration.",
    });
  }

  if (b64) {
    let refBuf: Buffer;
    try {
      refBuf = Buffer.from(b64, "base64");
    } catch {
      return json(400, { error: "Invalid base64 reference image" });
    }
    if (refBuf.length < 64 || refBuf.length > MAX_REF_BYTES) {
      return json(400, {
        error: `Reference image must be between 64 bytes and ${MAX_REF_BYTES} bytes`,
      });
    }
    if (!mime.startsWith("image/")) {
      return json(400, { error: "Reference must be an image" });
    }
  }

  if (sceneB64) {
    let sceneBuf: Buffer;
    try {
      sceneBuf = Buffer.from(sceneB64, "base64");
    } catch {
      return json(400, { error: "Invalid base64 scene image" });
    }
    if (sceneBuf.length < 64 || sceneBuf.length > MAX_REF_BYTES) {
      return json(400, {
        error: `Scene image must be between 64 bytes and ${MAX_REF_BYTES} bytes`,
      });
    }
    if (!sceneMime.startsWith("image/")) {
      return json(400, { error: "Scene image must be an image" });
    }
  }

  const moreSelves = await loadRefInputs(additionalSelvesIn, bucket, userId);
  const loadedExtras: Array<{ description: string; b64: string; mime: string }> =
    [];
  for (const extra of extrasIn) {
    let eb64 = extra.referenceBase64 || "";
    let emime = extra.mimeType || "image/jpeg";
    if (!eb64 && extra.referenceKey) {
      if (!bucket) {
        return json(500, { error: "MEDIA_BUCKET_NAME is not set" });
      }
      const loaded = await loadRefImageFromS3({
        bucket,
        key: extra.referenceKey,
        userId,
      });
      if ("error" in loaded) return loaded.error;
      eb64 = loaded.b64;
      emime = loaded.mime;
    }
    if (!eb64) continue;
    try {
      const buf = Buffer.from(eb64, "base64");
      if (buf.length < 64 || buf.length > MAX_REF_BYTES) continue;
    } catch {
      continue;
    }
    if (!emime.startsWith("image/")) continue;
    loadedExtras.push({
      description: extra.description,
      b64: eb64,
      mime: emime,
    });
  }

  let apiKey: string;
  try {
    apiKey = await getGoogleAiApiKey();
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Secret lookup failed";
    return json(500, {
      error:
        "Vision image generation is not configured (set medimade/GOOGLE_AI_API_KEY).",
      detail: msg,
    });
  }

  const model = modelId();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const instructionLines: string[] = [];
  if (sceneOnly) {
    // Upload → illustration (consciously-vision-board-illustrate-uploads).
    instructionLines.push(
      withIllustrationStyle(
        [
          "Redraw IMAGE 1 as a vision-board illustration. IMAGE 1 is the uploaded picture.",
          "Keep the same scene, composition, subjects and colours as closely as possible.",
          "Change only the style. Add no people or objects that are not already in IMAGE 1.",
          "Output must be square (1:1).",
          prompt.trim() ? `Notes: ${prompt}` : "",
        ]
          .filter(Boolean)
          .join("\n"),
      ),
    );
  } else {
    // Illustrated create from Photos of you.
    const selfCount = 1 + moreSelves.length;
    const identity = [
      selfCount > 1
        ? `IMAGES 1–${selfCount} are Photos of you of the SAME person from different angles. Use all of them for identity.`
        : "IMAGE 1 is a photo of the vision-board owner (Photos of you).",
      "Draw them in this scene. They must be recognizably the same person: same gender, age range, face shape, hair, skin tone, and build.",
      "Stylise the rendering, not their identity. Do not invent a different person.",
      "Everyone in the scene has a fully drawn face with eyes, nose and mouth — never blank or featureless faces.",
    ];
    instructionLines.push(
      withIllustrationStyle(
        [
          "Create a single cohesive vision-board illustration. Output must be square (1:1).",
          ...identity,
          "Follow the Scene for who, what they are doing, clothing, setting, framing, light and mood.",
          "Keep relationships as written (partner stays a romantic partner, not a friend).",
          `Scene: ${prompt}`,
        ].join("\n"),
      ),
      "IDENTITY (overrides any line above about faceless or generic figures): stylise the picture, not the person. Same gender and the same individual as the attached photo. Do not change them into someone else. Draw full facial features on every person.",
    );
  }
  /* Was: photoreal generate branches (retouch pack).
  if (style === "illustrated") { ... redraw or photos path ... }
  else if (b64) {
    instructionLines.push( ... photoreal with retouch face cues ... );
  } else {
    instructionLines.push( ... photoreal without likeness ... );
  }
  */
  if (loadedExtras.length) {
    instructionLines.push(
      `Additional supporting reference image(s) follow (${loadedExtras.length}). Each has a description — when the scene involves that person/pet/place, match their likeness from that image. Do not invent unrelated extras.`,
      ...loadedExtras.map(
        (e, i) => `SUPPORTING REFERENCE ${i + 1}: ${e.description}`,
      ),
    );
  }

  type GeminiPart =
    | { text: string }
    | { inline_data: { mime_type: string; data: string } };

  const parts: GeminiPart[] = [{ text: instructionLines.join("\n") }];
  if (sceneOnly && sceneB64) {
    parts.push({
      text: "IMAGE 1 — the uploaded picture. Redraw this picture in the illustration style. Keep the same scene, composition, subjects and colours:",
    });
    parts.push({ inline_data: { mime_type: sceneMime, data: sceneB64 } });
  } else if (b64) {
    const selfImgs: LoadedRefImage[] = [{ b64, mime }, ...moreSelves];
    for (let i = 0; i < selfImgs.length; i++) {
      const img = selfImgs[i]!;
      const n = i + 1;
      parts.push({
        text: `IMAGE ${n} — photo of the same person (Photos of you ${i + 1}/${selfImgs.length}). Match their gender, face, hair, skin tone, and build:`,
      });
      parts.push({ inline_data: { mime_type: img.mime, data: img.b64 } });
    }
  }
  for (let i = 0; i < loadedExtras.length; i++) {
    const e = loadedExtras[i]!;
    parts.push({
      text: `SUPPORTING REFERENCE ${i + 1} (${e.description}):`,
    });
    parts.push({
      inline_data: { mime_type: e.mime, data: e.b64 },
    });
  }

  // Caption comes from the Haiku polish call (tidied user idea). Was: captionForScene(prompt).

  const generateBody = JSON.stringify({
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseModalities: ["TEXT", "IMAGE"],
      // Square frame — matches consciously-vision-board-image-prompt.
      imageConfig: {
        aspectRatio: "1:1",
        imageSize: "1K",
      },
    },
  });
  let upstream: Response | null = null;
  let rawText = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    upstream = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: generateBody,
    });
    rawText = await upstream.text();
    if (upstream.status === 503 || upstream.status === 429) {
      await sleepMs(1200 * (attempt + 1));
      continue;
    }
    break;
  }
  if (!upstream || !upstream.ok) {
    // Pass through the provider body as-is (truncated only if enormous).
    const forwarded = rawText.trim().slice(0, 12_000);
    const status = upstream?.status ?? 502;
    return json(status >= 400 ? status : 502, {
      error: forwarded || "Image generation failed",
      providerStatus: status,
      providerBody: forwarded,
    });
  }

  let outB64 = "";
  let outMime = "image/png";
  let providerJson: unknown = null;
  try {
    providerJson = JSON.parse(rawText) as unknown;
    const data = providerJson as {
      promptFeedback?: { blockReason?: string; block_reason?: string };
      candidates?: Array<{
        finishReason?: string;
        finish_reason?: string;
        finishMessage?: string;
        finish_message?: string;
        content?: {
          parts?: Array<{
            text?: string;
            inlineData?: { mimeType?: string; data?: string };
            inline_data?: { mime_type?: string; data?: string };
          }>;
        };
      }>;
    };
    const candidate = data.candidates?.[0];
    const outParts = candidate?.content?.parts ?? [];
    for (const p of outParts) {
      const inline = p.inlineData ?? p.inline_data;
      if (inline?.data) {
        outB64 = inline.data;
        const mimeGuess =
          "mimeType" in inline
            ? inline.mimeType
            : "mime_type" in inline
              ? inline.mime_type
              : undefined;
        outMime = mimeGuess || "image/png";
        break;
      }
    }
  } catch {
    return json(502, {
      error: "Invalid JSON from image model",
      providerBody: rawText.slice(0, 12_000),
    });
  }

  if (!outB64) {
    // Strip any huge base64 blobs for optional debug payload.
    const redact = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.map(redact);
      if (!value || typeof value !== "object") return value;
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (
          (k === "data" || k === "imageBase64") &&
          typeof v === "string" &&
          v.length > 200
        ) {
          out[k] = `[omitted base64 ${v.length} chars]`;
        } else {
          out[k] = redact(v);
        }
      }
      return out;
    };
    const data = (providerJson ?? {}) as {
      promptFeedback?: { blockReason?: string; block_reason?: string };
      candidates?: Array<{
        finishReason?: string;
        finish_reason?: string;
        finishMessage?: string;
        finish_message?: string;
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const blockReason = (
      data.promptFeedback?.blockReason ??
      data.promptFeedback?.block_reason ??
      ""
    )
      .toString()
      .trim()
      .toUpperCase();
    const candidate = data.candidates?.[0];
    const finishReason = (
      candidate?.finishReason ??
      candidate?.finish_reason ??
      ""
    )
      .toString()
      .trim()
      .toUpperCase();
    const finishMessage = (
      candidate?.finishMessage ??
      candidate?.finish_message ??
      ""
    )
      .toString()
      .trim();
    const modelText = (candidate?.content?.parts ?? [])
      .map((p) => (typeof p.text === "string" ? p.text.trim() : ""))
      .filter(Boolean)
      .join(" ")
      .trim();

    const specific =
      finishMessage ||
      (modelText.length > 0 && modelText.length < 500 ? modelText : "");

    // Prefer a clear provider message when one exists; otherwise generic tips
    // (opaque blocks like blockReason "OTHER" aren't actionable for users).
    const userError = specific || VISION_GENERATE_HELP_ERROR;

    const dump = JSON.stringify(redact(providerJson), null, 2).slice(0, 12_000);
    return json(502, {
      error: userError,
      providerBody: dump,
      ...(blockReason ? { blockReason } : {}),
      ...(finishReason ? { finishReason } : {}),
    });
  }


  // Was: photoreal create beauty-retouch second pass (VISION_CREATE_IMAGE_CALLS was 3 with redraw).
  // Illustrated-only: one image call — skip retouch.
  // if (style !== "illustrated") {
  //   try {
  //     const retouched = await retouchVisionFace({
  //       apiKey,
  //       model,
  //       imageB64: outB64,
  //       mime: outMime,
  //     });
  //     if (retouched) {
  //       outB64 = retouched.b64;
  //       outMime = retouched.mime;
  //     }
  //   } catch (e) {
  //     console.warn("[vision] retouch failed — keeping unretouched", e);
  //   }
  // }

  const cfDomain = process.env.MEDIA_CLOUDFRONT_DOMAIN?.trim();
  const upload = async (
    bodyB64: string,
    mimeType: string,
  ): Promise<{ url?: string; key?: string }> => {
    if (!bucket || !cfDomain) return {};
    const ext =
      mimeType.includes("jpeg") || mimeType.includes("jpg") ? "jpg" : "png";
    const objectKey = `ideate/vision/${userId}/${randomUUID()}.${ext}`;
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: objectKey,
          Body: Buffer.from(bodyB64, "base64"),
          ContentType: mimeType,
        }),
      );
      return { url: `https://${cfDomain}/${objectKey}`, key: objectKey };
    } catch (e) {
      console.error("vision-generate S3", e);
      return {};
    }
  };

  const shown = await upload(outB64, outMime);
  // Was: upload unretouched raw alongside photoreal retouch (rawUrl / rawKey / rawImageBase64).

  const allowance =
    email && userId !== "guest"
      ? await getVisionAllowance({ email, userId, plan: chargePlan })
      : undefined;

  generateSucceeded = true;
  return json(200, {
    imageBase64: outB64,
    mimeType: outMime,
    prompt,
    ...(caption ? { caption } : {}),
    ...(shown.url && shown.key ? { url: shown.url, key: shown.key } : {}),
    model,
    ...(b64 || sceneB64 ? { referenced: true } : {}),
    imageCalls: VISION_CREATE_IMAGE_CALLS,
    ...(allowance ? { allowance } : {}),
  });
  } finally {
    if (charged && !generateSucceeded && email && userId !== "guest") {
      await refundVisionPicture({ email, userId, plan: chargePlan });
    }
  }
}

async function sleepMs(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

/** Second NB Pro pass: face-only beauty retouch. Failures return null. */
async function retouchVisionFace(params: {
  apiKey: string;
  model: string;
  imageB64: string;
  mime: string;
}): Promise<{ b64: string; mime: string } | null> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;
  const body = JSON.stringify({
    contents: [
      {
        role: "user",
        parts: [
          { text: visionBoardRetouchPrompt() },
          {
            inline_data: {
              mime_type: params.mime,
              data: params.imageB64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["TEXT", "IMAGE"],
      imageConfig: {
        aspectRatio: "1:1",
        imageSize: "1K",
      },
    },
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const upstream = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body,
    });
    const rawText = await upstream.text();
    if (upstream.status === 503 || upstream.status === 429) {
      await sleepMs(1200 * (attempt + 1));
      continue;
    }
    if (!upstream.ok) {
      console.warn(
        "[vision] retouch provider error",
        upstream.status,
        rawText.slice(0, 400),
      );
      return null;
    }
    try {
      const data = JSON.parse(rawText) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              inlineData?: { mimeType?: string; data?: string };
              inline_data?: { mime_type?: string; data?: string };
            }>;
          };
        }>;
      };
      for (const p of data.candidates?.[0]?.content?.parts ?? []) {
        const inline = p.inlineData ?? p.inline_data;
        if (inline?.data) {
          const mimeGuess =
            "mimeType" in inline
              ? inline.mimeType
              : "mime_type" in inline
                ? inline.mime_type
                : undefined;
          return { b64: inline.data, mime: mimeGuess || params.mime };
        }
      }
    } catch (e) {
      console.warn("[vision] retouch parse failed", e);
    }
    return null;
  }
  console.warn("[vision] retouch gave up after retries");
  return null;
}

async function captionForScene(scene: string): Promise<string | null> {
  const idea = scene.trim();
  if (idea.length < 3) return null;
  try {
    const apiKey = await getClaudeApiKey();
    const res = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(
        withClaudeThinkingOff({
          model: CLAUDE_HAIKU_45_MODEL_ID,
          max_tokens: 80,
          temperature: 0.3,
          system:
            "Write the short line printed on a vision-board image. If the vision-board owner is in the scene, start with \"Me\" and say what they are doing. Example: \"Me playing guitar on stage\". If they are not in the scene, describe what is shown and do not start with \"Me\". Example: \"A quiet studio at sunset\". A person who is the subject of the scene is the owner. One line. No quotes. No trailing period.",
          messages: [{ role: "user", content: idea.slice(0, 1200) }],
        }),
      ),
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    let text = (raw.content ?? [])
      .filter((part) => part.type === "text" && typeof part.text === "string")
      .map((part) => part.text!.trim())
      .join(" ")
      .replace(/^["']+|["']+$/g, "")
      .replace(/[.]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (/^me\b/i.test(text)) text = `Me${text.slice(2)}`;
    const words = text.split(/\s+/).filter(Boolean).slice(0, 12);
    if (!words.length) return null;
    return words.join(" ").slice(0, 80);
  } catch {
    return null;
  }
}
