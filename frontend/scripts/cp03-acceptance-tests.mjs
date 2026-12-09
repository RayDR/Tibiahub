#!/usr/bin/env node
/**
 * CP03-02 Targeted Acceptance Testing
 * 
 * This script provides evidence-based functional testing focused on:
 * - Real assertions with proper exit status handling
 * - Distinction between anonymous smoke tests (PASS/FAIL)
 * - Blocked scenarios requiring authentication (BLOCKED)
 * - Actual network observation of requests
 * - Responsive behavior measurement at specific breakpoints
 */

import { chromium } from 'playwright';

const BASE_URL = 'http://127.0.0.1:5173';
const TEST_TIMEOUT = 30000;

class AcceptanceTestRunner {
  constructor() {
    this.results = {
      passed: [],
      failed: [],
      blocked: [],
      skipped: []
    };
  }

  logResult(type, testName, details) {
    const result = { testName, details };
    this.results[type].push(result);
    
    const sym = {
      passed: '✓',
      failed: '✗',
      blocked: '◦',
      skipped: '•'
    }[type];
    
    console.log(`${sym} [${type.toUpperCase()}] ${testName}`);
    if (details) {
      console.log(`    ${details}`);
    }
  }

  async expectCondition(condition, testName, errorMsg) {
    if (!condition) {
      this.logResult('failed', testName, `${errorMsg}`);
      return false;
    }
    this.logResult('passed', testName, null);
    return true;
  }

  async expectThrows(fn, testName) {
    try {
      await fn();
      this.logResult('failed', testName, 'Expected exception but succeeded');
      return false;
    } catch (err) {
      this.logResult('passed', testName, `Caught: ${err.message.substring(0, 60)}`);
      return true;
    }
  }

  logBlocked(testName, reason) {
    this.logResult('blocked', testName, reason);
  }

  logSkipped(testName, reason) {
    this.logResult('skipped', testName, reason);
  }

  printSummary() {
    console.log('\n' + '='.repeat(60));
    console.log('ACCEPTANCE TEST SUMMARY');
    console.log('='.repeat(60));
    console.log(`✓ Passed:  ${this.results.passed.length}`);
    console.log(`✗ Failed:  ${this.results.failed.length}`);
    console.log(`◦ Blocked: ${this.results.blocked.length} (require authentication)`);
    console.log(`• Skipped: ${this.results.skipped.length}`);
    console.log('='.repeat(60));
    
    if (this.results.failed.length > 0) {
      console.log('\nFAILED TESTS:');
      this.results.failed.forEach(r => {
        console.log(`  - ${r.testName}: ${r.details}`);
      });
    }
    
    if (this.results.blocked.length > 0) {
      console.log('\nBLOCKED TESTS (Require Authentication):');
      this.results.blocked.forEach(r => {
        console.log(`  - ${r.testName}: ${r.details}`);
      });
    }

    return this.results.failed.length === 0 ? 0 : 1;
  }
}

