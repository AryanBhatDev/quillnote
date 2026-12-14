# quillnote CI/CD guide (GitHub Actions + AWS OIDC + SHA-pinned actions)

Context for you (ChatGPT): walk me through this one step at a time, wait for me to confirm each step, and help me read any errors. I'm a solo developer, so **don't add branch protection, GitHub Environments, required reviewers or approval gates**. Keep it to CI/CD, OIDC and SHA pinning.

About the project:

- It's a pnpm + Turborepo monorepo in the private GitHub repo `AryanBhatDev/quillnote`, with default branch `master`.
- The website is a static Next.js export, hosted in a private S3 bucket behind CloudFront. The CloudFormation stack is `quillnote-site` (`infra/site.yml`) in `us-east-1`, and its outputs are `BucketName`, `DistributionId`, `CloudFrontDomain` and `SiteUrl`.
- `scripts/deploy-site.sh` reads those stack outputs, builds the site, uploads it with `aws s3 sync` and invalidates CloudFront.
- My AWS account ID is `<ACCOUNT_ID>`.

## Step 0: Check the stack exists

```bash
aws cloudformation describe-stacks --region us-east-1 --stack-name quillnote-site --query "Stacks[0].Outputs" --output table
```

If it doesn't exist yet, create it first:

```bash
aws cloudformation deploy --region us-east-1 --stack-name quillnote-site --template-file infra/site.yml
```

Write down `BucketName` and `DistributionId`.

## Step 1: GitHub OIDC provider in AWS (one per account)

```bash
aws iam list-open-id-connect-providers
```

If `token.actions.githubusercontent.com` is listed, skip this step. It probably is, from my `fem-cicd-service` repo. If it isn't, create it in the IAM console under Identity providers → Add provider → OpenID Connect, with:

- Provider URL: `https://token.actions.githubusercontent.com`
- Audience: `sts.amazonaws.com`

## Step 2: IAM role GitHub Actions will assume

Create a role named `quillnote-site-deploy` with this trust policy. It lets workflows from this repo, and only this repo, swap a GitHub OIDC token for short-lived AWS credentials. No AWS keys are ever stored in GitHub.

This repo uses GitHub's immutable OIDC subject (`owner@owner_id/repo@repo_id`), so the role keeps working through a rename and can't be claimed by someone who later takes over the name. Check the exact prefix with `gh api repos/AryanBhatDev/quillnote/actions/oidc/customization/sub`.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Federated": "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com" },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },
        "StringLike": { "token.actions.githubusercontent.com:sub": "repo:AryanBhatDev@177858493/quillnote@1293794641:*" }
      }
    }
  ]
}
```

## Step 3: Role permissions (only what the deploy script uses)

Attach this as an inline policy, filling in `<BUCKET_NAME>` and `<DISTRIBUTION_ID>` from Step 0:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::<BUCKET_NAME>" },
    { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::<BUCKET_NAME>/*" },
    { "Effect": "Allow", "Action": "cloudfront:CreateInvalidation", "Resource": "arn:aws:cloudfront::<ACCOUNT_ID>:distribution/<DISTRIBUTION_ID>" },
    { "Effect": "Allow", "Action": "cloudformation:DescribeStacks", "Resource": "arn:aws:cloudformation:us-east-1:<ACCOUNT_ID>:stack/quillnote-site/*" }
  ]
}
```

## Step 4: Store the role ARN in GitHub

Go to the repo, then Settings → Secrets and variables → Actions → **Variables** → New repository variable:

- Name: `AWS_ROLE_TO_ASSUME`
- Value: `arn:aws:iam::<ACCOUNT_ID>:role/quillnote-site-deploy`

Use a variable, not a secret, because a role ARN isn't sensitive. The trust policy is what protects it.

## Step 5: CI workflow, `.github/workflows/ci.yml` (runs on pull requests)

Every action is pinned to a full commit SHA, with the version in a comment. A tag like `v7` can be moved to point at different code later, but a SHA can't.

```yaml
name: CI

on:
  pull_request:
    branches: [master]

permissions: {}

concurrency:
  group: ci-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1 (pnpm version comes from package.json)
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter @quillnote/web exec playwright install --with-deps chromium
      - run: pnpm typecheck
      - run: pnpm test
```

## Step 6: Deploy workflow, `.github/workflows/deploy.yml` (runs on every push to master)

```yaml
name: Deploy

on:
  push:
    branches: [master]
  workflow_dispatch:

permissions: {}

concurrency:
  group: production-deploy
  cancel-in-progress: false

jobs:
  deploy:
    runs-on: ubuntu-latest
    permissions:
      id-token: write # lets the job request the GitHub OIDC token
      contents: read # lets checkout read the repo
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1
      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7.2.0
        with:
          node-version: 24
          cache: pnpm
      - run: pnpm install --frozen-lockfile
      - uses: aws-actions/configure-aws-credentials@dc15517bef6b1d2dbba9c6871a971c61ecfbc08e # v6.3.2
        with:
          role-to-assume: ${{ vars.AWS_ROLE_TO_ASSUME }}
          aws-region: us-east-1
      - run: scripts/deploy-site.sh
```

## Step 7: Test it

1. Commit both workflow files and push to `master`.
2. Open the Actions tab and watch the "Deploy" run:
   - the `configure-aws-credentials` step should log that it assumed `quillnote-site-deploy`
   - the last line of the deploy step should print the site URL
3. Open that URL and check the site loads.
4. Optionally, open a small pull request to see the "CI" workflow run.

## Step 8: Keep the SHA pins up to date (optional)

Pinned SHAs don't update by themselves. To get pull requests that bump them, and also update the version comments, add `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: github-actions
    directory: /
    schedule:
      interval: weekly
```

## Troubleshooting

- `Not authorized to perform sts:AssumeRoleWithWebIdentity`: the OIDC provider ARN, the `aud` value or the repo name in `sub` doesn't match.
- `Credentials could not be loaded`: `id-token: write` is missing from the job's permissions.
- `AccessDenied` on S3, CloudFront or CloudFormation: the bucket name, distribution ID or account ID in Step 3 is wrong.
