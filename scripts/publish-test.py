#!/usr/bin/env python3
"""Upload test builds to R2 under test/ only. Never writes latest.json or any update feed.

Usage: python3 publish-test.py --file FILE --key test/<name>
Writes: <key> and <key>.sha256. Refuses any key outside test/.
Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (bucket dani-dex-releases).
"""
import argparse, hashlib, json, os
import boto3

BASE = "https://dl.dani.danlab.dev/"
BUCKET = "dani-dex-releases"
TYPES = {".apk": "application/vnd.android.package-archive", ".dmg": "application/x-apple-diskimage",
         ".exe": "application/vnd.microsoft.portable-executable", ".appimage": "application/octet-stream", ".zip": "application/zip"}

ap = argparse.ArgumentParser()
ap.add_argument("--file", required=True)
ap.add_argument("--key", required=True)
a = ap.parse_args()
if not a.key.startswith("test/") or ".." in a.key:
    raise SystemExit("refusing: key must be under test/")

s3 = boto3.client("s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                  aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                  aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"], region_name="auto")
h = hashlib.sha256()
with open(a.file, "rb") as f:
    for chunk in iter(lambda: f.read(1 << 20), b""):
        h.update(chunk)
sha, size = h.hexdigest(), os.path.getsize(a.file)
ctype = TYPES.get(os.path.splitext(a.file)[1].lower(), "application/octet-stream")
s3.upload_file(a.file, BUCKET, a.key, ExtraArgs={"ContentType": ctype, "CacheControl": "no-cache"})
s3.put_object(Bucket=BUCKET, Key=a.key + ".sha256", Body=f"{sha}  {os.path.basename(a.key)}\n".encode(),
              ContentType="text/plain", CacheControl="no-cache")
print(json.dumps({"url": BASE + a.key, "sha256": sha, "size": size}))
