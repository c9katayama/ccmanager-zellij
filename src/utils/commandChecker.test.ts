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

	it('includes Codex App in command availability', () => {
		vi.mocked(execSync).mockImplementation(command => {
			if (command === 'which codex') {
				return '' as never;
			}

			throw new Error('missing');
		});
		vi.mocked(isExternalCommandAvailable).mockImplementation(command => {
			return command === 'codex-app';
		});

		const availability = checkCommandAvailability();

		expect(availability.codex).toBe(true);
		expect(availability.codexApp).toBe(true);
		expect(availability.cursor).toBe(false);
		expect(availability.claude).toBe(false);
		expect(availability.available).toEqual(['codex', 'codex-app']);
	});

	it('prefers Codex App over Codex CLI as the default', () => {
		expect(
			getDefaultCommandType({
				claude: true,
				codex: true,
				codexApp: true,
				cursor: false,
				available: ['claude', 'codex', 'codex-app'],
			}),
		).toBe('codex-app');
	});

	it('shows the selector when more than one command exists', () => {
		expect(
			shouldShowCommandSelection({
				claude: false,
				codex: true,
				codexApp: true,
				cursor: false,
				available: ['codex', 'codex-app'],
			}),
		).toBe(true);
	});
});
