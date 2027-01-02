// test_food_pieces.js — foods that come in pieces are added as one piece (2026-12-22).
//
// Asked for as "Can eggs get a small medium large jumbo sizing?" What's pinned:
//   1. Eggs offer four sizes in the real dropdown, and "large" is the plain egg, not a second choice.
//   2. A food with an easy unit starts as ONE of it. Bulk units (a head, a stick) never do.
//   3. Changing the unit converts the number: 1 medium banana is 118 g, never 1 g or 100 bananas.
//   4. Metric/imperial leaves a counted item alone. It used to turn 1 medium into 0.04 oz.
//   5. Recipes: an added egg is an egg. It was saved as {qty: 1, unit: 'g'} and totalled as 1 gram;
//      records already saved that way read correctly too.
//   6. The shopping list keeps one size as that size, and never asks for a fraction of an egg.
const { chromium } = require('playwright');
const { settle, pinClock } = require('./helpers');
const path = require('path');
const APP_PATH = 'file://' + path.resolve(__dirname, '..', 'index.html');
const eq = (got, want, why) => {
  if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${why}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
};

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('PAGEERROR: ' + e.message));
  await page.route('**/*', r => r.request().url().startsWith('file://') ? r.continue() : r.abort());
  await pinClock(page);
  await page.goto(APP_PATH);
  await settle(page);

  // ---- 1-3. The meal builder, through its own dropdowns ----
  await page.evaluate(() => {
    ensureTab('train'); NAV.fitnessSubtab = 'builder'; NAV.setupPanel = 'meals'; NAV.healthSetupSubtab = 'builder';
    startNewMeal(); addFoodToMeal('eggs_whole'); addFoodToMeal('banana');
  });
  await settle(page);
  const items = () => page.evaluate(() => VIEW.mealBuilderDraft.items.map(i => [i.qty, i.unit]));
  const cal = (i) => page.evaluate((n) => Math.round(computeItemMacro(VIEW.mealBuilderDraft.items[n]).cal), i);
  eq(await items(), [[1, 'large'], [1, 'medium']], 'foods start as one piece');
  const egg = page.locator('select[onchange^="updateMealItemUnit"]').nth(0);
  const banana = page.locator('select[onchange^="updateMealItemUnit"]').nth(1);
  eq(await egg.locator('option').allTextContents(), ['small', 'medium', 'large', 'jumbo'], 'egg sizes');
  await banana.selectOption('g'); await settle(page);
  eq((await items())[1], [118, 'g'], '1 medium banana in grams');
  await banana.selectOption('medium'); await settle(page);
  eq((await items())[1], [1, 'medium'], '...and back');
  await page.evaluate(() => { VIEW.mealBuilderDraft.items[0] = { id: 'e', foodId: 'eggs_whole', qty: 2, unit: 'item' }; render(); });
  await settle(page);
  eq(await egg.inputValue(), 'large', 'an egg saved before sizes shows as large');
  eq(await cal(0), 155, '...with its calories unchanged');
  await page.evaluate(() => { VIEW.mealBuilderDraft.items[0] = { id: 'e', foodId: 'eggs_whole', qty: 1, unit: 'jumbo' }; });
  eq(await cal(0), 98, 'a jumbo egg is 63 g');

  // ---- 4. Unit system ----
  eq(await page.evaluate(() => {
    setMealUnitSystem('imperial'); const r = VIEW.mealBuilderDraft.items.map(i => [i.qty, i.unit]);
    setMealUnitSystem('metric'); return r;
  }), [[1, 'jumbo'], [1, 'medium']], 'counted items ignore metric/imperial');

  // ---- 2b. What everything starts as ----
  const start = await page.evaluate(() => ({
    want: ['bread_white', 'garlic', 'broccoli', 'butter', 'chicken_breast', 'sardines_season_can', 'soda']
      .map(id => { const p = startingPortion(foodById(id)); return p.qty + ' ' + p.unit; }),
    big: FOOD_DB.filter(f => foodPieceUnit(f) && foodPortionGrams(f, foodPieceUnit(f)) * f.per100.cal / 100 > 350).map(f => f.id),
  }));
  eq(start.want, ['1 slice', '1 clove', '100 g', '1 pat', '100 g', '1 item', '1 item'], 'starting portions');
  eq(start.big, [], 'no single piece should start above 350 calories');

  // ---- the diet log takes the same path ----
  eq(await page.evaluate(() => {
    ensureDietLogState(); openMealSheet(todayStr(), 'new'); addFoodToMealNow('banana'); submitMealNow();
    const it = dietLogEntriesFor(NAV.dietLogDate).slice(-1)[0];
    const a = [it.qty, it.unit]; updateLogItemUnit(it.id, 'g');
    const b = dietLogEntriesFor(NAV.dietLogDate).slice(-1)[0]; return [a, [b.qty, b.unit]];
  }), [[1, 'medium'], [118, 'g']], 'the food log');

  // ---- 5. Recipes ----
  const recipe = await page.evaluate(() => {
    const e = Object.assign(blankEntry('recipe'), { id: 'r1', title: 'Eggs' });
    e.fields = { ingredients: [{ id: 'old', foodId: 'eggs_whole', qty: 2, unit: 'g' }] };
    STATE.entries = [e]; invalidateEntryIndex(); saveState();
    switchTab('notes'); setNotesSubtab('view'); openEntry('r1');
    addEntryIngredient('eggs_whole');
    const ing = recipeIngredients(liveEntryById('r1'));
    updateEntryIngredientUnit(ing[1].id, 'jumbo');
    const p = parseIngredientLine('3 jumbo eggs');
    return { old: Math.round(computeItemMacro(ing[0]).cal), added: [ing[1].qty, ing[1].unit], parsed: [p.qty, p.size, p.name],
             bare: ingredientUnitFor(foodById('eggs_whole'), parseIngredientLine('2 eggs')) };
  });
  eq(recipe, { old: 155, added: [0.794, 'jumbo'], parsed: [3, 'jumbo', 'eggs'], bare: 'item' }, 'recipes');

  // ---- 6. Shopping list ----
  eq(await page.evaluate(() => {
    const f = foodById('eggs_whole');
    const list = (...x) => combineShoppingItems(x.map(([qty, unit]) => ({ food: f, qty, unit }))).map(shoppingItemLabel)[0].split(' — ')[1];
    return [list([4, 'jumbo'], [4, 'jumbo']), list([3, 'large'], [3, 'large']), list([4, 'jumbo'], [1, 'large']), list([3, 'item'])];
  }), ['8 jumbo eggs', '6 eggs', '7 eggs', '3 eggs'], 'shopping list');

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('test_food_pieces.js: PASS');
  await browser.close();
})().catch(e => { console.error('test_food_pieces.js: FAIL\n' + e.message); process.exit(1); });
