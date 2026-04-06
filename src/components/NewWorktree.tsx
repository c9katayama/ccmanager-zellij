import React, {useState, useMemo} from 'react';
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

const NewWorktree: React.FC<NewWorktreeProps> = React.memo(
	({onComplete, onCancel, rootPath}) => {
		const worktreeConfig = useMemo(
			() => configurationManager.getWorktreeConfig(),
			[],
		);
		const isAutoDirectory = worktreeConfig.autoDirectory;
		const [step, setStep] = useState<Step>(isAutoDirectory ? 'branch' : 'path');
		const [path, setPath] = useState('');
		const [branch, setBranch] = useState('');
		const [branchInput, setBranchInput] = useState('');
		const [baseBranchQuery, setBaseBranchQuery] = useState('');
		const [branchFocus, setBranchFocus] = useState<FocusTarget>('input');
		const [baseBranchFocus, setBaseBranchFocus] = useState<FocusTarget>('list');

		const {branchReferences, defaultBranch} = useMemo(() => {
			const service = new WorktreeService();
			return {
				branchReferences: service.getBranchReferences(),
				defaultBranch: service.getDefaultBranch(),
			};
		}, []);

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
			const defaultItems = branchItems.filter(
				item =>
					item.value.name === defaultBranch &&
					(!item.value.isRemote || item.value.remoteName === 'origin'),
			);
			const otherItems = branchItems.filter(
				item => !defaultItems.includes(item),
			);

			return filterBranchItems(
				[...defaultItems, ...otherItems],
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
