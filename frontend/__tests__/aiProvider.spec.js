import {
  AI_NOTICE_SHORT,
  AI_PRIVACY,
  AI_PROVIDER,
  AI_RESTRICTIONS,
  AI_WHERE,
  modelLabel,
} from "../Utils/aiProvider";

describe("aiProvider", () => {
  it("names Claude and says where requests go", () => {
    expect(AI_PROVIDER).toBe("Claude");
    expect(AI_WHERE).toMatch(/Anthropic/);
    expect(AI_WHERE).toMatch(/University of Chicago/);
    expect(AI_WHERE).toMatch(/United States/);
    expect(AI_NOTICE_SHORT).toMatch(/Claude/);
  });

  it("says what happens to the data and what the curator confirms", () => {
    expect(AI_PRIVACY).toMatch(/does not save/);
    expect(AI_PRIVACY).toMatch(/train/);
    expect(AI_RESTRICTIONS).toMatch(/sponsor/);
    expect(AI_RESTRICTIONS).toMatch(/IRB/);
  });

  it("turns Bedrock model ids into readable names", () => {
    expect(modelLabel("us.anthropic.claude-opus-4-6-v1")).toBe("Claude Opus 4.6");
    expect(modelLabel("us.anthropic.claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(modelLabel("anthropic.claude-opus-5")).toBe("Claude Opus 5");
    expect(modelLabel("us.anthropic.claude-haiku-4-5-20251001-v1:0")).toBe("Claude Haiku 4.5");
    expect(modelLabel("us.anthropic.claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
  });

  it("leaves other model names alone", () => {
    expect(modelLabel("gemini-3.8-flash")).toBe("gemini-3.8-flash");
    expect(modelLabel("")).toBe("");
    expect(modelLabel(undefined)).toBe("");
  });
});
