// DIET was a tab holding two unrelated things: the numbers you plan against (calories, macros,
// TDEE) and the log of what you actually ate. Those answer different questions at different
// moments, so they went to different places -- the targets above the week they govern in
// PHASES / MEAL PLAN, the log beside the session log in D&E. This covers that both arrived, that
// the tab is really gone, and that a saved nav snapshot pointing at it still lands somewhere real.
const { chromium } = require('playwright');
const path = require('path');
const { installPhaseShim } = require('./helpers');
const { settle, pinClock } = require('./helpers.js');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 420, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await pinClock(page);
  await installPhaseShim(page);
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html').replace(/\\/g, '/'));
  await settle(page);

  // ---- 1. The bar lost DIET; WEEK holds workouts and meals together ----
  await page.evaluate(() => { switchTab('train'); });
  await settle(page);
  const week = await page.evaluate(() => ({
    bar: [...document.querySelectorAll('#tabbar button')].map(b => b.textContent.trim()),
    strip: document.querySelectorAll('.subnav button').length,
    cols: [...document.querySelectorAll('.today-panel .subtle-label')].map(x => x.textContent),
    titles: document.querySelectorAll('.screen > .section-title').length,
  }));
  console.log('week:', week);
  if (week.bar.some(b => b === 'DIET')) throw new Error('The DIET tab should be gone: ' + week.bar);
  if (!week.bar.includes('WEEK')) throw new Error('The merged screen is reached from WEEK: ' + week.bar);
  if (week.strip || week.cols.join('/') !== 'EXERCISE/MEALS' || week.titles !== 1) throw new Error('Two columns, no strip, one title: ' + JSON.stringify(week));

  // ---- 3. The targets landed above the week they govern ----
  await page.evaluate(() => { setFitnessSubtab('phases'); setPhasesSubtab('current'); editBlockPlan(currentNutritionBlock().id); /* COMPOSE: pick the phase first, then its plan renders */ });
  await settle(page);
  const targets = await page.evaluate(() => {
    const body = document.getElementById('app').innerText;
    return {
      hasTargets: /TARGETS TO MEET/.test(body),
      // Behind the gear until asked for: TDEE is what the targets are DERIVED from, adjusted rarely.
      tdeeHidden: !/ROLLING TDEE/.test(body),
      macroReadout: /Protein \/ Fat \/ Carb/.test(body),
      // The targets must come BEFORE the days they're a target for -- that's the whole move.
      beforeDays: body.indexOf('TARGETS TO MEET') < body.indexOf('Monday'),
    };
  });
  console.log('targets:', targets);
  if (!targets.hasTargets) throw new Error('MEAL PLAN should lead with the targets the week is planned against');
  if (!targets.macroReadout) throw new Error('...including the macro split');
  if (!targets.tdeeHidden) throw new Error('TDEE belongs behind the gear, not open by default');
  if (!targets.beforeDays) throw new Error('Targets go ABOVE the meals, not below them');

  // The gear opens TDEE and the averaging window together — the window is a setting about the
  // estimate, so it has no separate home.
  await page.evaluate(() => toggleMealTargetSettings());
  await settle(page);
  const geared = await page.evaluate(() => {
    const body = document.getElementById('app').innerText;
    return { tdee: /ROLLING TDEE/.test(body), window: /Averaging window/.test(body), flag: UI.mealTargetSettingsOpen };
  });
  console.log('gear open:', geared);
  if (!geared.tdee || !geared.window) throw new Error('The gear should reveal TDEE and its averaging window: ' + JSON.stringify(geared));
  await page.evaluate(() => toggleMealTargetSettings());

  // ---- 4. A saved snapshot pointing at DIET still lands somewhere real ----
  // Not a hypothetical: anyone with the app installed has one, and it names a tab that no longer
  // exists. It should land on the log, which is what tapping DIET was usually for.
  await page.evaluate(() => { NAV.fitnessSubtab = 'diet'; render(); });
  await settle(page);
  const stale = await page.evaluate(() => ({
    landedOn: NAV.fitnessSubtab,
    meals: !!document.querySelector('.today-panel .day-cols'),
    // The bar and the screen have to agree about where you are.
    lit: [...document.querySelectorAll('#tabbar button.active')].map(b => b.textContent.trim()),
  }));
  console.log('stale DIET snapshot:', stale);
  if (stale.landedOn !== 'workouts') throw new Error('A stale DIET subtab should land on WEEK: ' + JSON.stringify(stale));
  if (!stale.meals) throw new Error('...actually rendering the day, not a blank screen');
  // Exactly one button lit, and it is the one holding both logs — the bar and the screen agreeing
  // about where you are is the whole point of the redirect.
  if (stale.lit.length !== 1 || stale.lit[0] !== 'WEEK') {
    throw new Error('...with the WEEK button lit on the bar, so the bar and screen agree: ' + JSON.stringify(stale.lit));
  }

  // ---- 5. Nothing is left calling the retired renderers ----
  const gone = await page.evaluate(() => ({
    dietSetup: typeof renderDietSetup,
    dietSubnav: typeof renderDietSubnav,
    fitnessScreen: typeof renderFitnessScreen,
    // ...while the pieces they used to wrap are all still reachable.
    targets: typeof renderMealPlanTargets,
    macroPanel: typeof renderMacroCalcPanel,
    tdeePanel: typeof renderTdeeCalcPanel,
  }));
  console.log('retired:', gone);
  if (gone.dietSetup !== 'undefined' || gone.dietSubnav !== 'undefined') throw new Error('The DIET screen and its strip should be gone: ' + JSON.stringify(gone));
  if (gone.fitnessScreen !== 'undefined') throw new Error('renderFitnessScreen wrapped only retired screens — it should have gone with them');
  if (gone.targets !== 'function' || gone.macroPanel !== 'function' || gone.tdeePanel !== 'function') {
    throw new Error('The panels themselves must survive the move: ' + JSON.stringify(gone));
  }

  await page.evaluate(() => { NAV.fitnessSubtab = 'workouts'; saveState(); });
  await browser.close();
  if (errors.length > 0) { console.log('ERRORS:', errors); process.exit(1); }
  console.log('test_diet_dissolved.js: PASS');
  process.exit(0);
})();
