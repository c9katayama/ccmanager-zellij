import type {IPty} from 'node-pty';
import type pkg from '@xterm/headless';
import {GitStatus} from '../utils/gitStatus.js';

export type Terminal = InstanceType<typeof pkg.Terminal>;

export type SessionState = 'idle' | 'busy' | 'waiting_input';

export type CommandType =
	| 'claude'
	| 'codex'
	| 'cursor'
	| 'antigravity'
	| 'claude-app'
	| 'codex-app';
export type StateDetectionStrategy = 'claude' | 'gemini' | 'codex';

export interface Worktree {
	path: string;
	branch?: string;
	isMainWorktree: boolean;
	hasSession: boolean;
	gitStatus?: GitStatus;
	gitStatusError?: string;
}

export interface BranchReference {
	name: string;
	ref: string;
	isRemote: boolean;
	remoteName?: string;
}

export interface Session {
	id: string;
	worktreePath: string;
	process: IPty | null; // null for Zellij-managed sessions
	state: SessionState;
	output: string[]; // Recent output for state detection
	outputHistory: Buffer[]; // Full output history as buffers
	lastActivity: Date;
	isActive: boolean;
	terminal: Terminal | null; // null for Zellij-managed sessions
	stateCheckInterval?: NodeJS.Timeout; // Interval for checking terminal state
	commandType: CommandType; // Type of command being executed or app being opened
	isZellijSession?: boolean; // Flag to indicate if this is a Zellij-managed session
	isPrimaryCommand?: boolean; // Track if process was started with main command args
	commandConfig?: CommandConfig; // Store command config for fallback
	presetId?: string; // Store preset ID for display purposes
	presetName?: string; // Store preset name for display purposes
	detectionStrategy?: StateDetectionStrategy; // State detection strategy for this session
}

export interface SessionManager {
	sessions: Map<string, Session>;
	createSession(worktreePath: string): Session;
	createSession(
		worktreePath: string,
		commandType: CommandType,
		isZellijSession?: boolean,
	): Session;
	getSession(worktreePath: string): Session | undefined;
	destroySession(worktreePath: string): void;
	getAllSessions(): Session[];
	discoverExistingSessions(): Promise<Session[]>;
	restoreSessionForWorktree(worktreePath: string): Promise<Session | null>;
}

export interface ShortcutKey {
	ctrl?: boolean;
	alt?: boolean;
	shift?: boolean;
	key: string;
}

export interface ShortcutConfig {
	returnToMenu: ShortcutKey;
	cancel: ShortcutKey;
}

export const DEFAULT_SHORTCUTS: ShortcutConfig = {
	returnToMenu: {ctrl: true, key: 'e'},
	cancel: {key: 'escape'},
};

export interface StatusHook {
	command: string;
	enabled: boolean;
}

export interface StatusHookConfig {
	idle?: StatusHook;
	busy?: StatusHook;
	waiting_input?: StatusHook;
}

export interface WorktreeConfig {
	autoDirectory: boolean;
	autoDirectoryPattern?: string; // Optional pattern for directory generation
	refreshRemoteBeforeCreate?: boolean;
}

export interface CommandConfig {
	command: string; // The main command to execute (default: 'claude')
	args?: string[]; // Arguments to pass to the command
	fallbackArgs?: string[]; // Fallback arguments if main command fails
}

export interface CommandPreset {
	id: string; // Unique identifier for the preset
	name: string; // User-friendly name for the preset
	command: string; // The main command to execute
	args?: string[]; // Arguments to pass to the command
	fallbackArgs?: string[]; // Fallback arguments if main command fails
	detectionStrategy?: StateDetectionStrategy; // State detection strategy (defaults to 'claude')
}

export interface CommandPresetsConfig {
	presets: CommandPreset[]; // List of available presets
	defaultPresetId: string; // ID of the default preset to use
	selectPresetOnStart?: boolean; // Whether to show preset selector before starting session
}

export interface ConfigurationData {
	shortcuts?: ShortcutConfig;
	statusHooks?: StatusHookConfig;
	worktree?: WorktreeConfig;
	command?: CommandConfig;
	commandPresets?: CommandPresetsConfig; // New field for command presets
}
