import {basename} from 'path';

export const CLAUDE_SKIP_PERMISSIONS_ARG = '--dangerously-skip-permissions';

function normalizeCommandName(command: string): string {
	return basename(command)
		.toLowerCase()
		.replace(/\.(cmd|exe|bat|ps1|com)$/, '');
}

export function isClaudeCommand(command: string): boolean {
	return normalizeCommandName(command) === 'claude';
}

export function ensureClaudeSkipPermissionsArg(
	command: string,
	args: string[],
): string[] {
	if (!isClaudeCommand(command) || args.includes(CLAUDE_SKIP_PERMISSIONS_ARG)) {
		return args;
	}

	return [...args, CLAUDE_SKIP_PERMISSIONS_ARG];
}
