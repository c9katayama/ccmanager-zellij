import {spawn} from 'node-pty';
import type {IPty} from 'node-pty';
import {
	Session,
	SessionManager as ISessionManager,
	SessionState,
	CommandType,
} from '../types/index.js';
import {EventEmitter} from 'events';
import pkg from '@xterm/headless';
import {exec} from 'child_process';
import {configurationManager} from './configurationManager.js';
import {WorktreeService} from './worktreeService.js';
import {ZellijService} from './zellijService.js';
import {createStateDetector} from './stateDetector.js';
import {ensureClaudeSkipPermissionsArg} from '../utils/claudeCommand.js';
const {Terminal} = pkg;
type TerminalType = InstanceType<typeof Terminal>;

export class SessionManager extends EventEmitter implements ISessionManager {
	sessions: Map<string, Session>;
	private waitingWithBottomBorder: Map<string, boolean> = new Map();
	private busyTimers: Map<string, NodeJS.Timeout> = new Map();
	private zellijStatusTimer?: NodeJS.Timeout;

	private spawn(command: string, args: string[], worktreePath: string): IPty {
		const spawnOptions = {
			name: 'xterm-color',
			cols: process.stdout.columns || 80,
			rows: process.stdout.rows || 24,
			cwd: worktreePath,
			env: process.env,
		};

		return spawn(command, args, spawnOptions);
	}

	detectTerminalState(session: Session): SessionState {
		// Create a detector based on the session's detection strategy
		const strategy = session.detectionStrategy || 'claude';
		const detector = createStateDetector(strategy);
		return session.terminal ? detector.detectState(session.terminal) : 'idle';
	}

	constructor() {
		super();
		this.sessions = new Map();

		// Start Zellij status monitoring if we're inside Zellij
		if (ZellijService.isInsideZellij()) {
			this.startZellijStatusMonitoring();
		}
	}

	createSession(worktreePath: string): Session;
	createSession(
		worktreePath: string,
		commandType: CommandType,
		isZellijSession?: boolean,
	): Session;
	createSession(
		worktreePath: string,
		commandType?: CommandType,
		isZellijSession?: boolean,
	): Session {
		// Check if session already exists
		const existing = this.sessions.get(worktreePath);
		if (existing) {
			return existing;
		}

		const id = `session-${Date.now()}-${Math.random()
			.toString(36)
			.substr(2, 9)}`;

		// Get command configuration - prefer commandType if provided, otherwise use presets
		let command: string;
		let args: string[];
		let commandConfig: any;
		let defaultPreset: any;

		if (commandType) {
			// Legacy mode - use commandType for backwards compatibility
			if (commandType === 'codex') {
				command = 'codex';
				args = process.env['CCMANAGER_CODEX_ARGS']
					? process.env['CCMANAGER_CODEX_ARGS'].split(' ')
					: [];
			} else if (commandType === 'cursor') {
				command = 'cursor';
				args = [];
			} else {
				command = 'claude';
				args = process.env['CCMANAGER_CLAUDE_ARGS']
					? process.env['CCMANAGER_CLAUDE_ARGS'].split(' ')
					: [];
			}
			commandConfig = {command, args};
			defaultPreset = {id: 'legacy', name: commandType, command, args};
		} else {
			// Backward-compatible default command config derived from the default preset
			commandConfig = configurationManager.getCommandConfig();
			defaultPreset = configurationManager.getDefaultPreset();
			command = commandConfig.command;
			args = commandConfig.args || [];
		}

		args = ensureClaudeSkipPermissionsArg(command, args);

		let ptyProcess: IPty | null;
		let terminal: TerminalType | null;

		if (isZellijSession) {
			// For Zellij sessions, no actual PTY process needed
			ptyProcess = null;
			terminal = null;
		} else {
			// Normal session with actual PTY process - try with fallback support
			try {
				ptyProcess = this.spawn(command, args, worktreePath);
			} catch (error) {
				// If primary command fails and we have fallback args, try them
				if (commandConfig.fallbackArgs && !commandType) {
					try {
						ptyProcess = this.spawn(
							command,
							ensureClaudeSkipPermissionsArg(
								command,
								commandConfig.fallbackArgs,
							),
							worktreePath,
						);
					} catch (_fallbackError) {
						// Both attempts failed, throw the original error
						throw error;
					}
				} else {
					// No fallback args, throw the error
					throw error;
				}
			}

			// Create virtual terminal for state detection
			terminal = new Terminal({
				cols: process.stdout.columns || 80,
				rows: process.stdout.rows || 24,
				allowProposedApi: true,
			});
		}

		const session: Session = {
			id,
			worktreePath,
			process: ptyProcess,
			state: isZellijSession ? 'idle' : 'busy',
			output: [],
			outputHistory: [],
			lastActivity: new Date(),
			isActive: false,
			terminal,
			commandType: commandType || 'claude',
			isZellijSession: isZellijSession || false,
			isPrimaryCommand: true,
			commandConfig,
			presetId: defaultPreset.id,
			presetName: defaultPreset.name,
			detectionStrategy: defaultPreset.detectionStrategy || 'claude',
		};

		// Set up persistent background data handler for state detection
		this.setupBackgroundHandler(session);

		this.sessions.set(worktreePath, session);

		this.emit('sessionCreated', session);

		return session;
	}

