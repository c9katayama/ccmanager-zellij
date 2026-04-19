import {beforeEach, describe, expect, it, vi} from 'vitest';

vi.mock('child_process', () => ({
	execFileSync: vi.fn(),
	execSync: vi.fn(),
}));

import {execFileSync, execSync} from 'child_process';
import {
	getExternalAppLabel,
	isExternalCommandAvailable,
	isExternalOpenCommand,
	openWorktreeInExternalApp,
} from './externalApps.js';

describe('externalApps', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it('detects external open command types', () => {
		expect(isExternalOpenCommand('cursor')).toBe(true);
		expect(isExternalOpenCommand('antigravity')).toBe(true);
		expect(isExternalOpenCommand('claude-app')).toBe(true);
		expect(isExternalOpenCommand('codex-app')).toBe(true);
		expect(isExternalOpenCommand('codex')).toBe(false);
	});

	it('returns friendly labels', () => {
		expect(getExternalAppLabel('cursor')).toBe('Cursor');
		expect(getExternalAppLabel('antigravity')).toBe('Antigravity');
		expect(getExternalAppLabel('claude-app')).toBe('Claude App');
		expect(getExternalAppLabel('codex-app')).toBe('Codex App');
	});

	it('treats Cursor as available when the CLI exists', () => {
		vi.mocked(execSync).mockImplementation(command => {
			if (command === 'which cursor') {
				return '' as never;
			}

			throw new Error('missing');
		});

		expect(isExternalCommandAvailable('cursor')).toBe(true);
		expect(execFileSync).not.toHaveBeenCalled();
	});

	it('opens Codex App via its bundle id first', () => {
		openWorktreeInExternalApp('codex-app', '/tmp/project');

		expect(execFileSync).toHaveBeenCalledWith(
			'open',
			['-b', 'com.openai.codex', '/tmp/project'],
			{stdio: 'ignore'},
		);
	});

	it('opens Antigravity via its bundle id', () => {
		openWorktreeInExternalApp('antigravity', '/tmp/project');

		expect(execFileSync).toHaveBeenCalledWith(
			'open',
			['-b', 'com.google.antigravity', '/tmp/project'],
			{stdio: 'ignore'},
		);
	});

	it('opens Claude App via its bundle id', () => {
		openWorktreeInExternalApp('claude-app', '/tmp/project');

		expect(execFileSync).toHaveBeenCalledWith(
			'open',
			['-b', 'com.anthropic.claudefordesktop', '/tmp/project'],
			{stdio: 'ignore'},
		);
	});

	it('falls back to open -a when the primary launcher fails', () => {
		vi.mocked(execFileSync)
			.mockImplementationOnce(() => {
				throw new Error('missing cli');
			})
			.mockImplementationOnce(() => undefined as never);

		openWorktreeInExternalApp('cursor', '/tmp/project');

		expect(execFileSync).toHaveBeenNthCalledWith(
			1,
			'cursor',
			['/tmp/project'],
			{stdio: 'ignore'},
		);
		expect(execFileSync).toHaveBeenNthCalledWith(
			2,
			'open',
			['-a', 'Cursor', '/tmp/project'],
			{stdio: 'ignore'},
		);
	});
});
