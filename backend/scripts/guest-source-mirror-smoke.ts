/**
 * One-shot smoke: edit a journal title on guest-source@, live-mirror, verify guest@.
 *   AWS_PROFILE=mm npx tsx scripts/guest-source-mirror-smoke.ts
 */
process.env.AWS_REGION ??= process.env.AWS_DEFAULT_REGION ?? "eu-west-2";

import {
  CloudFormationClient,
  DescribeStacksCommand,
  ListStackResourcesCommand,
} from "@aws-sdk/client-cloudformation";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

const cfn = new CloudFormationClient({});
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

async function resolveEnv(stackName: string): Promise<void> {
  const described = await cfn.send(
    new DescribeStacksCommand({ StackName: stackName }),
  );
  for (const o of described.Stacks?.[0]?.Outputs ?? []) {
    if (o.OutputKey === "MediaBucketName" && o.OutputValue) {
      process.env.MEDIA_BUCKET_NAME ??= o.OutputValue;
    }
  }
  const root = await cfn.send(
    new ListStackResourcesCommand({ StackName: stackName }),
  );
  const nests = (root.StackResourceSummaries ?? []).filter(
    (r) =>
      r.ResourceType === "AWS::CloudFormation::Stack" &&
      /Database/i.test(r.LogicalResourceId ?? ""),
  );
  for (const nest of nests) {
    const nestedName =
      nest.PhysicalResourceId?.match(/stack\/([^/]+)\//)?.[1] ??
      nest.PhysicalResourceId;
    if (!nestedName) continue;
    const nested = await cfn.send(
      new ListStackResourcesCommand({ StackName: nestedName }),
    );
    for (const r of nested.StackResourceSummaries ?? []) {
      if (r.ResourceType !== "AWS::DynamoDB::Table" || !r.PhysicalResourceId)
        continue;
      const id = r.LogicalResourceId ?? "";
      if (/^UsersTable/.test(id))
        process.env.USERS_TABLE_NAME = r.PhysicalResourceId;
      else if (/^JournalInsights/.test(id))
        process.env.JOURNAL_INSIGHTS_TABLE_NAME = r.PhysicalResourceId;
      else if (/^JournalTable/.test(id))
        process.env.JOURNAL_TABLE_NAME = r.PhysicalResourceId;
      else if (/^IdeateTable/.test(id))
        process.env.IDEATE_TABLE_NAME = r.PhysicalResourceId;
      else if (/^AssistantChat/.test(id))
        process.env.ASSISTANT_CHAT_TABLE_NAME = r.PhysicalResourceId;
      else if (/^MeditationAnalytics/.test(id))
        process.env.MEDITATION_ANALYTICS_TABLE_NAME = r.PhysicalResourceId;
      else if (/^HabitsTable/.test(id))
        process.env.HABITS_TABLE_NAME = r.PhysicalResourceId;
      else if (/ListenerMix/.test(id))
        process.env.MEDITATION_LISTENER_MIX_TABLE_NAME = r.PhysicalResourceId;
    }
  }
}

async function main() {
  await resolveEnv("ConsciouslyBackend");
  const users = process.env.USERS_TABLE_NAME!;
  const journal = process.env.JOURNAL_TABLE_NAME!;

  async function uid(email: string) {
    const g = await ddb.send(
      new GetCommand({ TableName: users, Key: { email } }),
    );
    return String(g.Item!.userId);
  }
  const src = await uid("guest-source@consciously.live");
  const guest = await uid("guest@consciously.live");
  const q = await ddb.send(
    new QueryCommand({
      TableName: journal,
      KeyConditionExpression: "pk = :p AND begins_with(sk, :s)",
      ExpressionAttributeValues: { ":p": src, ":s": "ENTRY#" },
      Limit: 5,
    }),
  );
  const item = q.Items?.[0];
  if (!item) throw new Error("no journal on source");
  const revert = process.argv.includes("--revert");
  const base = String(item.title ?? "Entry")
    .replace(/\s*\[mirror-smoke[^\]]*\]\s*/g, "")
    .trim();
  const newTitle = revert
    ? base || "It’s done"
    : `${base} [mirror-smoke ${Date.now()}]`;
  await ddb.send(
    new UpdateCommand({
      TableName: journal,
      Key: { pk: item.pk, sk: item.sk },
      UpdateExpression: "SET title = :t, updatedAt = :u",
      ExpressionAttributeValues: {
        ":t": newTitle,
        ":u": new Date().toISOString(),
      },
    }),
  );
  console.log("patched", item.sk, "on source →", newTitle);

  const mirror = await import("../lambdas/_shared/guest-source-mirror");
  const r = await mirror.runLiveMirror({
    reason: revert ? "revert-smoke" : "smoke",
    surface: "journal",
  });
  console.log("mirror", JSON.stringify(r));

  const twin = await ddb.send(
    new GetCommand({
      TableName: journal,
      Key: { pk: guest, sk: item.sk },
    }),
  );
  const guestTitle = twin.Item?.title;
  console.log("guest title:", guestTitle);
  if (guestTitle !== newTitle) {
    console.error("FAIL: guest title did not match");
    process.exit(1);
  }
  console.log(revert ? "OK: smoke title reverted" : "OK: live journal mirror matched");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
