# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Projen Pipelines is an open-source CI/CD pipeline generator that uses Projen to automate the creation of deployment workflows. The project provides high-level abstractions for defining continuous delivery pipelines, specifically designed for AWS CDK applications, with planned support for other application types and deployment targets.

**Key Characteristics:**
- Built on top of Projen, a project configuration tool
- Generates CI/CD pipelines through code generation
- Currently supports GitHub Actions, GitLab CI, CodeCatalyst, and Bash scripts
- Version 0.x (awaiting Projen's 1.0 release) but used in production environments
- TypeScript-based with JSII for multi-language support

## Core Architecture

### Multi-Engine Pipeline System

The project uses a **pipeline engine abstraction** (`src/engine.ts`) that allows the same pipeline definition to be rendered for different CI/CD platforms:

```typescript
export enum PipelineEngine {
  GITHUB,      // Creates GitHub Actions workflows
  GITLAB,      // Creates .gitlab-ci.yaml
  CODE_CATALYST, // Creates AWS CodeCatalyst workflows
  BASH,        // Creates bash scripts
}
```

### Step-Based Architecture

All pipeline operations are built using the **PipelineStep abstraction** (`src/steps/step.ts`):

- **Base class:** `PipelineStep` - Abstract class with engine-specific rendering methods
  - `toGithub()` - Converts step to GitHub Actions format
  - `toGitlab()` - Converts step to GitLab CI format
  - `toCodeCatalyst()` - Converts step to CodeCatalyst format
  - `toBash()` - Converts step to bash script format

- **Common implementations:**
  - `SimpleCommandStep` - Executes shell commands
  - `ProjenScriptStep` - Runs projen tasks
  - `StepSequence` - Combines multiple steps
  - `AwsAssumeRoleStep` - Handles AWS IAM role assumption
  - `AmplifyDeployStep` - Deploys to AWS Amplify Hosting

### CDK Pipeline Hierarchy

The AWS CDK pipeline implementation (`src/awscdk/`) follows this hierarchy:

1. **Base class:** `CDKPipeline` (`src/awscdk/base.ts`)
   - Defines common pipeline configuration and stage management
   - Creates projen tasks for deployment, diff, destroy operations
   - Generates specialized CDK App class (`app.ts`) with stage-specific stack providers
   - Handles versioning setup and asset publishing

2. **Engine-specific implementations:**
   - `GithubCDKPipeline` (`src/awscdk/github.ts`) - GitHub Actions workflows
   - `GitlabCDKPipeline` (`src/awscdk/gitlab.ts`) - GitLab CI pipelines
   - `CodeCatalystCDKPipeline` (`src/awscdk/codecatalyst.ts`) - AWS CodeCatalyst
   - `BashCDKPipeline` (`src/awscdk/bash.ts`) - Bash scripts

### Stage Types

The system supports four types of deployment stages:

1. **DeploymentStage** - Part of the main pipeline (e.g., dev → staging → prod)
   - Supports manual approval gates
   - Deployed sequentially through the pipeline

2. **IndependentStage** - Deployed independently, not part of main pipeline
   - Can be configured to deploy on push

3. **PersonalStage** - Developer-specific environments
   - Uses `$USER` environment variable for naming
   - Creates tasks: `deploy:personal`, `watch:personal`, `diff:personal`, `destroy:personal`

4. **FeatureStage** - Branch-specific feature environments
   - Uses `$BRANCH` environment variable for naming
   - Auto-deployed/destroyed based on PR labels (GitHub) or branch lifecycle

## Key Features

### Versioning System (`src/versioning/`)

Provides comprehensive version tracking and exposure through AWS services:

- **Strategy patterns:**
  - `gitTag()` - Uses git tags as version source
  - `packageJson()` - Uses package.json version
  - `commitCount()` - Uses commit count
  - `buildNumber()` - Creates version from build metadata
  - Custom composite strategies using template variables

- **Output targets:**
  - CloudFormation stack outputs
  - SSM Parameter Store (flat or hierarchical)
  - Stage-specific overrides

- **Key files:**
  - `src/versioning/computation.ts` - Version computation logic
  - `src/versioning/outputs.ts` - Output configuration builders
  - Generated `~version.json` file consumed by CDK app

### Drift Detection (`src/drift/`)

Automated CloudFormation/CDK stack drift detection:

- Scheduled workflow for checking drift
- Creates GitHub issues when drift is detected
- Supports multiple stages and regions
- Per-stage configuration of failure behavior

### Generated Application Structure

The pipeline generates a specialized CDK App class (`src/app.ts`) with:

- `PipelineApp` class extending AWS CDK `App`
- `PipelineAppProps` interface with stage-specific stack provider functions
- Environment-based stack instantiation (personal, feature, dev, prod, etc.)
- Automatic versioning application to all stacks

## Common Development Tasks

### Running Tests

```bash
pnpm test                    # Run all tests
pnpm test:watch             # Run tests in watch mode
pnpm test -- <test-file>    # Run specific test file
```

### Building

```bash
pnpm build                  # Full build (compile + test + package)
pnpm compile                # TypeScript compilation only
pnpm watch                  # Compile in watch mode
```

### Local Development and Testing

```bash
pnpm local-push             # Build and publish to local yalc registry
```

Then in a test project:
```bash
yalc add projen-pipelines   # Install from local yalc
```

### Code Quality

```bash
pnpm eslint                 # Run ESLint
pnpm projen                 # Regenerate projen-managed files
```

### Package Management

This project uses **pnpm** as the package manager (not npm or yarn). Always use pnpm commands.

### Continuous Integration

The `.github/workflows/` contains integration tests that:
- Build the project
- Publish to yalc
- Test installation with both npm and yarn in test projects
- Located in `integ/existing/` directory

## Code Organization

```
src/
├── awscdk/           # AWS CDK pipeline implementations
│   ├── base.ts       # Base CDKPipeline class
│   ├── github.ts     # GitHub Actions implementation
│   ├── gitlab.ts     # GitLab CI implementation
│   ├── bash.ts       # Bash script implementation
│   └── codecatalyst/ # CodeCatalyst implementation
├── drift/            # Drift detection workflows
├── steps/            # Pipeline step abstractions
│   ├── step.ts       # Base PipelineStep class
│   ├── amplify-deploy.step.ts
│   ├── aws-assume-role.step.ts
│   └── artifact-steps.ts
├── versioning/       # Versioning system
│   ├── computation.ts
│   ├── outputs.ts
│   └── types.ts
├── engines/          # Engine-specific utilities
└── assign-approver/  # GitHub PR approver assignment

test/                 # Test files mirroring src/ structure
├── __snapshots__/    # Jest snapshot tests
└── versioning/       # Versioning feature tests
```

## Important Implementation Details

### Projen Integration

- The project is a Projen component that extends `Component`
- Configuration is in `.projenrc.ts` (not package.json)
- All generated files include the `PROJEN_MARKER` comment
- Run `npx projen` after changing `.projenrc.ts`

### JSII Package

- The project uses JSII for cross-language support
- TypeScript is the source language
- Package can be consumed in other languages (Python, Java, etc.)
- Follow JSII compatibility guidelines when adding dependencies

### IAM Role Configuration

Pipeline execution requires IAM roles with trust relationships:
- `iamRoleArns.default` - Default role for all operations
- `iamRoleArns.synth` - For CDK synthesis
- `iamRoleArns.assetPublishing` - For asset uploads
- `iamRoleArns.assetPublishingPerStage` - Stage-specific asset roles
- `iamRoleArns.diff` - Per-stage diff operation roles
- `iamRoleArns.deployment` - Per-stage deployment roles

### Testing Strategy

Tests use snapshot testing for workflow generation:
- Create a test project with pipeline configuration
- Synthesize the project
- Compare generated workflow files against snapshots
- Update snapshots with `pnpm test -- -u` when intentional

### Release Process

Releases are managed through:
- Conventional commit messages (feat, fix, chore, etc.)
- Automatic version bumping
- GitHub releases via `release` workflow
- NPM publishing to public registry

## GitHub-Specific Features

### Feature Branch Deployments

When `featureStages` is configured:
- `deploy-feature` workflow triggers on PR label `feature-deployment`
- `destroy-feature` workflow triggers on PR close or label removal
- Stack naming includes sanitized branch name

### Drift Detection Workflow

Generated as `drift-detection.yml`:
- Runs on schedule (cron)
- Creates GitHub issues for detected drift
- Configurable per-stage failure behavior

### PR Label Requirements

PRs must follow semantic versioning title format:
- `feat:` - New features
- `fix:` - Bug fixes
- `chore:` - Maintenance tasks
- `docs:` - Documentation changes
- `revert:` or `Revert:` - Reverts

## Known Issues and Workarounds

### Environment Variable in npx projen

If `${GITHUB_TOKEN}` substitution fails during `npx projen`:

```bash
GITHUB_TOKEN= npx projen
```

This is documented in README.md under "Known issues" section.

## Contributing Guidelines

- Use conventional commit messages
- Add tests for new features (especially snapshot tests)
- Update API.md documentation (auto-generated by jsii-docgen)
- Test locally using `pnpm local-push` and yalc
- Integration tests run automatically on PR

## Project Goals and Future Direction

Current focus is AWS CDK applications, but the vision includes:
- Support for diverse application types (Terraform, Winglang, static sites)
- Multi-cloud deployments (Azure, GCP)
- Framework-agnostic pipeline generation
- Community-contributed modules for new targets
- Move to Open Construct Foundation