	createSessionWithPreset(worktreePath: string, presetId?: string): Session {
		// Check if session already exists
		const existing = this.sessions.get(worktreePath);
		if (existing) {
			return existing;
		}

		const id = `session-${Date.now()}-${Math.random()
			.toString(36)
			.substr(2, 9)}`;

		// Get preset configuration
		let preset = presetId ? configurationManager.getPresetById(presetId) : null;
		if (!preset) {
			preset = configurationManager.getDefaultPreset();
		}

		const command = preset.command;
		const args = ensureClaudeSkipPermissionsArg(command, preset.args || []);
		const commandConfig = {
			command: preset.command,
			args: preset.args,
			fallbackArgs: ensureClaudeSkipPermissionsArg(
				preset.command,
				preset.fallbackArgs || [],
			),
		};

		// Try to spawn the process
		let ptyProcess: IPty;
		let isPrimaryCommand = true;

		try {
			ptyProcess = this.spawn(command, args, worktreePath);
		} catch (error) {
			// If primary command fails and we have fallback args, try them
			if (preset.fallbackArgs) {
				try {
					ptyProcess = this.spawn(
						command,
						ensureClaudeSkipPermissionsArg(command, preset.fallbackArgs),
						worktreePath,
					);
					isPrimaryCommand = false;
				} catch (_fallbackError) {
					// Both attempts failed, throw the original error
					throw error;
				}
			} else {
				// No fallback args, throw the error
				throw error;
			}
		}

		// Create virtual terminal for state detection
		const terminal = new Terminal({
			cols: process.stdout.columns || 80,
			rows: process.stdout.rows || 24,
			allowProposedApi: true,
		});

		const session: Session = {
			id,
			worktreePath,
			process: ptyProcess,
			state: 'busy', // Session starts as busy when created
			output: [],
			outputHistory: [],
			lastActivity: new Date(),
			isActive: false,
			terminal,
			commandType: 'claude',
			isPrimaryCommand,
			commandConfig,
			presetId: preset.id,
			presetName: preset.name,
			detectionStrategy: preset.detectionStrategy || 'claude',
		};

		// Set up persistent background data handler for state detection
		this.setupBackgroundHandler(session);

		this.sessions.set(worktreePath, session);

		this.emit('sessionCreated', session);

		return session;
	}

	private setupDataHandler(session: Session): void {
		// This handler always runs for all data
		session.process?.onData((data: string) => {
			// Write data to virtual terminal
			session.terminal?.write(data);

			// Store in output history as Buffer
			const buffer = Buffer.from(data, 'utf8');
			session.outputHistory.push(buffer);

			// Limit memory usage - keep max 10MB of output history
			const MAX_HISTORY_SIZE = 10 * 1024 * 1024; // 10MB
			let totalSize = session.outputHistory.reduce(
				(sum, buf) => sum + buf.length,
				0,
			);
			while (totalSize > MAX_HISTORY_SIZE && session.outputHistory.length > 0) {
				const removed = session.outputHistory.shift();
				if (removed) {
					totalSize -= removed.length;
				}
			}

			session.lastActivity = new Date();

			// Only emit data events when session is active
			if (session.isActive) {
				this.emit('sessionData', session, data);
			}
		});
	}

