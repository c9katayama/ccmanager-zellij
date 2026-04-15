import React, {useEffect, useState, useMemo} from 'react';
import {Box, Text, useInput} from 'ink';
import TextInput from 'ink-text-input';
import SelectInput from 'ink-select-input';
import {shortcutManager} from '../services/shortcutManager.js';
import {configurationManager} from '../services/configurationManager.js';
import {generateWorktreeDirectory} from '../utils/worktreeUtils.js';
import {WorktreeService} from '../services/worktreeService.js';
import {BranchReference} from '../types/index.js';

interface NewWorktreeProps {
	onComplete: (
		path: string,
		branch: string,
		baseBranch: string,
		existingBranchRef?: string,
	) => void;
	onCancel: () => void;
	rootPath?: string;
}

type Step = 'path' | 'branch' | 'base-branch';

interface BranchItem {
	key?: string;
	label: string;
	value: BranchReference;
}

type FocusTarget = 'input' | 'list';

const formatBranchItemLabel = (
	branchReference: BranchReference,
	defaultBranch: string,
): string => {
	const parts = [branchReference.name];

	if (branchReference.isRemote) {
		parts.push(`remote: ${branchReference.remoteName || 'unknown'}`);
	} else {
		parts.push('local');
	}

	if (
		branchReference.name === defaultBranch &&
		(!branchReference.isRemote || branchReference.remoteName === 'origin')
	) {
		parts.push('default');
	}

	return parts.join(' · ');
};

const filterBranchItems = (
	branchItems: BranchItem[],
	query: string,
): BranchItem[] => {
	const normalizedQuery = query.trim().toLowerCase();

	if (!normalizedQuery) {
		return branchItems;
	}

	return branchItems.filter(item => {
		const branchReference = item.value;
		return (
			item.label.toLowerCase().includes(normalizedQuery) ||
			branchReference.name.toLowerCase().includes(normalizedQuery) ||
			branchReference.ref.toLowerCase().includes(normalizedQuery)
		);
	});
};

const resolveExistingBranch = (
	branchReferences: BranchReference[],
	value: string,
): BranchReference | undefined => {
	const trimmedValue = value.trim();

	if (!trimmedValue) {
		return undefined;
	}

	const exactRefMatch = branchReferences.find(
		branchReference => branchReference.ref === trimmedValue,
	);
	if (exactRefMatch) {
		return exactRefMatch;
	}

	const exactNameMatches = branchReferences.filter(
		branchReference => branchReference.name === trimmedValue,
	);

	if (exactNameMatches.length === 0) {
		return undefined;
	}

	const localMatch = exactNameMatches.find(
		branchReference => !branchReference.isRemote,
	);

	return localMatch || exactNameMatches[0];
};

const sortBaseBranchItems = (
	branchItems: BranchItem[],
	defaultBranch: string,
): BranchItem[] => {
	const getPriority = (item: BranchItem): number => {
		if (
			item.value.name === defaultBranch &&
			item.value.isRemote &&
			item.value.remoteName === 'origin'
		) {
			return 0;
		}

		if (item.value.name === defaultBranch && !item.value.isRemote) {
			return 1;
		}

		if (item.value.name === defaultBranch) {
			return 2;
		}

		return 3;
	};

	return [...branchItems].sort((left, right) => {
		const priorityDelta = getPriority(left) - getPriority(right);
		if (priorityDelta !== 0) {
			return priorityDelta;
		}

		return left.label.localeCompare(right.label);
	});
};

