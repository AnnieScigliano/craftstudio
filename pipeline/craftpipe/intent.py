"""Load an edit intent: expand ${vars}, resolve repo-relative paths, validate against the schema.

Validation uses `jsonschema` when it is installed; otherwise a small built-in check covers the
required keys and block/overlay shapes (enough to catch typos before any engine runs).
"""
import json
import os
import re

from .engines import REPO, PIPELINE

SCHEMA = os.path.join(PIPELINE, "schema", "edit-intent.schema.json")
VAR = re.compile(r"\$\{([A-Za-z0-9_]+)\}")


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def _expand(obj, env):
    if isinstance(obj, str):
        for _ in range(5):
            new = VAR.sub(lambda m: env.get(m.group(1), m.group(0)), obj)
            if new == obj:
                break
            obj = new
        return obj
    if isinstance(obj, list):
        return [_expand(x, env) for x in obj]
    if isinstance(obj, dict):
        return {k: (_expand(v, env) if not k.startswith("$") else v) for k, v in obj.items()}
    return obj


def repo_path(p):
    return p if os.path.isabs(p) else os.path.join(REPO, p)


def validate(intent):
    try:
        import jsonschema  # optional
        jsonschema.validate(intent, load_json(SCHEMA))
        return "jsonschema"
    except ImportError:
        pass
    errs = []
    for k in ("intent_version", "frame", "blocks"):
        if k not in intent:
            errs.append(f"missing {k}")
    ids = set()
    for b in intent.get("blocks", []):
        if b.get("id") in ids:
            errs.append(f"duplicate block {b.get('id')}")
        ids.add(b.get("id"))
        if ("silence" in b) == ("ranges" in b):
            errs.append(f"block {b.get('id')}: exactly one of silence / ranges")
        if "ranges" in b and b.get("source") not in intent.get("sources", {}):
            errs.append(f"block {b.get('id')}: unknown source {b.get('source')}")
        for a, z in b.get("ranges", []):
            if z <= a:
                errs.append(f"block {b['id']}: empty range {a}-{z}")
        if not b.get("shots"):
            errs.append(f"block {b.get('id')}: no shots")
    known = {"titlebox", "tag", "label", "lowerthird", "oliva_card", "title", "callout_pill"}
    for o in intent.get("overlays", []):
        if o.get("type") not in known:
            errs.append(f"overlay {o.get('id')}: unknown type {o.get('type')}")
        if "on_visual" not in o and "from" not in o:
            errs.append(f"overlay {o.get('id')}: needs from/to or on_visual")
    if errs:
        raise SystemExit("intent invalid:\n  " + "\n  ".join(errs))
    return "builtin"


def load(path):
    raw = load_json(path)
    env = dict(os.environ)
    env.update({k: str(v) for k, v in raw.get("vars", {}).items()})
    # vars may reference each other
    env.update({k: _expand(str(v), env) for k, v in raw.get("vars", {}).items()})
    # Environment variables named like a var (cc, raw, work) override the intent defaults.
    env.update({k: os.environ[k] for k in raw.get("vars", {}) if k in os.environ})
    intent = _expand(raw, env)
    validator = validate(intent)
    intent["_path"] = os.path.abspath(path)
    intent["_validator"] = validator
    return intent