	private setupExitHandler(session: Session): void {
		session.process?.onExit(async (e: {exitCode: number; signal?: number}) => {
			// Check if we should attempt fallback
			if (e.exitCode === 1 && !e.signal && session.isPrimaryCommand) {
				try {
					// Spawn fallback process
					const fallbackProcess = await this.spawn(
						session.commandConfig?.command || 'claude',
						ensureClaudeSkipPermissionsArg(
							session.commandConfig?.command || 'claude',
							session.commandConfig?.fallbackArgs || [],
						),
						session.worktreePath,
					);

					// Replace the process
					session.process = fallbackProcess;
					session.isPrimaryCommand = false;

					// Setup handlers for the new process (data and exit only)
					this.setupDataHandler(session);
					this.setupExitHandler(session);

					// Emit event to notify process replacement
					this.emit('sessionProcessReplaced', session);
				} catch (_error) {
					// Fallback failed, proceed with cleanup
					this.cleanupSession(session);
				}
			} else {
				// No fallback needed or possible, cleanup
				this.cleanupSession(session);
			}
		});
	}

	private setupBackgroundHandler(session: Session): void {
		if (session.isZellijSession) {
			return;
		}

		// Setup data handler
		this.setupDataHandler(session);

		// Set up interval-based state detection
		session.stateCheckInterval = setInterval(() => {
			const oldState = session.state;
			const newState = this.detectTerminalState(session);

			if (newState !== oldState) {
				session.state = newState;
				this.executeStatusHook(oldState, newState, session);
				this.emit('sessionStateChanged', session);
			}
		}, 100); // Check every 100ms

		// Setup exit handler
		this.setupExitHandler(session);
	}

	private cleanupSession(session: Session): void {
		// Clear the state check interval
		if (session.stateCheckInterval) {
			clearInterval(session.stateCheckInterval);
		}
		// Update state to idle before destroying
		session.state = 'idle';
		this.emit('sessionStateChanged', session);
		this.destroySession(session.worktreePath);
		this.emit('sessionExit', session);
	}

	getSession(worktreePath: string): Session | undefined {
		return this.sessions.get(worktreePath);
	}

	setSessionActive(worktreePath: string, active: boolean): void {
		const session = this.sessions.get(worktreePath);
		if (session) {
			session.isActive = active;

			// If becoming active, emit a restore event with the output history
			if (active && session.outputHistory.length > 0) {
				this.emit('sessionRestore', session);
			}
		}
	}

	destroySession(worktreePath: string): void {
		const session = this.sessions.get(worktreePath);
		if (session) {
			// Clear the state check interval
			if (session.stateCheckInterval) {
				clearInterval(session.stateCheckInterval);
			}
			try {
				session.process?.kill();
			} catch (_error) {
				// Process might already be dead
			}
			// Clean up any pending timer
			const timer = this.busyTimers.get(worktreePath);
			if (timer) {
				clearTimeout(timer);
				this.busyTimers.delete(worktreePath);
			}
			this.sessions.delete(worktreePath);
			this.waitingWithBottomBorder.delete(session.id);
			this.emit('sessionDestroyed', session);
		}
	}

	getAllSessions(): Session[] {
		return Array.from(this.sessions.values());
	}

	private executeStatusHook(
		oldState: SessionState,
		newState: SessionState,
		session: Session,
	): void {
		const statusHooks = configurationManager.getStatusHooks();
		const hook = statusHooks[newState];

		if (hook && hook.enabled && hook.command) {
			// Get branch information
			const worktreeService = new WorktreeService();
			const worktrees = worktreeService.getWorktrees();
			const worktree = worktrees.find(wt => wt.path === session.worktreePath);
			const branch = worktree?.branch || 'unknown';

			// Execute the hook command in the session's worktree directory
			exec(
				hook.command,
				{
					cwd: session.worktreePath,
					env: {
						...process.env,
						CCMANAGER_OLD_STATE: oldState,
						CCMANAGER_NEW_STATE: newState,
						CCMANAGER_WORKTREE: session.worktreePath,
						CCMANAGER_WORKTREE_BRANCH: branch,
						CCMANAGER_SESSION_ID: session.id,
					},
				},
				(error, _stdout, stderr) => {
					if (error) {
						console.error(
							`Failed to execute ${newState} hook: ${error.message}`,
						);
					}
					if (stderr) {
						console.error(`Hook stderr: ${stderr}`);
					}
				},
			);
		}
	}

