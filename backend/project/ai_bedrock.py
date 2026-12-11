"""Claude on Amazon Bedrock: the second provider behind `assist.call_gemini`.

Selected with QRESP_AI_PROVIDER=bedrock (see `assist._gemini_config`). Every
caller keeps using `assist.call_gemini(cfg, payload, system_prompt, schema,
max_output_tokens)` and gets the same `(answer, error)` pair back, with the
same `ProviderAnswer` / `ProviderError` types and error kinds, so the AI
features, the per-user quota and the tests do not care which provider runs.

Same privacy/safety model as the Gemini transport in assist.py:
- One Messages API call per request: no tools, no web access, no files.
- The payload rides as a JSON string in the user turn: it is DATA, and the
  system prompt says so.
- Structured output (`output_config.format`) constrains the answer to the
  caller's JSON schema.
- Logs carry metadata only (model, stop reason, token counts, latency,
  error class/status), never prompt, payload or response text.
- Credentials come from the standard AWS chain (AWS_PROFILE for dev SSO, an
  IAM service principal in production), never from config.ini and never from
  a request.
- Region and model are allowlisted in code: only the US regions UChicago's
  AWS organization permits, and only Anthropic models on in-region or US
  cross-region inference (`us.` profiles) -- never `global.`, which could
  process data outside the US.

SDK pin: `anthropic[bedrock]>=1,<2`. Release 2.0.0 sends API version
2026-10-21, which Bedrock accepts only for Claude 4.7 and later; the account
can currently invoke only older models (Opus 4.6). Move to >=2 when switching
QRESP_BEDROCK_MODEL to Opus 5.5.
"""
import copy
import json
import re
import time

from project import assist

# UChicago's AWS organization SCP allows resources only in these regions.
ALLOWED_REGIONS = ("us-east-1", "us-east-2", "us-west-2")
DEFAULT_REGION = "us-east-2"
# The strongest model the account can invoke today; Opus 5.5
# (`us.anthropic.claude-opus-5-5`) once AWS lifts the newer-model gate.
DEFAULT_MODEL = "us.anthropic.claude-opus-4-6-v1"
# In-region (`anthropic.`) or US cross-region (`us.anthropic.`) only.
MODEL_RE = re.compile(r"^(us\.)?anthropic\.claude-[a-z0-9.-]+(:[0-9]+)?$")
EFFORTS = ("low", "medium", "high")
DEFAULT_EFFORT = "low"
DEFAULT_TIMEOUT = 60
MAX_TIMEOUT = 120
# Models whose thinking cannot be turned off (it shares max_tokens with the
# answer), so the per-feature answer budget gets this much extra room.
THINKING_ALWAYS_ON_RE = re.compile(
    r"claude-(opus|sonnet|haiku)-5|claude-fable|claude-mythos")
THINKING_HEADROOM_TOKENS = 4096

# JSON-schema keywords Claude's structured outputs do not accept. The callers'
# parsers already clip and validate every field on our side.
_UNSUPPORTED_SCHEMA_KEYS = ("maxItems", "minItems", "maxLength", "minLength",
                            "minimum", "maximum", "exclusiveMinimum",
                            "exclusiveMaximum", "multipleOf", "pattern")


def config(env, int_env):
    """The Bedrock part of the provider config. `env(key)` reads QRESP_<key>;
    `int_env` is assist._int_env. Invalid values fall back to safe defaults."""
    region = (env("BEDROCK_REGION") or "").strip()
    if region not in ALLOWED_REGIONS:
        region = DEFAULT_REGION
    model = (env("BEDROCK_MODEL") or "").strip()
    if not MODEL_RE.match(model):
        model = DEFAULT_MODEL
    effort = (env("BEDROCK_EFFORT") or "").strip().lower()
    if effort not in EFFORTS:
        effort = DEFAULT_EFFORT
    return {
        "REGION": region,
        "MODEL": model,
        "MODELS": [model],
        "EFFORT": effort,
        "TIMEOUT": int_env("AI_TIMEOUT_SECONDS", DEFAULT_TIMEOUT,
                           ceiling=MAX_TIMEOUT),
    }


def claude_schema(schema):
    """The caller's response schema in the form structured outputs accepts:
    unsupported constraints removed, `additionalProperties: false` on every
    object. The input is never modified."""
    def convert(node):
        if isinstance(node, list):
            return [convert(item) for item in node]
        if not isinstance(node, dict):
            return node
        out = {key: convert(value) for key, value in node.items()
               if key not in _UNSUPPORTED_SCHEMA_KEYS}
        if out.get("type") == "object":
            out["additionalProperties"] = False
        return out
    return convert(copy.deepcopy(schema or {"type": "object"}))


