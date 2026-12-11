#!/usr/bin/env bash
# deploy.sh: Deploys one stage (npm run deploy:staging or npm run deploy:live).
# 1. builds the site and bundles it with the Lambda code, 2. sam deploy (settings come from samconfig.toml),
# 3. with Hosting=cloudfront: uploads the site files to S3 and clears CloudFront's cache so the new files show right away.
#    With Hosting=apigateway the site is inside the Lambda bundle, so there is nothing to upload.
set -euo pipefail

STAGE="${1:?Usage: scripts/deploy.sh staging|live}"
STACK="phone-case-lab-${STAGE}"
REGION="${DEPLOY_REGION:-us-east-2}"

npm run build:lambda
sam deploy --config-env "$STAGE"

output() {
    aws cloudformation describe-stacks --stack-name "$STACK" --region "$REGION" \
        --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}

# These two outputs only exist when the stage uses CloudFront
BUCKET="$(output SiteBucketName)"
DISTRIBUTION="$(output DistributionId)"

if [ -n "$BUCKET" ] && [ "$BUCKET" != "None" ]; then
    aws s3 sync dist/site "s3://${BUCKET}" --delete
    aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION" --paths "/*" --query "Invalidation.Status" --output text
else
    echo "No CloudFront in this stage: the Lambda function serves the site."
fi

echo "Deployed ${STAGE}: $(output SiteUrl)"
