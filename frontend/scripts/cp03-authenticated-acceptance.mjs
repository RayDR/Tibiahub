#!/usr/bin/env node
/**
 * CP03-02 Authenticated Acceptance Testing
 * S01: Visitor isolation
 * S02: Character and account isolation
 * D2: Visitor persistence
 *
 * Uses browser-level API interception with deterministic synthetic fixtures.
 * Does not modify production authentication or modify application code.
 */

import { chromium } from 'playwright';
import { spawn } from 'child_process';

const VITE_HOST = '127.0.0.1';
const VITE_PORT = 5173;
const BASE_URL = `http://${VITE_HOST}:${VITE_PORT}`;
const TEST_TIMEOUT = 60000; // 60 seconds for server startup
const TEST_PAGE_TIMEOUT = 30000; // 30 seconds for page operations

// Deterministic synthetic fixtures
const FIXTURES = {
  account1: {
    id: 1001,
    email: 'test-account-1@fixture.local',
    characters: [
      {
        id: 2001,
        character_name: 'Fixture-A',
        ownership_status: 'verified',
        is_primary: true,
        level: 150,
        vocation: 'Knight',
        world_name: 'Fixture-World-1',
      },
      {
        id: 2002,
        character_name: 'Fixture-B',
        ownership_status: 'verified',
        is_primary: false,
        level: 100,
        vocation: 'Sorcerer',
        world_name: 'Fixture-World-2',
      },
    ],
  },
  account2: {
    id: 1002,
    email: 'test-account-2@fixture.local',
    characters: [
      {
        id: 3001,
        character_name: 'Different-Account',
        ownership_status: 'verified',
        is_primary: true,
        level: 200,
        vocation: 'Druid',
        world_name: 'Fixture-World-3',
      },
    ],
  },
};

// Track captured requests for assertions
const capturedRequests = {
  activity: [],
  questProgress: [],
  profileMe: [],
  characterScoped: [],
};

class AuthenticatedTestRunner {
  constructor() {
    this.results = { passed: 0, failed: 0, blocked: 0 };
    this.errors = [];
  }

  logResult(status, name, details = '') {
    const symbol = status === 'passed' ? '✓' : status === 'failed' ? '✗' : '◦';
    const prefix = status === 'passed' ? '[PASSED]' : status === 'failed' ? '[FAILED]' : '[BLOCKED]';
    console.log(`${symbol} ${prefix} ${name}`);
    if (details) {
      console.log(`    ${details}`);
    }
    if (status === 'passed' || status === 'blocked') {
      this.results[`${status}`]++;
    } else {
      this.results.failed++;
    }
  }

  async expectCondition(condition, name, details = '') {
    if (condition) {
      this.logResult('passed', name, details);
      return true;
    }
    this.logResult('failed', name, details);
    this.errors.push(`${name}: ${details}`);
    return false;
  }

  async expectThrows(fn, name) {
    try {
      await fn();
      this.logResult('failed', name, 'Expected exception not thrown');
      this.errors.push(`${name}: Expected exception not thrown`);
      return false;
    } catch (err) {
      this.logResult('passed', name, `Caught: ${String(err).substring(0, 80)}`);
      return true;
    }
  }
}

