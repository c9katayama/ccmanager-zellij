import {describe, expect, it} from 'vitest';
import {createCcmanagerLayout} from './zellijLayout.js';

describe('createCcmanagerLayout', () => {
	it('includes the default zellij tab and status bars', () => {
		const layout = createCcmanagerLayout('/Users/yaman/git/ccmanager-zellij');

		expect(layout).toContain('plugin location="tab-bar"');
		expect(layout).toContain('plugin location="status-bar"');
	});

	it('starts ccmanager in the requested cwd without relaunching zellij', () => {
		const layout = createCcmanagerLayout('/Users/yaman/git/ccmanager-zellij');

		expect(layout).toContain('cwd "/Users/yaman/git/ccmanager-zellij"');
		expect(layout).toContain('command "ccmanager"');
		expect(layout).toContain('args "--no-zellij"');
	});
});
