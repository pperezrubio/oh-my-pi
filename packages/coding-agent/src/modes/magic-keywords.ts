import { prompt } from "@oh-my-pi/pi-utils";
import chillaxNotice from "../prompts/system/chillax-notice.md" with { type: "text" };
import jevifyNotice from "../prompts/system/jevify-notice.md" with { type: "text" };
import orchestrateNotice from "../prompts/system/orchestrate-notice.md" with { type: "text" };
import ultrathinkNotice from "../prompts/system/ultrathink-notice.md" with { type: "text" };
import workflowNotice from "../prompts/system/workflow-notice.md" with { type: "text" };

/**
 * Magic keywords: standalone lowercase prose words in a user prompt that
 * append a hidden, user-attributed notice for that turn and glow in the TUI.
 *
 * This table is the source of truth for the built-in keywords. Every downstream
 * surface derives from it: the `magicKeywords.<id>` settings (`modes/settings.ts`),
 * the notice injection and `<id>-notice` message types (agent-session,
 * queued-messages), and the composer/bubble gradients
 * (`src/ui/composer/magic-keywords.ts`). Adding a keyword means one row here plus
 * its notice template under `prompts/system/`.
 *
 * Extensions may add glow-only keywords at runtime with `addMagicKeywords`: they
 * paint like built-ins and shield their spelling, but carry no notice and no
 * settings row.
 */

/** Session facts a keyword notice may render against. */
export interface MagicKeywordContext {
	/** Enabled tool names for the turn. */
	tools: readonly string[];
	/** Whether the `scout` agent can be dispatched. */
	scoutAvailable: boolean;
	/** `eval.tools.enabled`: whether `@tool`-defined kernel tools exist. */
	evalTools: boolean;
	/** `eval.py`: whether the Python eval backend is enabled. */
	py: boolean;
	/** `eval.js`: whether the JS eval backend is enabled. */
	js: boolean;
	/** `eval.workpool.freshAgents`: whether workpools spawn a new agent per item instead of reusing workers. */
	freshAgents: boolean;
	/** `task.perCallModel` admits `model` on eval `agent()`/`workpool()` (`eval` or `on`). */
	perCallModel: boolean;
}

/** One magic keyword: trigger word, gradient, settings copy, and the notice it injects. */
export interface MagicKeyword {
	/** Settings key suffix (`magicKeywords.<id>`) and notice message type prefix (`<id>-notice`). */
	id: string;
	/** Exact lowercase trigger, matched only as standalone prose. */
	word: string;
	/** Editor/bubble gradient as an HSL hue sweep `[from, to]` in degrees; `to` may exceed 360 to wrap. */
	hue: readonly [number, number];
	/** HSL lightness sweep `[from, to]` in percent painted alongside `hue`; omitted keeps the default lightness. */
	lightness?: readonly [number, number];
	/** Settings panel label. */
	label: string;
	/** Settings panel description. */
	description: string;
	/** Tools that must all be enabled for the notice to apply; the notice is skipped otherwise. */
	requires: readonly string[];
	/** Render the hidden notice queued ahead of the user message. */
	notice: (context: MagicKeywordContext) => string;
}

/** Hidden notice for "ultrathink": careful multi-step reasoning. */
export const ULTRATHINK_NOTICE: string = ultrathinkNotice.trim();

/** Hidden notice for "chillax": brief reasoning, direct path. */
export const CHILLAX_NOTICE: string = chillaxNotice.trim();

/** Hidden notice for "jevify": bulk classification through the eval kernel's `judge()`. */
export const JEVIFY_NOTICE: string = jevifyNotice.trim();

/** Hidden notice for "orchestrate", naming only the tools the session actually exposes. */
export function renderOrchestrateNotice({ tools }: Pick<MagicKeywordContext, "tools">): string {
	return prompt.render(orchestrateNotice, { tools }).trim();
}

