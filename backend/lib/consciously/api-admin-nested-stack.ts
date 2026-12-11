import * as path from "path";
import * as cdk from "aws-cdk-lib";
import * as apigwv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as lambda_nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as iam from "aws-cdk-lib/aws-iam";
import * as cr from "aws-cdk-lib/custom-resources";
import type { Construct } from "constructs";
import type { ConsciouslyAuthNestedStack } from "./auth-nested-stack";
import type { ConsciouslyConfigNestedStack } from "./config-nested-stack";
import type { ConsciouslyDatabaseNestedStack } from "./database-nested-stack";
import type { ConsciouslyMediaNestedStack } from "./media-nested-stack";
import {
  resolveAdminEmails,
  resolveAuthEmailFrom,
  resolveAuthWebappOrigin,
  addNestHttpRoutes,
  GUEST_SOURCE_MIRROR_FUNCTION_NAME,
} from "./api-http";


export type ConsciouslyApiAdminNestedStackProps = cdk.NestedStackProps & {
  httpApi: apigwv2.HttpApi;
  config: ConsciouslyConfigNestedStack;
  database: ConsciouslyDatabaseNestedStack;
  media: ConsciouslyMediaNestedStack;
  auth: ConsciouslyAuthNestedStack;
  ffmpegLayer: lambda.ILayerVersion;
  fastembedLayer: lambda.ILayerVersion;
  pedalboardLayer: lambda.ILayerVersion;
};

/**
 * Admin sounds/programs/blog/voice, TTS, search, voice-fx,
 * script lab + embed, public blog, speakers, dev-ui-settings.
 * One shared IAM execution role for all Lambdas in this nest.
 * Bg-audio normalize lives in Media (S3 notification stays in that nest).
 */
export class ConsciouslyApiAdminNestedStack extends cdk.NestedStack {
  readonly adminScriptLabUrl: lambda.FunctionUrl;
  readonly voiceFxFunction: lambda.IFunction;

