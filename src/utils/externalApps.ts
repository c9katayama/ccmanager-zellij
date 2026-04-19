import {execFileSync, execSync} from 'child_process';
import {CommandType} from '../types/index.js';

export type ExternalOpenCommandType = Extract<
	CommandType,
	'cursor' | 'antigravity' | 'claude-app' | 'codex-app'
>;

interface ExternalAppDefinition {
	appName: string;
	bundleId?: string;
	cliCommand?: string;
	label: string;
}

const EXTERNAL_APPS: Record<ExternalOpenCommandType, ExternalAppDefinition> = {
	cursor: {
		appName: 'Cursor',
		cliCommand: 'cursor',
		label: 'Cursor',
	},
	antigravity: {
		appName: 'Antigravity',
		bundleId: 'com.google.antigravity',
		label: 'Antigravity',
	},
	'claude-app': {
		appName: 'Claude',
		bundleId: 'com.anthropic.claudefordesktop',
		label: 'Claude App',
	},
	'codex-app': {
		appName: 'Codex',
		bundleId: 'com.openai.codex',
		label: 'Codex App',
	},
};

function isCommandAvailable(command: string): boolean {
	try {
		const checkCommand = process.platform === 'win32' ? 'where' : 'which';
		execSync(`${checkCommand} ${command}`, {
			stdio: 'ignore',
			timeout: 5000,
		});
		return true;
	} catch {
		return false;
	}
}

function isMacOSAppAvailable(appName: string): boolean {
	if (process.platform !== 'darwin') {
		return false;
	}

	try {
		execFileSync('open', ['-Ra', appName], {stdio: 'ignore'});
		return true;
	} catch {
		return false;
	}
}

export function isExternalOpenCommand(
	commandType: CommandType,
): commandType is ExternalOpenCommandType {
	return (
		commandType === 'cursor' ||
		commandType === 'antigravity' ||
		commandType === 'claude-app' ||
		commandType === 'codex-app'
	);
}

export function isExternalCommandAvailable(
	commandType: ExternalOpenCommandType,
): boolean {
	const app = EXTERNAL_APPS[commandType];

	if (app.cliCommand && isCommandAvailable(app.cliCommand)) {
		return true;
	}

	return isMacOSAppAvailable(app.appName);
}

export function getExternalAppLabel(
	commandType: ExternalOpenCommandType,
): string {
	return EXTERNAL_APPS[commandType].label;
}

export function openWorktreeInExternalApp(
	commandType: ExternalOpenCommandType,
	worktreePath: string,
): void {
	const app = EXTERNAL_APPS[commandType];

	if (app.cliCommand) {
		try {
			execFileSync(app.cliCommand, [worktreePath], {stdio: 'ignore'});
			return;
		} catch {
			// Fall back to opening the desktop app directly.
		}
	}

	if (process.platform !== 'darwin') {
		throw new Error(`${app.label} launch fallback is only supported on macOS`);
	}

	try {
		if (app.bundleId) {
			execFileSync('open', ['-b', app.bundleId, worktreePath], {
				stdio: 'ignore',
			});
			return;
		}
	} catch {
		// Fall back to app-name based launch when bundle launch fails.
	}

	execFileSync('open', ['-a', app.appName, worktreePath], {stdio: 'ignore'});
}