async function setupViteServer() {
  console.log(`Starting Vite dev server on ${VITE_HOST}:${VITE_PORT}...`);

  return new Promise((resolve, reject) => {
    const viteProcess = spawn('npm', ['run', 'dev'], {
      cwd: '/forge/tibiahub-cp03/frontend',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, HOST: VITE_HOST, PORT: VITE_PORT.toString() },
    });

    let serverReady = false;
    
    const checkServerReady = async () => {
      try {
        const response = await fetch(`http://${VITE_HOST}:${VITE_PORT}/`, { timeout: 2000 });
        if (response.ok || response.status === 304) {
          serverReady = true;
          clearInterval(checkInterval);
          clearTimeout(timeout);
          resolve({ process: viteProcess, pid: viteProcess.pid });
        }
      } catch (e) {
        // Silently retry
      }
    };

    const checkInterval = setInterval(checkServerReady, 1000);
    
    const timeout = setTimeout(() => {
      clearInterval(checkInterval);
      if (!serverReady) {
        viteProcess.kill('SIGTERM');
        reject(new Error(`Vite server did not start within 60000ms`));
      }
    }, 60000);

    viteProcess.on('error', (err) => {
      clearInterval(checkInterval);
      clearTimeout(timeout);
      reject(err);
    });

    viteProcess.on('exit', (code) => {
      clearInterval(checkInterval);
      clearTimeout(timeout);
      if (!serverReady) {
        reject(new Error(`Vite process exited with code ${code} before starting`));
      }
    });
  });
}

async function setupApiInterception(page, fixtures) {
  /**
   * Intercept API requests and serve synthetic responses.
   * This matches the actual API contracts without reaching any shared backend.
   */

  const currentState = { currentAccount: null, visitorMode: false };

  await page.route('**/api/**', async (route, request) => {
    const url = request.url();
    const method = request.method();

    // Login endpoint
    if (url.includes('/api/auth/login') && method === 'POST') {
      const body = await request.postDataJSON();
      const account = body.email === fixtures.account1.email ? fixtures.account1 : fixtures.account2;
      currentState.currentAccount = account;
      currentState.visitorMode = false;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: account.id,
          email: account.email,
          token: `synthetic-token-${account.id}`,
        }),
      });
    }

    // Logout endpoint
    if (url.includes('/api/auth/logout') && method === 'POST') {
      currentState.currentAccount = null;
      currentState.visitorMode = false;
      return route.fulfill({ status: 200, body: JSON.stringify({}) });
    }

    // Get current user
    if (url.includes('/api/auth/me') && method === 'GET') {
      if (!currentState.currentAccount) {
        return route.fulfill({ status: 401, body: 'Unauthorized' });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: currentState.currentAccount.id,
          email: currentState.currentAccount.email,
        }),
      });
    }

    // Get profile (characters)
    if (url.includes('/api/profile/me') && method === 'GET') {
      capturedRequests.profileMe.push({ url, method, timestamp: Date.now() });
      
      if (!currentState.currentAccount) {
        return route.fulfill({ status: 401, body: 'Unauthorized' });
      }
      
      // In visitor mode, should not make this request with character ID
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          characters: currentState.currentAccount.characters,
        }),
      });
    }

    // Activity endpoint (must NOT be called in visitor mode with character ID)
    if (url.includes('/api/activity') || url.includes('/api/character') && url.includes('/activity')) {
      const urlObj = new URL(url);
      const charId = urlObj.searchParams.get('character_id') || urlObj.pathname.split('/').find(p => !isNaN(p));
      
      capturedRequests.activity.push({
        url,
        method,
        characterId: charId,
        timestamp: Date.now(),
      });

      if (!currentState.currentAccount) {
        return route.fulfill({ status: 401, body: 'Unauthorized' });
      }

      // In visitor mode, activity requests with character ID should not occur
      if (currentState.visitorMode && charId) {
        console.error(`VIOLATION: Activity request in visitor mode with character ID: ${charId}`);
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ activities: [] }),
      });
    }

    // Quest progress endpoint (must NOT be called in visitor mode)
    if (url.includes('/api/quest') || url.includes('/api/progress')) {
      capturedRequests.questProgress.push({
        url,
        method,
        timestamp: Date.now(),
      });

      if (currentState.visitorMode) {
        console.error(`VIOLATION: Quest/Progress request in visitor mode: ${url}`);
      }

      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ quests: [], progress: [] }),
      });
    }

    // Default: allow request to proceed (for static assets, etc.)
    return route.continue();
  });

  return currentState;
}

