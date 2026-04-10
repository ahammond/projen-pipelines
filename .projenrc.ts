import { AiAgent, AiInstructions, DependencyType, ReleasableCommits, cdk, github, javascript } from 'projen';
import { JobPermission } from 'projen/lib/github/workflows-model';
import { GitHubAssignApprover } from './src/assign-approver';

const project = new cdk.JsiiProject({
  author: 'The Open Construct Foundation',
  authorAddress: 'info@taimos.de',
  authorOrganization: true,
  copyrightOwner: 'The Open Construct Foundation',
  copyrightPeriod: '2024',
  defaultReleaseBranch: 'main',
  name: 'projen-pipelines',
  projenrcTs: true,
  packageManager: javascript.NodePackageManager.NPM,
  repositoryUrl: 'https://github.com/open-constructs/projen-pipelines.git',
  licensed: true,
  license: 'Apache-2.0',
  jsiiVersion: '~5.9',
  devDeps: [
    'constructs',
    'fs-extra',
    '@types/fs-extra',
  ],
  deps: [
    'commit-and-tag-version',
  ],
  bundledDeps: [
    'commit-and-tag-version',
  ],
  peerDeps: [
    'projen@>=0.99.21 <1.0.0',
    'constructs@^10.5.1',
  ],
  autoApproveUpgrades: true,
  autoApproveOptions: { allowedUsernames: ['hoegertn', 'Lock128', 'open-constructs-projen[bot]'], secret: 'GITHUB_TOKEN' },
  depsUpgradeOptions: { workflowOptions: { schedule: javascript.UpgradeDependenciesSchedule.WEEKLY } },
  githubOptions: {
    projenCredentials: github.GithubCredentials.fromApp(),
    pullRequestLintOptions: {
      semanticTitleOptions: {
        types: ['feat', 'fix', 'chore', 'ci', 'docs', 'style', 'refactor', 'test', 'revert', 'Revert'],
      },
    },
  },
  releasableCommits: ReleasableCommits.ofType(['feat', 'fix', 'revert', 'Revert', 'docs', 'chore']),
  keywords: [
    'aws',
    'cdk',
    'projen',
  ],
  bin: {
    'pipelines-release': 'lib/release.js',
    'detect-drift': 'lib/drift/detect-drift.js',
  },
  releaseToNpm: true,
  npmTrustedPublishing: true,
  gitpod: true,
  tsconfig: {
    compilerOptions: {
      esModuleInterop: true,
    },
  },
});

project.deps.removeDependency('commit-and-tag-version', DependencyType.BUILD);

project.addTask('local-push', { exec: 'npx yalc push' }).prependSpawn(project.buildTask);

project.gitpod?.addCustomTask({
  init: 'npm ci',
  command: 'npx projen build',
});

// Integration tests for existing and new projects
const integWf = project.github?.addWorkflow('integ');
integWf?.on({
  push: { branches: ['main'] },
  workflowDispatch: {},
  pullRequest: {},
});
integWf?.addJobs({
  'build': {
    runsOn: ['ubuntu-latest'],
    permissions: { contents: JobPermission.WRITE },
    steps: [
      {
        name: 'Checkout',
        uses: 'actions/checkout@v5',
        with:
        {
          ref: '${{github.event.pull_request.head.ref}}',
          repository: '${{github.event.pull_request.head.repo.full_name}}',
        },
      },
      { name: 'Install dependencies', run: 'npm install' },
      { name: 'build', run: 'npx projen compile' },
      {
        name: 'Upload artifact',
        uses: 'actions/upload-artifact@v4.6.2',
        with: { name: 'integ-artifact', path: 'lib/\n.jsii', overwrite: true },
      },
    ],
  },
  'test-yarn-existing': {
    runsOn: ['ubuntu-latest'],
    needs: ['build'],
    permissions: {},
    steps: [
      { name: 'Checkout', uses: 'actions/checkout@v5' },
      { name: 'Download artifact', uses: 'actions/download-artifact@v5', with: { name: 'integ-artifact' } },
      { name: 'Run yalc', run: 'npx yalc publish' },
      { name: 'Add yalc', run: 'cd integ/existing && npx yalc add projen-pipelines' },
      { name: 'Run Test', run: 'cd integ/existing && npx yarn install' },
    ],
  },
  'test-npm-existing': {
    runsOn: ['ubuntu-latest'],
    needs: ['build'],
    permissions: {},
    steps: [
      { name: 'Checkout', uses: 'actions/checkout@v5' },
      { name: 'Download artifact', uses: 'actions/download-artifact@v5', with: { name: 'integ-artifact' } },
      { name: 'Run yalc', run: 'npx yalc publish' },
      { name: 'Add yalc', run: 'cd integ/existing && npx yalc add projen-pipelines' },
      { name: 'Run Test', run: 'cd integ/existing && npx npm install' },
    ],
  },
});

