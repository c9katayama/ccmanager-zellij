import path from 'path';
import {execSync} from 'child_process';
import {Worktree, Session} from '../types/index.js';
import {getStatusDisplay} from '../constants/statusIcons.js';
import {
	formatGitFileChanges,
	formatGitAheadBehind,
	formatParentBranch,
} from './gitStatus.js';

const MAX_BRANCH_NAME_LENGTH = 40;
const MIN_COLUMN_PADDING = 2;

const stripAnsi = (str: string): string => str.replace(/\x1b\[[0-9;]*m/g, '');

interface WorktreeItem {
	worktree: Worktree;
	session?: Session;
	baseLabel: string;
	fileChanges: string;
	aheadBehind: string;
	parentBranch: string;
	presetName: string;
	error?: string;
	lengths: {
		base: number;
		fileChanges: number;
		aheadBehind: number;
		parentBranch: number;
		presetName: number;
	};
}

/**
 * Get the project name from the current git repository
 */
	export function getProjectName(rootPath?: string): string {
	try {
		const workingDir = rootPath || process.cwd();

		// Try to get the project name from git remote origin URL first
		try {
			const remoteUrl = execSync('git remote get-url origin', {
				cwd: workingDir,
				encoding: 'utf8',
			}).trim();

			// Extract project name from various Git URL formats
			// Examples:
			// https://github.com/user/project.git -> project
			// git@github.com:user/project.git -> project
			// /path/to/project.git -> project
			const match = remoteUrl.match(/\/([^\/]+?)(?:\.git)?$/);
			if (match && match[1]) {
				return match[1];
			}
		} catch {
			// If remote origin doesn't exist, fall back to directory name
		}
		
		// Fall back to using the git repository root directory name
		const gitRoot = execSync('git rev-parse --show-toplevel', {
			cwd: workingDir,
			encoding: 'utf8',
		}).trim();

		return path.basename(gitRoot);
	} catch {
		// If not in a git repository, use current directory name
		const workingDir = rootPath || process.cwd();
		return path.basename(workingDir);
	}
}

export function truncateString(str: string, maxLength: number): string {
	if (str.length <= maxLength) return str;
	return str.substring(0, maxLength - 3) + '...';
}

export function generateWorktreeDirectory(
	branchName: string,
	pattern?: string,
	rootPath?: string,
): string {
	// New default pattern: place under project in "worktrees" directory
	const projectName = getProjectName(rootPath);
	const defaultPattern = `../{project}-worktrees/{project}-{branch}`;
	const activePattern = pattern || defaultPattern;

	// Sanitize branch name for filesystem
	// Replace slashes with dashes, remove special characters
	const sanitizedBranch = branchName
		.replace(/\//g, '-') // Replace forward slashes with dashes
		.replace(/[^a-zA-Z0-9-_.]/g, '') // Remove special characters except dash, dot, underscore
		.replace(/^-+|-+$/g, '') // Remove leading/trailing dashes
		.toLowerCase(); // Convert to lowercase for consistency

	// Replace placeholders in pattern (support multiple occurrences)
	let directory = activePattern;
	directory = directory.split('{project}').join(projectName);
	directory = directory.split('{branch}').join(sanitizedBranch);
	directory = directory.split('{branch-name}').join(sanitizedBranch);

	// Ensure the path is relative to the repository root
	return path.normalize(directory);
}

export function extractBranchParts(branchName: string): {
	prefix?: string;
	name: string;
} {
	const parts = branchName.split('/');
	if (parts.length > 1) {
		return {
			prefix: parts[0],
			name: parts.slice(1).join('/'),
		};
	}
	return {name: branchName};
}

/**
 * Prepares worktree content for display with plain and colored versions.
 */
export function prepareWorktreeItems(
	worktrees: Worktree[],
	sessions: Session[],
): WorktreeItem[] {
	return worktrees.map(wt => {
		const session = sessions.find(s => s.worktreePath === wt.path);
		const status = session ? ` [${getStatusDisplay(session.state)}]` : '';
		const fullBranchName = wt.branch
			? wt.branch.replace('refs/heads/', '')
			: 'detached';
		const branchName = truncateString(fullBranchName, MAX_BRANCH_NAME_LENGTH);
		const isMain = wt.isMainWorktree ? ' (main)' : '';
		const baseLabel = `${branchName}${isMain}${status}`;

		let fileChanges = '';
		let aheadBehind = '';
		let parentBranch = '';
		let presetName = '';
		let error = '';

		// Get preset name from session (fallback to command if no preset name)
		if (session) {
			const displayName =
				session.presetName || session.commandConfig?.command || '';
			if (displayName) {
				presetName = `\x1b[36m[${displayName}]\x1b[0m`; // Cyan color for preset info
			}
		}

		if (wt.gitStatus) {
			fileChanges = formatGitFileChanges(wt.gitStatus);
			aheadBehind = formatGitAheadBehind(wt.gitStatus);
			parentBranch = formatParentBranch(
				wt.gitStatus.parentBranch,
				fullBranchName,
			);
		} else if (wt.gitStatusError) {
			// Format error in red
			error = `\x1b[31m[git error]\x1b[0m`;
		} else {
			// Show fetching status in dim gray
			fileChanges = '\x1b[90m[fetching...]\x1b[0m';
		}

		return {
			worktree: wt,
			session,
			baseLabel,
			fileChanges,
			aheadBehind,
			parentBranch,
			presetName,
			error,
			lengths: {
				base: stripAnsi(baseLabel).length,
				fileChanges: stripAnsi(fileChanges).length,
				aheadBehind: stripAnsi(aheadBehind).length,
				parentBranch: stripAnsi(parentBranch).length,
				presetName: stripAnsi(presetName).length,
			},
		};
	});
}

/**
 * Calculates column positions based on content widths.
 */
export function calculateColumnPositions(items: WorktreeItem[]) {
	// Calculate maximum widths from pre-calculated lengths
	let maxBranchLength = 0;
	let maxFileChangesLength = 0;
	let maxAheadBehindLength = 0;
	let maxPresetNameLength = 0;

	items.forEach(item => {
		// Skip items with errors for alignment calculation
		if (item.error) return;

		maxBranchLength = Math.max(maxBranchLength, item.lengths.base);
		maxFileChangesLength = Math.max(
			maxFileChangesLength,
			item.lengths.fileChanges,
		);
		maxAheadBehindLength = Math.max(
			maxAheadBehindLength,
			item.lengths.aheadBehind,
		);
		maxPresetNameLength = Math.max(
			maxPresetNameLength,
			item.lengths.presetName,
		);
	});

	// Simple column positioning
	const presetNameColumn = maxBranchLength + MIN_COLUMN_PADDING;
	const fileChangesColumn =
		presetNameColumn + maxPresetNameLength + MIN_COLUMN_PADDING;
	const aheadBehindColumn =
		fileChangesColumn + maxFileChangesLength + MIN_COLUMN_PADDING + 2;
	const parentBranchColumn =
		aheadBehindColumn + maxAheadBehindLength + MIN_COLUMN_PADDING + 2;

	return {
		presetName: presetNameColumn,
		fileChanges: fileChangesColumn,
		aheadBehind: aheadBehindColumn,
		parentBranch: parentBranchColumn,
	};
}

// Pad string to column position
function padTo(str: string, visibleLength: number, column: number): string {
	return str + ' '.repeat(Math.max(0, column - visibleLength));
}

/**
 * Assembles the final worktree label with proper column alignment
 */
export function assembleWorktreeLabel(
	item: WorktreeItem,
	columns: ReturnType<typeof calculateColumnPositions>,
): string {
	// If there's an error, just show the base label with error appended
	if (item.error) {
		return `${item.baseLabel} ${item.error}`;
	}

	let label = item.baseLabel;
	let currentLength = item.lengths.base;

	if (item.presetName) {
		label = padTo(label, currentLength, columns.presetName) + item.presetName;
		currentLength = columns.presetName + item.lengths.presetName;
	}
	if (item.fileChanges) {
		label = padTo(label, currentLength, columns.fileChanges) + item.fileChanges;
		currentLength = columns.fileChanges + item.lengths.fileChanges;
	}
	if (item.aheadBehind) {
		label = padTo(label, currentLength, columns.aheadBehind) + item.aheadBehind;
		currentLength = columns.aheadBehind + item.lengths.aheadBehind;
	}
	if (item.parentBranch) {
		label =
			padTo(label, currentLength, columns.parentBranch) + item.parentBranch;
	}

	return label;
}