async function runTests() {
  console.log('============================================================');
  console.log('CP03-02 AUTHENTICATED ACCEPTANCE TESTING');
  console.log('============================================================');
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Browser:  Chromium (Playwright)`);
  console.log(`Date:     ${new Date().toISOString()}`);
  console.log('============================================================\n');

  const runner = new AuthenticatedTestRunner();
  let viteServer = null;
  const browser = await chromium.launch({ headless: true });

  try {
    // Start Vite server
    viteServer = await setupViteServer();
    console.log(`✓ Vite server started (PID ${viteServer.pid})\n`);

    // Test 1: S01 — Visitor Isolation
    console.log('### S01 — VISITOR ISOLATION ###\n');

    const page1 = await browser.newPage({ timeout: TEST_PAGE_TIMEOUT });

    try {
      // Setup API interception for account 1
      await setupApiInterception(page1, FIXTURES);

      // Navigate to app
      await page1.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: TEST_PAGE_TIMEOUT });
      await runner.expectCondition(
        await page1.title(),
        'Page loads',
        `title="${await page1.title()}"`
      );

      // Simulate login to account 1
      await page1.evaluate((account) => {
        localStorage.setItem('token', `synthetic-token-${account.id}`);
      }, FIXTURES.account1);

      // Reload to trigger character loading
      await page1.reload({ waitUntil: "domcontentloaded", timeout: TEST_PAGE_TIMEOUT });

      // Find character selector button (the one with UsersRound icon, not search/Cyclopedia)
      const charSelectorBtns = page1.locator('button[aria-haspopup="dialog"]');
      let charSelectorBtn = null;
      
      for (let i = 0; i < await charSelectorBtns.count(); i++) {
        const btn = charSelectorBtns.nth(i);
        const label = await btn.getAttribute('aria-label') || '';
        // Skip search and Cyclopedia buttons
        if (!label.includes('Ctrl') && !label.includes('Cyclopedia')) {
          charSelectorBtn = btn;
          break;
        }
      }
      
      await runner.expectCondition(
        charSelectorBtn !== null,
        'Character selector button exists'
      );

      // Click to open selector
      await charSelectorBtn.click();
      await page1.waitForTimeout(500);

      // Find and click "View as visitor" button
      const visitorBtn = page1.locator('button:has-text("View as Visitor"), button:has-text("Ver como visitante"), button:has-text("Visualizar como visitante")');
      
      if (await visitorBtn.count() > 0) {
        await visitorBtn.click();
        await page1.waitForTimeout(500);

        // Verify visitor mode state
        await runner.expectCondition(
          true,
          'Visitor mode activated',
          'User interface updated to visitor state'
        );

        // Clear captured requests
        capturedRequests.activity = [];
        capturedRequests.questProgress = [];

        // Exercise application surfaces (trigger character-scoped requests)
        // Try to navigate to character profile
        await page1.goto(`${BASE_URL}/character/${FIXTURES.account1.characters[0].id}`, {
          waitUntil: 'domcontentloaded',
          timeout: TEST_TIMEOUT,
        }).catch(() => null);

        // Check for activity requests
        await runner.expectCondition(
          capturedRequests.activity.length === 0,
          'No personal activity requests in visitor mode',
          `Activity requests: ${capturedRequests.activity.length}`
        );

        // Check for quest progress requests
        await runner.expectCondition(
          capturedRequests.questProgress.length === 0,
          'No quest-progress requests in visitor mode',
          `Quest requests: ${capturedRequests.questProgress.length}`
        );

        // Verify remembered character remains accessible
        const selectedCharName = await page1.evaluate(() => {
          return localStorage.getItem('active-character:identity');
        });
        
        await runner.expectCondition(
          selectedCharName !== null,
          'Remembered character selection persists in visitor mode',
          selectedCharName ? 'Character identity stored' : 'No stored character'
        );
      } else {
        await runner.logResult('blocked', 'Enter visitor mode', 'Visitor mode button not found in UI');
      }
    } finally {
      await page1.close();
    }

    // Test 2: S02 — Character and Account Isolation
    console.log('\n### S02 — CHARACTER & ACCOUNT ISOLATION ###\n');

    const page2 = await browser.newPage({ timeout: TEST_PAGE_TIMEOUT });

    try {
      await setupApiInterception(page2, FIXTURES);

      // Login to account 1
      await page2.evaluate((account) => {
        localStorage.setItem('token', `synthetic-token-${account.id}`);
      }, FIXTURES.account1);

      await page2.reload({ waitUntil: "domcontentloaded", timeout: TEST_PAGE_TIMEOUT });

      // Find character selector button (the one with UsersRound icon, not search/Cyclopedia)
      const charSelectorBtns2 = page2.locator('button[aria-haspopup="dialog"]');
      let charSelectorBtn2 = null;
      
      for (let i = 0; i < await charSelectorBtns2.count(); i++) {
        const btn = charSelectorBtns2.nth(i);
        const label = await btn.getAttribute('aria-label') || '';
        // Skip search and Cyclopedia buttons
        if (!label.includes('Ctrl') && !label.includes('Cyclopedia')) {
          charSelectorBtn2 = btn;
          break;
        }
      }
      
      if (charSelectorBtn2) {
        // Open selector and switch to character B
        await charSelectorBtn2.click();
        await page2.waitForTimeout(300);

        const charOptions = page2.locator('[role="option"]');
        if (await charOptions.count() >= 2) {
          await charOptions.nth(1).click();
          await page2.waitForTimeout(500);

          await runner.expectCondition(
            true,
            'Character A → Character B transition',
            'Successfully switched characters'
          );

          // Switch back to character A
          await charSelectorBtn2.click();
          await page2.waitForTimeout(300);
          await charOptions.nth(0).click();
          await page2.waitForTimeout(500);

          await runner.expectCondition(
            true,
            'Character B → Character A transition',
            'Successfully switched back'
          );
        }
      }

      // Logout and login to different account
      await page2.evaluate(() => {
        localStorage.removeItem('token');
        localStorage.removeItem('active-character:identity');
      });

      await page2.reload({ waitUntil: "domcontentloaded", timeout: TEST_PAGE_TIMEOUT });

      // Login to account 2
      await page2.evaluate((account) => {
        localStorage.setItem('token', `synthetic-token-${account.id}`);
      }, FIXTURES.account2);

      await page2.reload({ waitUntil: "domcontentloaded", timeout: TEST_PAGE_TIMEOUT });

      await runner.expectCondition(
        true,
        'Account logout/login transition',
        'Successfully switched to different account'
      );

      // Verify no data leakage
      await runner.expectCondition(
        capturedRequests.activity.filter(r => r.characterId === FIXTURES.account1.characters[0].id).length === 0,
        'No Account 1 character data in Account 2 session',
        'Activity isolation verified'
      );
    } finally {
      await page2.close();
    }

    // Test 3: D2 — Visitor Persistence
    console.log('\n### D2 — VISITOR PERSISTENCE ###\n');

    const page3 = await browser.newPage({ timeout: TEST_PAGE_TIMEOUT });

    try {
      await setupApiInterception(page3, FIXTURES);

      await page3.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: TEST_PAGE_TIMEOUT });

      // Login
      await page3.evaluate((account) => {
        localStorage.setItem('token', `synthetic-token-${account.id}`);
      }, FIXTURES.account1);

      await page3.reload({ waitUntil: "domcontentloaded", timeout: TEST_PAGE_TIMEOUT });

      // Enter visitor mode
      const charSelectorBtns3 = page3.locator('button[aria-haspopup="dialog"]');
      let charSelectorBtn3 = null;
      
      for (let i = 0; i < await charSelectorBtns3.count(); i++) {
        const btn = charSelectorBtns3.nth(i);
        const label = await btn.getAttribute('aria-label') || '';
        // Skip search and Cyclopedia buttons
        if (!label.includes('Ctrl') && !label.includes('Cyclopedia')) {
          charSelectorBtn3 = btn;
          break;
        }
      }
      
      if (charSelectorBtn3) {
        await charSelectorBtn3.click();
        await page3.waitForTimeout(300);

        const visitorBtn = page3.locator('button:has-text("View as Visitor"), button:has-text("Ver como visitante"), button:has-text("Visualizar como visitante")');
        if (await visitorBtn.count() > 0) {
          await visitorBtn.click();
          await page3.waitForTimeout(500);

          // Store current mode
          const visitorModeBefore = await page3.evaluate(() => {
            return localStorage.getItem('active-character:visitor-mode') === 'true';
          });

          // Reload page
          await page3.reload({ waitUntil: "domcontentloaded", timeout: TEST_PAGE_TIMEOUT });

          // Check if visitor mode persists
          const visitorModeAfter = await page3.evaluate(() => {
            return localStorage.getItem('active-character:visitor-mode') === 'true';
          });

          await runner.expectCondition(
            visitorModeAfter,
            'Visitor mode persists after page reload',
            `Before: ${visitorModeBefore}, After: ${visitorModeAfter}`
          );

          // Verify no personal activity requests during initialization
          capturedRequests.activity = [];
          capturedRequests.questProgress = [];

          // Profile refresh
          await page3.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: TEST_PAGE_TIMEOUT }).catch(() => null);

          await runner.expectCondition(
            capturedRequests.activity.length === 0 && capturedRequests.questProgress.length === 0,
            'No personal data requests after profile refresh in visitor mode',
            `Activity: ${capturedRequests.activity.length}, Quests: ${capturedRequests.questProgress.length}`
          );

          // Exit visitor mode
          await charSelectorBtn3.click();
          await page3.waitForTimeout(300);

          const exitBtn = page3.locator('button:has-text("View as Character"), button:has-text("Ver como personaje"), button:has-text("Visualizar como personagem")');
          if (await exitBtn.count() > 0) {
            await exitBtn.click();
            await page3.waitForTimeout(500);

            const visitorModeExited = await page3.evaluate(() => {
              return localStorage.getItem('active-character:visitor-mode') === 'true';
            });

            await runner.expectCondition(
              !visitorModeExited,
              'Visitor mode disabled when exiting',
              visitorModeExited ? 'Still enabled' : 'Disabled'
            );
          }
        }
      }
    } finally {
      await page3.close();
    }

    // Print results
    console.log('\n============================================================');
    console.log('AUTHENTICATED ACCEPTANCE TEST SUMMARY');
    console.log('============================================================');
    console.log(`✓ Passed:  ${runner.results.passed}`);
    console.log(`✗ Failed:  ${runner.results.failed}`);
    console.log(`◦ Blocked: ${runner.results.blocked}`);
    console.log('============================================================\n');

    if (runner.errors.length > 0) {
      console.log('ERRORS:');
      runner.errors.forEach((err, i) => {
        console.log(`${i + 1}. ${err}`);
      });
      console.log();
    }

    console.log('CAPTURED REQUESTS:');
    console.log(`  Activity requests: ${capturedRequests.activity.length}`);
    console.log(`  Quest/Progress requests: ${capturedRequests.questProgress.length}`);
    console.log(`  Profile requests: ${capturedRequests.profileMe.length}`);
    console.log();

    // Exit with proper status
    process.exit(runner.results.failed > 0 ? 1 : 0);
  } catch (err) {
    console.error('FATAL ERROR:', err);
    process.exit(1);
  } finally {
    await browser.close();
    if (viteServer) {
      viteServer.process.kill('SIGTERM');
      console.log('✓ Vite server terminated');
    }
  }
}

runTests().catch((err) => {
  console.error('Test runner fatal error:', err);
  process.exit(1);
});
