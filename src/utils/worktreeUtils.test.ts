import {describe, it, expect, vi, beforeEach, afterEach} from 'vitest';
import {
	generateWorktreeDirectory,
	extractBranchParts,
	getProjectName,
	truncateString,
	prepareWorktreeItems,
	calculateColumnPositions,
	assembleWorktreeLabel,
} from './worktreeUtils.js';
import {execSync} from 'child_process';
import {Worktree, Session} from '../types/index.js';

vi.mock('child_process', async importOriginal => {
	const actual = await importOriginal<typeof import('child_process')>();
	return {
		...actual,
		execSync: vi.fn(),
	};
});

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

			expect(generateWorktreeDirectory('main')).toBe(
				'../myproject-worktrees/myproject-main',
			);
			expect(generateWorktreeDirectory('develop')).toBe(
				'../myproject-worktrees/myproject-develop',
			);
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
				generateWorktreeDirectory('bugfix/123', '/tmp/{project}/{branch}-wt'),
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

describe('truncateString', () => {
	it('should return original string if shorter than max length', () => {
		expect(truncateString('hello', 10)).toBe('hello');
		expect(truncateString('test', 4)).toBe('test');
	});

	it('should truncate and add ellipsis if longer than max length', () => {
		expect(truncateString('hello world', 8)).toBe('hello...');
		expect(truncateString('this is a long string', 10)).toBe('this is...');
	});

	it('should handle edge cases', () => {
		expect(truncateString('', 5)).toBe('');
		expect(truncateString('abc', 3)).toBe('abc');
		expect(truncateString('abcd', 3)).toBe('...');
	});
});

describe('prepareWorktreeItems', () => {
	const mockWorktree: Worktree = {
		path: '/path/to/worktree',
		branch: 'feature/test-branch',
		isMainWorktree: false,
		hasSession: false,
	};

	// Simplified mock
	const mockSession: Session = {
		id: 'test-session',
		worktreePath: '/path/to/worktree',
		state: 'idle',
		commandType: 'claude',
		process: {} as Session['process'],
		output: [],
		outputHistory: [],
		lastActivity: new Date(),
		isActive: true,
		terminal: {} as Session['terminal'],
	};

	it('should prepare basic worktree without git status', () => {
		const items = prepareWorktreeItems([mockWorktree], []);
		expect(items).toHaveLength(1);
		expect(items[0]?.baseLabel).toBe('feature/test-branch');
	});

	it('should include session status in label', () => {
		const items = prepareWorktreeItems([mockWorktree], [mockSession]);
		expect(items[0]?.baseLabel).toContain('[○ Idle]');
	});

	it('should mark main worktree', () => {
		const mainWorktree = {...mockWorktree, isMainWorktree: true};
		const items = prepareWorktreeItems([mainWorktree], []);
		expect(items[0]?.baseLabel).toContain('(main)');
	});

	it('should truncate long branch names', () => {
		const longBranch = {
			...mockWorktree,
			branch:
				'feature/this-is-a-very-long-branch-name-that-should-be-truncated',
		};
		const items = prepareWorktreeItems([longBranch], []);
		expect(items[0]?.baseLabel.length).toBeLessThanOrEqual(50); // 40 + status + default
	});
});

describe('column alignment', () => {
	const mockItems = [
		{
			worktree: {} as Worktree,
			baseLabel: 'feature/test-branch',
			fileChanges: '\x1b[32m+10\x1b[0m \x1b[31m-5\x1b[0m',
			aheadBehind: '\x1b[33m↑2 ↓3\x1b[0m',
			parentBranch: '',
			presetName: 'claude',
			lengths: {
				base: 19, // 'feature/test-branch'.length
				fileChanges: 6, // '+10 -5'.length
				aheadBehind: 5, // '↑2 ↓3'.length
				parentBranch: 0,
				presetName: 6, // 'claude'.length
			},
		},
		{
			worktree: {} as Worktree,
			baseLabel: 'main',
			fileChanges: '\x1b[32m+2\x1b[0m \x1b[31m-1\x1b[0m',
			aheadBehind: '\x1b[33m↑1\x1b[0m',
			parentBranch: '',
			presetName: 'claude',
			lengths: {
				base: 4, // 'main'.length
				fileChanges: 5, // '+2 -1'.length
				aheadBehind: 2, // '↑1'.length
				parentBranch: 0,
				presetName: 6, // 'claude'.length
			},
		},
	];

	it('should calculate column positions from items', () => {
		const positions = calculateColumnPositions(mockItems);
		expect(positions.fileChanges).toBe(29); // 19 + 2 padding + 6 (presetName) + 2 padding
		expect(positions.aheadBehind).toBeGreaterThan(positions.fileChanges);
		expect(positions.parentBranch).toBeGreaterThan(positions.aheadBehind);
	});

	it('should assemble label with proper alignment', () => {
		const item = mockItems[0]!;
		const columns = calculateColumnPositions(mockItems);
		const result = assembleWorktreeLabel(item, columns);

		expect(result).toContain('feature/test-branch');
		expect(result).toContain('\x1b[32m+10\x1b[0m');
		expect(result).toContain('\x1b[33m↑2 ↓3\x1b[0m');

		// Check alignment by stripping ANSI codes
		const plain = result.replace(/\x1b\[[0-9;]*m/g, '');
		expect(plain.indexOf('+10 -5')).toBe(29); // Should start at column 29 (updated for presetName column)
	});
});