const NewWorktree: React.FC<NewWorktreeProps> = React.memo(
	({onComplete, onCancel, rootPath}) => {
		const worktreeConfig = useMemo(
			() => configurationManager.getWorktreeConfig(),
			[],
		);
		const isAutoDirectory = worktreeConfig.autoDirectory;
		const shouldRefreshRemoteBeforeCreate =
			worktreeConfig.refreshRemoteBeforeCreate ?? true;
		const [step, setStep] = useState<Step>(isAutoDirectory ? 'branch' : 'path');
		const [path, setPath] = useState('');
		const [branch, setBranch] = useState('');
		const [branchInput, setBranchInput] = useState('');
		const [baseBranchQuery, setBaseBranchQuery] = useState('');
		const [branchFocus, setBranchFocus] = useState<FocusTarget>('input');
		const [baseBranchFocus, setBaseBranchFocus] = useState<FocusTarget>('list');
		const [branchReferences, setBranchReferences] = useState<BranchReference[]>(
			[],
		);
		const [defaultBranch, setDefaultBranch] = useState('main');
		const [isRefreshingBranches, setIsRefreshingBranches] = useState(true);
		const [refreshError, setRefreshError] = useState<string | null>(null);
		const [refreshNonce, setRefreshNonce] = useState(0);

		useEffect(() => {
			setIsRefreshingBranches(true);
			setRefreshError(null);

			const service = new WorktreeService();
			if (shouldRefreshRemoteBeforeCreate) {
				const refreshResult = service.refreshRemoteBranches();
				if (!refreshResult.success) {
					setRefreshError(
						refreshResult.error || 'Failed to refresh remote branches.',
					);
					setIsRefreshingBranches(false);
					return;
				}
			}

			setBranchReferences(service.getBranchReferences());
			setDefaultBranch(service.getDefaultBranch());
			setIsRefreshingBranches(false);
		}, [refreshNonce, shouldRefreshRemoteBeforeCreate]);

		const branchItems = useMemo<BranchItem[]>(
			() =>
				branchReferences.map(branchReference => ({
					key: branchReference.isRemote
						? `remote:${branchReference.ref}`
						: `local:${branchReference.ref}`,
					label: formatBranchItemLabel(branchReference, defaultBranch),
					value: branchReference,
				})),
			[branchReferences, defaultBranch],
		);

		const filteredBranchItems = useMemo(
			() => filterBranchItems(branchItems, branchInput),
			[branchItems, branchInput],
		);

		const filteredBaseBranchItems = useMemo(() => {
			return filterBranchItems(
				sortBaseBranchItems(branchItems, defaultBranch),
				baseBranchQuery,
			);
		}, [baseBranchQuery, branchItems, defaultBranch]);

		const pathPreviewBranch = branch || branchInput.trim();
		const generatedPath = useMemo(() => {
			return isAutoDirectory && pathPreviewBranch
				? generateWorktreeDirectory(
						pathPreviewBranch,
						worktreeConfig.autoDirectoryPattern,
						rootPath,
					)
				: '';
		}, [
			isAutoDirectory,
			pathPreviewBranch,
			rootPath,
			worktreeConfig.autoDirectoryPattern,
		]);

		useInput((input, key) => {
			if (shortcutManager.matchesShortcut('cancel', input, key)) {
				onCancel();
				return;
			}

			if (refreshError && input.toLowerCase() === 'r') {
				setRefreshNonce(current => current + 1);
				return;
			}

			if (isRefreshingBranches || refreshError) {
				return;
			}

			if (key.tab) {
				if (step === 'branch' && filteredBranchItems.length > 0) {
					setBranchFocus(current => (current === 'input' ? 'list' : 'input'));
				}

				if (step === 'base-branch' && filteredBaseBranchItems.length > 0) {
					setBaseBranchFocus(current =>
						current === 'input' ? 'list' : 'input',
					);
				}
			}
		});

		const handlePathSubmit = (value: string) => {
			if (!value.trim()) {
				return;
			}

			setPath(value.trim());
			setStep('branch');
		};

		const handleBranchSubmit = (value: string) => {
			if (!value.trim()) {
				return;
			}

			const trimmedValue = value.trim();
			const existingBranch = resolveExistingBranch(
				branchReferences,
				trimmedValue,
			);
			if (existingBranch) {
				const finalPath = isAutoDirectory
					? generateWorktreeDirectory(
							existingBranch.name,
							worktreeConfig.autoDirectoryPattern,
							rootPath,
						)
					: path;

				onComplete(
					finalPath,
					existingBranch.name,
					existingBranch.ref,
					existingBranch.ref,
				);
				return;
			}

			setBranch(trimmedValue);
			setBaseBranchQuery('');
			setBaseBranchFocus('list');
			setStep('base-branch');
		};

		const handleExistingBranchSelect = (item: BranchItem) => {
			const finalPath = isAutoDirectory
				? generateWorktreeDirectory(
						item.value.name,
						worktreeConfig.autoDirectoryPattern,
						rootPath,
					)
				: path;

			onComplete(finalPath, item.value.name, item.value.ref, item.value.ref);
		};

		const handleBaseBranchSelect = (item: BranchItem) => {
			const finalPath = isAutoDirectory
				? generateWorktreeDirectory(
						branch,
						worktreeConfig.autoDirectoryPattern,
						rootPath,
					)
				: path;

			onComplete(finalPath, branch, item.value.ref);
		};

		if (isRefreshingBranches) {
			return (
				<Box flexDirection="column">
					<Box marginBottom={1}>
						<Text bold color="green">
							Create New Worktree
						</Text>
					</Box>
					<Text>Refreshing remote branches...</Text>
					{shouldRefreshRemoteBeforeCreate ? (
						<Text dimColor>
							Running `git fetch --all --prune` before branch selection.
						</Text>
					) : null}
					<Box marginTop={1}>
						<Text dimColor>
							Press {shortcutManager.getShortcutDisplay('cancel')} to cancel
						</Text>
					</Box>
				</Box>
			);
		}

		if (refreshError) {
			return (
				<Box flexDirection="column">
					<Box marginBottom={1}>
						<Text bold color="green">
							Create New Worktree
						</Text>
					</Box>
					<Text color="red">Failed to refresh remote branches.</Text>
					<Text dimColor>{refreshError}</Text>
					<Box marginTop={1}>
						<Text dimColor>
							Press <Text color="green">r</Text> to retry or{' '}
							{shortcutManager.getShortcutDisplay('cancel')} to cancel
						</Text>
					</Box>
				</Box>
			);
		}

		return (
			<Box flexDirection="column">
				<Box marginBottom={1}>
					<Text bold color="green">
						Create New Worktree
					</Text>
				</Box>

				{step === 'path' && !isAutoDirectory ? (
					<Box flexDirection="column">
						<Box marginBottom={1}>
							<Text>Enter worktree path (relative to repository root):</Text>
						</Box>
						<Box>
							<Text color="cyan">{'>'} </Text>
							<TextInput
								value={path}
								onChange={setPath}
								onSubmit={handlePathSubmit}
								placeholder="e.g., ../myproject-feature"
							/>
						</Box>
					</Box>
				) : null}

				{step === 'branch' && !isAutoDirectory ? (
					<Box flexDirection="column">
						<Box marginBottom={1}>
							<Text>
								Enter branch name for worktree at{' '}
								<Text color="cyan">{path}</Text>:
							</Text>
						</Box>
						<Box>
							<Text color="cyan">{'>'} </Text>
							<TextInput
								value={branchInput}
								onChange={setBranchInput}
								onSubmit={handleBranchSubmit}
								focus={branchFocus === 'input'}
								placeholder="e.g., feature/new-feature"
							/>
						</Box>
						<Box marginTop={1}>
							<Text dimColor>
								Type a new branch name, or search existing branches and press{' '}
								<Text color="green">Tab</Text> to move to results
							</Text>
						</Box>
						{filteredBranchItems.length > 0 ? (
							<Box flexDirection="column" marginTop={1}>
								<Text dimColor>Matching existing branches:</Text>
								<SelectInput
									key={`branch:${branchInput}`}
									items={filteredBranchItems}
									onSelect={handleExistingBranchSelect}
									isFocused={branchFocus === 'list'}
									itemComponent={({isSelected, label}) => (
										<Text color={isSelected ? 'greenBright' : undefined}>
											{label}
										</Text>
									)}
									limit={10}
								/>
							</Box>
						) : null}
					</Box>
				) : null}

				{step === 'branch' && isAutoDirectory ? (
					<Box flexDirection="column">
						<Box marginBottom={1}>
							<Text>Enter branch name (directory will be auto-generated):</Text>
						</Box>
						<Box>
							<Text color="cyan">{'>'} </Text>
							<TextInput
								value={branchInput}
								onChange={setBranchInput}
								onSubmit={handleBranchSubmit}
								focus={branchFocus === 'input'}
								placeholder="e.g., feature/new-feature"
							/>
						</Box>
						<Box marginTop={1}>
							<Text dimColor>
								Type a new branch name, or search existing branches and press{' '}
								<Text color="green">Tab</Text> to move to results
							</Text>
						</Box>
						{filteredBranchItems.length > 0 ? (
							<Box flexDirection="column" marginTop={1}>
								<Text dimColor>Matching existing branches:</Text>
								<SelectInput
									key={`branch:${branchInput}`}
									items={filteredBranchItems}
									onSelect={handleExistingBranchSelect}
									isFocused={branchFocus === 'list'}
									itemComponent={({isSelected, label}) => (
										<Text color={isSelected ? 'greenBright' : undefined}>
											{label}
										</Text>
									)}
									limit={10}
								/>
							</Box>
						) : null}
						{generatedPath ? (
							<Box marginTop={1}>
								<Text dimColor>
									Worktree will be created at:{' '}
									<Text color="green">{generatedPath}</Text>
								</Text>
							</Box>
						) : null}
					</Box>
				) : null}

				{step === 'base-branch' ? (
					<Box flexDirection="column">
						<Box marginBottom={1}>
							<Text>
								Select base branch for <Text color="cyan">{branch}</Text>:
							</Text>
						</Box>
						<Box marginBottom={1}>
							<Text>Filter branches:</Text>
						</Box>
						<Box marginBottom={1}>
							<Text color="cyan">{'>'} </Text>
							<TextInput
								value={baseBranchQuery}
								onChange={setBaseBranchQuery}
								focus={baseBranchFocus === 'input'}
								placeholder="type to filter branches"
							/>
						</Box>
						{filteredBaseBranchItems.length > 0 ? (
							<SelectInput
								key={`base-branch:${baseBranchQuery}`}
								items={filteredBaseBranchItems}
								onSelect={handleBaseBranchSelect}
								isFocused={baseBranchFocus === 'list'}
								initialIndex={0}
								limit={10}
								itemComponent={({isSelected, label}) => (
									<Text color={isSelected ? 'greenBright' : undefined}>
										{label}
									</Text>
								)}
							/>
						) : (
							<Text color="yellow">No branches match the current filter.</Text>
						)}
						<Box marginTop={1}>
							<Text dimColor>
								Press <Text color="green">Tab</Text> to switch between filter
								and results
							</Text>
						</Box>
					</Box>
				) : null}

				<Box marginTop={1}>
					<Text dimColor>
						Press {shortcutManager.getShortcutDisplay('cancel')} to cancel
					</Text>
				</Box>
			</Box>
		);
	},
);

NewWorktree.displayName = 'NewWorktree';

export default NewWorktree;
