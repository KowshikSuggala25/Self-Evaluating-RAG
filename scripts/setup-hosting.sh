#!/usr/bin/env bash
# Run once in Google Cloud Shell as an administrator of this project.
set -euo pipefail
project=rag-systems-fe509
number=753271356528
pool=rag-hosting-1189230721
provider=github-main
account=rag-hosting-1189230721
email="$account@$project.iam.gserviceaccount.com"
repo=KowshikSuggala25/Self-Evaluating-RAG
workflow="$repo/.github/workflows/firebase-hosting.yml@refs/heads/main"
condition="assertion.repository_owner_id=='198084764' && assertion.repository_id=='1189230721' && assertion.ref=='refs/heads/main' && assertion.workflow_ref=='$workflow' && assertion.event_name in ['push','workflow_dispatch']"
mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
principal="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/attribute.repository_id/1189230721"
[[ "$(gcloud projects describe "$project" --format='value(projectNumber)')" == "$number" ]] || { echo 'Project check failed.' >&2; exit 1; }
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebasehosting.googleapis.com --project="$project"
identity() { gcloud iam workload-identity-pools "$@" --project="$project" --location=global; }
if ! identity describe "$pool" >/dev/null 2>&1; then
  identity create "$pool" --display-name="RAG Hosting GitHub"
fi
if ! identity providers describe "$provider" --workload-identity-pool="$pool" >/dev/null 2>&1; then
  identity providers create-oidc "$provider" --workload-identity-pool="$pool" \
    --issuer-uri=https://token.actions.githubusercontent.com \
    --attribute-mapping="$mapping" --attribute-condition="$condition"
fi
# Refuse an unrelated or less restricted identity pool.
identity providers list --workload-identity-pool="$pool" --format=json |
  python3 -c 'import json,sys
rows=json.load(sys.stdin)
if len(rows)!=1: sys.exit("Unexpected provider count")
p=rows[0]
if p["name"].split("/")[-1]!=sys.argv[1] or p.get("disabled") or p.get("oidc",{}).get("issuerUri")!="https://token.actions.githubusercontent.com" or p.get("attributeCondition")!=sys.argv[2] or p.get("attributeMapping")!=dict(x.split("=",1) for x in sys.argv[3].split(",")): sys.exit("Provider configuration mismatch")' "$provider" "$condition" "$mapping"
if ! gcloud iam service-accounts describe "$email" --project="$project" >/dev/null 2>&1; then
  gcloud iam service-accounts create "$account" --project="$project" --display-name="RAG Hosting GitHub"
fi
gcloud projects get-iam-policy "$project" --format=json |
  python3 -c 'import json,sys
for binding in json.load(sys.stdin)["bindings"]:
 if sys.argv[1] in binding["members"] and binding["role"]!="roles/firebasehosting.admin":
  sys.exit("The existing service account has other roles. Stopping.")' "serviceAccount:$email"
gcloud iam service-accounts add-iam-policy-binding "$email" --project="$project" \
  --role=roles/iam.workloadIdentityUser --member="$principal" --condition=None --quiet >/dev/null
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$email" \
  --role=roles/firebasehosting.admin --condition=None --quiet >/dev/null
echo "Hosting identity configured. Run the Firebase Hosting workflow on main."
