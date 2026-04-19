import path from 'path';
import type * as fsPromises from 'node:fs/promises';

type ZellijFs = Pick<
	typeof fsPromises,
	'access' | 'mkdir' | 'readFile' | 'unlink'
>;

const LEGACY_CCMANAGER_ZELLIJ_CONFIG = [
	'simplified_ui true',
	'default_shell "bash"',
	'pane_frames false',
].join('\n');

export async function ensureZellijConfigDir(
	fs: ZellijFs,
	configDir: string,
): Promise<void> {
	try {
		await fs.access(configDir);
	} catch {
		await fs.mkdir(configDir, {recursive: true});
	}

	const configPath = path.join(configDir, 'config.kdl');

	try {
		const config = await fs.readFile(configPath, 'utf8');

		if (config.trim() === LEGACY_CCMANAGER_ZELLIJ_CONFIG) {
			await fs.unlink(configPath);
		}
	} catch {
		// Missing config file is fine. Leave user-managed config errors to Zellij.
	}
}
