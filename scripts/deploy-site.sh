#!/usr/bin/env bash
# Builds the website (apps/web) as static files and uploads it to the S3 bucket
# behind CloudFront (infra/site.yml), then clears CloudFront's cache.
#
#   scripts/deploy-site.sh                   # stack quillnote-site
#   STACK=other-name scripts/deploy-site.sh
#
# Create the stack once first:
#   aws cloudformation deploy --stack-name quillnote-site --template-file infra/site.yml
set -euo pipefail

cd "$(dirname "$0")/.."
STACK="${STACK:-quillnote-site}"
OUT=apps/web/out

output() {
  aws cloudformation describe-stacks --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
BUCKET=$(output BucketName)
DIST=$(output DistributionId)
URL=$(output SiteUrl)

echo "build"
rm -rf "$OUT"
NEXT_OUTPUT=export pnpm exec turbo run build --filter=@quillnote/web
test -f "$OUT/index.html"

echo "upload to s3://$BUCKET"
# Hashed build assets never change under the same name: cache them for a year.
aws s3 sync "$OUT/_next" "s3://$BUCKET/_next" --cache-control "public, max-age=31536000, immutable"
# Rive runtime wasm, served with its proper type so browsers can stream-compile it.
for wasm in "$OUT"/*.wasm; do
  aws s3 cp "$wasm" "s3://$BUCKET/$(basename "$wasm")" --content-type application/wasm --cache-control "public, max-age=3600"
done
# Other public files (the Rive scene, icons): an hour.
aws s3 sync "$OUT" "s3://$BUCKET" --exclude "_next/*" --exclude "*.wasm" --exclude "*.html" --exclude "*.txt" \
  --cache-control "public, max-age=3600"
# Pages last, so they never point at assets that aren't uploaded yet. Always revalidated.
aws s3 sync "$OUT" "s3://$BUCKET" --exclude "*" --include "*.html" --include "*.txt" \
  --cache-control "public, max-age=0, must-revalidate"

echo "clear the CloudFront cache"
aws cloudfront create-invalidation --distribution-id "$DIST" --paths "/*" --query Invalidation.Id --output text

echo "deployed: $URL"
