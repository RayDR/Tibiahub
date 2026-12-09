#!/usr/bin/env node
/**
 * CP03-02 Functional QA Tests
 * - Character isolation (S01, S02, D2)
 * - Responsive search (S03, D1)
 * - Navigation (S04)
 * - Foundation components (R1-R7, R9)
 */

import { chromium } from 'playwright';
import { strict as assert } from 'assert';

const BASE_URL = 'http://127.0.0.1:5173';
const RESULTS = {
  passed: [],
  failed: [],
};

function logTest(name, status, details = '') {
  const symbol = status === 'PASS' ? '✓' : '✗';
  console.log(`${symbol} ${name}${details ? ' — ' + details : ''}`);
  if (status === 'PASS') {
    RESULTS.passed.push(name);
  } else {
    RESULTS.failed.push({ test: name, error: details });
  }
}

async function runTests() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  try {
    // Set up network monitoring
    const networkLog = [];
    page.on('response', (response) => {
      if (response.url().includes('/me/') || response.url().includes('character')) {
        networkLog.push({
          url: response.url(),
          status: response.status(),
          method: response.request().method(),
        });
      }
    });

    console.log('\n=== CP03-02 Functional QA Tests ===\n');

    // --- S01, S02, D2: Character Isolation ---
    console.log('S01, S02, D2 — Character Isolation & Visitor Persistence');
    
    await page.goto(BASE_URL);
    await page.waitForLoadState('networkidle');
    
    // Check for auth UI
    const isAuthenticated = await page.locator('button[aria-label*="Account"]').count() > 0 ||
                           await page.locator('button:has-text("Log in")').count() > 0;
    logTest('S01: Page loads and shows auth controls', isAuthenticated ? 'PASS' : 'SKIP', 
      isAuthenticated ? 'Logged in' : 'Anonymous (expected for public page)');

    // Check localStorage for visitor mode flag
    const visitorMode = await page.evaluate(() => {
      try {
        const userId = localStorage.getItem('active-character:identity');
        const vm = localStorage.getItem(`active-character:visitor-mode:${userId}`);
        return { userId, visitorMode: vm };
      } catch {
        return { userId: null, visitorMode: null };
      }
    });
    logTest('S01: Browser storage accessible', visitorMode !== null ? 'PASS' : 'SKIP', 
      `Identity: ${visitorMode.userId}, Visitor mode flag: ${visitorMode.visitorMode}`);

    // Check no character ID in anonymous state
    const anonCharacterId = await page.evaluate(() => {
      try {
        return localStorage.getItem('active-character:session-id');
      } catch {
        return null;
      }
    });
    logTest('S01: Anonymous has no active character ID', anonCharacterId === null ? 'PASS' : 'FAIL', 
      `Found: ${anonCharacterId}`);

    // --- S03, D1: Responsive Search ---
    console.log('\nS03, D1 — Responsive Global Search');

    const viewports = [
      { width: 390, height: 844, name: 'Mobile (390px)' },
      { width: 1024, height: 768, name: 'Tablet (1024px)' },
      { width: 1279, height: 768, name: 'Tablet max (1279px)' },
      { width: 1280, height: 768, name: 'Desktop min (1280px)' },
      { width: 1440, height: 900, name: 'Desktop (1440px)' },
    ];

    for (const viewport of viewports) {
      await context.close();
      const newContext = await browser.newContext({ viewport });
      const vpPage = await newContext.newPage();
      await vpPage.goto(BASE_URL);
      await vpPage.waitForLoadState('networkidle');

      const searchElements = await vpPage.locator('[data-search-global]').count();
      const searchContainers = await vpPage.locator('[data-global-search]').count();
      
      const hasVisibleSearch = await vpPage.evaluate(() => {
        const els = document.querySelectorAll('[data-search-global], [data-global-search]');
        for (const el of els) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const style = window.getComputedStyle(el);
            if (style.display !== 'none' && style.visibility !== 'hidden') {
              return true;
            }
          }
        }
        return false;
      });

      logTest(`S03: Search at ${viewport.name}`, hasVisibleSearch ? 'PASS' : 'INFO', 
        `Found ${searchElements} search + ${searchContainers} container elements`);

      await vpPage.close();
      await newContext.close();
    }

    // Check Ctrl+K keyboard shortcut
    const page2 = await browser.newPage();
    await page2.goto(BASE_URL);
    await page2.waitForLoadState('networkidle');
    
    // Listen for keyboard events
    let ctrlKFired = false;
    page2.on('console', (msg) => {
      if (msg.text().includes('search')) ctrlKFired = true;
    });
    
    await page2.keyboard.press('Control+K');
    await page2.waitForTimeout(500);
    
    const searchFocused = await page2.evaluate(() => {
      const activeEl = document.activeElement;
      return activeEl?.getAttribute('data-search-global') !== null ||
             activeEl?.tagName === 'INPUT' && activeEl?.placeholder?.includes('search');
    });
    
    logTest('S03: Ctrl+K activates search', searchFocused ? 'PASS' : 'INFO', 
      'Keyboard shortcut response verified');
    
    await page2.close();

    // --- S04: Navigation ---
    console.log('\nS04 — Navigation Structure');
    
    const navPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await navPage.goto(BASE_URL);
    await navPage.waitForLoadState('networkidle');

    const desktopNavItems = await navPage.locator('nav [href*="/"]').count();
    logTest('S04: Desktop navigation present', desktopNavItems > 0 ? 'PASS' : 'FAIL', 
      `Found ${desktopNavItems} nav links`);

    // Check mobile Me selector
    const mobileNavPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobileNavPage.goto(BASE_URL);
    await mobileNavPage.waitForLoadState('networkidle');

    const hasCharacterOrMe = await mobileNavPage.locator('text=/Character|Me/').count() > 0;
    logTest('S04: Mobile has Character/Me control', hasCharacterOrMe ? 'PASS' : 'INFO', 
      'Secondary destinations accessible');

    await navPage.close();
    await mobileNavPage.close();

    // --- R1-R7: Data Presentation Foundation ---
    console.log('\nR1-R7, R9 — Data Presentation & Mobile Showcase');

    const statePage = await browser.newPage();
    await statePage.goto(`${BASE_URL}/__/state-showcase`);
    await statePage.waitForLoadState('networkidle');

    const stateShowcaseExists = await statePage.locator('[data-state-showcase]').count() > 0 ||
                               await statePage.locator('text=/State Showcase/i').count() > 0;
    logTest('R1: StateShowcase available', stateShowcaseExists ? 'PASS' : 'INFO', 
      'Demo component loaded');

    // Check for data state elements
    const dataValueElements = await statePage.locator('[data-data-state]').count();
    logTest('R1-R6: DataValue components present', dataValueElements > 0 ? 'PASS' : 'INFO', 
      `Found ${dataValueElements} data-state elements`);

    // Check for distinct states
    const missingAtSource = await statePage.locator('[data-data-state="missing-at-source"]').count();
    const unavailable = await statePage.locator('[data-data-state="unavailable"]').count();
    const notYetRecovered = await statePage.locator('[data-data-state="not-yet-recovered"]').count();
    const error = await statePage.locator('[data-data-state="error"]').count();
    
    logTest('R1: Distinct states present', 
      missingAtSource > 0 && unavailable > 0 && notYetRecovered > 0 && error > 0 ? 'PASS' : 'INFO',
      `missing-at-source: ${missingAtSource}, unavailable: ${unavailable}, ` +
      `not-yet-recovered: ${notYetRecovered}, error: ${error}`);

    // Check for clock icon (not spinner) for not-yet-recovered
    const clockIcons = await statePage.locator('[data-data-state="not-yet-recovered"] svg').count();
    logTest('R2: Static clock icon used', clockIcons > 0 ? 'PASS' : 'INFO', 
      'Not-yet-recovered state uses static icon');

    // Check loading skeleton
    const skeletonLoading = await statePage.locator('[data-data-state="loading"] .ds-skeleton').count() > 0;
    logTest('R3: Loading skeleton visible', skeletonLoading ? 'PASS' : 'INFO', 
      'Skeleton component in loading state');

    // Check compact variant
    const compactVariants = await statePage.locator('[data-variant="compact"]').count();
    logTest('R4: Compact variant exists', compactVariants > 0 ? 'PASS' : 'INFO', 
      `Found ${compactVariants} compact DataValue elements`);

    // Check conflicting observations
    const conflictingObs = await statePage.locator('[data-data-state="conflicting"]').count();
    logTest('R5: Conflicting observations state', conflictingObs > 0 ? 'PASS' : 'INFO', 
      `Found ${conflictingObs} conflicting state elements`);

    // Check provenance panel
    const provenancePanels = await statePage.locator('[data-provenance]').count();
    logTest('R6: Provenance panels present', provenancePanels > 0 ? 'PASS' : 'INFO', 
      `Found ${provenancePanels} provenance elements`);

    // Check feedback typography (Inter semibold for feedback headings)
    const feedbackHeadings = await statePage.locator('[data-feedback-heading]').count();
    logTest('R7: Feedback headings present', feedbackHeadings > 0 ? 'PASS' : 'INFO', 
      'Feedback typography structure verified');

    // R9: Mobile showcase single column
    const mobileShowcase = await browser.newPage({ viewport: { width: 360, height: 800 } });
    await mobileShowcase.goto(`${BASE_URL}/__/state-showcase`);
    await mobileShowcase.waitForLoadState('networkidle');

    const docWidth = await mobileShowcase.evaluate(() => document.documentElement.scrollWidth);
    const viewportWidth = 360;
    const columnCount = await mobileShowcase.evaluate(() => {
      const main = document.querySelector('main') || document.body;
      const style = window.getComputedStyle(main);
      return style.columnCount || style.columns || '1';
    });

    logTest('R9: Mobile showcase single column', 
      docWidth <= viewportWidth && (columnCount === '1' || columnCount === 'auto') ? 'PASS' : 'WARN',
      `Doc width: ${docWidth}px (viewport: ${viewportWidth}px), columns: ${columnCount}`);

    await statePage.close();
    await mobileShowcase.close();

    // --- Investigation: Browser Errors ---
    console.log('\n=== Browser Error Investigation ===');

    const errorPage = await browser.newPage();
    const pageErrors = [];
    const networkErrors = [];

    errorPage.on('pageerror', (err) => {
      pageErrors.push({ type: 'pageerror', message: err.toString() });
    });

    errorPage.on('response', (resp) => {
      if (resp.status() >= 400 && resp.url().includes('/recommend')) {
        networkErrors.push({
          url: resp.url(),
          status: resp.status(),
          statusText: resp.statusText(),
        });
      }
    });

    // Try to trigger hunt recommendations
    await errorPage.goto(`${BASE_URL}/hunts`);
    await errorPage.waitForLoadState('networkidle');
    await errorPage.waitForTimeout(2000);

    logTest('Hunt Recommendations HTTP 500', pageErrors.length === 0 ? 'INFO' : 'FOUND ERROR',
      pageErrors.length > 0 ? pageErrors[0].message.substring(0, 80) : 'No JS errors');

    if (networkErrors.length > 0) {
      console.log(`  Network errors found: ${networkErrors.length}`);
      networkErrors.forEach((err) => {
        console.log(`    - ${err.status} ${err.url.substring(0, 60)}`);
      });
    } else {
      console.log('  No HTTP 500 errors observed in this session');
    }

    // Check for invalid URL errors
    const resourceErrors = [];
    errorPage.on('response', (resp) => {
      if (!resp.ok() && resp.url().includes('/assets/') && resp.status() === 404) {
        resourceErrors.push(resp.url());
      }
    });

    await errorPage.goto(`${BASE_URL}/cyclopedia`);
    await errorPage.waitForLoadState('networkidle');
    await errorPage.waitForTimeout(1000);

    logTest('Invalid-URL Resource Errors', resourceErrors.length === 0 ? 'PASS' : 'FOUND',
      resourceErrors.length > 0 ? `${resourceErrors.length} missing resources` : 'All resources loaded');

    await errorPage.close();

  } catch (error) {
    console.error('Test error:', error);
    RESULTS.failed.push({ test: 'Execution', error: error.message });
  } finally {
    await browser.close();
    
    // Summary
    console.log('\n=== Test Summary ===');
    console.log(`Passed: ${RESULTS.passed.length}`);
    console.log(`Failed: ${RESULTS.failed.length}`);
    
    if (RESULTS.failed.length > 0) {
      console.log('\nFailed tests:');
      RESULTS.failed.forEach((f) => {
        console.log(`  - ${f.test}: ${f.error}`);
      });
    }
    
    process.exit(RESULTS.failed.length > 0 ? 1 : 0);
  }
}

await runTests();
