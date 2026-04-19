import {beforeEach, describe, expect, it, vi} from 'vitest';

vi.mock('child_process', () => ({
	execSync: vi.fn(),
}));

vi.mock('./externalApps.js', () => ({
	isExternalCommandAvailable: vi.fn(),
}));

import {execSync} from 'child_process';
import {
	checkCommandAvailability,
	getDefaultCommandType,
	shouldShowCommandSelection,
} from './commandChecker.js';
import {isExternalCommandAvailable} from './externalApps.js';

describe('commandChecker', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('includes external apps in command availability', () => {
		vi.mocked(execSync).mockImplementation(command => {
			if (command === 'which codex') {
				return '' as never;
			}

			throw new Error('missing');
		});
		vi.mocked(isExternalCommandAvailable).mockImplementation(command => {
			return command === 'codex-app' || command === 'antigravity';
		});

		const availability = checkCommandAvailability();

		expect(availability.codex).toBe(true);
		expect(availability.antigravity).toBe(true);
		expect(availability.claudeApp).toBe(false);
		expect(availability.codexApp).toBe(true);
		expect(availability.cursor).toBe(false);
		expect(availability.claude).toBe(false);
		expect(availability.available).toEqual([
			'codex',
			'antigravity',
			'codex-app',
		]);
	});

	it('prefers Antigravity over the other supported commands as the default', () => {
		expect(
			getDefaultCommandType({
				claude: true,
				codex: true,
				antigravity: true,
				claudeApp: true,
				codexApp: true,
				cursor: true,
				available: [
					'claude',
					'codex',
					'antigravity',
					'claude-app',
					'codex-app',
					'cursor',
				],
			}),
		).toBe('cursor');
	});

	it('shows the selector when more than one command exists', () => {
		expect(
			shouldShowCommandSelection({
				claude: false,
				codex: true,
				antigravity: true,
				claudeApp: false,
				codexApp: true,
				cursor: false,
				available: ['codex', 'antigravity', 'codex-app'],
			}),
		).toBe(true);
	});
});
