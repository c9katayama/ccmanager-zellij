#!/usr/bin/env node
import React from 'react';
import {render} from 'ink';
import meow from 'meow';
import {spawn} from 'child_process';
import {ZellijService} from './services/zellijService.js';
import App from './components/App.js';
import {worktreeConfigManager} from './services/worktreeConfigManager.js';

const cli = meow(
	`
	Usage
	  $ ccmanager

	Options
	  --help        Show help
	  --version     Show version
	  --no-zellij   Skip automatic Zellij launch (run in current terminal)

	Examples
	  $ ccmanager                    # Auto-launch Zellij if not inside one
	  $ ccmanager --no-zellij        # Run directly without Zellij
`,
	{
		importMeta: import.meta,
		flags: {
			noZellij: {
				type: 'boolean',
				default: false,
			},
		},
	},
);

if (!process.stdin.isTTY || !process.stdout.isTTY) {
	console.error(
		'Error: ccmanager must be run in an interactive terminal (TTY)',
	);
	process.exit(1);
}

async function ensureZellijConfig(): Promise<void> {
	const {promises: fs} = await import('fs');
	const path = await import('path');

	const configDir =
		process.env['ZELLIJ_CONFIG_DIR'] || `${process.env['HOME']}/.config/zellij`;
	const configPath = path.join(configDir, 'config.kdl');

	try {
		await fs.access(configDir);
	} catch {
		await fs.mkdir(configDir, {recursive: true});
	}

	try {
		await fs.access(configPath);
	} catch {
		await fs.writeFile(
			configPath,
			`\nsimplified_ui true\ndefault_shell "bash"\npane_frames false\n`,
		);
	}
}

async function launchInZellij(): Promise<void> {
	console.log('🚀 Starting CCManager in Zellij...');
	console.log('');
	console.log('📋 What will happen:');
	console.log('   1. A unique Zellij session will be created');
	console.log('   2. You will be placed inside the Zellij environment');
	console.log('   3. CCManager will start automatically inside Zellij');
	console.log('');
	console.log(
		"💡 If CCManager doesn't start automatically, run: ccmanager --no-zellij",
	);
	console.log('💡 Press Ctrl+P followed by D to detach from Zellij later');
	console.log('');

	await ensureZellijConfig();

	try {
		const sessionName = `ccmanager-${Date.now()}`;
		console.log(`🎯 Creating new Zellij session: ${sessionName}`);

		const {promises: fs} = await import('fs');
		const os = await import('os');
		const path = await import('path');

		const tempDir = await fs.mkdtemp(
			path.join(os.tmpdir(), 'ccmanager-zellij-'),
		);
		const layoutPath = path.join(tempDir, 'layout.kdl');
		const layoutContent = `layout {\n  tab name="CCManager" {\n    pane {\n      cwd "${process.cwd()}"\n      command "ccmanager"\n      args "--no-zellij"\n    }\n  }\n}`;

		await fs.writeFile(layoutPath, layoutContent, 'utf8');

		const zellijProcess = spawn(
			'zellij',
			['--layout', layoutPath, 'attach', '--create', sessionName],
			{
				stdio: 'inherit',
				cwd: process.cwd(),
				env: {
					...process.env,
					ZELLIJ_CONFIG_DIR:
						process.env['ZELLIJ_CONFIG_DIR'] ||
						`${process.env['HOME']}/.config/zellij`,
				},
			},
		);

		zellijProcess.on('error', error => {
			console.error('❌ Failed to start Zellij:');
			console.error(`   ${error.message}`);
			console.error('\n💡 Solutions:');
			console.error(
				'   1. Install Zellij: https://zellij.dev/documentation/installation',
			);
			console.error(
				'   2. Run with --no-zellij flag to skip Zellij integration',
			);
			console.error('   3. Use: ccmanager --no-zellij');
			process.exit(1);
		});

		zellijProcess.on('exit', code => {
			console.log('\n👋 Zellij session ended');
			if (code !== null && code !== 0) {
				console.log(`   Exit code: ${code}`);
			}
		});
	} catch (error) {
		console.error('❌ Failed to start Zellij session:', error);
		console.error('💡 Falling back to direct mode...');
		render(<App />);
	}
}

async function main(): Promise<void> {
	worktreeConfigManager.initialize();

	if (cli.flags.noZellij) {
		console.log('🖥️  Running CCManager directly (without Zellij)...');
		render(<App />);
		return;
	}

	if (ZellijService.isInsideZellij()) {
		console.log('✅ Already inside Zellij session');
		process.stdout.write('\x1B[2J\x1B[H');
		render(<App />, {
			stdout: process.stdout,
			stdin: process.stdin,
		});
		return;
	}

	if (!ZellijService.isZellijAvailable()) {
		console.log(
			'⚠️  Zellij not found. Running directly without Zellij integration.',
		);
		console.log(
			'💡 Install Zellij for the best experience: https://zellij.dev/documentation/installation\n',
		);
		render(<App />);
		return;
	}

	await launchInZellij();
}

main().catch(error => {
	console.error('❌ Unexpected error:', error);
	process.exit(1);
});
