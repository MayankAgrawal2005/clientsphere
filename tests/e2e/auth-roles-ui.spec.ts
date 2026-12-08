import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || '12345678';

async function loginAs(page: Page, email: string, password = DEMO_PASSWORD) {
  await page.goto('/login');
  const btn = page.getByRole('button', { name: 'Sign In' });
  await expect(btn).toBeEnabled({ timeout: 15000 });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await btn.click();
}

async function logout(page: Page) {
  await page.getByRole('button', { name: 'Sign Out' }).first().click();
  await expect(page).toHaveURL(/\/login/);
}

async function getSidebarNavLabels(page: Page) {
  return page.locator('aside nav a').allInnerTexts();
}

test.describe('ClientSphere Auth, Role Isolation, Notifications & Loader', () => {
  test('1. Notifications disappear after ~2000ms with no persistent error banner', async ({ page }) => {
    await page.goto('/login');

    // Invalid email format
    await page.locator('#login-email').fill('not-an-email');
    await page.locator('#login-password').fill('Password123!');
    await page.getByRole('button', { name: 'Sign In' }).click();

    const invalidToast = page.locator('[data-sonner-toast]').filter({ hasText: 'valid work email' });
    await expect(invalidToast).toBeVisible({ timeout: 2000 });
    await expect(page.locator('form [role="alert"]')).toHaveCount(0);
    // Input values preserved
    await expect(page.locator('#login-email')).toHaveValue('not-an-email');

    // Toast must auto-dismiss after ~2000ms
    await expect(invalidToast).toBeHidden({ timeout: 3500 });

    // Incorrect password
    await page.locator('#login-email').fill('admin@demo.clientsphere.test');
    await page.locator('#login-password').fill('WrongPassword999!');
    await page.getByRole('button', { name: 'Sign In' }).click();

    const authErrToast = page.locator('[data-sonner-toast]').filter({ hasText: /incorrect|invalid/i });
    await expect(authErrToast).toBeVisible({ timeout: 10000 });
    await expect(page.locator('form [role="alert"]')).toHaveCount(0);
    await expect(authErrToast).toBeHidden({ timeout: 3500 });
  });

  test('2. Neumorphic loader rotates continuously and disappears on completion', async ({ page }) => {
    await page.route('**/api/v1/auth/login', async (route) => {
      await new Promise((r) => setTimeout(r, 900));
      await route.continue();
    });

    await page.goto('/login');
    await page.locator('#login-email').fill('admin@demo.clientsphere.test');
    await page.locator('#login-password').fill(DEMO_PASSWORD);
    await page.getByRole('button', { name: 'Sign In' }).click();

    const ring = page.getByTestId('neumorphic-loader-ring');
    await expect(ring).toBeVisible({ timeout: 2000 });

    const animInfo = await ring.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { name: cs.animationName, duration: cs.animationDuration, transform: cs.transform };
    });
    expect(animInfo.name).toContain('csRingSpin');
    expect(parseFloat(animInfo.duration)).toBeGreaterThanOrEqual(1);
    expect(parseFloat(animInfo.duration)).toBeLessThanOrEqual(1.6);

    await page.waitForTimeout(250);
    const transformAfter = await ring.evaluate((el) => getComputedStyle(el).transform);
    expect(transformAfter).not.toBe(animInfo.transform);

    // Unroute and verify loader disappears after login completes
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 10000 });
    await expect(page.getByTestId('neumorphic-loader')).toBeHidden({ timeout: 5000 });
    await logout(page);
  });

  test('3. Same-browser account switching across all 6 internal roles', async ({ page }) => {
    test.setTimeout(120_000);
    // 1. CRM_ADMIN
    await loginAs(page, 'admin@demo.clientsphere.test');
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });
    await expect(page.getByText('CRM Administrator Workspace')).toBeVisible({ timeout: 15000 });
    const adminNav = await getSidebarNavLabels(page);
    expect(adminNav).toEqual([
      'Dashboard',
      'Leads',
      'Sales Pipeline',
      'Tasks & Follow-ups',
      'Contacts',
      'Companies',
      'Quotations',
      'CSV Imports',
      'Support & Onboarding',
      'Automations',
      'AI Assistant',
      'Team & Admin',
      'My Profile',
    ]);
    await logout(page);

    // 2. SALES_MANAGER
    await loginAs(page, 'manager@demo.clientsphere.test');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('Sales Manager Workspace')).toBeVisible();
    await expect(page.getByText('Team Pipeline Value')).toBeVisible();
    const managerNav = await getSidebarNavLabels(page);
    expect(managerNav).toEqual([
      'Dashboard',
      'Leads',
      'Sales Pipeline',
      'Tasks & Follow-ups',
      'Contacts',
      'Companies',
      'Quotations',
      'AI Assistant',
      'My Profile',
    ]);
    await page.goto('/dashboard/leads');
    await expect(page.getByRole('button', { name: 'Create Lead' })).toHaveCount(0);
    await logout(page);

    // 3. MARKETING_USER
    await loginAs(page, 'marketing@demo.clientsphere.test');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('Marketing Executive Workspace')).toBeVisible();
    const mktNav = await getSidebarNavLabels(page);
    expect(mktNav).toEqual([
      'Dashboard',
      'Leads',
      'Contacts',
      'Companies',
      'CSV Imports',
      'AI Assistant',
      'My Profile',
    ]);
    await page.goto('/dashboard/leads');
    await expect(page.getByRole('button', { name: 'Create Lead' }).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: 'Qualify' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Convert' })).toHaveCount(0);
    await logout(page);

    // 4. SALES_REP
    await loginAs(page, 'sales@demo.clientsphere.test');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('Sales Representative Workspace')).toBeVisible();
    await expect(page.getByText('My Assigned Leads')).toBeVisible();
    const repNav = await getSidebarNavLabels(page);
    expect(repNav).toEqual([
      'Dashboard',
      'Leads',
      'Sales Pipeline',
      'Tasks & Follow-ups',
      'Contacts',
      'Companies',
      'Quotations',
      'AI Assistant',
      'My Profile',
    ]);
    // Direct URL to unauthorized /dashboard/staff must show permission denied, not admin console
    await page.goto('/dashboard/staff');
    await expect(page.getByText(/do not have permission/i)).toBeVisible();
    await logout(page);

    // 5. SUPPORT_USER
    await loginAs(page, 'support@demo.clientsphere.test');
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText('Support Executive Workspace')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('Assigned Onboardings')).toBeVisible();
    const supportNav = await getSidebarNavLabels(page);
    expect(supportNav).toEqual([
      'Dashboard',
      'Tasks & Follow-ups',
      'Contacts',
      'Companies',
      'Support & Onboarding',
      'AI Assistant',
      'My Profile',
    ]);
    await logout(page);

    // 6. SUPER_ADMIN
    await loginAs(page, 'superadmin@clientsphere.test');
    await expect(page).toHaveURL(/\/super-admin\/dashboard/);
    await expect(page.getByText('ClientSphere Platform Console')).toBeVisible();
    await logout(page);

    // 7. Re-login as CRM_ADMIN and verify reload persistence
    await loginAs(page, 'admin@demo.clientsphere.test');
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });
    await page.reload();
    await expect(page.getByText('CRM Administrator Workspace')).toBeVisible({ timeout: 15000 });
    await logout(page);
  });

  test('4. Empty states render cleanly when API returns zero records', async ({ page }) => {
    await loginAs(page, 'admin@demo.clientsphere.test');
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });

    await page.route('**/api/v1/leads*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], total: 0 }) });
    });
    await page.goto('/dashboard/leads');
    await expect(page.getByText('No leads found')).toBeVisible({ timeout: 15000 });

    await page.route('**/api/v1/support/tickets*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    });
    await page.route('**/api/v1/support/onboarding*', async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) });
    });
    await page.goto('/dashboard/support');
    await expect(page.getByText('No support tickets found')).toBeVisible({ timeout: 15000 });
    await expect(page.getByText('No customers awaiting onboarding')).toBeVisible({ timeout: 15000 });
  });
});