  constructor(
    scope: Construct,
    id: string,
    props: ConsciouslyApiAdminNestedStackProps,
  ) {
    super(scope, id, props);

    const { httpApi, ffmpegLayer, fastembedLayer, pedalboardLayer } = props;
    const fishApiKeySecret = props.config.fishApiKey;
    const speechifyApiKeySecret = props.config.speechifyApiKey;
    const claudeApiKeySecret = props.config.claudeApiKey;
    const openAiApiKeySecret = props.config.openAiApiKey;
    const googleAiApiKeySecret = props.config.googleAiApiKey;
    const runpodsApiKeySecret = props.config.runpodsApiKey;
    const runpodsUrlSecret = props.config.runpodsUrl;
    const authJwtSecret = props.config.authJwtSecret;
    const algoliaSecret = props.config.algolia;
    const blogRevalidateSecret = props.config.blogRevalidateSecret;
    const mediaBucket = props.media.bucket;
    const mediaDistribution = props.media.distribution;
    const soundCatalogTable = props.database.soundCatalog;
    const voiceAdminTable = props.database.voiceAdmin;
    const journalTable = props.database.journal;
    const journalInsightsTable = props.database.journalInsights;
    const ideateTable = props.database.ideate;
    const meditationAnalyticsTable = props.database.meditationAnalytics;
    const aiUsageTable = props.database.aiUsage;
    const usersTable = props.database.users;
    const refreshTable = props.database.refresh;
    const assistantChatTable = props.database.assistantChat;
    const guestAccountPassword = props.config.guestAccountPassword;
    const guestSourceAccountPassword = props.config.guestSourceAccountPassword;
    const habitsTable = props.database.habits;
    const meditationListenerMixTable = props.database.meditationListenerMix;
    const userPool = props.auth.userPool;

    const authWebappOrigin = resolveAuthWebappOrigin(this);
    const authEmailFrom = resolveAuthEmailFrom(this);
    const adminEmails = resolveAdminEmails(this, authEmailFrom);

    const role = new iam.Role(this, "LambdaRole", {
      assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "service-role/AWSLambdaBasicExecutionRole",
        ),
      ],
    });
    soundCatalogTable.grantReadWriteData(role);
    voiceAdminTable.grantReadWriteData(role);
    mediaBucket.grantReadWrite(role);
    authJwtSecret.grantRead(role);
    fishApiKeySecret.grantRead(role);
    speechifyApiKeySecret.grantRead(role);
    claudeApiKeySecret.grantRead(role);
    openAiApiKeySecret.grantRead(role);
    googleAiApiKeySecret.grantRead(role);
    runpodsApiKeySecret.grantRead(role);
    runpodsUrlSecret.grantRead(role);
    algoliaSecret.grantRead(role);
    blogRevalidateSecret.grantRead(role);
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["cloudfront:CreateInvalidation"],
        resources: [
          `arn:aws:cloudfront::${this.account}:distribution/${mediaDistribution.distributionId}`,
        ],
      }),
    );
    journalTable.grantReadWriteData(role);
    journalInsightsTable.grantReadWriteData(role);
    ideateTable.grantReadWriteData(role);
    meditationAnalyticsTable.grantReadWriteData(role);
    aiUsageTable.grantReadWriteData(role);
    usersTable.grantReadWriteData(role);
    refreshTable.grantReadWriteData(role);
    assistantChatTable.grantReadWriteData(role);
    guestAccountPassword.grantRead(role);
    guestAccountPassword.grantWrite(role);
    // guest-source@ (admin-only editable twin of guest@) + its mirror worker.
    guestSourceAccountPassword.grantRead(role);
    guestSourceAccountPassword.grantWrite(role);
    habitsTable.grantReadWriteData(role);
    meditationListenerMixTable.grantReadWriteData(role);
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: [
          "cognito-idp:AdminCreateUser",
          "cognito-idp:AdminDeleteUser",
          "cognito-idp:AdminSetUserPassword",
          "cognito-idp:ListUsers",
        ],
        resources: [userPool.userPoolArn],
      }),
    );

    const fishTts = new lambda_nodejs.NodejsFunction(this, "FishTtsFunction", {
      entry: path.join(__dirname, "../../lambdas/fish-tts.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(60),
      memorySize: 512,
      layers: [ffmpegLayer],
      role,
      environment: {
        FISH_AUDIO_SECRET_ARN: fishApiKeySecret.secretArn,
        AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        FISH_TTS_MODEL: "s2.1-pro-free",
      },
    });

    const orpheusTts = new lambda_nodejs.NodejsFunction(this, "OrpheusTtsFunction", {
      entry: path.join(__dirname, "../../lambdas/orpheus-tts.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(120),
      memorySize: 512,
      role,
      environment: {
        RUNPODS_SECRET_ARN: runpodsApiKeySecret.secretArn,
        RUNPODS_URL_SECRET_ARN: runpodsUrlSecret.secretArn,
      },
    });

    addNestHttpRoutes(this, httpApi, {
      id: "FishTtsRoute",
      path: "/fish/tts",
      methods: [apigwv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration(
        "FishTtsIntegration",
        fishTts,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "OrpheusTtsRoute",
      path: "/orpheus/tts",
      methods: [apigwv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration(
        "OrpheusTtsIntegration",
        orpheusTts,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "OrpheusSpeechRoute",
      path: "/v1/audio/speech",
      methods: [apigwv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration(
        "OrpheusSpeechIntegration",
        orpheusTts,
      ),
    });

    const fishSpeakersList = new lambda_nodejs.NodejsFunction(
      this,
      "FishSpeakersListFunction",
      {
        entry: path.join(__dirname, "../../lambdas/fish-speakers.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(10),
        memorySize: 256,
        role,
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "FishSpeakersListRoute",
      path: "/fish/speakers",
      methods: [apigwv2.HttpMethod.GET],
      integration: new integrations.HttpLambdaIntegration(
        "FishSpeakersListIntegration",
        fishSpeakersList,
      ),
    });

    const orpheusSpeakersList = new lambda_nodejs.NodejsFunction(
      this,
      "OrpheusSpeakersListFunction",
      {
        entry: path.join(__dirname, "../../lambdas/orpheus-speakers.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(10),
        memorySize: 256,
        role,
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "OrpheusSpeakersListRoute",
      path: "/orpheus/speakers",
      methods: [apigwv2.HttpMethod.GET],
      integration: new integrations.HttpLambdaIntegration(
        "OrpheusSpeakersListIntegration",
        orpheusSpeakersList,
      ),
    });

    const adminSounds = new lambda_nodejs.NodejsFunction(this, "AdminSoundsFunction", {
      entry: path.join(__dirname, "../../lambdas/admin-sounds.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(120),
      memorySize: 512,
      role,
      environment: {
        MEDIA_BUCKET_NAME: mediaBucket.bucketName,
        MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
        SOUND_CATALOG_TABLE_NAME: soundCatalogTable.tableName,
        AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        ADMIN_EMAILS: adminEmails,
        CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
        AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
      },
    });
    addNestHttpRoutes(this, httpApi, {
      id: "AdminSoundsRoute",
      path: "/admin/sounds",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminSoundsIntegration",
        adminSounds,
      ),
    });

    const adminSoundsTrim = new lambda_nodejs.NodejsFunction(
      this,
      "AdminSoundsTrimFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-sounds-trim.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        // Hour-long stereo bed bakes need headroom (was 180s).
        timeout: cdk.Duration.minutes(15),
        memorySize: 3008,
        ephemeralStorageSize: cdk.Size.mebibytes(4096),
        layers: [ffmpegLayer],
        role,
        environment: {
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          SOUND_CATALOG_TABLE_NAME: soundCatalogTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminSoundsTrimRoute",
      path: "/admin/sounds/trim",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "AdminSoundsTrimIntegration",
        adminSoundsTrim,
      ),
    });

    const adminSoundsEq = new lambda_nodejs.NodejsFunction(
      this,
      "AdminSoundsEqFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-sounds-eq.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        // Stereo rebake + EQ on long compositions (was 180s).
        timeout: cdk.Duration.minutes(15),
        memorySize: 3008,
        ephemeralStorageSize: cdk.Size.mebibytes(4096),
        layers: [ffmpegLayer],
        role,
        environment: {
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          SOUND_CATALOG_TABLE_NAME: soundCatalogTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminSoundsEqRoute",
      path: "/admin/sounds/eq",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "AdminSoundsEqIntegration",
        adminSoundsEq,
      ),
    });

    // Self-invoke for async AAC bake + script calibration ticks. Wildcard ARNs
    // avoid CFN cycles with the shared Lambda role (grantInvoke(role) → cycle).
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["lambda:InvokeFunction"],
        resources: [
          `arn:aws:lambda:${this.region}:${this.account}:function:*AdminSoundsTrim*`,
          `arn:aws:lambda:${this.region}:${this.account}:function:*AdminSoundsEq*`,
          `arn:aws:lambda:${this.region}:${this.account}:function:*AdminVoice*`,
        ],
      }),
    );

    const adminFactoryMixes = new lambda_nodejs.NodejsFunction(
      this,
      "AdminFactoryMixesFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-factory-mixes.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(15),
        memorySize: 256,
        role,
        environment: {
          SOUND_CATALOG_TABLE_NAME: soundCatalogTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminFactoryMixesRoute",
      path: "/admin/factory-mixes",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminFactoryMixesIntegration",
        adminFactoryMixes,
      ),
    });

    const adminCompositionCovers = new lambda_nodejs.NodejsFunction(
      this,
      "AdminCompositionCoversFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-composition-covers.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        // Measure / restore loudnorm on long compositions needs headroom.
        timeout: cdk.Duration.minutes(15),
        memorySize: 3008,
        ephemeralStorageSize: cdk.Size.mebibytes(10240),
        layers: [ffmpegLayer],
        role,
        environment: {
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          SOUND_CATALOG_TABLE_NAME: soundCatalogTable.tableName,
          OPENAI_SECRET_ARN: openAiApiKeySecret.secretArn,
          GOOGLE_AI_SECRET_ARN: googleAiApiKeySecret.secretArn,
          CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminCompositionCoversRoute",
      path: "/admin/composition-covers",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminCompositionCoversIntegration",
        adminCompositionCovers,
      ),
    });

    const adminAiCosts = new lambda_nodejs.NodejsFunction(
      this,
      "AdminAiCostsFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-ai-costs.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(120),
        memorySize: 512,
        role,
        environment: {
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          MEDITATION_ANALYTICS_TABLE_NAME: meditationAnalyticsTable.tableName,
          SOUND_CATALOG_TABLE_NAME: soundCatalogTable.tableName,
          JOURNAL_INSIGHTS_TABLE_NAME: journalInsightsTable.tableName,
          FISH_AUDIO_SECRET_ARN: fishApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminAiCostsRoute",
      path: "/admin/ai-costs",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminAiCostsIntegration",
        adminAiCosts,
      ),
    });

    const adminGuestAccounts = new lambda_nodejs.NodejsFunction(
      this,
      "AdminGuestAccountsFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-guest-accounts.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(300),
        memorySize: 1024,
        role,
        bundling: {
          commandHooks: {
            beforeBundling(): string[] {
              return [];
            },
            beforeInstall(): string[] {
              return [];
            },
            afterBundling(_inputDir: string, outputDir: string): string[] {
              const guestData = path.join(__dirname, "../../guest-data");
              return [
                `mkdir -p "${outputDir}/guest-data"`,
                `cp -R "${guestData}/." "${outputDir}/guest-data/"`,
              ];
            },
          },
        },
        environment: {
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          USERS_TABLE_NAME: usersTable.tableName,
          REFRESH_TABLE_NAME: refreshTable.tableName,
          JOURNAL_TABLE_NAME: journalTable.tableName,
          JOURNAL_INSIGHTS_TABLE_NAME: journalInsightsTable.tableName,
          IDEATE_TABLE_NAME: ideateTable.tableName,
          ASSISTANT_CHAT_TABLE_NAME: assistantChatTable.tableName,
          MEDITATION_ANALYTICS_TABLE_NAME: meditationAnalyticsTable.tableName,
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          COGNITO_USER_POOL_ID: userPool.userPoolId,
          GUEST_ACCOUNT_PASSWORD_SECRET_ARN: guestAccountPassword.secretArn,
          GUEST_SOURCE_ACCOUNT_PASSWORD_SECRET_ARN:
            guestSourceAccountPassword.secretArn,
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          HABITS_TABLE_NAME: habitsTable.tableName,
          MEDITATION_LISTENER_MIX_TABLE_NAME:
            meditationListenerMixTable.tableName,
          CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
          AUTH_WEBAPP_ORIGIN: authWebappOrigin,
        },
      },
    );

    // Async worker: applies guest-source@ → guest@ after each guest-source
    // write. Invoked (Event) by writer Lambdas; never by guest sessions.
    new lambda_nodejs.NodejsFunction(this, "GuestSourceMirrorWorkerFunction", {
      functionName: GUEST_SOURCE_MIRROR_FUNCTION_NAME,
      entry: path.join(__dirname, "../../lambdas/guest-source-mirror-worker.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(600),
      memorySize: 1024,
      retryAttempts: 2,
      role,
      environment: {
        USERS_TABLE_NAME: usersTable.tableName,
        JOURNAL_TABLE_NAME: journalTable.tableName,
        JOURNAL_INSIGHTS_TABLE_NAME: journalInsightsTable.tableName,
        IDEATE_TABLE_NAME: ideateTable.tableName,
        ASSISTANT_CHAT_TABLE_NAME: assistantChatTable.tableName,
        MEDITATION_ANALYTICS_TABLE_NAME: meditationAnalyticsTable.tableName,
        HABITS_TABLE_NAME: habitsTable.tableName,
        MEDITATION_LISTENER_MIX_TABLE_NAME: meditationListenerMixTable.tableName,
        MEDIA_BUCKET_NAME: mediaBucket.bucketName,
        GUEST_SOURCE_ACCOUNT_PASSWORD_SECRET_ARN:
          guestSourceAccountPassword.secretArn,
        COGNITO_USER_POOL_ID: userPool.userPoolId,
      },
    });

    addNestHttpRoutes(this, httpApi, {
      id: "AdminGuestAccountsRoute",
      path: "/admin/guest-accounts",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminGuestAccountsIntegration",
        adminGuestAccounts,
      ),
    });

    const adminUsers = new lambda_nodejs.NodejsFunction(
      this,
      "AdminUsersFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-users.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(30),
        memorySize: 512,
        role,
        environment: {
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          USERS_TABLE_NAME: usersTable.tableName,
          IDEATE_TABLE_NAME: ideateTable.tableName,
          AUTH_WEBAPP_ORIGIN: authWebappOrigin,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminUsersRoute",
      path: "/admin/users",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminUsersIntegration",
        adminUsers,
      ),
    });

    const adminPrograms = new lambda_nodejs.NodejsFunction(
      this,
      "AdminProgramsFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-programs.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(180),
        memorySize: 512,
        role,
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          OPENAI_SECRET_ARN: openAiApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          GOOGLE_AI_SECRET_ARN: googleAiApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminProgramsRoute",
      path: "/admin/programs",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminProgramsIntegration",
        adminPrograms,
      ),
    });

    const adminBlogNarrate = new lambda_nodejs.NodejsFunction(
      this,
      "AdminBlogNarrateFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-blog-narrate.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.minutes(15),
        memorySize: 2048,
        ephemeralStorageSize: cdk.Size.mebibytes(1024),
        layers: [ffmpegLayer],
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          FISH_AUDIO_SECRET_ARN: fishApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          FISH_TTS_MODEL: "s2.1-pro-free",
          SPEECHIFY_SECRET_ARN: speechifyApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          SPEECHIFY_VOICE_ID: "geffen_32",
          SPEECHIFY_TTS_MODEL: "simba-3.2",
          BLOG_REVALIDATE_SECRET_ARN: blogRevalidateSecret.secretArn,
          MARKETING_ORIGIN: authWebappOrigin,
        },
      },
    );
    voiceAdminTable.grantReadWriteData(adminBlogNarrate);
    mediaBucket.grantReadWrite(adminBlogNarrate);
    fishApiKeySecret.grantRead(adminBlogNarrate);
    speechifyApiKeySecret.grantRead(adminBlogNarrate);
    blogRevalidateSecret.grantRead(adminBlogNarrate);
    adminBlogNarrate.grantInvoke(role);

    const adminBlog = new lambda_nodejs.NodejsFunction(this, "AdminBlogFunction", {
      entry: path.join(__dirname, "../../lambdas/admin-blog.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      // Cover gen is 1–2 Nano Banana Pro images per request (client loops for a grid).
      // API Gateway HTTP APIs still hard-cap at 30s regardless of this value.
      timeout: cdk.Duration.seconds(60),
      memorySize: 1024,
      role,
      environment: {
        VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
        AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        ADMIN_EMAILS: adminEmails,
        MEDIA_BUCKET_NAME: mediaBucket.bucketName,
        MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
        BLOG_REVALIDATE_SECRET_ARN: blogRevalidateSecret.secretArn,
        MARKETING_ORIGIN: authWebappOrigin,
        BLOG_NARRATE_FUNCTION_NAME: adminBlogNarrate.functionName,
        GOOGLE_AI_SECRET_ARN: googleAiApiKeySecret.secretArn,
        CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
        MEDITATION_ANALYTICS_TABLE_NAME: meditationAnalyticsTable.tableName,
        AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
      },
    });
    addNestHttpRoutes(this, httpApi, {
      id: "AdminBlogRoute",
      path: "/admin/blog",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.POST,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminBlogIntegration",
        adminBlog,
      ),
    });

    const adminListen = new lambda_nodejs.NodejsFunction(
      this,
      "AdminListenFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-listen.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(30),
        memorySize: 512,
        role,
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          MEDITATION_ANALYTICS_TABLE_NAME: meditationAnalyticsTable.tableName,
          MEDITATION_JOBS_TABLE_NAME: props.database.meditationJobs.tableName,
        },
      },
    );
    props.database.meditationJobs.grantReadData(role);
    addNestHttpRoutes(this, httpApi, {
      id: "AdminListenRoute",
      path: "/admin/listen",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminListenIntegration",
        adminListen,
      ),
    });

    const publicBlog = new lambda_nodejs.NodejsFunction(this, "PublicBlogFunction", {
      entry: path.join(__dirname, "../../lambdas/public-blog.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(15),
      memorySize: 256,
      role,
      environment: {
        VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
      },
    });
    const publicBlogIntegration = new integrations.HttpLambdaIntegration(
      "PublicBlogIntegration",
      publicBlog,
    );
    addNestHttpRoutes(this, httpApi, {
      id: "PublicBlogListRoute",
      path: "/public/blog",
      methods: [apigwv2.HttpMethod.GET],
      integration: publicBlogIntegration,
    });
    addNestHttpRoutes(this, httpApi, {
      id: "PublicBlogSlugRoute",
      path: "/public/blog/{slug}",
      methods: [apigwv2.HttpMethod.GET],
      integration: publicBlogIntegration,
    });

    const adminGuides = new lambda_nodejs.NodejsFunction(
      this,
      "AdminGuidesFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-guides.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(60),
        memorySize: 512,
        role,
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          OPENAI_SECRET_ARN: openAiApiKeySecret.secretArn,
          GOOGLE_AI_SECRET_ARN: googleAiApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminGuidesRoute",
      path: "/admin/guides",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminGuidesIntegration",
        adminGuides,
      ),
    });

    const publicGuides = new lambda_nodejs.NodejsFunction(
      this,
      "PublicGuidesFunction",
      {
        entry: path.join(__dirname, "../../lambdas/public-guides.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(15),
        memorySize: 256,
        role,
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
        },
      },
    );
    const publicGuidesIntegration = new integrations.HttpLambdaIntegration(
      "PublicGuidesIntegration",
      publicGuides,
    );
    addNestHttpRoutes(this, httpApi, {
      id: "PublicGuidesListRoute",
      path: "/public/guides",
      methods: [apigwv2.HttpMethod.GET],
      integration: publicGuidesIntegration,
    });
    addNestHttpRoutes(this, httpApi, {
      id: "PublicGuidesDetailRoute",
      path: "/public/guides/{area}/{slug}",
      methods: [apigwv2.HttpMethod.GET],
      integration: publicGuidesIntegration,
    });
    addNestHttpRoutes(this, httpApi, {
      id: "PublicGuidesHelpfulRoute",
      path: "/public/guides/{area}/{slug}/helpful",
      methods: [apigwv2.HttpMethod.POST],
      integration: publicGuidesIntegration,
    });

    const adminVoice = new lambda_nodejs.NodejsFunction(this, "AdminVoiceFunction", {
      entry: path.join(__dirname, "../../lambdas/admin-voice.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      // Speechify sample ladder = admin rate ±5 (11 TTS + FX bakes).
      // Script calibration batch = up to 90 self-chained ticks.
      timeout: cdk.Duration.minutes(15),
      memorySize: 2048,
      ephemeralStorageSize: cdk.Size.mebibytes(1024),
      layers: [ffmpegLayer],
      role,
      environment: {
        MEDIA_BUCKET_NAME: mediaBucket.bucketName,
        MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
        MEDIA_CLOUDFRONT_DISTRIBUTION_ID: mediaDistribution.distributionId,
        VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
        AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        ADMIN_EMAILS: adminEmails,
        FISH_AUDIO_SECRET_ARN: fishApiKeySecret.secretArn,
        AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        FISH_TTS_MODEL: "s2.1-pro-free",
        SPEECHIFY_SECRET_ARN: speechifyApiKeySecret.secretArn,
        SPEECHIFY_VOICE_ID: "geffen_32",
        SPEECHIFY_TTS_MODEL: "simba-3.2",
        OPENAI_SECRET_ARN: openAiApiKeySecret.secretArn,
        CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
        CONSCIOUSLY_API_URL: httpApi.apiEndpoint,
      },
    });
    // Calibration ticks self-invoke AdminVoice. AWS default RecursiveLoop=Terminate
    // silently drops the 16th hop (stuck at 15/90). Allow intentional chaining.
    const allowAdminVoiceRecursion = {
      service: "Lambda",
      action: "putFunctionRecursionConfig",
      parameters: {
        FunctionName: adminVoice.functionName,
        RecursiveLoop: "Allow",
      },
      physicalResourceId: cr.PhysicalResourceId.of(
        "AdminVoiceFunctionRecursionAllow",
      ),
    } as const;
    new cr.AwsCustomResource(this, "AdminVoiceAllowRecursion", {
      onCreate: { ...allowAdminVoiceRecursion },
      onUpdate: { ...allowAdminVoiceRecursion },
      policy: cr.AwsCustomResourcePolicy.fromStatements([
        new iam.PolicyStatement({
          actions: [
            "lambda:PutFunctionRecursionConfig",
            "lambda:GetFunctionRecursionConfig",
          ],
          resources: [adminVoice.functionArn],
        }),
      ]),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "AdminVoiceRoute",
      path: "/admin/voice",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminVoiceIntegration",
        adminVoice,
      ),
    });

    const adminVoiceFx = new lambda_nodejs.NodejsFunction(
      this,
      "AdminVoiceFxFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-voice-fx.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(900),
        memorySize: 2048,
        ephemeralStorageSize: cdk.Size.mebibytes(1024),
        layers: [ffmpegLayer],
        role,
        environment: {
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "AdminVoiceFxRoute",
      path: "/admin/voice-fx",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminVoiceFxIntegration",
        adminVoiceFx,
      ),
    });

    const adminPreprompts = new lambda_nodejs.NodejsFunction(
      this,
      "AdminPrepromptsFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-preprompts.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        // Harvester import parses + gzips a ~2–5 MB bundle and writes versions.
        // Was: timeout 30s, memorySize 512.
        timeout: cdk.Duration.seconds(60),
        memorySize: 1024,
        role,
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
        },
      },
    );
    // Was: single route GET /admin/preprompts (read-only Claude catalog).
    // Now versioned pre-prompts: list, entry, versions, prefer, restore, preview.
    const prepromptIntegration = new integrations.HttpLambdaIntegration(
      "AdminPrepromptsIntegration",
      adminPreprompts,
    );
    const prepromptRoutes: Array<{
      id: string;
      path: string;
      methods: apigwv2.HttpMethod[];
    }> = [
      {
        id: "AdminPrepromptsRoute",
        path: "/admin/preprompts",
        methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminPrepromptsEntryRoute",
        path: "/admin/preprompts/{id}",
        methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminPrepromptsVersionsRoute",
        path: "/admin/preprompts/{id}/versions",
        methods: [
          apigwv2.HttpMethod.GET,
          apigwv2.HttpMethod.POST,
          apigwv2.HttpMethod.OPTIONS,
        ],
      },
      {
        id: "AdminPrepromptsVersionRoute",
        path: "/admin/preprompts/{id}/versions/{n}",
        methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminPrepromptsPreferRoute",
        path: "/admin/preprompts/{id}/versions/{n}/prefer",
        methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminPrepromptsRestoreRoute",
        path: "/admin/preprompts/{id}/versions/{n}/restore",
        methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminPrepromptsPreviewRoute",
        path: "/admin/preprompts/{id}/preview",
        methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminPrepromptsImportRoute",
        path: "/admin/preprompts/import",
        methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminPrepromptsDatasetRoute",
        path: "/admin/preprompts/{id}/dataset",
        methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.OPTIONS],
      },
    ];
    for (const r of prepromptRoutes) {
      addNestHttpRoutes(this, httpApi, { ...r, integration: prepromptIntegration });
    }

    const adminHealCheck = new lambda_nodejs.NodejsFunction(
      this,
      "AdminHealCheckFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-heal-check.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(180),
        memorySize: 512,
        role,
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
        },
      },
    );
    const healCheckIntegration = new integrations.HttpLambdaIntegration(
      "AdminHealCheckIntegration",
      adminHealCheck,
    );
    for (const r of [
      {
        id: "AdminHealCheckRoute",
        path: "/admin/heal-check",
        methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminHealCheckScoreRoute",
        path: "/admin/heal-check/score",
        methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      },
      {
        id: "AdminHealCheckRunRoute",
        path: "/admin/heal-check/run",
        methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      },
    ] as const) {
      addNestHttpRoutes(this, httpApi, { ...r, integration: healCheckIntegration });
    }

    const adminAppSettingsFn = new lambda_nodejs.NodejsFunction(
      this,
      "DevUiSettingsFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-app-settings.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(180),
        memorySize: 512,
        role,
        environment: {
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          OPENAI_SECRET_ARN: openAiApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          GOOGLE_AI_SECRET_ARN: googleAiApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
        },
      },
    );
    addNestHttpRoutes(this, httpApi, {
      id: "DevUiSettingsPublicGetRoute",
      path: "/dev-ui-settings",
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "DevUiSettingsPublicGetIntegration",
        adminAppSettingsFn,
      ),
    });
    addNestHttpRoutes(this, httpApi, {
      id: "DevUiSettingsAdminRoute",
      path: "/admin/dev-ui-settings",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "DevUiSettingsAdminIntegration",
        adminAppSettingsFn,
      ),
    });

    const scriptEmbedRole = new iam.Role(this, "ScriptEmbedRole", {
      assumedBy: new iam.ServicePrincipal("lambda.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "service-role/AWSLambdaBasicExecutionRole",
        ),
      ],
    });
    voiceAdminTable.grantReadWriteData(scriptEmbedRole);

    const scriptEmbed = new lambda.Function(this, "ScriptEmbedFunction", {
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: "handler.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "../../lambdas-python/script-embed"),
      ),
      layers: [fastembedLayer],
      timeout: cdk.Duration.minutes(5),
      memorySize: 3008,
      ephemeralStorageSize: cdk.Size.mebibytes(1024),
      description: "Embed text / NN search / async store for Script Lab V3 (fastembed)",
      role: scriptEmbedRole,
      environment: {
        FASTEMBED_CACHE_PATH: "/opt/python/model_cache",
        VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
      },
    });
    // Separate role so grantInvoke(role) does not cycle Role ↔ Function.
    scriptEmbed.grantInvoke(role);

    const adminScriptLab = new lambda_nodejs.NodejsFunction(
      this,
      "AdminScriptLabFunction",
      {
        entry: path.join(__dirname, "../../lambdas/admin-script-lab.ts"),
        handler: "handler",
        runtime: lambda.Runtime.NODEJS_20_X,
        timeout: cdk.Duration.seconds(300),
        memorySize: 2048,
        ephemeralStorageSize: cdk.Size.mebibytes(1024),
        layers: [ffmpegLayer],
        role,
        environment: {
          MEDIA_BUCKET_NAME: mediaBucket.bucketName,
          MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
          VOICE_ADMIN_TABLE_NAME: voiceAdminTable.tableName,
          AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
          ADMIN_EMAILS: adminEmails,
          FISH_AUDIO_SECRET_ARN: fishApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          CLAUDE_SECRET_ARN: claudeApiKeySecret.secretArn,
          AI_USAGE_TABLE_NAME: aiUsageTable.tableName,
          FISH_TTS_MODEL: "s2.1-pro-free",
          SCRIPT_EMBED_FUNCTION_NAME: scriptEmbed.functionName,
        },
      },
    );

    this.adminScriptLabUrl = adminScriptLab.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
      cors: {
        allowedOrigins: ["*"],
        allowedMethods: [lambda.HttpMethod.POST],
        allowedHeaders: [
          "content-type",
          "authorization",
          "x-consciously-authorization",
        ],
      },
    });
    const scriptLabUrlInvokeFn = new lambda.CfnPermission(
      this,
      "AdminScriptLabPublicInvokeFunction",
      {
        action: "lambda:InvokeFunction",
        functionName: adminScriptLab.functionName,
        principal: "*",
      },
    );
    scriptLabUrlInvokeFn.addPropertyOverride("InvokedViaFunctionUrl", true);

    addNestHttpRoutes(this, httpApi, {
      id: "AdminScriptLabRoute",
      path: "/admin/script-lab",
      methods: [
        apigwv2.HttpMethod.GET,
        apigwv2.HttpMethod.PATCH,
        apigwv2.HttpMethod.POST,
        apigwv2.HttpMethod.OPTIONS,
      ],
      integration: new integrations.HttpLambdaIntegration(
        "AdminScriptLabIntegration",
        adminScriptLab,
      ),
    });

    const searchFn = new lambda_nodejs.NodejsFunction(this, "SearchFunction", {
      entry: path.join(__dirname, "../../lambdas/search.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(60),
      memorySize: 512,
      role,
      environment: {
        AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        ALGOLIA_SECRET_ARN: algoliaSecret.secretArn,
        JOURNAL_TABLE_NAME: journalTable.tableName,
        IDEATE_TABLE_NAME: ideateTable.tableName,
        MEDITATION_ANALYTICS_TABLE_NAME: meditationAnalyticsTable.tableName,
        MEDIA_CLOUDFRONT_DOMAIN: mediaDistribution.domainName,
      },
    });
    const searchIntegration = new integrations.HttpLambdaIntegration(
      "SearchIntegration",
      searchFn,
    );
    addNestHttpRoutes(this, httpApi, {
      id: "SearchGetRoute",
      path: "/search",
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.OPTIONS],
      integration: searchIntegration,
    });
    addNestHttpRoutes(this, httpApi, {
      id: "SearchReindexRoute",
      path: "/search/reindex",
      methods: [apigwv2.HttpMethod.POST, apigwv2.HttpMethod.OPTIONS],
      integration: searchIntegration,
    });

    // Worker invokes once on the joined speech stem. HTTP stays for previews.
    const voiceFx = new lambda.Function(this, "VoiceFxFunction", {
      runtime: lambda.Runtime.PYTHON_3_12,
      handler: "handler.handler",
      code: lambda.Code.fromAsset(
        path.join(__dirname, "../../lambdas-python/voice-fx"),
      ),
      // Pedalboard layer is ~246MB — cannot also attach ffmpeg (250MB cap).
      // Worker ffmpeg-decodes AAC/MP3 → WAV before invoke.
      layers: [pedalboardLayer],
      timeout: cdk.Duration.minutes(5),
      memorySize: 3008,
      description: "Apply Pedalboard effects to voice audio (S3 or base64)",
      role,
      environment: {
        MEDIA_BUCKET_NAME: mediaBucket.bucketName,
      },
    });
    this.voiceFxFunction = voiceFx;
    // Do not voiceFx.grantInvoke(role): VoiceFx uses `role` — that cycles Role ↔ Function.
    // ApiMeditate grants invoke on its own role.

    addNestHttpRoutes(this, httpApi, {
      id: "VoiceFxRoute",
      path: "/audio/voice-fx",
      methods: [apigwv2.HttpMethod.POST],
      integration: new integrations.HttpLambdaIntegration(
        "VoiceFxIntegration",
        voiceFx,
      ),
    });

    props.database.waitlist.grantReadData(role);
    const adminWaitlist = new lambda_nodejs.NodejsFunction(this, "AdminWaitlistFunction", {
      entry: path.join(__dirname, "../../lambdas/admin-waitlist.ts"),
      handler: "handler",
      runtime: lambda.Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(30),
      memorySize: 256,
      role,
      environment: {
        WAITLIST_TABLE_NAME: props.database.waitlist.tableName,
        AUTH_JWT_SECRET_ARN: authJwtSecret.secretArn,
        ADMIN_EMAILS: adminEmails,
      },
    });
    addNestHttpRoutes(this, httpApi, {
      id: "AdminWaitlistRoute",
      path: "/admin/waitlist",
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.OPTIONS],
      integration: new integrations.HttpLambdaIntegration(
        "AdminWaitlistIntegration",
        adminWaitlist,
      ),
    });
  }
}
