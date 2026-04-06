import {execSync} from 'child_process';
import {CommandType} from '../types/index.js';
import {isExternalCommandAvailable} from './externalApps.js';

export interface CommandAvailability {
	claude: boolean;
	codex: boolean;
	codexApp: boolean;
	cursor: boolean;
	available: CommandType[];
}

/**
 * Check if a command is available in the system PATH
 */
function isCommandAvailable(command: string): boolean {
	try {
		// Try to get the command location using 'which' on Unix or 'where' on Windows
		const checkCommand = process.platform === 'win32' ? 'where' : 'which';
		execSync(`${checkCommand} ${command}`, {
			stdio: 'ignore',
			timeout: 5000, // 5 second timeout
		});
		return true;
	} catch {
		return false;
	}
}

/**
 * Check availability of AI coding commands
 */
export function checkCommandAvailability(): CommandAvailability {
	const claude = isCommandAvailable('claude');
	const codex = isCommandAvailable('codex');
	const cursor = isExternalCommandAvailable('cursor');
	const codexApp = isExternalCommandAvailable('codex-app');

	const available: CommandType[] = [];
	if (claude) available.push('claude');
	if (codex) available.push('codex');
	if (cursor) available.push('cursor');
	if (codexApp) available.push('codex-app');

	return {
		claude,
		codex,
		codexApp,
		cursor,
		available,
	};
}

/**
 * Get the appropriate command type based on availability
 * Returns null if no commands are available
 */
export function getDefaultCommandType(
	availability: CommandAvailability,
): CommandType | null {
	if (availability.available.length === 0) {
		return null;
	}

	// Preference order: Cursor > Codex App > Codex CLI > Claude
	if (availability.cursor) return 'cursor';
	if (availability.codexApp) return 'codex-app';
	if (availability.codex) return 'codex';
	if (availability.claude) return 'claude';
	return availability.available[0] || null;
}

/**
 * Check if command selection UI should be shown
 */
export function shouldShowCommandSelection(
	availability: CommandAvailability,
): boolean {
	return availability.available.length > 1;
}