const claudeInstructions = `
## Project Overview

Projen Pipelines is an open-source CI/CD pipeline generator that uses Projen to automate the creation of deployment workflows. The project provides high-level abstractions for defining continuous delivery pipelines, specifically designed for AWS CDK applications, with planned support for other application types and deployment targets.

**Key Characteristics:**
- Built on top of Projen, a project configuration tool
- Generates CI/CD pipelines through code generation
- Currently supports GitHub Actions, GitLab CI, and Bash scripts
- Version 0.x (awaiting Projen's 1.0 release) but used in production environments
- TypeScript-based with JSII for multi-language support

## Core Architecture

### Multi-Engine Pipeline System

The project uses a **pipeline engine abstraction** (\`src/engine.ts\`) that allows the same pipeline definition to be rendered for different CI/CD platforms:

\`\`\`typescript
export enum PipelineEngine {
  GITHUB,  // Creates GitHub Actions workflows
  GITLAB,  // Creates .gitlab-ci.yaml
  BASH,    // Creates bash scripts
}
\`\`\`

### Step-Based Architecture

All pipeline operations are built using the **PipelineStep abstraction** (\`src/steps/step.ts\`):

- **Base class:** \`PipelineStep\` - Abstract class with engine-specific rendering methods
  - \`toGithub()\` - Converts step to GitHub Actions format
  - \`toGitlab()\` - Converts step to GitLab CI format
  - \`toBash()\` - Converts step to bash script format

- **Common implementations:**
  - \`SimpleCommandStep\` - Executes shell commands
  - \`ProjenScriptStep\` - Runs projen tasks
  - \`StepSequence\` - Combines multiple steps
  - \`AwsAssumeRoleStep\` - Handles AWS IAM role assumption
  - \`AmplifyDeployStep\` - Deploys to AWS Amplify Hosting

### CDK Pipeline Hierarchy

The AWS CDK pipeline implementation (\`src/awscdk/\`) follows this hierarchy:

1. **Base class:** \`CDKPipeline\` (\`src/awscdk/base.ts\`)
   - Defines common pipeline configuration and stage management
   - Creates projen tasks for deployment, diff, destroy operations
   - Generates a specialized CDK App class (written to the consuming project's \`app.ts\`) with stage-specific stack providers
   - Handles versioning setup and asset publishing

2. **Engine-specific implementations:**
   - \`GithubCDKPipeline\` (\`src/awscdk/github.ts\`) - GitHub Actions workflows
   - \`GitlabCDKPipeline\` (\`src/awscdk/gitlab.ts\`) - GitLab CI pipelines
   - \`BashCDKPipeline\` (\`src/awscdk/bash.ts\`) - Bash scripts

### Stage Types

The system supports four types of deployment stages:

1. **DeploymentStage** - Part of the main pipeline (e.g., dev → staging → prod), deployed sequentially
2. **IndependentStage** - Deployed independently; can be configured to deploy on push
3. **PersonalStage** - Developer-specific environments using \`$USER\` variable
4. **FeatureStage** - Branch-specific environments using \`$BRANCH\` variable; auto-deployed/destroyed based on PR labels

## Key Features

### Versioning System (\`src/versioning/\`)

- **Strategy patterns** (static methods on \`VersioningStrategy\`): \`gitTag()\`, \`packageJson()\`, \`commitCount()\`, \`buildNumber()\`
- **Output targets:** CloudFormation stack outputs, SSM Parameter Store (flat or hierarchical)
- Generated \`~version.json\` consumed by the CDK app

### Drift Detection (\`src/drift/\`)

Scheduled workflow that creates GitHub issues when CloudFormation/CDK stack drift is detected. Configurable per-stage failure behavior.

## Important Implementation Details

### JSII Package

The project uses JSII for cross-language support. Follow JSII compatibility guidelines when adding dependencies (no use of TypeScript-only features in public APIs).

### IAM Role Configuration

Pipeline execution requires IAM roles with trust relationships:
- \`iamRoleArns.default\` - Default role for all operations
- \`iamRoleArns.synth\` - For CDK synthesis
- \`iamRoleArns.assetPublishing\` - For asset uploads (preferred: single global role)
- \`iamRoleArns.assetPublishingPerStage\` - Stage-specific asset roles (forces sequential publishing)
- \`iamRoleArns.diff\` / \`iamRoleArns.deployment\` - Per-stage operation roles

### Testing Strategy

Tests use snapshot testing for workflow generation. Update snapshots intentionally with \`pnpm test -- -u\`.

### Local Development

\`\`\`bash
pnpm local-push   # Build and publish to local yalc registry
yalc add projen-pipelines  # In a test project
\`\`\`

### Known Issue: npx projen with GITHUB_TOKEN

If \`\${GITHUB_TOKEN}\` substitution fails:
\`\`\`bash
GITHUB_TOKEN= npx projen
\`\`\`

### Release Process

Conventional commits → automatic version bump → GitHub release → NPM publish.
`;

new AiInstructions(project, {
  agentSpecificInstructions: {
    [AiAgent.CLAUDE]: [claudeInstructions],
  },
});

new GitHubAssignApprover(project, {
  approverMapping: [
    { author: 'hoegertn', approvers: ['Lock128'] },
    { author: 'Lock128', approvers: ['hoegertn'] },
  ],
  defaultApprovers: ['hoegertn', 'Lock128'],
});

project.synth();