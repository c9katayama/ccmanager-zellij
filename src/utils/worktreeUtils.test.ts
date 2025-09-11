import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {
	generateWorktreeDirectory,
	extractBranchParts,
	getProjectName,
} from './worktreeUtils.js';
import {execSync} from 'child_process';

// Mock child_process
vi.mock('child_process', () => ({
	execSync: vi.fn(),
}));

const mockExecSync = vi.mocked(execSync);

describe('getProjectName', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('should extract project name from HTTPS Git URL', () => {
		mockExecSync
			.mockReturnValueOnce('https://github.com/user/my-project.git\n')
			.mockReturnValueOnce('/path/to/repo\n');

		expect(getProjectName()).toBe('my-project');
	});

	it('should extract project name from SSH Git URL', () => {
		mockExecSync
			.mockReturnValueOnce('git@github.com:user/awesome-project.git\n')
			.mockReturnValueOnce('/path/to/repo\n');

		expect(getProjectName()).toBe('awesome-project');
	});

	it('should extract project name from Git URL without .git extension', () => {
		mockExecSync
			.mockReturnValueOnce('https://github.com/user/simple-project\n')
			.mockReturnValueOnce('/path/to/repo\n');

		expect(getProjectName()).toBe('simple-project');
	});

	it('should fall back to directory name when remote origin fails', () => {
		mockExecSync
			.mockImplementationOnce(() => {
				throw new Error('No remote origin');
			})
			.mockReturnValueOnce('/path/to/my-repo\n');

		expect(getProjectName()).toBe('my-repo');
	});

	it('should fall back to current directory when not in git repo', () => {
		mockExecSync
			.mockImplementationOnce(() => {
				throw new Error('No remote origin');
			})
			.mockImplementationOnce(() => {
				throw new Error('Not a git repository');
			});

		// Mock process.cwd() behavior
		const originalCwd = process.cwd;
		process.cwd = vi.fn().mockReturnValue('/path/to/current-dir');

		expect(getProjectName()).toBe('current-dir');

		process.cwd = originalCwd;
	});
});

describe('generateWorktreeDirectory', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	afterEach(() => {
		vi.restoreAllMocks();
	});

	describe('with new default pattern', () => {
		it('should generate directory with sibling worktrees folder and project-branch', () => {
			mockExecSync
				.mockReturnValueOnce('https://github.com/user/hoge.git\n')
				.mockReturnValueOnce('/path/to/hoge\n');

			expect(generateWorktreeDirectory('feature/my-feature')).toBe(
				'../hoge-worktrees/hoge-feature-my-feature',
			);
		});

		it('should handle different project names', () => {
			mockExecSync
				.mockReturnValueOnce('https://github.com/user/awesome-project.git\n')
				.mockReturnValueOnce('/path/to/awesome-project\n');

			expect(generateWorktreeDirectory('bugfix/fix-123')).toBe(
				'../awesome-project-worktrees/awesome-project-bugfix-fix-123',
			);
		});

		it('should handle branch names without slashes', () => {
			mockExecSync
				.mockReturnValueOnce('https://github.com/user/myproject.git\n')
				.mockReturnValueOnce('/path/to/myproject\n');

			expect(generateWorktreeDirectory('main')).toBe('../myproject-worktrees/myproject-main');
			expect(generateWorktreeDirectory('develop')).toBe('../myproject-worktrees/myproject-develop');
		});

		it('should sanitize branch names properly', () => {
			mockExecSync
				.mockReturnValueOnce('https://github.com/user/testproject.git\n')
				.mockReturnValueOnce('/path/to/testproject\n');

			expect(generateWorktreeDirectory('feature/my@feature!')).toBe(
				'../testproject-worktrees/testproject-feature-myfeature',
			);
		});
	});

	describe('with custom patterns', () => {
		it('should use custom pattern with {project} placeholder', () => {
			mockExecSync
				.mockReturnValueOnce('https://github.com/user/myproject.git\n')
				.mockReturnValueOnce('/path/to/myproject\n');

			expect(
				generateWorktreeDirectory(
					'feature/my-feature',
					'../{project}-worktrees/{project}-{branch}',
				),
			).toBe('../myproject-worktrees/myproject-feature-my-feature');
		});

		it('should use custom pattern with both {project} and {branch} placeholders', () => {
			mockExecSync
				.mockReturnValueOnce('https://github.com/user/coolproject.git\n')
				.mockReturnValueOnce('/path/to/coolproject\n');

			expect(
				generateWorktreeDirectory(
					'bugfix/123',
					'/tmp/{project}/{branch}-wt',
				),
			).toBe('/tmp/coolproject/bugfix-123-wt');
		});

		it('should handle patterns without placeholders', () => {
			expect(
				generateWorktreeDirectory('feature/test', '../fixed-directory'),
			).toBe('../fixed-directory');
		});

		it('should normalize paths', () => {
			mockExecSync
				.mockReturnValueOnce('https://github.com/user/testproject.git\n')
				.mockReturnValueOnce('/path/to/testproject\n');

			expect(
				generateWorktreeDirectory('feature/test', '../foo/../bar/{branch}'),
			).toBe('../bar/feature-test');
		});
	});

	describe('legacy behavior compatibility', () => {
		it('should work with old patterns using only {branch}', () => {
			mockExecSync
				.mockReturnValueOnce('https://github.com/user/project.git\n')
				.mockReturnValueOnce('/path/to/project\n');

			expect(
				generateWorktreeDirectory('feature/my-feature', '../{branch}'),
			).toBe('../feature-my-feature');
		});
	});
});

describe('extractBranchParts', () => {
	it('should extract prefix and name from branch with slash', () => {
		expect(extractBranchParts('feature/my-feature')).toEqual({
			prefix: 'feature',
			name: 'my-feature',
		});
		expect(extractBranchParts('bugfix/fix-123')).toEqual({
			prefix: 'bugfix',
			name: 'fix-123',
		});
	});

	it('should handle branches with multiple slashes', () => {
		expect(extractBranchParts('feature/user/profile-page')).toEqual({
			prefix: 'feature',
			name: 'user/profile-page',
		});
		expect(extractBranchParts('release/v1.0/final')).toEqual({
			prefix: 'release',
			name: 'v1.0/final',
		});
	});

	it('should handle branches without slashes', () => {
		expect(extractBranchParts('main')).toEqual({
			name: 'main',
		});
		expect(extractBranchParts('develop')).toEqual({
			name: 'develop',
		});
	});

	it('should handle empty branch name', () => {
		expect(extractBranchParts('')).toEqual({
			name: '',
		});
	});
});
