#!/usr/bin/env bash
# deploy.sh: Deploys one stage (npm run deploy:staging or npm run deploy:live).
# 1. bundles the Lambda code, 2. sam deploy (settings come from samconfig.toml),
# 3. builds and uploads the site files, 4. clears CloudFront's cache so the new files show right away.
set -euo pipefail

STAGE="${1:?Usage: scripts/deploy.sh staging|live}"
STACK="phone-case-lab-${STAGE}"
REGION="${DEPLOY_REGION:-us-east-2}"

npm run build:lambda
sam deploy --config-env "$STAGE"

npm run build:site

output() {
    aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
        --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

BUCKET="$(output SiteBucketName)"
DISTRIBUTION="$(output DistributionId)"

aws s3 sync dist/site "s3://${BUCKET}" --delete
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION" --paths "/*" --query "Invalidation.Status" --output text

echo "Deployed ${STAGE}: $(output SiteUrl)"