/** Hidden notice for "workflowz", shaped by the active task/eval capabilities. */
export function renderWorkflowNotice({
	scoutAvailable,
	evalTools,
	py,
	js,
	freshAgents,
	perCallModel,
}: Pick<MagicKeywordContext, "scoutAvailable" | "evalTools" | "py" | "js" | "freshAgents" | "perCallModel">): string {
	return prompt.render(workflowNotice, { scoutAvailable, evalTools, py, js, freshAgents, perCallModel }).trim();
}

export const MAGIC_KEYWORDS = [
	{
		id: "ultrathink",
		word: "ultrathink",
		hue: [0, 330],
		label: "Ultrathink Keyword",
		description: "Let standalone ultrathink request maximum automatic thinking and append its hidden notice",
		requires: [],
		notice: () => ULTRATHINK_NOTICE,
	},
	{
		id: "chillax",
		word: "chillax",
		// Cyan darkening into deep blue.
		hue: [180, 235],
		lightness: [62, 45],
		label: "Chillax Keyword",
		description:
			"Let standalone chillax drop thinking to the model's lowest effort (models with per-message effort, even mid-turn) and append its hidden notice",
		requires: [],
		notice: () => CHILLAX_NOTICE,
	},
	{
		id: "orchestrate",
		word: "orchestrate",
		hue: [150, 280],
		label: "Orchestrate Keyword",
		description: "Let standalone orchestrate append its hidden multi-agent orchestration notice",
		// The contract is entirely about `task` subagent dispatch.
		requires: ["task"],
		notice: renderOrchestrateNotice,
	},
	{
		id: "workflow",
		word: "workflowz",
		hue: [30, 150],
		label: "Workflow Keyword",
		description: "Let standalone workflowz append its hidden eval workflow notice",
		requires: ["task", "eval"],
		notice: renderWorkflowNotice,
	},
	{
		id: "jevify",
		word: "jevify",
		hue: [300, 420],
		label: "Jevify Keyword",
		description: "Let standalone jevify append its hidden bulk-judge classification notice",
		// The contract is entirely about the eval kernel's `judge()` helper.
		requires: ["eval"],
		notice: () => JEVIFY_NOTICE,
	},
] as const satisfies readonly MagicKeyword[];

/** Settings key suffix of a registered keyword. */
export type MagicKeywordId = (typeof MAGIC_KEYWORDS)[number]["id"];

/** Keywords extensions added at runtime; they glow and shield spelling but carry no notice. */
const EXTENSION_MAGIC_KEYWORDS: MagicKeyword[] = [];

/** `word`'s `ext-<slug>` id, numbered when an earlier keyword took that id. */
function extensionKeywordId(word: string): string {
	const slug =
		word
			.toLowerCase()
			.replace(/[^\p{L}\p{N}]+/gu, "-")
			.replace(/^-+|-+$/g, "") || "keyword";
	let id = `ext-${slug}`;
	for (let n = 2; allMagicKeywords().some(keyword => keyword.id === id); n++) id = `ext-${slug}-${n}`;
	return id;
}

/**
 * Register glow-only keywords at runtime (the additive hook extensions use; built-ins stay in
 * `MAGIC_KEYWORDS`). A word already registered is skipped. Added keywords paint in the composer
 * and user bubble and are shielded from spelling autocorrect, but inject no notice and have no
 * `magicKeywords.<id>` settings row.
 */
export function addMagicKeywords(
	words: readonly { word: string; hue: readonly [number, number]; lightness?: readonly [number, number] }[],
): void {
	for (const { word, hue, lightness } of words) {
		if (!word || allMagicKeywords().some(keyword => keyword.word === word)) continue;
		EXTENSION_MAGIC_KEYWORDS.push({
			id: extensionKeywordId(word),
			word,
			hue,
			...(lightness ? { lightness } : {}),
			label: "",
			description: "",
			requires: [],
			notice: () => "",
		});
	}
}

/** Every keyword that can glow: the built-in table plus the runtime extension additions. */
export function allMagicKeywords(): readonly MagicKeyword[] {
	return [...MAGIC_KEYWORDS, ...EXTENSION_MAGIC_KEYWORDS];
}

/** Hidden custom-message type carrying a keyword's notice. */
export type MagicKeywordNoticeType = `${MagicKeywordId}-notice`;
