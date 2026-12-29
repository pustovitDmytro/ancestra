import { expect, test } from '@playwright/test';

test.describe('theme toggle', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('ancestra-theme', 'dark');
    });
  });

  test('updates document class and tree canvas data-tree-theme', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Load sample tree' })).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole('button', { name: 'Load sample tree' }).click();

    await expect(page.locator('.family-tree-canvas')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.family-tree-canvas')).toHaveAttribute('data-tree-theme', 'dark');

    const fitBtn = page.getByRole('button', { name: 'Fit to screen' });
    const zoomIn = page.locator('.family-tree-controls .react-flow__controls-button').first();
    const minimap = page.locator('.family-tree-canvas .react-flow__minimap');

    await expect(fitBtn).toHaveCSS('color', 'rgb(197, 160, 89)');
    await expect(zoomIn).toHaveCSS('background-color', 'rgb(26, 26, 26)');
    await expect(minimap).toHaveCSS('background-color', 'rgba(26, 26, 26, 0.95)');

    await page.getByRole('button', { name: 'Toggle theme' }).click();

    await expect(page.locator('html')).not.toHaveClass(/dark/);
    await expect(page.locator('.family-tree-canvas')).toHaveAttribute('data-tree-theme', 'light');
    await expect(page.getByRole('button', { name: 'Toggle theme' })).toHaveText('Dark');
    await expect(fitBtn).toHaveCSS('color', 'rgb(74, 66, 54)');
    await expect(zoomIn).toHaveCSS('background-color', 'rgb(247, 246, 243)');
    await expect(minimap).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.92)');

    await page.getByRole('button', { name: 'Toggle theme' }).click();

    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(page.locator('.family-tree-canvas')).toHaveAttribute('data-tree-theme', 'dark');
    await expect(page.getByRole('button', { name: 'Toggle theme' })).toHaveText('Light');
  });
});
