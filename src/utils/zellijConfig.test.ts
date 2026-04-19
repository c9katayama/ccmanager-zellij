import {describe, expect, it, vi} from 'vitest';
import {ensureZellijConfigDir} from './zellijConfig.js';

describe('ensureZellijConfigDir', () => {
	it('creates the config directory without writing a config file', async () => {
		const access = vi.fn().mockRejectedValue(new Error('missing'));
		const mkdir = vi.fn().mockResolvedValue(undefined);
		const readFile = vi.fn().mockRejectedValue(new Error('missing'));
		const unlink = vi.fn().mockResolvedValue(undefined);

		await ensureZellijConfigDir(
			{access, mkdir, readFile, unlink},
			'/tmp/custom-zellij-config',
		);

		expect(mkdir).toHaveBeenCalledWith('/tmp/custom-zellij-config', {
			recursive: true,
		});
		expect(unlink).not.toHaveBeenCalled();
	});

	it('leaves an existing config directory untouched', async () => {
		const access = vi.fn().mockResolvedValue(undefined);
		const mkdir = vi.fn().mockResolvedValue(undefined);
		const readFile = vi.fn().mockRejectedValue(new Error('missing'));
		const unlink = vi.fn().mockResolvedValue(undefined);

		await ensureZellijConfigDir(
			{access, mkdir, readFile, unlink},
			'/tmp/existing-zellij-config',
		);

		expect(mkdir).not.toHaveBeenCalled();
		expect(unlink).not.toHaveBeenCalled();
	});

	it('removes the legacy ccmanager config that hides the normal Zellij UI', async () => {
		const access = vi.fn().mockResolvedValue(undefined);
		const mkdir = vi.fn().mockResolvedValue(undefined);
		const readFile = vi
			.fn()
			.mockResolvedValue(
				'\nsimplified_ui true\ndefault_shell "bash"\npane_frames false\n',
			);
		const unlink = vi.fn().mockResolvedValue(undefined);

		await ensureZellijConfigDir(
			{access, mkdir, readFile, unlink},
			'/tmp/legacy-zellij-config',
		);

		expect(unlink).toHaveBeenCalledWith('/tmp/legacy-zellij-config/config.kdl');
	});

	it('preserves user-managed Zellij config files', async () => {
		const access = vi.fn().mockResolvedValue(undefined);
		const mkdir = vi.fn().mockResolvedValue(undefined);
		const readFile = vi
			.fn()
			.mockResolvedValue('theme "tokyo-night"\npane_frames true\n');
		const unlink = vi.fn().mockResolvedValue(undefined);

		await ensureZellijConfigDir(
			{access, mkdir, readFile, unlink},
			'/tmp/customized-zellij-config',
		);

		expect(unlink).not.toHaveBeenCalled();
	});
});
