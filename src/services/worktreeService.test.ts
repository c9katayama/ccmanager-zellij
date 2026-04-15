import {describe, it, expect, beforeEach, vi} from 'vitest';
import {WorktreeService} from './worktreeService.js';
import {execSync} from 'child_process';

// Mock child_process module
vi.mock('child_process');

// Mock worktreeConfigManager
vi.mock('./worktreeConfigManager.js', () => ({
	worktreeConfigManager: {
		initialize: vi.fn(),
		isAvailable: vi.fn(() => true),
		reset: vi.fn(),
	},
}));

// Get the mocked function with proper typing
const mockedExecSync = vi.mocked(execSync);

describe('WorktreeService', () => {
	let service: WorktreeService;

	beforeEach(() => {
		vi.clearAllMocks();
		// Mock git rev-parse --git-common-dir to return a predictable path
		mockedExecSync.mockImplementation((cmd, _options) => {
			if (typeof cmd === 'string' && cmd === 'git rev-parse --git-common-dir') {
				return '/fake/path/.git\n';
			}
			throw new Error('Command not mocked: ' + cmd);
		});
		service = new WorktreeService('/fake/path');
	});

	describe('getDefaultBranch', () => {
		it('should return default branch from origin', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd === 'string') {
					if (cmd === 'git rev-parse --git-common-dir') {
						return '/fake/path/.git\n';
					}
					if (cmd.includes('symbolic-ref')) {
						return 'main\n';
					}
				}
				throw new Error('Command not mocked: ' + cmd);
			});

			const result = service.getDefaultBranch();

			expect(result).toBe('main');
			expect(execSync).toHaveBeenCalledWith(
				"git symbolic-ref refs/remotes/origin/HEAD | sed 's@^refs/remotes/origin/@@'",
				expect.objectContaining({
					cwd: '/fake/path',
					encoding: 'utf8',
					shell: '/bin/bash',
				}),
			);
		});

		it('should fallback to main if origin HEAD fails', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd === 'string') {
					if (cmd === 'git rev-parse --git-common-dir') {
						return '/fake/path/.git\n';
					}
					if (cmd.includes('symbolic-ref')) {
						throw new Error('No origin');
					}
					if (cmd.includes('rev-parse --verify main')) {
						return 'hash';
					}
				}
				throw new Error('Not found');
			});

			const result = service.getDefaultBranch();

			expect(result).toBe('main');
		});
	});

	describe('getAllBranches', () => {
		it('should return all branches without duplicates', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd === 'string') {
					if (cmd === 'git rev-parse --git-common-dir') {
						return '/fake/path/.git\n';
					}
					if (cmd.includes('for-each-ref')) {
						return `refs/heads/main
refs/heads/feature/test
refs/remotes/origin/main
refs/remotes/origin/feature/remote
refs/remotes/origin/feature/test
`;
					}
				}
				throw new Error('Command not mocked: ' + cmd);
			});

			const result = service.getAllBranches();

			expect(result).toEqual(['feature/test', 'main', 'feature/remote']);
		});

		it('should return empty array on error', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (
					typeof cmd === 'string' &&
					cmd === 'git rev-parse --git-common-dir'
				) {
					return '/fake/path/.git\n';
				}
				throw new Error('Git error');
			});

			const result = service.getAllBranches();

			expect(result).toEqual([]);
		});
	});

	describe('getBranchReferences', () => {
		it('should include both local and remote branches', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd === 'string') {
					if (cmd === 'git rev-parse --git-common-dir') {
						return '/fake/path/.git\n';
					}
					if (cmd.includes('for-each-ref')) {
						return `refs/heads/main
refs/heads/feature/test
refs/remotes/origin/main
refs/remotes/origin/feature/remote
`;
					}
				}
				throw new Error('Command not mocked: ' + cmd);
			});

			const result = service.getBranchReferences();

			expect(result).toEqual([
				{isRemote: false, name: 'feature/test', ref: 'feature/test'},
				{isRemote: false, name: 'main', ref: 'main'},
				{
					isRemote: true,
					name: 'feature/remote',
					ref: 'origin/feature/remote',
					remoteName: 'origin',
				},
				{
					isRemote: true,
					name: 'main',
					ref: 'origin/main',
					remoteName: 'origin',
				},
			]);
		});
	});

	describe('createWorktree', () => {
		it('should create worktree with base branch when branch does not exist', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd === 'string') {
					if (cmd === 'git rev-parse --git-common-dir') {
						return '/fake/path/.git\n';
					}
					if (cmd.includes('rev-parse --verify')) {
						throw new Error('Branch not found');
					}
					return '';
				}
				throw new Error('Unexpected command');
			});

			const result = service.createWorktree(
				'/path/to/worktree',
				'new-feature',
				'develop',
			);

			expect(result).toEqual({success: true});
			expect(execSync).toHaveBeenCalledWith(
				'git worktree add --no-track -b "new-feature" "/path/to/worktree" "develop"',
				expect.any(Object),
			);
		});

		it('should refresh remotes before creating a worktree when enabled', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd !== 'string') {
					throw new Error('Unexpected command');
				}

				if (cmd === 'git rev-parse --git-common-dir') {
					return '/fake/path/.git\n';
				}

				if (cmd === 'git fetch --all --prune') {
					return '';
				}

				if (cmd.includes('symbolic-ref')) {
					return 'main\n';
				}

				if (
					cmd === 'git rev-parse --verify --quiet "refs/heads/new-feature"' ||
					cmd === 'git rev-parse --verify --quiet "refs/remotes/origin/main"'
				) {
					throw new Error('Branch not found');
				}

				if (cmd === 'git rev-parse --verify --quiet "origin/main"') {
					return 'hash';
				}

				return '';
			});

			const result = service.createWorktree(
				'/path/to/worktree',
				'new-feature',
				'main',
				undefined,
				{refreshRemote: true},
			);

			expect(result).toEqual({success: true});
			expect(execSync).toHaveBeenCalledWith(
				'git fetch --all --prune',
				expect.objectContaining({
					cwd: '/fake/path',
					encoding: 'utf8',
				}),
			);
		});

		it('should create worktree without base branch when branch exists', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd === 'string') {
					if (cmd === 'git rev-parse --git-common-dir') {
						return '/fake/path/.git\n';
					}
					if (cmd.includes('rev-parse --verify')) {
						return 'hash';
					}
					return '';
				}
				throw new Error('Unexpected command');
			});

			const result = service.createWorktree(
				'/path/to/worktree',
				'existing-feature',
				'main', // Base branch is required but not used when branch exists
			);

			expect(result).toEqual({success: true});
			expect(execSync).toHaveBeenCalledWith(
				'git worktree add "/path/to/worktree" "existing-feature"',
				expect.any(Object),
			);
		});

		it('should create worktree from specified base branch when branch does not exist', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd === 'string') {
					if (cmd === 'git rev-parse --git-common-dir') {
						return '/fake/path/.git\n';
					}
					if (cmd.includes('rev-parse --verify')) {
						throw new Error('Branch not found');
					}
					return '';
				}
				throw new Error('Unexpected command');
			});

			const result = service.createWorktree(
				'/path/to/worktree',
				'new-feature',
				'main',
			);

			expect(result).toEqual({success: true});
			expect(execSync).toHaveBeenCalledWith(
				'git worktree add --no-track -b "new-feature" "/path/to/worktree" "main"',
				expect.any(Object),
			);
		});

		it('should prefer origin default branch over stale local default branch', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd !== 'string') {
					throw new Error('Unexpected command');
				}

				if (cmd === 'git rev-parse --git-common-dir') {
					return '/fake/path/.git\n';
				}

				if (cmd.includes('symbolic-ref')) {
					return 'main\n';
				}

				if (cmd === 'git rev-parse --verify --quiet "refs/heads/new-feature"') {
					throw new Error('Branch not found');
				}

				if (cmd === 'git rev-parse --verify --quiet "origin/main"') {
					return 'hash';
				}

				return '';
			});

			const result = service.createWorktree(
				'/path/to/worktree',
				'new-feature',
				'main',
			);

			expect(result).toEqual({success: true});
			expect(execSync).toHaveBeenCalledWith(
				'git worktree add --no-track -b "new-feature" "/path/to/worktree" "origin/main"',
				expect.any(Object),
			);
		});

		it('should stop worktree creation when remote refresh fails', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd !== 'string') {
					throw new Error('Unexpected command');
				}

				if (cmd === 'git rev-parse --git-common-dir') {
					return '/fake/path/.git\n';
				}

				if (cmd === 'git fetch --all --prune') {
					throw new Error('fetch failed');
				}

				throw new Error('Command not mocked: ' + cmd);
			});

			const result = service.createWorktree(
				'/path/to/worktree',
				'new-feature',
				'main',
				undefined,
				{refreshRemote: true},
			);

			expect(result.success).toBe(false);
			expect(result.error).toContain('fetch failed');
			expect(execSync).not.toHaveBeenCalledWith(
				expect.stringContaining('git worktree add'),
				expect.any(Object),
			);
		});

		it('should create worktree from an existing remote branch', () => {
			mockedExecSync.mockImplementation((cmd, _options) => {
				if (typeof cmd === 'string') {
					if (cmd === 'git rev-parse --git-common-dir') {
						return '/fake/path/.git\n';
					}
					if (
						cmd === 'git rev-parse --verify --quiet "refs/heads/feature/remote"'
					) {
						throw new Error('Local branch not found');
					}
					if (
						cmd === 'git rev-parse --verify --quiet "origin/feature/remote"'
					) {
						return 'hash';
					}
					return '';
				}
				throw new Error('Unexpected command');
			});

			const result = service.createWorktree(
				'/path/to/worktree',
				'feature/remote',
				'origin/feature/remote',
				'origin/feature/remote',
			);

			expect(result).toEqual({success: true});
			expect(execSync).toHaveBeenCalledWith(
				'git worktree add --track -b "feature/remote" "/path/to/worktree" "origin/feature/remote"',
				expect.any(Object),
			);
		});
	});
});
