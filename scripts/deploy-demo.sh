#!/usr/bin/env bash
# Run from the checkout root on the demo deployment runner.
set +x
set -euo pipefail
: "${GITHUB_SHA:?}" "${GITHUB_RUN_NUMBER:?}" "${RELEASE:?}" "${NOOK_RELEASE:?}"
[[ $GITHUB_REF == refs/heads/main && $GITHUB_REPOSITORY == armaan-choudhary/nook ]]
[[ $AWS_REGION == ap-south-1 && $NOOK_STAGE == demo ]]
[[ $RELEASE == "ci-${GITHUB_SHA::7}-$GITHUB_RUN_NUMBER" && $NOOK_RELEASE == "$RELEASE" ]]
[[ $(aws sts get-caller-identity --query Arn --output text) == arn:aws:sts::670523234718:assumed-role/nook-github-deploy/* ]]

# Request only the outputs needed by this release. Never dump the stack or parameters.
read_outputs() {
  aws cloudformation describe-stacks --stack-name nook-demo --region "$AWS_REGION" \
    --query 'Stacks[0].Outputs' --output json |
    jq -ce 'map({key:.OutputKey,value:.OutputValue}) | from_entries'
}
value() { jq -er --arg key "$1" '.[$key] | strings | select(length>0)' <<< "$outputs"; }
outputs=$(read_outputs)
NOOK_WEB_ORIGIN=$(value WebOrigin)
NOOK_API_ORIGIN=$(value ApiOrigin)
NOOK_OAUTH_ORIGIN=$(value OAuthOrigin)
NOOK_CLIENT_ID=$(value ClientId)
STAGE_ORIGIN=$(value StageOrigin)
CLEAN_ORIGIN=$(value CleanOrigin)
WEB_BUCKET=$(value WebBucketName)
ART_BUCKET=$(value ArtworkBucketName)
previous=$(value WebPrefix)
echo "::add-mask::$NOOK_CLIENT_ID"
export NOOK_WEB_ORIGIN NOOK_API_ORIGIN NOOK_OAUTH_ORIGIN NOOK_CLIENT_ID
export NOOK_MEDIA_ORIGINS="$STAGE_ORIGIN,$CLEAN_ORIGIN"
unset NOOK_APPSYNC_URL
prefix="web/demo/$RELEASE/"
base="dist/hosting/demo/$RELEASE"
echo "Previous web prefix: $previous" >> "$GITHUB_STEP_SUMMARY"

# Re-runs share the run number. Never overwrite a previously uploaded package.
count=$(aws s3api list-objects-v2 --bucket "$WEB_BUCKET" --prefix "$prefix" \
  --max-keys 1 --no-paginate --query KeyCount --output text)
if [[ $count != 0 ]]; then
  echo 'Release prefix already exists. Start a new workflow dispatch on main.'
  exit 1
fi
make hosted
test -s "$base/${prefix}index.html"
# Match the manual package's favicon using the existing 32x32 PNG.
python3.12 - "$base/${prefix}favicon.ico" <<'PY'
import struct
import sys
from pathlib import Path

png = Path("apps/web/public/art/nook-ui/runtime/icons/tree.png").read_bytes()
assert struct.unpack(">II", png[16:24]) == (32, 32)
with open(sys.argv[1], "xb") as f:
    f.write(struct.pack("<HHHBBBBHHII", 0, 1, 1, 32, 32, 0, 0, 1, 32, len(png), 22) + png)
PY

# Resolve the secure parameter only after all build steps have finished.
BUDGET_EMAIL=$(aws ssm get-parameter --region "$AWS_REGION" --with-decryption \
  --name /nook/demo/budget-email --query Parameter.Value --output text)
[[ $BUDGET_EMAIL =~ ^[^@[:space:],]+@[^@[:space:],]+\.[^@[:space:],]+$ ]]
echo "::add-mask::$BUDGET_EMAIL"
aws s3 sync "$base/art/" "s3://$ART_BUCKET/art/" --only-show-errors
aws s3 sync "$base/web/" "s3://$WEB_BUCKET/web/" --only-show-errors
# SAM may print parameter overrides and outputs, even on failure.
if ! sam deploy --template-file .nook-local/media-build/template.yaml \
    --stack-name nook-demo --region ap-south-1 --capabilities CAPABILITY_IAM \
    --resolve-s3 --no-confirm-changeset --no-fail-on-empty-changeset \
    --parameter-overrides Stage=demo WebRelease="$RELEASE" BudgetEmail="$BUDGET_EMAIL" \
    MonthlyUSD=10 EnableThreads=true EnableLive=false EnableMedia=true >/dev/null 2>&1; then
  echo 'SAM deployment failed. Inspect the nook-demo change set and CloudFormation Events in Mumbai.'
  aws cloudformation describe-stack-events --stack-name nook-demo --max-items 10 \
    --query 'StackEvents[].[LogicalResourceId,ResourceStatus]' --output table
  exit 1
fi
unset BUDGET_EMAIL
before=$outputs
outputs=$(read_outputs)
[[ $(value WebPrefix) == "$prefix" ]]
for key in WebOrigin ApiOrigin OAuthOrigin ClientId StageOrigin CleanOrigin WebBucketName ArtworkBucketName; do
  if [[ $(value "$key") != $(jq -er --arg key "$key" '.[$key]' <<< "$before") ]]; then
    echo "Unexpected stack output change: $key"
    exit 1
  fi
done
python3.12 scripts/verify-deployment.py
echo "Verified release: $RELEASE" >> "$GITHUB_STEP_SUMMARY"
