import React from 'react';
import {Box, Text, useInput} from 'ink';
import SelectInput from 'ink-select-input';
import {CommandType} from '../types/index.js';
import {shortcutManager} from '../services/shortcutManager.js';
import {CommandAvailability} from '../utils/commandChecker.js';

interface CommandSelectionProps {
	worktreeBranch: string;
	commandAvailability: CommandAvailability;
	onComplete: (commandType: CommandType) => void;
	onCancel: () => void;
}

interface CommandOption {
	label: string;
	value: CommandType;
}

const CommandSelection: React.FC<CommandSelectionProps> = ({
	worktreeBranch,
	commandAvailability,
	onComplete,
	onCancel,
}) => {
	// Build options based on available commands
	const options: CommandOption[] = [];

	// Order: Cursor -> Antigravity -> Claude App -> Codex App -> Codex CLI -> Claude Code
	if (commandAvailability.cursor) {
		options.push({
			label: '[U] Cursor - Open worktree in Cursor editor',
			value: 'cursor',
		});
	}

	if (commandAvailability.antigravity) {
		options.push({
			label: '[G] Antigravity - Open worktree in Antigravity',
			value: 'antigravity',
		});
	}

	if (commandAvailability.claudeApp) {
		options.push({
			label: '[D] Claude App - Open worktree in Claude desktop app',
			value: 'claude-app',
		});
	}

	if (commandAvailability.codexApp) {
		options.push({
			label: '[A] Codex App - Open worktree in Codex app',
			value: 'codex-app',
		});
	}

	if (commandAvailability.codex) {
		options.push({
			label: '[X] Codex CLI - Fast AI code completion',
			value: 'codex',
		});
	}

	if (commandAvailability.claude) {
		options.push({
			label: '[C] Claude Code - Advanced AI coding assistant',
			value: 'claude',
		});
	}

	useInput((input, key) => {
		if (shortcutManager.matchesShortcut('cancel', input, key)) {
			onCancel();
		}
	});

	const handleSelect = (option: CommandOption) => {
		onComplete(option.value);
	};

	return (
		<Box flexDirection="column">
			<Box marginBottom={1}>
				<Text bold color="green">
					Select Command for Session
				</Text>
			</Box>

			<Box marginBottom={1}>
				<Text>
					Choose which AI assistant to use for worktree:{' '}
					<Text color="cyan">{worktreeBranch}</Text>
				</Text>
			</Box>

			<SelectInput
				items={options}
				onSelect={handleSelect}
				isFocused={true}
				itemComponent={({isSelected, label}) => (
					<Text color={isSelected ? 'greenBright' : undefined}>{label}</Text>
				)}
			/>

			<Box marginTop={1}>
				<Text dimColor>
					Controls: ↑↓ Navigate, Enter Select,{' '}
					{shortcutManager.getShortcutDisplay('cancel')} Cancel
				</Text>
			</Box>
		</Box>
	);
};

export default CommandSelection;
