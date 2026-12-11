/**
 * Pack consciously-story-by-topic §0:
 * Restore guest-source@ Input as first-person topic notes (not prepared
 * narration), keep / rebuild a third-person Narration version by topic, then
 * live-mirror to guest@.
 *
 *   AWS_PROFILE=mm npx tsx backend/scripts/restore-guest-story-topics.ts
 */
process.env.AWS_REGION ??= process.env.AWS_DEFAULT_REGION ?? "eu-west-2";

import {
  CloudFormationClient,
  ListStackResourcesCommand,
} from "@aws-sdk/client-cloudformation";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

function hashStorySectionText(text: string): string {
  const normalized = text.trim().replace(/\s+/g, " ");
  let h = 2166136261;
  for (let i = 0; i < normalized.length; i++) {
    h ^= normalized.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function nid(prefix: string, i: number): string {
  return `${prefix}_${i}_${Date.now().toString(16)}`;
}

async function resolveTables(): Promise<{ users: string; ideate: string }> {
  const cfn = new CloudFormationClient({});
  const root = await cfn.send(
    new ListStackResourcesCommand({ StackName: "ConsciouslyBackend" }),
  );
  const nest = (root.StackResourceSummaries ?? []).find(
    (r) =>
      r.ResourceType === "AWS::CloudFormation::Stack" &&
      /Database/i.test(r.LogicalResourceId ?? ""),
  );
  const nestedName =
    nest?.PhysicalResourceId?.match(/stack\/([^/]+)\//)?.[1] ??
    nest?.PhysicalResourceId;
  if (!nestedName) throw new Error("Database nested stack not found");
  const nested = await cfn.send(
    new ListStackResourcesCommand({ StackName: nestedName }),
  );
  let users = "";
  let ideate = "";
  for (const r of nested.StackResourceSummaries ?? []) {
    if (r.ResourceType !== "AWS::DynamoDB::Table" || !r.PhysicalResourceId)
      continue;
    const id = r.LogicalResourceId ?? "";
    if (/^UsersTable/.test(id)) users = r.PhysicalResourceId;
    if (/^IdeateTable/.test(id)) ideate = r.PhysicalResourceId;
  }
  if (!users || !ideate) throw new Error("Users/Ideate tables not found");
  return { users, ideate };
}

type Note = {
  id: string;
  topicId: string;
  text: string;
  source: "chat" | "typed";
  createdAt: string;
  updatedAt: string;
  processedHash: string;
};

type Section = {
  promptId: string;
  heading: string;
  text: string;
  noteIds: string[];
};

async function main() {
  const { users, ideate } = await resolveTables();
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  });

  const email = "guest-source@consciously.live";
  const user = (
    await ddb.send(new GetCommand({ TableName: users, Key: { email } }))
  ).Item;
  if (!user?.userId) throw new Error(`${email} missing`);
  const uid = user.userId as string;

  const got = await ddb.send(
    new GetCommand({ TableName: ideate, Key: { pk: uid, sk: "STORE" } }),
  );
  const row = got.Item as Record<string, unknown> | undefined;
  if (!row) throw new Error("guest-source STORE missing");
  const bundle = (row.store && typeof row.store === "object"
    ? (row.store as Record<string, unknown>)
    : null);
  if (!bundle) throw new Error("guest-source STORE.store missing");
  const storyPrev =
    bundle.story && typeof bundle.story === "object"
      ? (bundle.story as Record<string, unknown>)
      : {};

  const now = new Date().toISOString();
  const d4 = new Date(Date.now() - 4 * 86400000).toISOString();
  const d2 = new Date(Date.now() - 2 * 86400000).toISOString();

  // First-person Input notes (pack mockups + Sam draft rewritten as "I…").
  // 6 of 8 topics covered — day + feel left empty on purpose.
  const rawNotes: Array<{
    topicId: string;
    source: "chat" | "typed";
    createdAt: string;
    text: string;
  }> = [
    {
      topicId: "live",
      source: "typed",
      createdAt: d4,
      text: "I wake up before my alarm in a flat that feels like mine. The spare room is the packing room now: shelves of finished stock, the good lamp, brown paper and string on the table.",
    },
    {
      topicId: "work",
      source: "chat",
      createdAt: d2,
      text: "My ceramics are in shops I love, and I don't do market stalls any more. Buyers email me, I don't chase them. I make what I want to make and it sells.",
    },
    {
      topicId: "work",
      source: "typed",
      createdAt: d4,
      text: "I've got a proper studio with good light and a kiln that doesn't trip the fuse. Friday afternoons are for trying new glazes, no orders.",
    },
    {
      topicId: "money",
      source: "typed",
      createdAt: d4,
      text: "I pay every bill the day it lands and there's a cushion in the bank for the next clay order. Opening the banking app is just a thing I do, not a moment to brace for.",
    },
    {
      topicId: "people",
      source: "chat",
      createdAt: d2,
      text: "Saturday mornings are for my sister. Dan is round most Sundays. Priya and I climb every other week. I'm open to meeting someone new, and when it happens it won't mean losing myself.",
    },
    {
      topicId: "body",
      source: "typed",
      createdAt: d4,
      text: "I train three times a week and sleep through the night. Slow mornings: porridge at the table, ten minutes of quiet, then the studio by nine.",
    },
    {
      topicId: "become",
      source: "typed",
      createdAt: d4,
      text: "I'm someone who makes beautiful, useful things and is paid properly for them. That's who I've become.",
    },
  ];

  const topicNotes: Note[] = rawNotes.map((n, i) => {
    const id = nid("tn", i);
    return {
      id,
      topicId: n.topicId,
      text: n.text,
      source: n.source,
      createdAt: n.createdAt,
      updatedAt: n.createdAt,
      processedHash: hashStorySectionText(n.text),
    };
  });

  const noteIdsByTopic = (topicId: string) =>
    topicNotes.filter((n) => n.topicId === topicId).map((n) => n.id);

  // Prepared third-person narration (same life, original prepared voice).
  const sections: Section[] = [
    {
      promptId: "live",
      heading: "Where you live",
      text: "Sam wakes before the alarm, rested, in a flat that feels like theirs. The spare room is the packing room now: shelves of finished stock, the good lamp, brown paper and string on the table.",
      noteIds: noteIdsByTopic("live"),
    },
    {
      promptId: "work",
      heading: "Your work",
      text: "Sam’s ceramics are stocked in shops Sam loves. There are no more market stalls: buyers get in touch, and the work sells without chasing. Sam has a proper studio now, with good light and a kiln that never trips the fuse, and Friday afternoons are kept free for new glazes.",
      noteIds: noteIdsByTopic("work"),
    },
    {
      promptId: "money",
      heading: "Money and freedom",
      text: "Money is calm. Sam keeps simple records each month, there’s a cushion in the bank for the next clay order, and opening the banking app is just a thing Sam does, not a moment to brace for.",
      noteIds: noteIdsByTopic("money"),
    },
    {
      promptId: "people",
      heading: "The people around you",
      text: "Sam’s brother Dan is round most Sundays. Priya and Sam climb every other week. Sam is open to meeting someone new, and when it happens it won’t mean losing themselves.",
      noteIds: noteIdsByTopic("people"),
    },
    {
      promptId: "body",
      heading: "Your health and body",
      text: "Sam trains three times a week, sleeps through the night and has slow mornings: porridge at the table, ten minutes of quiet, then the studio by nine.",
      noteIds: noteIdsByTopic("body"),
    },
    {
      promptId: "become",
      heading: "Who you’ve become",
      text: "Sam is someone who makes beautiful, useful things and is paid properly for them. That’s who Sam has become.",
      noteIds: noteIdsByTopic("become"),
    },
  ];

  const thirdPersonText = sections.map((s) => s.text).join("\n\n");
  const wordCount = thirdPersonText
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const existingVersions = Array.isArray(storyPrev.versions)
    ? (storyPrev.versions as Array<Record<string, unknown>>)
    : [];
  const keepAudio = existingVersions.find(
    (v) => typeof v.audioId === "string" && v.audioId,
  );
  const versionId =
    typeof keepAudio?.id === "string" && keepAudio.id
      ? keepAudio.id
      : nid("sv", 0);

  const version = {
    id: versionId,
    number:
      typeof keepAudio?.number === "number" ? keepAudio.number : 1,
    thirdPersonText,
    wordCount,
    createdAt:
      typeof keepAudio?.createdAt === "string" ? keepAudio.createdAt : d4,
    preparedAt: d4,
    sections,
    narrationVoice: "third" as const,
    ...(typeof keepAudio?.audioId === "string"
      ? { audioId: keepAudio.audioId }
      : {}),
    ...(typeof keepAudio?.narratedAt === "string"
      ? { narratedAt: keepAudio.narratedAt }
      : {}),
    ...(typeof keepAudio?.narratedTextHash === "string"
      ? { narratedTextHash: keepAudio.narratedTextHash }
      : {}),
    ...(typeof keepAudio?.narrationDurationSec === "number"
      ? { narrationDurationSec: keepAudio.narrationDurationSec }
      : {}),
    ...(typeof keepAudio?.pendingJobId === "string"
      ? { pendingJobId: keepAudio.pendingJobId }
      : {}),
  };

  const nextStory = {
    ...storyPrev,
    v: 1,
    // Clear prepared text out of draft so Input can never fall back to it.
    draft: "",
    versions: [version],
    activeVersionId: versionId,
    topicNotes,
    topicNotesMigrated: true,
    narrationVoice: "third",
    listenCount:
      typeof storyPrev.listenCount === "number" ? storyPrev.listenCount : 4,
    updatedAt: now,
  };

  const nextBundle = {
    ...bundle,
    story: nextStory,
    updatedAt: now,
  };

  await ddb.send(
    new UpdateCommand({
      TableName: ideate,
      Key: { pk: uid, sk: "STORE" },
      UpdateExpression: "SET #store = :store, updatedAt = :updatedAt",
      ExpressionAttributeNames: { "#store": "store" },
      ExpressionAttributeValues: {
        ":store": nextBundle,
        ":updatedAt": now,
      },
    }),
  );

  console.log(
    `Restored ${email}: ${topicNotes.length} notes, ${sections.length} sections, version ${versionId}`,
  );

  // Resolve remaining env for the mirror module (same tables as guest-source-mirror CLI).
  process.env.USERS_TABLE_NAME ??= users;
  process.env.IDEATE_TABLE_NAME ??= ideate;
  {
    const cfn = new CloudFormationClient({});
    const root = await cfn.send(
      new ListStackResourcesCommand({ StackName: "ConsciouslyBackend" }),
    );
    const nest = (root.StackResourceSummaries ?? []).find(
      (r) =>
        r.ResourceType === "AWS::CloudFormation::Stack" &&
        /Database/i.test(r.LogicalResourceId ?? ""),
    );
    const nestedName =
      nest?.PhysicalResourceId?.match(/stack\/([^/]+)\//)?.[1] ??
      nest?.PhysicalResourceId;
    if (nestedName) {
      const nested = await cfn.send(
        new ListStackResourcesCommand({ StackName: nestedName }),
      );
      for (const r of nested.StackResourceSummaries ?? []) {
        if (r.ResourceType !== "AWS::DynamoDB::Table" || !r.PhysicalResourceId)
          continue;
        const id = r.LogicalResourceId ?? "";
        if (/^JournalTable/.test(id))
          process.env.JOURNAL_TABLE_NAME ??= r.PhysicalResourceId;
        if (/^JournalInsightsTable/.test(id))
          process.env.JOURNAL_INSIGHTS_TABLE_NAME ??= r.PhysicalResourceId;
        if (/^AssistantChatTable/.test(id))
          process.env.ASSISTANT_CHAT_TABLE_NAME ??= r.PhysicalResourceId;
        if (/^MeditationAnalyticsTable/.test(id))
          process.env.MEDITATION_ANALYTICS_TABLE_NAME ??= r.PhysicalResourceId;
        if (/^HabitsTable/.test(id))
          process.env.HABITS_TABLE_NAME ??= r.PhysicalResourceId;
        if (/^MeditationListenerMixTable/.test(id))
          process.env.MEDITATION_LISTENER_MIX_TABLE_NAME ??=
            r.PhysicalResourceId;
      }
    }
  }

  const mirror = await import("../lambdas/_shared/guest-source-mirror");
  const r = await mirror.runLiveMirror({ reason: "story-by-topic-restore" });
  console.log("live mirror:", JSON.stringify(r, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
