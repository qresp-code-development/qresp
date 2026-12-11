"""Claude on Amazon Bedrock behind assist.call_gemini (QRESP_AI_PROVIDER=bedrock).

No network: the SDK client is replaced by a fake. Pins the config allowlists
(US regions, `us.`/in-region Anthropic models only), the request shape, the
schema conversion, and the mapping of stop reasons and SDK errors onto the
shared ProviderError vocabulary.
"""
import json
import os
import types
import unittest
from unittest import mock

from project import ai_bedrock, assist

ENV = {"QRESP_AI_PROVIDER": "bedrock", "QRESP_AI_ENABLED": "1"}

SCHEMA = {
    "type": "object",
    "properties": {
        "links": {
            "type": "array",
            "maxItems": 5,
            "items": {
                "type": "object",
                "properties": {"from": {"type": "string"},
                               "reason": {"type": "string", "maxLength": 200}},
                "required": ["from"],
            },
        },
    },
    "required": ["links"],
}


def fake_response(text='{"links": []}', stop="end_turn"):
    return types.SimpleNamespace(
        content=[types.SimpleNamespace(type="thinking", thinking=""),
                 types.SimpleNamespace(type="text", text=text)],
        stop_reason=stop,
        usage=types.SimpleNamespace(input_tokens=100, output_tokens=20))


class EnvCase(unittest.TestCase):
    env = ENV

    def setUp(self):
        self._patch = mock.patch.dict(os.environ, self.env, clear=False)
        self._patch.start()
        for key in [k for k in os.environ if k.startswith("QRESP_GEMINI_")]:
            os.environ.pop(key)

    def tearDown(self):
        self._patch.stop()


class TestConfig(EnvCase):

    def test_bedrock_is_selected_and_ready_without_an_api_key(self):
        cfg = assist._gemini_config()
        self.assertEqual("bedrock", cfg["PROVIDER"])
        self.assertTrue(assist._gemini_ready(cfg))
        self.assertEqual(ai_bedrock.DEFAULT_MODEL, cfg["MODEL"])
        self.assertEqual([cfg["MODEL"]], cfg["MODELS"])
        self.assertEqual("us-east-2", cfg["REGION"])
        self.assertEqual("low", cfg["EFFORT"])

    def test_disabled_unless_enabled(self):
        with mock.patch.dict(os.environ, {"QRESP_AI_ENABLED": ""}):
            self.assertFalse(assist._gemini_ready(assist._gemini_config()))

    def test_old_gemini_switches_still_apply(self):
        with mock.patch.dict(os.environ, {
                "QRESP_AI_ENABLED": "", "QRESP_GEMINI_ENABLED": "1",
                "QRESP_GEMINI_MAX_REQUESTS_PER_USER_PER_DAY": "7"}):
            cfg = assist._gemini_config()
        self.assertTrue(cfg["ENABLED"])
        self.assertEqual(7, cfg["DAILY_LIMIT"])

    def test_only_us_regions_allowed_by_the_university(self):
        for region in ("us-east-1", "us-east-2", "us-west-2"):
            with mock.patch.dict(os.environ, {"QRESP_BEDROCK_REGION": region}):
                self.assertEqual(region, assist._gemini_config()["REGION"])
        for region in ("eu-west-1", "us-west-1", "ap-south-1", "x"):
            with mock.patch.dict(os.environ, {"QRESP_BEDROCK_REGION": region}):
                self.assertEqual("us-east-2", assist._gemini_config()["REGION"])

    def test_only_us_or_in_region_anthropic_models(self):
        for good in ("us.anthropic.claude-opus-5-5", "anthropic.claude-opus-5-5",
                     "us.anthropic.claude-opus-4-6-v1",
                     "us.anthropic.claude-haiku-4-5-20251001-v1:0"):
            with mock.patch.dict(os.environ, {"QRESP_BEDROCK_MODEL": good}):
                self.assertEqual(good, assist._gemini_config()["MODEL"])
        for bad in ("global.anthropic.claude-opus-5-5", "eu.anthropic.claude-opus-5-5",
                    "openai.gpt-6", "us.anthropic.claude/../x", ""):
            with mock.patch.dict(os.environ, {"QRESP_BEDROCK_MODEL": bad}):
                self.assertEqual(ai_bedrock.DEFAULT_MODEL,
                                 assist._gemini_config()["MODEL"], bad)

    def test_gemini_stays_the_default_provider(self):
        with mock.patch.dict(os.environ, {"QRESP_AI_PROVIDER": ""}):
            self.assertNotEqual("bedrock", assist._gemini_config().get("PROVIDER"))


