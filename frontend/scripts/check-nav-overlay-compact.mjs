import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const navigation = read('src/components/Navigation.tsx');
const language = read('src/components/LanguageSwitcher.tsx');
const theme = read('src/components/ThemeSwitcher.tsx');
const account = read('src/components/account/AccountMenu.tsx');
const character = read('src/components/account/CharacterSwitcher.tsx');
const activeCharacter = read('src/context/ActiveCharacterContext.tsx');
const questProgress = read('src/context/QuestProgressContext.tsx');
const globalSearch = read('src/components/search/GlobalCyclopediaSearch.tsx');
const presentation = read('src/styles/site-presentation.css');

assert.match(language, /createPortal/, 'Language dropdown must portal outside the backdrop-filter navbar containing block');
assert.match(theme, /createPortal/, 'Appearance dropdown must portal outside the backdrop-filter navbar containing block');
assert.match(theme, /menuRef\.current\?\.contains/, 'Appearance outside-click handling must treat the portaled menu as inside');

assert.match(navigation, /const compactLayout = layout === 'compact'/, 'Navigation must derive compact content mode from Appearance');
assert.match(navigation, /<CharacterSwitcher \/>/, 'Character and visitor context must remain available in the global utilities');
assert.equal((navigation.match(/<GlobalCyclopediaSearch\b/g) || []).length, 1, 'Navigation must mount one global search controller across responsive breakpoints');
assert.match(navigation, /presentation\.navbar_show_global_search \? \(/, 'Global search must remain controlled by its public presentation setting');
assert.match(globalSearch, /app-global-search-input-shell--responsive/, 'Wide and compact search surfaces must share one responsive input');
assert.match(globalSearch, /window\.addEventListener\('keydown'/, 'Global search must install one shortcut listener');
assert.match(navigation, /<ThemeSwitcher \/>/, 'Unauthenticated visitors must retain access to appearance preferences');
assert.match(navigation, /mobileMe accountPath=\{item\.path\}/, 'Mobile Me must expose the account and secondary destinations');

assert.match(account, /<ThemeSwitcher inline/, 'Account menu must own the inline appearance controls');
assert.match(account, /to="\/admin"/, 'Authorized administration must remain in the account menu');
assert.match(account, /role="dialog"/, 'Account settings must expose a dialog rather than nesting controls in a menu');
assert.match(theme, /if \(inline\)/, 'Appearance controls must support in-menu presentation');
assert.match(character, /profileApi\.claims\(controller\.signal\)/, 'Character selector must cancellably load ownership-claim status');
assert.match(activeCharacter, /ownership_status === 'verified'/, 'Only verified characters may be selected');
assert.match(questProgress, /isVisitorMode \|\| activeCharacterId == null/, 'Visitor mode must not read or write character-scoped quest progress');

assert.match(globalSearch, /compact\?: boolean/, 'Global search must support compact appearance mode');
assert.match(globalSearch, /Ctrl K/, 'Compact search must retain the keyboard shortcut affordance');
assert.match(globalSearch, /ArrowDown/, 'Search results must support keyboard navigation');
assert.match(globalSearch, /returnFocusRef/, 'Escape must restore focus to the prior control');
assert.match(presentation, /\.app-global-search-input-shell\[data-open='true'\]/, 'Compact search must expand into a bounded responsive surface');
assert.match(presentation, /max-height: min\(70dvh, 36rem\)/, 'Search results must remain vertically bounded');
assert.doesNotMatch(read('src/components/MoreMenu.tsx'), /to="\/admin"/, 'Administration must not appear in the general More menu');

console.log('Navigation overlay/compact checks passed.');
