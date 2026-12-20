"""Shared public API for HTTP API v2 events and local development."""

import hashlib
import json
import re
from collections.abc import Callable, Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from uuid import uuid4
from zoneinfo import ZoneInfo

from .live import LocalFeed
from .media import LIMITS, Media
from .storage import Conflict, SQLite, Store
from .trees import Trees
from .validation import Problem, fields, require

Json = dict[str, Any]
Handler = Callable[[Json], Json]
POLICY = Path(__file__).with_name("policy.json")


def body_limit(method: str, path: str) -> int:
    if method == "PUT" and re.fullmatch(r"/v1/staging/[0-9a-f]{64}", path):
        return 3 << 20
    # At 20 members the rules editor can send 190 pairs of 32-character IDs.
    if method == "PUT" and re.fullmatch(r"/v1/exchanges/[0-9a-f]{32}/rules", path):
        return 32 * 1024
    return 16 * 1024


def validate_policy(policy: Json) -> None:
    # This file is shipped as public policy. Reject unknown fields at every level.
    if (
        set(policy)
        != {
            "policyVersion",
            "season",
            "supportedLocales",
            "supportedCurrencies",
            "supportedTreeStyles",
            "supportedOrnamentIds",
            "limits",
            "artRevision",
            "manifestUrl",
        }
        or set(policy["season"])
        != {"id", "labelKey", "acceptingWishesUntil", "wishRevealAt", "timeZone"}
        or set(policy["limits"])
        != {
            "maxOrnamentsPerTree",
            "maxWishLength",
            "maxGuestNameLength",
            "minExchangeMembers",
            "maxExchangeMembers",
            "refreshSeconds",
        }
    ):
        raise ValueError("Invalid public policy fields")
    season = policy["season"]
    ZoneInfo(season["timeZone"])
    cutoff, reveal = (
        datetime.fromisoformat(season[key])
        for key in ("acceptingWishesUntil", "wishRevealAt")
    )
    if not cutoff.tzinfo or not reveal.tzinfo or cutoff > reveal:
        raise ValueError("Invalid season window")
    limits = policy["limits"]
    if any(type(n) is not int or n <= 0 for n in limits.values()) or not (
        4 <= limits["minExchangeMembers"] <= limits["maxExchangeMembers"] <= 20
    ):
        raise ValueError("Invalid policy limits")
    for key in (
        "supportedLocales",
        "supportedCurrencies",
        "supportedTreeStyles",
        "supportedOrnamentIds",
    ):
        values = policy[key]
        if (
            not isinstance(values, list)
            or not values
            or len(set(values)) != len(values)
            or not all(isinstance(v, str) and v.strip() for v in values)
        ):
            raise ValueError("Invalid catalogue")


