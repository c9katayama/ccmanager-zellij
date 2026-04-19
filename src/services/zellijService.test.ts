import {beforeEach, describe, expect, it, vi} from 'vitest';

vi.mock('child_process', () => ({
	exec: vi.fn(),
	execSync: vi.fn(),
}));

import {exec, execSync} from 'child_process';
import {ZellijService} from './zellijService.js';

describe('ZellijService', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		process.env['ZELLIJ'] = '1';
		vi.mocked(execSync).mockImplementation(() => '' as never);
		vi.mocked(exec).mockImplementation(((
			_command: string,
			optionsOrCallback?: unknown,
			callback?: unknown,
		) => {
			const done =
				typeof optionsOrCallback === 'function'
					? optionsOrCallback
					: typeof callback === 'function'
						? callback
						: undefined;
			done?.(null, '', '');
			return {} as never;
		}) as unknown as typeof exec);
	});

	it('adds the skip permissions flag when launching claude in a Zellij tab', async () => {
		await ZellijService.createWorktreeTab(
			'/tmp/project',
			'feature/test',
			'claude',
		);

		expect(exec).toHaveBeenCalledWith(
			expect.stringContaining(
				'zellij action write-chars "claude --dangerously-skip-permissions"',
			),
			expect.any(Function),
		);
	});

	it('does not add the claude flag when launching codex in a Zellij tab', async () => {
		await ZellijService.createWorktreeTab(
			'/tmp/project',
			'feature/test',
			'codex',
		);

		expect(exec).toHaveBeenCalledWith(
			expect.stringContaining('zellij action write-chars "codex"'),
			expect.any(Function),
		);
		expect(exec).not.toHaveBeenCalledWith(
			expect.stringContaining('codex --dangerously-skip-permissions'),
			expect.any(Function),
		);
	});
});
