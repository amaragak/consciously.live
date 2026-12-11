/**
 * Ops CLI for guest-source@consciously.live (admin-only editable twin of guest@).
 *
 *   AWS_PROFILE=mm npx tsx backend/scripts/guest-source-mirror.ts ensure
 *   AWS_PROFILE=mm npx tsx backend/scripts/guest-source-mirror.ts seed
 *   AWS_PROFILE=mm npx tsx backend/scripts/guest-source-mirror.ts resync
 *   AWS_PROFILE=mm npx tsx backend/scripts/guest-source-mirror.ts status
 *
 *   ensure  — Cognito user + Users row (isGuestSourceAccount) for guest-source@
 *   seed    — one-off (re-runnable) copy guest@ → guest-source@, then count compare
 *   resync  — wipe guest@ content, copy guest-source@ → guest@ (repairs drift)
 *   status  — ids, mapping, mirror state, per-table / S3 count compare
 *   mirror  — run one live mirror now (guest-source@ → guest@, no wipe)
 *
 * Table names / bucket / user pool come from env, else from the CloudFormation
 * stack (same approach as reseed-demo-guests.ts). `--stack ConsciouslyBackend`.
 * Password lives in Secrets Manager `medimade/GUEST_SOURCE_ACCOUNT_PASSWORD`
 * (add `--show-password` to `ensure` to print it).
 */

process.env.AWS_REGION ??= process.env.AWS_DEFAULT_REGION ?? "eu-west-2";

import {
  CloudFormationClient,
  DescribeStacksCommand,
  ListStackResourcesCommand,
} from "@aws-sdk/client-cloudformation";

const TABLE_LOGICAL_IDS: Array<[RegExp, string]> = [
  [/^UsersTable[0-9A-F]{8}$/, "USERS_TABLE_NAME"],
  [/^JournalTable[0-9A-F]{8}$/, "JOURNAL_TABLE_NAME"],
  [/^JournalInsightsTable[0-9A-F]{8}$/, "JOURNAL_INSIGHTS_TABLE_NAME"],
  [/^IdeateTable[0-9A-F]{8}$/, "IDEATE_TABLE_NAME"],
  [/^AssistantChatTable[0-9A-F]{8}$/, "ASSISTANT_CHAT_TABLE_NAME"],
  [/^MeditationAnalyticsTable[0-9A-F]{8}$/, "MEDITATION_ANALYTICS_TABLE_NAME"],
  [/^HabitsTable[0-9A-F]{8}$/, "HABITS_TABLE_NAME"],
  [/^MeditationListenerMixTable[0-9A-F]{8}$/, "MEDITATION_LISTENER_MIX_TABLE_NAME"],
];

async function resolveEnvFromStack(stackName: string): Promise<void> {
  const cfn = new CloudFormationClient({});

  const described = await cfn.send(
    new DescribeStacksCommand({ StackName: stackName }),
  );
  for (const o of described.Stacks?.[0]?.Outputs ?? []) {
    if (o.OutputKey === "MediaBucketName" && o.OutputValue) {
      process.env.MEDIA_BUCKET_NAME ??= o.OutputValue;
    }
    if (o.OutputKey === "CognitoUserPoolId" && o.OutputValue) {
      process.env.COGNITO_USER_POOL_ID ??= o.OutputValue;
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
      if (r.ResourceType !== "AWS::DynamoDB::Table" || !r.PhysicalResourceId) {
        continue;
      }
      const id = r.LogicalResourceId ?? "";
      for (const [re, envKey] of TABLE_LOGICAL_IDS) {
        if (re.test(id)) process.env[envKey] ??= r.PhysicalResourceId;
      }
    }
  }
}

function printCounts(label: string, counts: unknown): void {
  console.log(`\n=== ${label} ===`);
  console.log(JSON.stringify(counts, null, 2));
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args.find((a) => !a.startsWith("-")) ?? "";
  let stack = "ConsciouslyBackend";
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--stack" && args[i + 1]) stack = args[++i]!.trim();
    else if (a.startsWith("--stack=")) stack = a.slice("--stack=".length).trim();
  }

  if (!["ensure", "seed", "resync", "status", "mirror"].includes(cmd)) {
    console.error(
      "Usage: guest-source-mirror.ts <ensure|seed|resync|status|mirror> [--stack ConsciouslyBackend] [--show-password]",
    );
    process.exit(2);
  }

  await resolveEnvFromStack(stack);
  for (const k of [
    "USERS_TABLE_NAME",
    "IDEATE_TABLE_NAME",
    "JOURNAL_TABLE_NAME",
    "MEDIA_BUCKET_NAME",
  ]) {
    if (!process.env[k]) throw new Error(`Could not resolve ${k} (stack ${stack})`);
  }

  // Imported after env is set (modules read env lazily, but keep it explicit).
  const mirror = await import("../lambdas/_shared/guest-source-mirror");

  if (cmd === "ensure") {
    const r = await mirror.ensureGuestSourceAccount();
    console.log(`guest-source ready: ${r.email} userId=${r.userId} newRow=${r.createdRow}`);
    console.log("password secret: medimade/GUEST_SOURCE_ACCOUNT_PASSWORD");
    if (args.includes("--show-password")) console.log(`password: ${r.password}`);
    return;
  }

  if (cmd === "seed") {
    const r = await mirror.seedGuestSourceFromPublic();
    printCounts("seed copy (guest@ → guest-source@)", r.copy);
    printCounts("compare", r.compare);
    if (!r.compare.allMatch) process.exitCode = 1;
    return;
  }

  if (cmd === "resync") {
    const r = await mirror.resyncGuestPublicFromSource();
    printCounts("resync copy (guest-source@ → guest@)", r.copy);
    printCounts("compare", r.compare);
    if (!r.compare.allMatch) process.exitCode = 1;
    return;
  }

  if (cmd === "mirror") {
    const r = await mirror.runLiveMirror({ reason: "cli" });
    printCounts("live mirror (guest-source@ → guest@)", r);
    const c = await mirror.compareGuestAndSource();
    mirror.logCompareReport(c);
    if (!c.allMatch) process.exitCode = 1;
    return;
  }

  const status = await mirror.guestSourceStatus({ compare: true });
  console.log(JSON.stringify(status, null, 2));
  const compare = status.compare as { allMatch?: boolean } | undefined;
  if (compare && compare.allMatch === false) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