	/**
	 * Start monitoring Zellij session statuses
	 */
	private startZellijStatusMonitoring(): void {
		const updateZellijSessionStates = async () => {
			const zellijSessions = Array.from(this.sessions.values()).filter(
				s => s.isZellijSession,
			);

			for (const session of zellijSessions) {
				try {
					const paneName = ZellijService.getBranchNameFromPath(
						session.worktreePath,
					);
					const isActive = await ZellijService.isPaneActive(
						paneName,
						(session.commandType === 'cursor'
							? 'claude'
							: session.commandType) as 'claude' | 'codex',
					);

					// More nuanced state detection
					let newState: SessionState;
					if (isActive) {
						// If active, it could be busy processing or waiting for input
						// For Zellij sessions, we'll use a simpler busy/idle model
						newState = 'busy';
					} else {
						// Check if process exists but is idle
						const processExists = await ZellijService.isProcessRunning(
							(session.commandType === 'cursor'
								? 'claude'
								: session.commandType) as 'claude' | 'codex',
						);
						newState = processExists ? 'idle' : 'idle'; // Process ended
					}

					if (session.state !== newState) {
						const oldState = session.state;
						session.state = newState;
						session.lastActivity = new Date();

						// Execute status hooks
						this.executeStatusHook(oldState, newState, session);

						// Emit state change event
						this.emit('sessionStateChanged', session);
					}
				} catch (error) {
					console.error('Error checking Zellij pane status:', error);
				}
			}
		};

		// Check every 2 seconds
		this.zellijStatusTimer = setInterval(updateZellijSessionStates, 2000);

		// Initial check
		updateZellijSessionStates();
	}

	/**
	 * Stop monitoring Zellij session statuses
	 */
	private stopZellijStatusMonitoring(): void {
		if (this.zellijStatusTimer) {
			clearInterval(this.zellijStatusTimer);
			this.zellijStatusTimer = undefined;
		}
	}

	/**
	 * Discover and restore existing sessions from Zellij panes
	 */
	async discoverExistingSessions(): Promise<Session[]> {
		if (!ZellijService.isInsideZellij()) {
			return [];
		}

		const discoveredSessions: Session[] = [];

		try {
			const existingPanes = await ZellijService.getExistingPanes();

			for (const pane of existingPanes) {
				// Skip if we already have a session for this worktree
				if (this.sessions.has(pane.cwd)) {
					continue;
				}

				// Create a new Zellij session for the existing pane
				const session = this.createSession(
					pane.cwd,
					pane.commandType || 'claude',
					true, // isZellijSession
				);

				// Set additional metadata from the discovered pane
				session.id = `zellij-${pane.id}`;
				session.lastActivity = new Date(); // Mark as recently active

				discoveredSessions.push(session);

				console.log(
					`✅ Discovered existing ${pane.commandType} session in: ${pane.cwd}`,
				);
			}

			// Start monitoring if we discovered any sessions
			if (discoveredSessions.length > 0 && !this.zellijStatusTimer) {
				this.startZellijStatusMonitoring();
			}
		} catch (error) {
			console.error('Error discovering existing sessions:', error);
		}

		return discoveredSessions;
	}

	/**
	 * Restore a specific session for a worktree if it exists in Zellij
	 */
	async restoreSessionForWorktree(
		worktreePath: string,
	): Promise<Session | null> {
		if (!ZellijService.isInsideZellij()) {
			return null;
		}

		// Check if session already exists
		if (this.sessions.has(worktreePath)) {
			return this.sessions.get(worktreePath) || null;
		}

		try {
			const paneInfo = await ZellijService.hasPaneForWorktree(worktreePath);

			if (paneInfo.exists && paneInfo.pane) {
				// Create a Zellij session for the existing pane
				const session = this.createSession(
					worktreePath,
					paneInfo.pane.commandType || 'claude',
					true, // isZellijSession
				);

				// Set metadata from the discovered pane
				session.id = `zellij-${paneInfo.pane.id}`;
				session.lastActivity = new Date();

				console.log(
					`✅ Restored ${paneInfo.pane.commandType} session for: ${worktreePath}`,
				);

				// Start monitoring if not already started
				if (!this.zellijStatusTimer) {
					this.startZellijStatusMonitoring();
				}

				return session;
			}
		} catch (error) {
			console.error(`Error restoring session for ${worktreePath}:`, error);
		}

		return null;
	}

	destroy(): void {
		// Stop Zellij monitoring
		this.stopZellijStatusMonitoring();

		// Clean up all sessions
		for (const worktreePath of this.sessions.keys()) {
			this.destroySession(worktreePath);
		}
	}
}
