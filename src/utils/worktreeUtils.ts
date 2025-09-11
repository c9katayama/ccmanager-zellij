import path from 'path';
import {execSync} from 'child_process';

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