async function runTests() {
  const runner = new AcceptanceTestRunner();
  let browser = null;
  const capturedRequests = {
    recommendations: [],
    hunt_planner: []
  };

  console.log('\n' + '='.repeat(60));
  console.log('CP03-02 TARGETED ACCEPTANCE TESTING');
  console.log('='.repeat(60));
  console.log(`Base URL: ${BASE_URL}`);
  console.log(`Browser:  Chromium (Playwright)`);
  console.log(`Date:     ${new Date().toISOString()}`);
  console.log('='.repeat(60) + '\n');

  try {
    browser = await chromium.launch({ headless: true });

    // ========== Anonymous Smoke Tests ==========
    console.log('\n### ANONYMOUS SMOKE TESTS ###\n');

    // S01: Page loads and renders
    console.log('S01 — Page Load & Initial State');
    const page = await browser.newPage({ timeout: TEST_TIMEOUT });
    page.on('response', (resp) => {
      if (resp.url().includes('recommend')) {
        capturedRequests.recommendations.push({
          url: resp.url(),
          status: resp.status(),
          timestamp: new Date().toISOString()
        });
      }
      if (resp.url().includes('planner')) {
        capturedRequests.hunt_planner.push({
          url: resp.url(),
          status: resp.status(),
          timestamp: new Date().toISOString()
        });
      }
    });

    try {
      await page.goto(BASE_URL, { timeout: TEST_TIMEOUT, waitUntil: 'domcontentloaded' });
    } catch (err) {
      runner.logResult('failed', 'Page navigation to BASE_URL', `${err.message.substring(0, 100)}`);
      throw err;
    }

    const title = await page.title();
    await runner.expectCondition(
      title && title.length > 0,
      'Page title is set',
      title ? `title="${title}"` : 'title is empty'
    );

    // Check for main content area
    const hasMain = await page.locator('main, [role="main"]').count();
    await runner.expectCondition(
      hasMain > 0,
      'Main content area exists',
      hasMain > 0 ? `${hasMain} main areas` : 'no main area'
    );

    // Test that invalid URLs properly throw errors
    const errorPage = await browser.newPage({ timeout: TEST_TIMEOUT });
    await runner.expectThrows(
      () => errorPage.goto('http://invalid-url.test', { timeout: TEST_TIMEOUT }),
      'Invalid URL throws error'
    );
    await errorPage.close();

    // S03: Responsive Layout
    console.log('\nS03, D1 — Responsive Layout Verification');

    const viewports = [
      { w: 390, h: 844, name: '390px' },
      { w: 1024, h: 768, name: '1024px' },
      { w: 1279, h: 768, name: '1279px' },
      { w: 1280, h: 768, name: '1280px' },
      { w: 1440, h: 900, name: '1440px' },
      { w: 1536, h: 900, name: '1536px' },
    ];

    const responsiveResults = {};
    for (const vp of viewports) {
      const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
      const vpPage = await ctx.newPage();
      await vpPage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

      const docWidth = await vpPage.evaluate(() => document.documentElement.scrollWidth);
      const overflow = docWidth > vp.w;

      responsiveResults[vp.w] = {
        docWidth,
        overflow,
        fits: !overflow
      };

      const result = overflow
        ? `FAIL: document width ${docWidth}px exceeds viewport ${vp.w}px`
        : `OK: document width ${docWidth}px fits ${vp.w}px`;

      await runner.expectCondition(
        !overflow,
        `Responsive at ${vp.name} width`,
        result
      );

      await vpPage.close();
      await ctx.close();
    }

    // D1: Search Controller Presence
    console.log('\nS03 — Global Search Controller');

    const searchInputs = await page.locator('input[type="search"], input[placeholder*="search" i], [data-search-global] input').count();
    await runner.expectCondition(
      searchInputs > 0,
      'Search input element exists',
      `${searchInputs} search inputs found`
    );

    // Try keyboard shortcut
    await page.keyboard.press('Control+K');
    await page.waitForTimeout(300);

    const activeElement = await page.evaluate(() => document.activeElement?.tagName);
    await runner.expectCondition(
      activeElement === 'INPUT',
      'Ctrl+K activates search input',
      `Active element: ${activeElement}`
    );

    // S04: Navigation Structure
    console.log('\nS04 — Navigation Structure');

    const navElements = await page.locator('nav').count();
    await runner.expectCondition(
      navElements > 0,
      'Navigation element present',
      `${navElements} nav elements`
    );

    const navLinks = await page.locator('nav a[href], nav button').count();
    await runner.expectCondition(
      navLinks > 0,
      'Navigation contains interactive elements',
      `${navLinks} nav elements (links/buttons)`
    );

    // R9: Mobile Layout
    console.log('\nR9 — Mobile Showcase Layout');

    const mobileCtx = await browser.newContext({
      viewport: { width: 360, height: 800 }
    });
    const mobilePage = await mobileCtx.newPage();
    await mobilePage.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

    const mobileScrollWidth = await mobilePage.evaluate(() => document.documentElement.scrollWidth);
    await runner.expectCondition(
      mobileScrollWidth <= 360,
      'Mobile layout fits 360px viewport',
      `Document width: ${mobileScrollWidth}px`
    );

    await mobilePage.close();
    await mobileCtx.close();

    // Error State Checks
    console.log('\nError & Resource Loading');

    const pageErrors = [];
    page.on('pageerror', (err) => {
      if (!err.message.includes('Non-Error')) {
        pageErrors.push(err.message.substring(0, 80));
      }
    });

    const resourceErrors = [];
    page.on('response', (resp) => {
      if (resp.status() === 404) {
        resourceErrors.push(resp.url());
      }
    });

    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);

    await runner.expectCondition(
      pageErrors.length === 0,
      'No uncaught page errors',
      pageErrors.length > 0 ? `${pageErrors.length} errors: ${pageErrors[0]}` : 'Clean'
    );

    await runner.expectCondition(
      resourceErrors.length === 0,
      'No missing resources (404s)',
      resourceErrors.length > 0 ? `${resourceErrors.length} missing` : 'All resources loaded'
    );

    // ========== Browser Error Investigation ==========
    console.log('\n### BROWSER ERROR INVESTIGATION ###\n');

    // Investigate /planner route
    console.log('Planner Route & Hunt Recommendations');

    try {
      await page.goto(`${BASE_URL}/planner`, {
        waitUntil: 'networkidle',
        timeout: TEST_TIMEOUT
      });

      // Wait for any recommendation requests
      await page.waitForTimeout(2000);

      await runner.expectCondition(
        capturedRequests.hunt_planner.length > 0 || capturedRequests.recommendations.length > 0,
        'Hunt planner route loads and makes requests',
        `Requests captured: planner=${capturedRequests.hunt_planner.length}, recommend=${capturedRequests.recommendations.length}`
      );

      // Check for HTTP 500
      const status500 = capturedRequests.hunt_planner.find(r => r.status >= 500);
      if (status500) {
        runner.logResult('failed', '/planner HTTP 500 error', `${status500.url} -> ${status500.status}`);
      } else {
        runner.logResult('passed', '/planner loads without HTTP 500', 'All responses OK');
      }

    } catch (err) {
      runner.logResult('failed', '/planner route navigation', err.message.substring(0, 80));
    }

    // ========== Blocked (Authenticated) Scenarios ==========
    console.log('\n### BLOCKED SCENARIOS (Require Authentication) ###\n');
    console.log('S01-S02 — Character Isolation\nD2 — Visitor Persistence\nAuthenticated User States');

    runner.logBlocked('Anonymous visitor → authenticated user', 'Requires login');
    runner.logBlocked('Account without verified characters', 'Requires real user account');
    runner.logBlocked('One verified character isolation', 'Requires character verification');
    runner.logBlocked('Multiple verified characters', 'Requires real account with characters');
    runner.logBlocked('Character A ↔ Character B isolation', 'Requires authenticated transitions');
    runner.logBlocked('Visitor mode → character transition', 'Requires authentication');
    runner.logBlocked('Reload while in visitor mode', 'Requires authenticated state');
    runner.logBlocked('No personal activity exposure', 'Requires network inspection during auth');
    runner.logBlocked('No quest-progress exposure', 'Requires network inspection during auth');
    runner.logBlocked('No character ID in visitor mode requests', 'Requires network inspection during auth');

    await page.close();

  } catch (error) {
    console.error('\nTest suite error:', error.message);
    runner.logResult('failed', 'Test execution', error.message);
  } finally {
    if (browser) {
      await browser.close();
    }
  }

  // Print results
  const exitCode = runner.printSummary();

  console.log('\nRequest Capture Summary:');
  console.log(`  Hunt Planner requests: ${capturedRequests.hunt_planner.length}`);
  console.log(`  Recommendation requests: ${capturedRequests.recommendations.length}`);

  if (capturedRequests.hunt_planner.length > 0) {
    console.log('\n  Hunt Planner responses:');
    capturedRequests.hunt_planner.forEach((r, i) => {
      console.log(`    [${i + 1}] ${r.status} - ${r.url.substring(r.url.lastIndexOf('/'))}`);
    });
  }

  process.exit(exitCode);
}

runTests().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
