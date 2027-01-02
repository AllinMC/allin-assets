"""Check tracked text, build output or PR metadata. Never log values or input paths."""
import collections
import json
import os
from pathlib import Path
import re
import subprocess
import sys

RULES = {
    "home-path": r"(?i)(?:/(?:home|users)/|[a-z]:[\\/]+users[\\/]+)(?!runner(?:admin)?[/\\]|ubuntu/|root/)[a-z0-9_.-]+[/\\]",
    # Match host names in addresses and configuration. A JS member used as a
    # ternary condition or logical operand (e.g. the bundled date validator)
    # is an expression, not a literal endpoint.
    "private-host": r"(?i)\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:internal|corp|lan|local)(?!\s+(?:\? |\|\|))(?=[:/\s'\"\x60]|$)",
    "private-ip": r"(?<![\w.])(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}(?![\w.])",
    "access-token": r"(?<![\w-])(?:aar?_|gh[pousr]_|github_pat_)[a-zA-Z0-9_-]{30,}(?![\w-])",
    "credentials-in-url": r"(?i)\b(?:https?|postgres(?:ql)?|mysql|redis|mongodb)://[^\s/:@]+:[^\s/@]+@",
    "private-key": r"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----",
    "personal-mail": r"(?i)\b[a-z0-9_.+-]+@(?:[a-z0-9-]+\.)*(?:gmail|qq|163|outlook|hotmail|icloud)\.com\b",
}
PATTERNS = {name: re.compile(rule) for name, rule in RULES.items()}
SENSITIVE = re.compile(
    r"(?i)(?:^|/)(?:\.env(?:\.(?!example$|sample$)[^/]+)?|id_(?:rsa|ed25519|ecdsa)|"
    r"\.npmrc|\.netrc|credentials(?:\.json)?|[^/]+\.(?:db(?:-wal|-shm)?|sqlite3?|pem|p12|pfx|jks|key|keystore|log|har))$"
)


def inspect(data):
    return [name for name, pattern in PATTERNS.items() if pattern.search(data)]


def verify_rules():
    for name, sample in (
        ("access-token", "aar_" + "a" * 40),
        ("private-ip", ".".join(("192", "168", "20", "90"))),
        ("home-path", "/" + "home/" + "artist/file"),
        ("private-host", "assets." + "internal"),
        ("credentials-in-url", "https://" + "user:pass" + "@example.org"),
        ("personal-mail", "person" + "@gmail.com"),
        ("private-key", "-----BEGIN " + "PRIVATE KEY-----"),
    ):
        if name not in inspect(sample):
            raise SystemExit("Privacy rule self-test failed")
    if inspect("if (options." + "local || fallback)") or inspect("value." + "local ? x : y"):
        raise SystemExit("Privacy rule self-test failed")
    if not SENSITIVE.search("private/" + ".env.prod") or inspect("user@example.com"):
        raise SystemExit("Privacy rule self-test failed")


def check(paths):
    hits = collections.Counter()
    for path in paths:
        if path.is_symlink():
            hits["symbolic-link"] += 1
            continue
        if SENSITIVE.search(path.as_posix()):
            hits["sensitive-file"] += 1
        with path.open("rb") as stream:
            # Gitleaks also checks Git history. Avoid decoding executable or media files.
            start = stream.read(8192)
            if b"\0" in start:
                continue
            data = (start + stream.read()).decode("utf-8", errors="replace")
        hits.update(inspect(data))
    return hits


def main():
    verify_rules()
    if sys.argv[1:]:
        roots = [Path(arg) for arg in sys.argv[1:]]
        if any(not root.is_dir() for root in roots):
            raise SystemExit("Missing build directory")
        hits = check(p for root in roots for p in root.rglob("*") if p.is_file())
    else:
        tracked = subprocess.check_output(["git", "ls-files", "-z"]).split(b"\0")
        hits = check(Path(os.fsdecode(name)) for name in tracked if name)
        if os.environ.get("GITHUB_EVENT_NAME") == "pull_request":
            pr = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())["pull_request"]
            hits.update(inspect(pr["title"] + "\n" + (pr.get("body") or "")))
    if hits:
        for rule, count in sorted(hits.items()):
            print(f"Privacy check failed ({rule}, {count} matches)")
        return 1
    print("Privacy checks passed")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception:
        raise SystemExit("Privacy check could not run") from None
