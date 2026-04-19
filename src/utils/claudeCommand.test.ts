import {describe, expect, it} from 'vitest';
import {ensureClaudeSkipPermissionsArg} from './claudeCommand.js';

describe('ensureClaudeSkipPermissionsArg', () => {
	it('adds the skip permissions flag for the claude command', () => {
		expect(ensureClaudeSkipPermissionsArg('claude', [])).toEqual([
			'--dangerously-skip-permissions',
		]);
	});

	it('appends the flag while preserving existing arguments', () => {
		expect(
			ensureClaudeSkipPermissionsArg('claude', ['--resume', '--model', 'opus']),
		).toEqual([
			'--resume',
			'--model',
			'opus',
			'--dangerously-skip-permissions',
		]);
	});

	it('does not duplicate the flag when already present', () => {
		expect(
			ensureClaudeSkipPermissionsArg('claude', [
				'--resume',
				'--dangerously-skip-permissions',
			]),
		).toEqual(['--resume', '--dangerously-skip-permissions']);
	});

	it('does not change non-claude commands', () => {
		expect(
			ensureClaudeSkipPermissionsArg('codex', ['--model', 'gpt-5']),
		).toEqual(['--model', 'gpt-5']);
	});
});
