// Who Qresp's AI suggestions come from, and what happens to what is sent.
// One place for this wording so the consent boxes, help popovers and notices
// can never disagree. Backend: project/ai_bedrock.py (QRESP_AI_PROVIDER=bedrock).

export const AI_PROVIDER = "Claude";

// Where the data goes, in one sentence.
export const AI_WHERE =
  "Claude is Anthropic's AI model. Qresp reaches it through Amazon Bedrock in " +
  "the University of Chicago's own Amazon Web Services (AWS) account, so " +
  "requests are processed in the United States.";

// What happens to it there.
export const AI_PRIVACY =
  "Qresp does not save what is sent, and AWS does not store it, use it to " +
  "train AI models, or share it with Anthropic.";

// What the curator confirms by ticking a consent box.
export const AI_RESTRICTIONS =
  "I confirm this material is not confidential and not restricted by a " +
  "sponsor, data-use agreement, IRB or other limit on third-party processing.";

// Short form for small spaces (help popovers).
export const AI_NOTICE_SHORT =
  "Sent to Claude (Anthropic) through the University of Chicago's AWS account " +
  "in the US; not saved by Qresp and not used to train AI models.";

// "us.anthropic.claude-opus-4-6-v1" -> "Claude Opus 4.6". Anything else
// (an older provider's model name) is shown as it came.
export const modelLabel = (id) => {
  const match = /claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(
    String(id || "")
  );
  if (!match) return String(id || "");
  const family = match[1].charAt(0).toUpperCase() + match[1].slice(1);
  return `Claude ${family} ${match[2]}${match[3] ? `.${match[3]}` : ""}`;
};
