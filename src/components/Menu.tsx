import React, {useState, useEffect, useMemo} from 'react';
import {Box, Text, useInput} from 'ink';
import SelectInput from 'ink-select-input';
import {Worktree, Session} from '../types/index.js';
import {WorktreeService} from '../services/worktreeService.js';
import {SessionManager} from '../services/sessionManager.js';
import {ZellijService} from '../services/zellijService.js';
import {
	STATUS_ICONS,
	STATUS_LABELS,
	MENU_ICONS,
} from '../constants/statusIcons.js';
import {useGitStatus} from '../hooks/useGitStatus.js';
import {
	prepareWorktreeItems,
	calculateColumnPositions,
	assembleWorktreeLabel,
} from '../utils/worktreeUtils.js';

interface MenuProps {
	sessionManager: SessionManager;
	onSelectWorktree: (worktree: Worktree) => void;
	showTitle?: boolean;
}

interface MenuItem {
	label: string;
	value: string;
	worktree?: Worktree;
}

const Menu: React.FC<MenuProps> = React.memo(function Menu({
	sessionManager,
	onSelectWorktree,
	showTitle = true,
}) {
	const [baseWorktrees, setBaseWorktrees] = useState<Worktree[]>([]);
	const [defaultBranch, setDefaultBranch] = useState<string | null>(null);
	const [sessions, setSessions] = useState<Session[]>([]);
	const [isZellijAvailable, setIsZellijAvailable] = useState(false);
	const [isInsideZellij, setIsInsideZellij] = useState(false);
	const worktrees = useGitStatus(baseWorktrees, defaultBranch);

	useEffect(() => {
		setIsZellijAvailable(ZellijService.isZellijAvailable());
		setIsInsideZellij(ZellijService.isInsideZellij());
	}, []);

	useEffect(() => {
		const worktreeService = new WorktreeService();
		setBaseWorktrees(worktreeService.getWorktrees());
		setDefaultBranch(worktreeService.getDefaultBranch());
	}, []);

	useEffect(() => {
		const updateSessions = () => {
			setSessions(sessionManager.getAllSessions());
		};

		updateSessions();
		sessionManager.on('sessionCreated', updateSessions);
		sessionManager.on('sessionDestroyed', updateSessions);
		sessionManager.on('sessionStateChanged', updateSessions);

		return () => {
			sessionManager.off('sessionCreated', updateSessions);
			sessionManager.off('sessionDestroyed', updateSessions);
			sessionManager.off('sessionStateChanged', updateSessions);
		};
	}, [sessionManager]);

	const items = useMemo(() => {
		const worktreeItems = prepareWorktreeItems(worktrees, sessions);
		const columnPositions = calculateColumnPositions(worktreeItems);

		const menuItems: MenuItem[] = worktreeItems.map((item, index) => {
			const numberPrefix = index < 10 ? `${index} ❯ ` : '❯ ';
			return {
				label: `${numberPrefix}${assembleWorktreeLabel(item, columnPositions)}`,
				value: item.worktree.path,
				worktree: item.worktree,
			};
		});

		menuItems.push({label: '─────────────', value: 'separator'});
		menuItems.push({
			label: `N ${MENU_ICONS.NEW_WORKTREE} New Worktree`,
			value: 'new-worktree',
		});
		menuItems.push({
			label: `M ${MENU_ICONS.MERGE_WORKTREE} Merge Worktree`,
			value: 'merge-worktree',
		});
		menuItems.push({
			label: `D ${MENU_ICONS.DELETE_WORKTREE} Delete Worktree`,
			value: 'delete-worktree',
		});
		menuItems.push({
			label: `C ${MENU_ICONS.CONFIGURE_SHORTCUTS} Configuration`,
			value: 'configuration',
		});
		menuItems.push({
			label: `Q ${MENU_ICONS.EXIT} Exit`,
			value: 'exit',
		});

		return menuItems;
	}, [sessions, worktrees]);

	useInput((input, _key) => {
		const keyPressed = input.toLowerCase();

		if (/^[0-9]$/.test(keyPressed)) {
			const index = Number.parseInt(keyPressed, 10);
			if (index < Math.min(10, worktrees.length) && worktrees[index]) {
				onSelectWorktree(worktrees[index]!);
			}
			return;
		}

		const shortcuts: Record<string, Worktree> = {
			n: {path: '', branch: '', isMainWorktree: false, hasSession: false},
			m: {
				path: 'MERGE_WORKTREE',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			},
			d: {
				path: 'DELETE_WORKTREE',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			},
			c: {
				path: 'CONFIGURATION',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			},
			q: {
				path: 'EXIT_APPLICATION',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			},
			x: {
				path: 'EXIT_APPLICATION',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			},
		};

		const target = shortcuts[keyPressed];
		if (target) {
			onSelectWorktree(target);
		}
	});

	const handleSelect = (item: MenuItem) => {
		if (item.value === 'separator') {
			return;
		}

		if (item.value === 'new-worktree') {
			onSelectWorktree({
				path: '',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			});
			return;
		}

		if (item.value === 'merge-worktree') {
			onSelectWorktree({
				path: 'MERGE_WORKTREE',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			});
			return;
		}

		if (item.value === 'delete-worktree') {
			onSelectWorktree({
				path: 'DELETE_WORKTREE',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			});
			return;
		}

		if (item.value === 'configuration') {
			onSelectWorktree({
				path: 'CONFIGURATION',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			});
			return;
		}

		if (item.value === 'exit') {
			onSelectWorktree({
				path: 'EXIT_APPLICATION',
				branch: '',
				isMainWorktree: false,
				hasSession: false,
			});
			return;
		}

		if (item.worktree) {
			onSelectWorktree(item.worktree);
		}
	};

	return (
		<Box flexDirection="column">
			{showTitle ? (
				<Box marginBottom={1}>
					<Text bold color="green">
						CCManager - Claude Code/Codex Worktree Manager
					</Text>
				</Box>
			) : null}

			<Box marginBottom={1} flexDirection="column">
				<Text dimColor>Select a worktree to start or resume a session:</Text>
				{isZellijAvailable && isInsideZellij ? (
					<Text dimColor color="green">
						🏁 Zellij Mode: New sessions will open in separate tabs
					</Text>
				) : null}
				{isZellijAvailable && !isInsideZellij ? (
					<Text dimColor color="yellow">
						⚠️ Zellij detected but not running inside session
					</Text>
				) : null}
				{!isZellijAvailable ? (
					<Text dimColor>💡 Install Zellij for separate window sessions</Text>
				) : null}
			</Box>

			<SelectInput
				items={items}
				onSelect={handleSelect}
				isFocused={true}
				itemComponent={({isSelected, label}) => (
					<Text color={isSelected ? 'greenBright' : undefined}>{label}</Text>
				)}
			/>

			<Box marginTop={1} flexDirection="column">
				<Text dimColor>
					Status: {STATUS_ICONS.BUSY} {STATUS_LABELS.BUSY}{' '}
					{STATUS_ICONS.WAITING} {STATUS_LABELS.WAITING} {STATUS_ICONS.IDLE}{' '}
					{STATUS_LABELS.IDLE}
				</Text>
				<Text dimColor>
					Controls: ↑↓ Navigate Enter Select | Hotkeys: 0-9 N M D C Q
				</Text>
			</Box>
		</Box>
	);
});

export default Menu;