def configure(
    env: Mapping[str, str],
    *,
    clock: Callable[[], datetime] | None = None,
    store: Store | None = None,
    secret: bytes = b"",
    identities: Mapping[str, str] | None = None,
    s3: Any | None = None,
) -> Handler:
    stage = env.get("STAGE")
    if stage not in ("local", "dev", "demo", "prod"):
        raise ValueError("Unknown STAGE")
    local = stage == "local"
    if local and "AWS_LAMBDA_FUNCTION_NAME" in env:
        raise ValueError("Local stage cannot run in Lambda")
    if not local and (
        clock
        or identities is not None
        or any(
            k.startswith(
                (
                    "DEV_",
                    "FIXTURE_",
                    "NEXT_PUBLIC_FIXTURE",
                    "SEED_",
                    "AWS_ENDPOINT_URL",
                    "DYNAMODB_ENDPOINT",
                )
            )
            for k in env
        )
    ):
        raise ValueError("Development settings forbidden")
    origin = env.get("WEB_ORIGIN", "")
    pattern = (
        r"http://(?:localhost|127\.0\.0\.1):[0-9]{1,5}"
        if local
        else r"https://[a-zA-Z0-9.-]+"
    )
    if not re.fullmatch(pattern, origin):
        raise ValueError("Invalid WEB_ORIGIN")
    policy = json.loads(POLICY.read_text())
    validate_policy(policy)
    if not local:
        revision = policy["artRevision"]
        if env.get("ART_ORIGIN", origin) != origin or not re.fullmatch(
            r"[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}", revision
        ):
            raise ValueError("Invalid hosted artwork configuration")
        policy["manifestUrl"] = (
            f"{origin}/art/releases/{stage}/{revision}/manifest.json"
        )
    now = clock or (lambda: datetime.now(UTC))

    if store and len(secret) < 32:
        raise ValueError("Missing invitation secret")
    if not local and (
        not store or not env.get("AUTH_ISSUER") or not env.get("CLIENT_ID")
    ):
        raise ValueError("Missing hosted settings")
    trees = Trees(store, secret, policy, origin) if store else None

    stage_bucket = env.get("STAGE_BUCKET", "")
    clean_bucket = env.get("CLEAN_BUCKET", "")
    if bool(stage_bucket) != bool(clean_bucket):
        raise ValueError("STAGE_BUCKET and CLEAN_BUCKET must both be set")
    media: Media | None = None
    if local and trees and isinstance(store, SQLite):
        media = Media(store, trees.digest)
    elif (
        not local
        and store is not None
        and trees
        and stage_bucket
        and clean_bucket
        and s3 is not None
    ):
        media = Media(
            store,
            trees.digest,
            s3=s3,
            stage_bucket=stage_bucket,
            clean_bucket=clean_bucket,
        )
    threads_enabled = trees is not None and (local or env.get("THREADS") == "true")
    feed = None
    if local and isinstance(store, SQLite):
        if store.feed is None:
            store.feed = LocalFeed()
        feed = store.feed
    if trees and media:
        trees.wishes.media = media
        policy["limits"]["wishMedia"] = LIMITS

    def principal(event: Json) -> str | None:
        if local:
            auth = event.get("headers", {}).get("authorization", "")
            return (
                (identities or {}).get(auth[7:]) if auth.startswith("Bearer ") else None
            )
        # Only Gateway's verified JWT authorizer context can establish identity.
        claims = (
            event["requestContext"]
            .get("authorizer", {})
            .get("jwt", {})
            .get("claims", {})
        )
        sub = claims.get("sub")
        if (
            not isinstance(sub, str)
            or not sub
            or claims.get("iss") != env["AUTH_ISSUER"]
            or claims.get("client_id") != env["CLIENT_ID"]
            or claims.get("token_use") != "access"
            or "openid" not in str(claims.get("scope", "")).split()
            or not str(claims.get("exp", "")).isdigit()
            or int(claims["exp"]) <= now().timestamp()
        ):
            return None
        return env["AUTH_ISSUER"] + "|" + sub

    def handle(event: Json) -> Json:
        http = event["requestContext"]["http"]
        route = (http["method"], http["path"])
        headers = {
            "content-type": "application/json",
            "cache-control": "private, no-store",
        }
        if local and event.get("headers", {}).get("origin") == origin:
            headers["access-control-allow-origin"] = origin
            headers["access-control-expose-headers"] = "Retry-After"
            headers["access-control-allow-methods"] = "GET, POST, PATCH, PUT, DELETE"
            headers["access-control-allow-headers"] = (
                "Authorization, Content-Type, Idempotency-Key, If-Match"
            )
            if http["method"] == "OPTIONS":
                return {"statusCode": 204, "headers": headers, "body": ""}
        status = 200
        body: Json
        if route == ("GET", "/v1/health"):
            body = {"status": "ok"}
        elif route == ("GET", "/v1/bootstrap"):
            body = {
                **policy,
                "serverNow": now()
                .astimezone(UTC)
                .isoformat(timespec="milliseconds")
                .replace("+00:00", "Z"),
                "capabilities": {
                    "photoWishes": media is not None,
                    "voiceNoteWishes": media is not None,
                    "doodleWishes": media is not None,
                    "anonymousThreads": threads_enabled,
                    "liveSync": feed is not None
                    or (not local and env.get("LIVE_SYNC") == "true"),
                },
            }
        else:
            try:
                if not threads_enabled and (
                    route[1] == "/v1/me/mailbox" or "/threads/" in route[1]
                ):
                    raise Problem()
                if not trees:
                    raise Problem()
                if feed and route == ("GET", "/v1/me/changes"):
                    subject = principal(event)
                    if not subject:
                        raise Problem(401, "SIGN_IN_REQUIRED")
                    query = event.get("queryStringParameters") or {}
                    fields(query, "cursor")
                    require(isinstance(query["cursor"], str))
                    hint = feed.wait(
                        hashlib.sha256(subject.encode()).hexdigest(), query["cursor"]
                    )
                    return {
                        "statusCode": 200,
                        "headers": headers,
                        "body": json.dumps(hint),
                    }
                request_headers = event.get("headers", {})
                stage_upload = re.fullmatch(r"/v1/staging/([0-9a-f]{64})", route[1])
                if media and media.s3 is None and stage_upload and route[0] == "PUT":
                    require(isinstance(event.get("body"), bytes))
                    try:
                        media.put(
                            stage_upload[1],
                            event["body"],
                            request_headers.get("content-type", ""),
                            request_headers.get("idempotency-key", ""),
                            now,
                        )
                    except Conflict as exc:
                        raise Problem(409, "VERSION_CONFLICT") from exc
                    return {"statusCode": 204, "body": "", "headers": headers}
                payload: Json = {}
                if http["method"] in ("POST", "PATCH", "PUT"):
                    raw = event.get("body") or ""
                    require(
                        not event.get("isBase64Encoded")
                        and len(raw.encode()) <= body_limit(*route)
                        and request_headers.get("content-type", "")
                        .split(";", 1)[0]
                        .strip()
                        .lower()
                        == "application/json"
                    )
                    payload = json.loads(raw)
                    require(isinstance(payload, dict))
                body = trees.dispatch(
                    *route,
                    principal(event),
                    payload,
                    event.get("queryStringParameters") or {},
                    request_headers.get("idempotency-key", ""),
                    now,
                    http.get("sourceIp", "unknown"),
                    request_headers.get("if-match", ""),
                )
                if "_binary" in body:
                    headers["content-type"] = body["_mime"]
                    headers["x-content-type-options"] = "nosniff"
                    return {
                        "statusCode": 200,
                        "isBase64Encoded": True,
                        "headers": headers,
                        "body": body["_binary"],
                    }
                if route in (
                    ("POST", "/v1/exchanges"),
                    ("POST", "/v1/trees"),
                    ("POST", "/v1/visits/wishes"),
                ):
                    status = 201
                if http["method"] == "DELETE":
                    return {"statusCode": 204, "headers": headers, "body": ""}
            except (Problem, json.JSONDecodeError, RecursionError) as exc:
                error = (
                    exc if isinstance(exc, Problem) else Problem(400, "INVALID_INPUT")
                )
                status = error.status
                body = {
                    "error": {
                        "code": error.code,
                        "requestId": uuid4().hex,
                        "retryable": False,
                    }
                }
                if error.retry:
                    headers["retry-after"] = str(error.retry)
                    body["error"].update(retryable=True, retryAfterSeconds=error.retry)
            except Exception:  # noqa: BLE001 — transport redaction boundary
                # Never serialize provider errors, event bodies or invitation material.
                status = 503
                body = {
                    "error": {
                        "code": "TEMPORARILY_UNAVAILABLE",
                        "requestId": uuid4().hex,
                        "retryable": True,
                    }
                }
        return {"statusCode": status, "headers": headers, "body": json.dumps(body)}

    return handle
