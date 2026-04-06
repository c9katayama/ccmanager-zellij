import React, {useState, useMemo} from 'react';
import {Box, Text, useInput} from 'ink';
import TextInput from 'ink-text-input';
import SelectInput from 'ink-select-input';
import {shortcutManager} from '../services/shortcutManager.js';
import {configurationManager} from '../services/configurationManager.js';
import {generateWorktreeDirectory} from '../utils/worktreeUtils.js';
import {WorktreeService} from '../services/worktreeService.js';

interface NewWorktreeProps {
	onComplete: (path: string, branch: string, baseBranch: string) => void;
	onCancel: () => void;
	rootPath?: string;
}

type Step = 'path' | 'branch' | 'base-branch';

interface BranchItem {
	label: string;
	value: string;
}

const NewWorktree: React.FC<NewWorktreeProps> = React.memo(({
	onComplete,
	onCancel,
	rootPath,
}) => {
	const worktreeConfig = useMemo(() => configurationManager.getWorktreeConfig(), []);
	const isAutoDirectory = worktreeConfig.autoDirectory;
	const [step, setStep] = useState<Step>(isAutoDirectory ? 'branch' : 'path');
	const [path, setPath] = useState('');
	const [branch, setBranch] = useState('');

	const {branches, defaultBranch} = useMemo(() => {
		const service = new WorktreeService();
		return {
			branches: service.getAllBranches(),
			defaultBranch: service.getDefaultBranch(),
		};
	}, []);

	const branchItems: BranchItem[] = useMemo(
		() => [
			{label: `${defaultBranch} (default)`, value: defaultBranch},
			...branches
				.filter(candidate => candidate !== defaultBranch)
				.map(candidate => ({label: candidate, value: candidate})),
		],
		[branches, defaultBranch],
	);

	const generatedPath = useMemo(() => {
		return isAutoDirectory && branch
			? generateWorktreeDirectory(
					branch,
					worktreeConfig.autoDirectoryPattern,
					rootPath,
				)
			: '';
	}, [branch, isAutoDirectory, rootPath, worktreeConfig.autoDirectoryPattern]);

	useInput((input, key) => {
		if (shortcutManager.matchesShortcut('cancel', input, key)) {
			onCancel();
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

		setBranch(value.trim());
		setStep('base-branch');
	};

	const handleBaseBranchSelect = (item: BranchItem) => {
		const finalPath = isAutoDirectory
			? generateWorktreeDirectory(
					branch,
					worktreeConfig.autoDirectoryPattern,
					rootPath,
				)
			: path;

		onComplete(finalPath, branch, item.value);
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
							Enter branch name for worktree at <Text color="cyan">{path}</Text>:
						</Text>
					</Box>
					<Box>
						<Text color="cyan">{'>'} </Text>
						<TextInput
							value={branch}
							onChange={setBranch}
							onSubmit={handleBranchSubmit}
							placeholder="e.g., feature/new-feature"
						/>
					</Box>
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
							value={branch}
							onChange={setBranch}
							onSubmit={handleBranchSubmit}
							placeholder="e.g., feature/new-feature"
						/>
					</Box>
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
					<SelectInput
						items={branchItems}
						onSelect={handleBaseBranchSelect}
						initialIndex={0}
						limit={10}
					/>
				</Box>
			) : null}

			<Box marginTop={1}>
				<Text dimColor>
					Press {shortcutManager.getShortcutDisplay('cancel')} to cancel
				</Text>
			</Box>
		</Box>
	);
});

export default NewWorktree;