class TestRequest(EnvCase):

    def test_schema_conversion(self):
        out = ai_bedrock.claude_schema(SCHEMA)
        self.assertFalse(out["additionalProperties"])
        items = out["properties"]["links"]["items"]
        self.assertFalse(items["additionalProperties"])
        self.assertNotIn("maxItems", out["properties"]["links"])
        self.assertNotIn("maxLength", items["properties"]["reason"])
        self.assertEqual(5, SCHEMA["properties"]["links"]["maxItems"])  # input untouched

    def test_request_shape(self):
        cfg = assist._gemini_config()
        req = ai_bedrock.build_request(cfg, {"title": "x"}, "SYSTEM", SCHEMA, 300)
        self.assertEqual(cfg["MODEL"], req["model"])
        self.assertEqual("SYSTEM", req["system"])
        self.assertEqual(300, req["max_tokens"])
        self.assertEqual({"title": "x"}, json.loads(req["messages"][0]["content"]))
        self.assertEqual("json_schema", req["output_config"]["format"]["type"])
        self.assertEqual("low", req["output_config"]["effort"])
        for absent in ("tools", "thinking", "temperature", "top_p"):
            self.assertNotIn(absent, req)

    def test_thinking_models_get_headroom(self):
        self.assertEqual(300, ai_bedrock.max_tokens_for("us.anthropic.claude-opus-4-6-v1", 300))
        self.assertEqual(300 + ai_bedrock.THINKING_HEADROOM_TOKENS,
                         ai_bedrock.max_tokens_for("us.anthropic.claude-opus-5-5", 300))


class TestCall(EnvCase):

    def call(self, response=None, error=None):
        client = mock.Mock()
        if error is not None:
            client.messages.create.side_effect = error
        else:
            client.messages.create.return_value = response
        with mock.patch.object(ai_bedrock, "_client", return_value=client):
            result = assist.call_gemini(assist._gemini_config(), {"a": 1}, "p", SCHEMA)
        return result, client

    def test_success_returns_only_the_answer_text(self):
        (answer, error), client = self.call(fake_response('{"links": []}'))
        self.assertIsNone(error)
        self.assertEqual('{"links": []}', answer)
        self.assertEqual(ai_bedrock.DEFAULT_MODEL, answer.model)
        self.assertEqual(1, client.messages.create.call_count)

    def test_never_reaches_gemini(self):
        with mock.patch.object(assist, "requests") as gemini_http:
            self.call(fake_response())
        self.assertEqual(0, gemini_http.post.call_count)

    def test_stop_reasons(self):
        for stop, kind in (("refusal", assist.ERROR_BLOCKED),
                           ("max_tokens", assist.ERROR_MAX_TOKENS)):
            (answer, error), _ = self.call(fake_response(stop=stop))
            self.assertIsNone(answer)
            self.assertEqual(kind, assist.error_kind(error), stop)
        (answer, error), _ = self.call(fake_response(text=""))
        self.assertEqual(assist.ERROR_MALFORMED, assist.error_kind(error))

    def test_unexpected_errors_never_leak_their_message(self):
        (answer, error), _ = self.call(error=RuntimeError("secret prompt text"))
        self.assertIsNone(answer)
        self.assertNotIn("secret", error)


try:
    import anthropic
    HAVE_SDK = True
except ImportError:
    HAVE_SDK = False


def sdk_error(cls, status=None):
    """An SDK exception instance without building HTTP objects (whose library
    differs between SDK releases); only the type and status matter here."""
    exc = cls.__new__(cls)
    Exception.__init__(exc, "boom")
    if status is not None:
        exc.status_code = status
    return exc


@unittest.skipUnless(HAVE_SDK, "anthropic SDK not installed")
class TestSdkErrors(TestCall):

    def test_mapping(self):
        cases = (
            (sdk_error(anthropic.APITimeoutError), assist.ERROR_TIMEOUT),
            (sdk_error(anthropic.APIConnectionError), assist.ERROR_UNAVAILABLE),
            (sdk_error(anthropic.RateLimitError, 429), assist.ERROR_RATE_LIMITED),
            (sdk_error(anthropic.InternalServerError, 500), assist.ERROR_UNAVAILABLE),
            (sdk_error(anthropic.PermissionDeniedError, 403), assist.ERROR_OTHER),
        )
        for exc, kind in cases:
            (answer, error), _ = self.call(error=exc)
            self.assertIsNone(answer)
            self.assertEqual(kind, assist.error_kind(error), type(exc).__name__)


if __name__ == "__main__":
    unittest.main()
