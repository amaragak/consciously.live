/**
 * Wipe+reseed password demo guests (guest@ / guest02@ …) from fixture JSON.
 * Skips when fixtureContentVersion already matches (unless --force).
 *
 *   AWS_PROFILE=mm npx tsx scripts/reseed-demo-guests.ts
 *   AWS_PROFILE=mm npx tsx scripts/reseed-demo-guests.ts --force
 *   AWS_PROFILE=mm npx tsx scripts/reseed-demo-guests.ts --stack ConsciouslyBackend
 *
 * Invoked from deploy-back after CDK so new seed packs land without Admin Reset.
 */

import {
  CloudFormationClient,
  ListStackResourcesCommand,
} from "@aws-sdk/client-cloudformation";
import {
  ensureFreshGuestDeviceSeed,
  guestFixtureContentVersion,
  getGuestDeviceSeed,
  listGuestUsers,
  seedGuestUserFromFixture,
  markGuestReset,
} from "../lambdas/_shared/guest-seed";

async function resolveNestedTables(
  stackName: string,
): Promise<Record<string, string>> {
  const cfn = new CloudFormationClient({});
  const out = await cfn.send(
    new ListStackResourcesCommand({ StackName: stackName }),
  );
  const nests = (out.StackResourceSummaries ?? []).filter(
    (r) =>
      r.ResourceType === "AWS::CloudFormation::Stack" &&
      /Database/i.test(r.LogicalResourceId ?? ""),
  );
  const tables: Record<string, string> = {};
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
      if (/Users/i.test(id) && !/Waitlist/i.test(id)) {
        tables.USERS_TABLE_NAME = r.PhysicalResourceId;
      } else if (/JournalInsights/i.test(id)) {
        tables.JOURNAL_INSIGHTS_TABLE_NAME = r.PhysicalResourceId;
      } else if (/Journal/i.test(id)) {
        tables.JOURNAL_TABLE_NAME = r.PhysicalResourceId;
      } else if (/Ideate/i.test(id)) {
        tables.IDEATE_TABLE_NAME = r.PhysicalResourceId;
      } else if (/AssistantChat/i.test(id)) {
        tables.ASSISTANT_CHAT_TABLE_NAME = r.PhysicalResourceId;
      } else if (/MeditationAnalytics/i.test(id)) {
        tables.MEDITATION_ANALYTICS_TABLE_NAME = r.PhysicalResourceId;
      } else if (/Habits/i.test(id)) {
        tables.HABITS_TABLE_NAME = r.PhysicalResourceId;
      }
    }
  }
  return tables;
}

async function main() {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  let stack = "ConsciouslyBackend";
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--stack" && args[i + 1]) stack = args[++i]!.trim();
    else if (a.startsWith("--stack=")) stack = a.slice("--stack=".length).trim();
  }

  const tables = await resolveNestedTables(stack);
  for (const [k, v] of Object.entries(tables)) {
    if (!process.env[k]) process.env[k] = v;
  }
  const needed = [
    "USERS_TABLE_NAME",
    "IDEATE_TABLE_NAME",
    "JOURNAL_TABLE_NAME",
  ] as const;
  for (const k of needed) {
    if (!process.env[k]) {
      throw new Error(`Could not resolve ${k} under stack ${stack}`);
    }
  }

  const version = guestFixtureContentVersion();
  console.log(`fixtureContentVersion=${version}`);

  const guests = await listGuestUsers();
  if (!guests.length) {
    console.log("No demo guest accounts found.");
    return;
  }

  for (const g of guests) {
    const existing = await getGuestDeviceSeed(g.userId);
    const same = existing?.fixtureContentVersion === version;
    if (same && !force) {
      console.log(`skip ${g.email} (already ${version})`);
      continue;
    }
    if (force) {
      const seeded = await seedGuestUserFromFixture({
        userId: g.userId,
        email: g.email,
      });
      await markGuestReset(g.email, seeded.counts);
      const wins = Array.isArray(
        (seeded.deviceSeed.heal as { smallWins?: unknown[] }).smallWins,
      )
        ? (seeded.deviceSeed.heal as { smallWins: unknown[] }).smallWins.length
        : 0;
      console.log(
        `force-reseed ${g.email} heal=${seeded.counts.heal} smallWins=${wins} v=${seeded.deviceSeed.fixtureContentVersion}`,
      );
      continue;
    }
    const seed = await ensureFreshGuestDeviceSeed({
      userId: g.userId,
      email: g.email,
    });
    const wins = Array.isArray(
      (seed?.heal as { smallWins?: unknown[] } | undefined)?.smallWins,
    )
      ? ((seed!.heal as { smallWins: unknown[] }).smallWins.length)
      : 0;
    console.log(
      `reseed ${g.email} smallWins=${wins} v=${seed?.fixtureContentVersion}`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
