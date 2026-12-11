import * as path from "path";
import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as lambda_nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";
import {
  addNestHttpRoutes,
  wireGuestDateShift,
  wireGuestSourceMirror,
} from "./api-http";
import type { ConsciouslyConfigNestedStack } from "./config-nested-stack";
import type { ConsciouslyDatabaseNestedStack } from "./database-nested-stack";
import type { ConsciouslyMediaNestedStack } from "./media-nested-stack";

export type ConsciouslyApiManifestNestedStackProps = cdk.NestedStackProps & {
  httpApi: apigwv2.HttpApi;
  config: ConsciouslyConfigNestedStack;
  database: ConsciouslyDatabaseNestedStack;
  media: ConsciouslyMediaNestedStack;
};

/**
 * Ideate / vision / famous quotes / dashboard daily status.
 * One shared IAM execution role for all Lambdas in this nest.
 */
export class ConsciouslyApiManifestNestedStack extends cdk.NestedStack {
  /** Photoreal + retouch exceeds HTTP API's 29s cap — clients call this URL. */
  readonly visionGenerateUrl: lambda.FunctionUrl;

  constructor(
    scope: Construct,
    id: string,
    props: ConsciouslyApiManifestNestedStackProps,
  ) {
    super(scope, id, props);

    const { httpApi } = props;
    const googleAiApiKeySecret = props.config.googleAiApiKey;
    const openAiApiKeySecret = props.config.openAiApiKey;
    const claudeApiKeySecret = props.config.claudeApiKey;
    const speechifyApiKeySecret = props.config.speechifyApiKey;
    const authJwtSecret = props.config.authJwtSecret;
    const algoliaSecret = props.config.algolia;
    const mediaBucket = props.media.bucket;
    const mediaDistribution = props.media.distribution;
    const ideateTable = props.database.ideate;
    const usersTable = props.database.users;
    const aiUsageTable = props.database.aiUsage;
    const habitsTable = props.database.habits;
    const famousQuotesTable = props.database.famousQuotes;
    const journalTable = props.database.journal;
    const voiceAdminTable = props.database.voiceAdmin;

    const role = new iam.Role(this, "LambdaRole", {
      assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "service-role/AWSLambdaBasicExecutionRole",
        ),
      ],
    });
    // guest-source@ writes → async mirror to guest@ (see guest-source-mirror).
    wireGuestSourceMirror(this, [role]);

    ideateTable.grantReadWriteData(role);
    usersTable.grantReadWriteData(role);
    aiUsageTable.grantReadWriteData(role);
    famousQuotesTable.grantReadWriteData(role);
    habitsTable.grantReadWriteData(role);
    journalTable.grantReadData(role);
    voiceAdminTable.grantReadData(role);
    mediaBucket.grantReadWrite(role);
    authJwtSecret.grantRead(role);
    googleAiApiKeySecret.grantRead(role);
    openAiApiKeySecret.grantRead(role);
    claudeApiKeySecret.grantRead(role);
    speechifyApiKeySecret.grantRead(role);
    algoliaSecret.grantRead(role);

    const visionGenerate = new lambda_nodejs.NodejsFunction(
      this,
      "VisionGenerateFunction",
      {
        entry: path.join(__dirname, "../../lambdas/vision-generate.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        // GPT Image + Gemini fallback retries — was 240s Gemini-only.
        timeout: cdk.Duration.seconds(300),
        memorySize: 1024,
        role,
        environment: {
          GOOGLE_AI_SECRET_ARN: googleAiApiKeySecret.secretArn,
          OPENAI_SECRET_ARN: openAiApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          USERS_TABLE_NAME: usersTable.tableName,
          IDEATE_TABLE_NAME: ideateTable.tableName,
          // Was: VISION_IMAGE_MODEL: "gemini-3-pro-image" (Gemini primary).
          // Primary is now gpt-image-2.5-flare in vision-board-image-gen.ts.
        },
      },
    );

    // Keep the API Gateway route for older clients / health, but the HTTP API
    // integration hard-caps at 29s — generate + face retouch needs longer.
    addNestHttpRoutes(this, httpApi, {
      id: "VisionGenerateRoute",
      path: "/ideate/vision/generate",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "VisionGenerateIntegration",
        visionGenerate,
      ),
    });

    this.visionGenerateUrl = visionGenerate.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: {
        allowedOrigins: ["*"],
        allowedMethods: [lambda.HttpMethod.GET, lambda.HttpMethod.POST],
        allowedHeaders: [
          "content-type",
          "authorization",
          "x-consciously-authorization",
          "x-medimade-authorization",
        ],
      },
    });
    const visionUrlInvokeFn = new lambda.CfnPermission(
      this,
      "VisionGeneratePublicInvokeFunction",
      {
        action: "lambda:InvokeFunction",
        functionName: visionGenerate.functionName,
        principal: "*",
      },
    );
    visionUrlInvokeFn.addPropertyOverride("InvokedViaFunctionUrl", true);

    const visionMediaUpload = new lambda_nodejs.NodejsFunction(
      this,
      "VisionMediaUploadFunction",
      {
        entry: path.join(__dirname, "../../lambdas/vision-media-upload.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(30),
        memorySize: 512,
        role,
        environment: {
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        },
      },
    );

    addNestHttpRoutes(this, httpApi, {
      id: "VisionMediaUploadRoute",
      path: "/ideate/vision/media",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "VisionMediaUploadIntegration",
        visionMediaUpload,
      ),
    });

    const ideateStore = new lambda_nodejs.NodejsFunction(
      this,
      "IdeateStoreFunction",
      {
        entry: path.join(__dirname, "../../lambdas/ideate-store.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(30),
        memorySize: 512,
        role,
        environment: {
          IDEATE_TABLE_NAME: ideateTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ALGOLIA_SECRET_ARN: algoliaSecret.secretArn,
        },
      },
    );

    addNestHttpRoutes(this, httpApi, {
      id: "IdeateStoreRoute",
      path: "/ideate/store",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PUT,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "IdeateStoreIntegration",
        ideateStore,
      ),
    });

    const dashboardDailyStatus = new lambda_nodejs.NodejsFunction(
      this,
      "DashboardDailyStatusFunction",
      {
        entry: path.join(__dirname, "../../lambdas/dashboard-daily-status.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(30),
        memorySize: 512,
        role,
        environment: {
          HABITS_TABLE_NAME: habitsTable.tableName,
          JOURNAL_TABLE_NAME: journalTable.tableName,
          IDEATE_TABLE_NAME: ideateTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        },
      },
    );

    const dailyStatusIntegration = new integrations.HttpLambdaIntegration(
      "DashboardDailyStatusIntegration",
      dashboardDailyStatus,
    );
    const dailyStatusApiIntegration = new integrations.HttpLambdaIntegration(
      "DashboardDailyStatusApiIntegration",
      dashboardDailyStatus,
    );
    addNestHttpRoutes(this, httpApi, {
      id: "DashboardDailyStatusRoute",
      path: "/dashboard/daily-status",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PUT,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: dailyStatusIntegration,
    });
    addNestHttpRoutes(this, httpApi, {
      id: "DashboardDailyStatusApiRoute",
      path: "/api/dashboard/daily-status",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PUT,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: dailyStatusApiIntegration,
    });
    addNestHttpRoutes(this, httpApi, {
      id: "DashboardPlayEventsRoute",
      path: "/dashboard/play-events",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "DashboardPlayEventsIntegration",
        dashboardDailyStatus,
      ),
    });

    const ideateFamousQuotes = new lambda_nodejs.NodejsFunction(
      this,
      "IdeateFamousQuotesFunction",
      {
        entry: path.join(__dirname, "../../lambdas/ideate-famous-quotes.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(60),
        memorySize: 512,
        role,
        environment: {
          FAMOUS_QUOTES_TABLE_NAME: famousQuotesTable.tableName,
          CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        },
      },
    );

    addNestHttpRoutes(this, httpApi, {
      id: "IdeateFamousQuotesRoute",
      path: "/ideate/famous-quotes",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "IdeateFamousQuotesIntegration",
        ideateFamousQuotes,
      ),
    });

    const manifestStory = new lambda_nodejs.NodejsFunction(
      this,
      "ManifestStoryFunction",
      {
        entry: path.join(__dirname, "../../lambdas/manifest-story.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(90),
        memorySize: 512,
        role,
        environment: {
          CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
        },
      },
    );

    addNestHttpRoutes(this, httpApi, {
      id: "ManifestStoryRaiseRoute",
      path: "/manifest/story/raise",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "ManifestStoryRaiseIntegration",
        manifestStory,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "ManifestStoryRaiseAnotherRoute",
      path: "/manifest/story/raise-another",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "ManifestStoryRaiseAnotherIntegration",
        manifestStory,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "ManifestStoryComposeRoute",
      path: "/manifest/story/compose",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "ManifestStoryComposeIntegration",
        manifestStory,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "ManifestStorySummarizeRoute",
      path: "/manifest/story/summarize",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "ManifestStorySummarizeIntegration",
        manifestStory,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "ManifestStoryIntakeRoute",
      path: "/manifest/story/intake",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "ManifestStoryIntakeIntegration",
        manifestStory,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "ManifestStoryIntakeWriteRoute",
      path: "/manifest/story/intake-write",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "ManifestStoryIntakeWriteIntegration",
        manifestStory,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "ManifestStoryTopicsRoute",
      path: "/manifest/story/topics",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "ManifestStoryTopicsIntegration",
        manifestStory,
      ),
    });

    const healAi = new lambda_nodejs.NodejsFunction(this, "HealAiFunction", {
      entry: path.join(__dirname, "../../lambdas/heal-ai.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(60),
      memorySize: 512,
      role,
      environment: {
        CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
        AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
      },
    });
    const healAiIntegration = new integrations.HttpLambdaIntegration(
      "HealAiIntegration",
      healAi,
    );
    addNestHttpRoutes(this, httpApi, {
      id: "HealAiRoute",
      path: "/heal/ai",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: healAiIntegration,
    });
    addNestHttpRoutes(this, httpApi, {
      id: "HealScreenRoute",
      path: "/heal/screen",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: healAiIntegration,
    });

    const affirmations = new lambda_nodejs.NodejsFunction(this, "AffirmationsFunction", {
      entry: path.join(__dirname, "../../lambdas/affirmations.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(60),
      memorySize: 512,
      role,
      environment: {
        CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
        AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        SPEECHIFY_SECRET_ARN: speechifyApiKeySecret.secretArn,
        AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
      },
    });
    const affirmationsIntegration = new integrations.HttpLambdaIntegration(
      "AffirmationsIntegration",
      affirmations,
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AffirmationsGenerateRoute",
      path: "/affirmations/generate",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: affirmationsIntegration,
    });
    addNestHttpRoutes(this, httpApi, {
      id: "AffirmationsSpeakRoute",
      path: "/affirmations/speak",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: affirmationsIntegration,
    });

    // Guest date shift reads anchors from guest@'s rows (read-only).
    wireGuestDateShift({
      roles: [role],
      functions: [ideateStore, dashboardDailyStatus],
      tables: {
        journal: props.database.journal,
        ideate: props.database.ideate,
        meditationAnalytics: props.database.meditationAnalytics,
        habits: props.database.habits,
      },
    });
  }
}