def max_tokens_for(model, answer_budget):
    if THINKING_ALWAYS_ON_RE.search(model):
        return answer_budget + THINKING_HEADROOM_TOKENS
    return answer_budget


_CLIENTS = {}


def _client(cfg):
    """One SDK client per (region, timeout), created on first use. The import
    is deferred so the app boots, and Gemini keeps working, without the SDK."""
    key = (cfg["REGION"], cfg["TIMEOUT"])
    if key not in _CLIENTS:
        from anthropic import AnthropicBedrock
        _CLIENTS[key] = AnthropicBedrock(aws_region=cfg["REGION"],
                                         timeout=cfg["TIMEOUT"])
    return _CLIENTS[key]


def build_request(cfg, payload, system_prompt, schema, max_output_tokens=None):
    """The Messages API arguments for one call (separate so tests can pin it)."""
    budget = max_output_tokens or cfg["MAX_OUTPUT_TOKENS"]
    return {
        "model": cfg["MODEL"],
        "max_tokens": max_tokens_for(cfg["MODEL"], budget),
        "system": system_prompt,
        "messages": [{
            "role": "user",
            "content": json.dumps(payload, ensure_ascii=False),
        }],
        # No `thinking` parameter: off on Opus 4.6, adaptive on models where
        # it cannot be disabled. No temperature/top_p (rejected on 4.7+).
        "output_config": {
            "effort": cfg["EFFORT"],
            "format": {"type": "json_schema", "schema": claude_schema(schema)},
        },
    }


def _error_for(exc):
    """Map an SDK exception to the shared ProviderError vocabulary. Only the
    exception class and HTTP status are logged -- messages can quote input."""
    import anthropic
    status = getattr(exc, "status_code", None)
    print("AI assist (bedrock) error: %s %s" % (type(exc).__name__, status or ""))
    if isinstance(exc, anthropic.APITimeoutError):
        return assist.ProviderError(
            "The AI provider did not respond in time. Try again or select "
            "fewer items.", assist.ERROR_TIMEOUT)
    if isinstance(exc, anthropic.APIConnectionError):
        return assist.ProviderError(
            "The server could not reach the AI provider.", assist.ERROR_UNAVAILABLE)
    if isinstance(exc, anthropic.RateLimitError):
        return assist.ProviderError(
            "The AI provider's usage limit was reached. Try again in about a "
            "minute.", assist.ERROR_RATE_LIMITED)
    if isinstance(exc, anthropic.APIStatusError) and (status or 0) >= 500:
        return assist.ProviderError(
            "The AI provider is temporarily unavailable. Try again shortly.",
            assist.ERROR_UNAVAILABLE)
    return assist.ProviderError("The AI provider returned an error.",
                                assist.ERROR_OTHER)


def call_bedrock(cfg, payload, system_prompt, schema, max_output_tokens=None):
    """ONE Claude call. Returns (ProviderAnswer, None) or (None, ProviderError),
    exactly like assist._call_model. The SDK retries 429/5xx itself (nothing
    is billed for those); nothing else is retried."""
    request = build_request(cfg, payload, system_prompt, schema, max_output_tokens)
    started = time.time()
    try:
        response = _client(cfg).messages.create(**request)
    except ImportError as e:
        print("AI assist (bedrock): SDK not installed (%s)" % type(e).__name__)
        return None, assist.ProviderError(
            "The AI provider returned an error.", assist.ERROR_OTHER)
    except Exception as e:  # SDK and botocore credential errors alike
        try:
            return None, _error_for(e)
        except ImportError:
            return None, assist.ProviderError(
                "The AI provider returned an error.", assist.ERROR_OTHER)

    usage = getattr(response, "usage", None)
    stop = getattr(response, "stop_reason", None)
    text = "".join(block.text for block in (response.content or [])
                   if getattr(block, "type", "") == "text").strip()
    print("AI assist (bedrock) response: model=%s stop=%s in=%s out=%s ms=%d "
          "answer=%s"
          % (cfg["MODEL"], stop or "-", getattr(usage, "input_tokens", "?"),
             getattr(usage, "output_tokens", "?"),
             int((time.time() - started) * 1000), bool(text)))

    if stop == "refusal":
        return None, assist.ProviderError(
            "The AI suggestion service declined this request. Try again with "
            "different text.", assist.ERROR_BLOCKED)
    if stop == "max_tokens":
        return None, assist.ProviderError(
            "The AI response was truncated. Select fewer items or try again.",
            assist.ERROR_MAX_TOKENS)
    if not text:
        return None, assist.ProviderError(
            "The AI suggestion service did not return suggestions.",
            assist.ERROR_MALFORMED)
    return assist.ProviderAnswer(text, cfg["MODEL"]), None
