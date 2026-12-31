#!/usr/bin/env python3
"""Give a tested beta build to a percentage of the installs on the Stable track.

Usage: python3 set-stable-release.py --version 0.82.0 --percentage 10 [--dry-run]
0 pauses the release. 100 gives it to every install. No binary changes: this copies the four beta
manifests to the stable names and sets only stagingPercentage.
Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY (bucket dani-dex-releases).
"""
import argparse, os, re, sys

BUCKET = "dani-dex-releases"
SUFFIXES = ["", "-mac", "-linux", "-linux-arm64"]


def version_of(text):
    match = re.search(r"^version:\s*['\"]?([^'\"\s]+)", text, re.M)
    return match.group(1) if match else ""


def order(version):
    return tuple(int(part) for part in version.split("."))


def stable_manifest(stable, beta, version, percentage):
    source = next((text for text in (stable, beta) if version_of(text) == version), None)
    if source is None:
        raise ValueError(f"No manifest has {version}. Stable has {version_of(stable)}, beta has {version_of(beta)}.")
    if version_of(stable) and order(version) < order(version_of(stable)):
        raise ValueError(f"Stable already has {version_of(stable)}, which is newer than {version}.")
    lines = [line for line in source.rstrip("\n").split("\n") if not line.startswith("stagingPercentage")]
    if percentage < 100:
        lines.append(f"stagingPercentage: {percentage}")
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", required=True)
    parser.add_argument("--percentage", required=True, type=int, choices=range(101), metavar="0-100")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    if not re.fullmatch(r"\d+\.\d+\.\d+", args.version):
        sys.exit("The version must have the form 0.82.0.")

    import boto3
    s3 = boto3.client("s3", endpoint_url=f"https://{os.environ['R2_ACCOUNT_ID']}.r2.cloudflarestorage.com",
                      aws_access_key_id=os.environ["R2_ACCESS_KEY_ID"],
                      aws_secret_access_key=os.environ["R2_SECRET_ACCESS_KEY"], region_name="auto")
    read = lambda name: s3.get_object(Bucket=BUCKET, Key=f"desktop/{name}")["Body"].read().decode()
    changes = {}
    for suffix in SUFFIXES:
        name = f"latest{suffix}.yml"
        try:
            changes[name] = stable_manifest(read(name), read(f"beta{suffix}.yml"), args.version, args.percentage)
        except ValueError as error:
            # A platform held back for this release has no manifest at this version. Leave it where
            # it is and name it, instead of failing the promotion of the platforms that are ready.
            print(f"Leaving {name} where it is: {error}")
            continue
        for url in re.findall(r"^\s*-\s+url:\s*['\"]?([^'\"\s]+)", changes[name], re.M):
            s3.head_object(Bucket=BUCKET, Key=f"desktop/{url}")
    for name, text in changes.items():
        print(f"{name}: {args.version} at {args.percentage}%")
        if not args.dry_run:
            s3.put_object(Bucket=BUCKET, Key=f"desktop/{name}", Body=text.encode(), CacheControl="no-cache")


if __name__ == "__main__":
    main()
