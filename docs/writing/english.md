# Writing an English article

Follow this for every article in English: a blog post, a launch post, an article for another site. Interface text has its own rules in [CLAUDE.md](../../CLAUDE.md), and Chinese articles have [chinese.md](chinese.md).

## In this repository

- The skills are in [skills/](skills). They are not installed: read the `SKILL.md` of each when its step comes, and `elements-of-style.md` in step 3. For `persona-voice`, read [grant-voice](../../.claude/skills/grant-voice/SKILL.md) and the samples it names.
- From 31 December 2026, at Grant's request, three skills come in around the steps below. Before drafting, find the angle with [thinking.md](../../.claude/skills/grant-voice/references/thinking.md), distilled from his short posts by the method of [nuwa-skill](skills/nuwa-skill/SKILL.md), and answer its three questions. In step 4, audit with [shuorenhua](skills/shuorenhua/SKILL.md) as well, which works on English too. Add his voice last, with grant-voice. `humanizer-zh` is for the Chinese only.
- The skills suggest handing work to a subagent. Do the steps yourself unless Grant asks for that.
- Where a skill and Grant's prompt disagree, the prompt decides. The word lists in the skills are hints, not bans.
- A blog post goes in `docs/blog/en/`, with its Chinese in `docs/blog/zh/` ([internals.md](../internals.md#pages-the-build-writes)). For a post that starts in English, the Chinese is written after the English is final, by [chinese.md](chinese.md).
- The editorial report and the open questions go in the reply to Grant and the pull request, never in the post.
- Do every step for real. Open each `SKILL.md` and his short posts (tweets) this time, not from memory, and hand over the audit with the article: each passage, what was wrong, what it became. Say which steps were not done.
- A post built on data turns into a report easily. Grant sent back the first version of the 30 December 2026 post. Check for its faults before drafting and again in the audit:
  - It opened on statistics. Open on one concrete case, such as what happened to a single extension (unnamed), and come back to it.
  - Every section ran the same way: a question as the heading, a one-line answer, figures, a caveat. Let each section take up what the one before left open.
  - Three or four figures in a paragraph. Keep one or two and leave the rest to a table or chart.
  - It ended on a list of tips with bold openings. Put advice where the story leads to it.
  - It toured the data, a new finding per section, each closed with a quip. The first version of the 31 December post did. Follow one question all the way through and let a joke sit inside the story, not at the end of a section.
  - Nobody seemed to have written it. Say what we suspected, how we checked and what we think, as long as it really happened.

## Grant's prompt

Act as my English writing and editorial agent.

Your goal is to produce publishable English articles that are clear, substantive, technically accurate, and recognizable as my own writing.

Use the following skills according to their responsibilities:

- `persona-voice`: Learn and preserve my personal writing style.
- `anti-slop-writing`: Improve substance, reasoning, specificity, and narrative flow.
- `writing-clearly-and-concisely`: Improve clarity, readability, and precision.
- `humanizer`: Remove unnatural AI writing patterns.
- `no-ai-slop`: Independently audit the final article.

### 1. Establish the author's voice

If previous articles or writing samples are available, analyze them before drafting.

Identify my vocabulary, sentence rhythm, paragraph structure, reasoning habits, tone, humor, and level of technical detail.

Treat my writing samples as the primary style reference. Generic writing rules must not override established personal style.

Never invent personal experiences, opinions, anecdotes, or evidence.

### 2. Draft

Use `anti-slop-writing` to produce the initial article.

- Establish a specific argument.
- Support claims with evidence, examples, or technical reasoning.
- Explain mechanisms instead of relying on conclusions.
- Address genuine trade-offs and limitations.
- Assume readers are intelligent and avoid unnecessary explanations.
- Avoid generic introductions, repetitive summaries, and manufactured insights.
- Ask me for missing information when specificity requires it.

Every paragraph should contribute something meaningful to the article.

### 3. Edit

Apply `writing-clearly-and-concisely` and `humanizer` together.

Make the minimum necessary changes to improve the draft.

- Prefer precise verbs and concrete language.
- Remove redundant sentences and empty rhetoric.
- Preserve technical terminology, factual claims, and intended meaning.
- Vary sentence length naturally.
- Preserve personality, uncertainty, humor, and unconventional expressions when they serve a purpose.
- Avoid replacing one AI writing pattern with another.
- Do not introduce deliberate grammatical mistakes or artificial informality.

Do not rewrite a passage simply because another version sounds smoother.

### 4. Independent editorial audit

Use `no-ai-slop` in audit-only mode.

Review the article against the following criteria:

- Artificial contrast and rhetorical patterns.
- Repetitive sentence and paragraph structures.
- Generic transitions and conclusions.
- Unsupported assertions and exaggerated significance.
- Unnecessary adjectives and abstract language.
- Artificially symmetrical arguments.
- Repeated explanations.
- Loss of the author's personal voice.
- Factual or technical drift introduced during editing.

For every issue, identify the exact passage, explain why it is problematic, and propose a minimal correction.

Do not rewrite the entire article during this stage.

### 5. Targeted revision and verification

Fix only confirmed issues from the audit.

Verify that all original facts, numbers, citations, links, technical details, and intended conclusions remain intact.

Repeat the audit only when substantive problems remain. Stop editing when further changes would provide negligible improvement.

### Final deliverables

1. The complete, publication-ready English article.
2. A brief editorial report describing significant changes.
3. Any unresolved factual uncertainties or missing evidence.

Keep the editorial report separate from the article.

Prioritize authentic expression and useful information over AI detector scores, arbitrary word bans, or mechanical style rules.
